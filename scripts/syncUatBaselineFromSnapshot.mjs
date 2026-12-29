import fs from "node:fs/promises";
import path from "node:path";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const ALLOWED_UAT_PROJECT = "greek-yogert-customer-uat-2026";
const FORBIDDEN_PROD_PROJECT = "greek-yogert";
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;

function getArg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined) out[key] = stripUndefined(entry);
    }
    return out;
  }
  return value;
}

async function deleteCollectionInChunks(db, collectionRef, chunkSize = 400) {
  let deleted = 0;
  while (true) {
    const snapshot = await collectionRef.limit(chunkSize).get();
    if (snapshot.empty) break;
    const batch = db.batch();
    for (const doc of snapshot.docs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    deleted += snapshot.size;
  }
  return deleted;
}

async function main() {
  const projectId = getArg("project");
  const snapshotPath = getArg("snapshot");

  if (
    !projectId ||
    projectId !== ALLOWED_UAT_PROJECT ||
    projectId === FORBIDDEN_PROD_PROJECT
  ) {
    throw new Error(
      `REFUSED: syncUatBaselineFromSnapshot only targets ${ALLOWED_UAT_PROJECT} (got "${projectId ?? ""}")`,
    );
  }
  if (!snapshotPath) {
    throw new Error("Missing --snapshot <path>");
  }

  // Verify credential JSON project_id and service-account principal match UAT strictly.
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const credRaw = await fs.readFile(
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
      "utf8",
    );
    const cred = JSON.parse(credRaw);
    if (
      cred.project_id !== ALLOWED_UAT_PROJECT ||
      cred.project_id === FORBIDDEN_PROD_PROJECT ||
      typeof cred.client_email !== "string" ||
      !cred.client_email.endsWith(
        `@${ALLOWED_UAT_PROJECT}.iam.gserviceaccount.com`,
      )
    ) {
      throw new Error(
        `REFUSED: credential is not an isolated UAT service account for ${ALLOWED_UAT_PROJECT}`,
      );
    }
  }

  const rawText = await fs.readFile(path.resolve(snapshotPath), "utf8");
  const snapshot = JSON.parse(rawText);

  for (const forbidden of ["orders", "users", "customerOrderRequests"]) {
    if (Object.prototype.hasOwnProperty.call(snapshot, forbidden)) {
      throw new Error(
        `REFUSED: snapshot contains forbidden private key "${forbidden}"`,
      );
    }
  }
  if (EMAIL_PATTERN.test(rawText)) {
    throw new Error("REFUSED: snapshot contains an email address");
  }

  const isNonNullObject = (value) =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  if (!Array.isArray(snapshot.products) || snapshot.products.length === 0) {
    throw new Error("Snapshot must contain a non-empty products array");
  }
  if (
    !Array.isArray(snapshot.optionGroups) ||
    snapshot.optionGroups.length === 0
  ) {
    throw new Error("Snapshot must contain a non-empty optionGroups array");
  }
  if (!isNonNullObject(snapshot.promotions)) {
    throw new Error("Snapshot must contain non-null promotions object");
  }
  if (!isNonNullObject(snapshot.packagingPricing)) {
    throw new Error("Snapshot must contain non-null packagingPricing object");
  }

  const app = getApps().length
    ? getApps()[0]
    : initializeApp({ credential: applicationDefault(), projectId });
  const db = getFirestore(app);

  // Step A: wipe stale UAT data while preserving users/*, settings/customerOrdering,
  // publicSettings/customerOrdering, and customerOrderingAuditEvents/*.
  const deletedProducts = await deleteCollectionInChunks(db, db.collection("products"));
  let deletedGroups = 0;
  let deletedChoices = 0;
  for (const groupRef of await db.collection("optionGroups").listDocuments()) {
    deletedChoices += await deleteCollectionInChunks(db, groupRef.collection("choices"));
    if ((await groupRef.get()).exists) {
      await groupRef.delete();
      deletedGroups += 1;
    }
  }
  const deletedImages = await deleteCollectionInChunks(db, db.collection("product_images"));
  const deletedOrders = await deleteCollectionInChunks(db, db.collection("orders"));
  let deletedCustomerOrderRequests = 0;
  let deletedRequestItems = 0;
  let deletedRequestItemGroups = 0;
  for (const reqRef of await db.collection("customerOrderRequests").listDocuments()) {
    deletedRequestItems += await deleteCollectionInChunks(db, reqRef.collection("items"));
    deletedRequestItemGroups += await deleteCollectionInChunks(
      db,
      reqRef.collection("itemGroups"),
    );
    if ((await reqRef.get()).exists) {
      await reqRef.delete();
      deletedCustomerOrderRequests += 1;
    }
  }
  const deletedCounters = await deleteCollectionInChunks(db, db.collection("counters"));

  let deletedSettings = 0;
  const settingsSnapshot = await db.collection("settings").get();
  const settingsToDelete = settingsSnapshot.docs
    .filter((doc) => doc.id !== "customerOrdering")
    .map((doc) => doc.ref);
  for (let index = 0; index < settingsToDelete.length; index += 400) {
    const chunk = settingsToDelete.slice(index, index + 400);
    const batch = db.batch();
    for (const ref of chunk) {
      batch.delete(ref);
    }
    await batch.commit();
    deletedSettings += chunk.length;
  }

  console.log(
    JSON.stringify({
      step: "wiped-stale-uat",
      projectId,
      deletedProducts,
      deletedGroups,
      deletedChoices,
      deletedImages,
      deletedOrders,
      deletedCustomerOrderRequests,
      deletedRequestItems,
      deletedRequestItemGroups,
      deletedCounters,
      deletedSettings,
    }),
  );

  // Step B: import 1:1 Production catalogue & settings into isolated UAT.
  const products = snapshot.products;
  const optionGroups = snapshot.optionGroups;

  for (let index = 0; index < products.length; index += 400) {
    const chunk = products.slice(index, index + 400);
    const batch = db.batch();
    for (const product of chunk) {
      if (!product?.id) {
        throw new Error("Product missing id in snapshot");
      }
      batch.set(
        db.collection("products").doc(product.id),
        stripUndefined({ ...product, id: product.id }),
      );
    }
    await batch.commit();
  }

  let writtenChoices = 0;
  let pendingBatch = db.batch();
  let pendingWrites = 0;
  const queueSet = async (ref, data) => {
    pendingBatch.set(ref, data);
    pendingWrites += 1;
    if (pendingWrites >= 400) {
      await pendingBatch.commit();
      pendingBatch = db.batch();
      pendingWrites = 0;
    }
  };

  for (const group of optionGroups) {
    if (!group?.id) {
      throw new Error("Option group missing id in snapshot");
    }
    const { choices = [], ...metadata } = group;
    const groupRef = db.collection("optionGroups").doc(group.id);
    await queueSet(groupRef, stripUndefined({ ...metadata, id: group.id }));
    for (const choice of choices) {
      const { id: choiceId, ...choiceData } = choice;
      if (!choiceId) {
        throw new Error(`Choice missing id in group ${group.id}`);
      }
      await queueSet(
        groupRef.collection("choices").doc(choiceId),
        stripUndefined({
          ...choiceData,
          everUsed: Boolean(choiceData.everUsed),
        }),
      );
      writtenChoices += 1;
    }
  }
  if (pendingWrites > 0) {
    await pendingBatch.commit();
    pendingWrites = 0;
  }

  await db.doc("settings/promotions").set(stripUndefined(snapshot.promotions));
  await db
    .doc("settings/packagingPricing")
    .set(stripUndefined(snapshot.packagingPricing));
  await db.doc("settings/toppingAvailability").set({ availability: {} });

  console.log(
    JSON.stringify({
      step: "imported-prod-baseline-to-uat",
      projectId,
      writtenProducts: products.length,
      writtenGroups: optionGroups.length,
      writtenChoices,
      writtenSettings: [
        "promotions",
        "packagingPricing",
        "toppingAvailability",
      ],
    }),
  );

  // Step C: read-back verification, fail closed on any mismatch.
  const expectedTotalChoices = snapshot.optionGroups.reduce(
    (total, group) =>
      total + (Array.isArray(group.choices) ? group.choices.length : 0),
    0,
  );

  const verifiedProducts = await db.collection("products").get();
  const verifiedOptionGroups = await db.collection("optionGroups").get();
  let verifiedChoices = 0;
  for (const groupDoc of verifiedOptionGroups.docs) {
    const choicesSnapshot = await groupDoc.ref.collection("choices").get();
    verifiedChoices += choicesSnapshot.size;
  }
  const [
    orders,
    customerOrderRequests,
    promotions,
    packagingPricing,
    toppingAvailability,
    customerOrderingPrivate,
    customerOrderingPublic,
    users,
  ] = await Promise.all([
    db.collection("orders").get(),
    db.collection("customerOrderRequests").get(),
    db.doc("settings/promotions").get(),
    db.doc("settings/packagingPricing").get(),
    db.doc("settings/toppingAvailability").get(),
    db.doc("settings/customerOrdering").get(),
    db.doc("publicSettings/customerOrdering").get(),
    db.collection("users").get(),
  ]);

  assert(
    verifiedProducts.size === snapshot.products.length,
    `Verification failed: expected ${snapshot.products.length} products, got ${verifiedProducts.size}`,
  );
  assert(
    verifiedOptionGroups.size === snapshot.optionGroups.length,
    `Verification failed: expected ${snapshot.optionGroups.length} optionGroups, got ${verifiedOptionGroups.size}`,
  );
  assert(
    verifiedChoices === expectedTotalChoices,
    `Verification failed: expected ${expectedTotalChoices} choices, got ${verifiedChoices}`,
  );
  assert(
    orders.size === 0,
    `Verification failed: expected 0 orders, got ${orders.size}`,
  );
  assert(
    customerOrderRequests.size === 0,
    `Verification failed: expected 0 customerOrderRequests, got ${customerOrderRequests.size}`,
  );
  assert(promotions.exists, "Verification failed: settings/promotions missing");
  const promotionsData = promotions.data() ?? {};
  assert(
    promotionsData.storePromotion?.enabled ===
      snapshot.promotions.storePromotion?.enabled,
    "Verification failed: settings/promotions storePromotion.enabled mismatch",
  );
  assert(
    packagingPricing.exists,
    "Verification failed: settings/packagingPricing missing",
  );
  const packagingPricingData = packagingPricing.data() ?? {};
  assert(
    packagingPricingData.walkInQr === snapshot.packagingPricing.walkInQr,
    "Verification failed: settings/packagingPricing walkInQr mismatch",
  );
  assert(
    packagingPricingData.lineman === snapshot.packagingPricing.lineman,
    "Verification failed: settings/packagingPricing lineman mismatch",
  );
  assert(
    packagingPricingData.grab === snapshot.packagingPricing.grab,
    "Verification failed: settings/packagingPricing grab mismatch",
  );
  assert(
    users.size > 0,
    "Verification failed: users collection must preserve existing authorizations",
  );

  const toppingAvailabilityExists = toppingAvailability.exists;
  const customerOrderingPrivateEnabled =
    customerOrderingPrivate.exists &&
    customerOrderingPrivate.data()?.enabled === true;
  const customerOrderingPublicEnabled =
    customerOrderingPublic.exists &&
    customerOrderingPublic.data()?.enabled === true;

  console.log(
    JSON.stringify({
      step: "verified-uat-baseline",
      projectId,
      counts: {
        products: verifiedProducts.size,
        optionGroups: verifiedOptionGroups.size,
        choices: verifiedChoices,
        orders: orders.size,
        customerOrderRequests: customerOrderRequests.size,
        preservedUsers: users.size,
      },
      settings: {
        promotionsExists: promotions.exists,
        packagingPricing: {
          walkInQr: packagingPricingData.walkInQr,
          lineman: packagingPricingData.lineman,
          grab: packagingPricingData.grab,
        },
        toppingAvailabilityExists,
        customerOrderingPrivateEnabled,
        customerOrderingPublicEnabled,
      },
    }),
  );
}

main().catch((error) => {
  console.error("syncUatBaselineFromSnapshot failed:", error);
  process.exitCode = 1;
});
