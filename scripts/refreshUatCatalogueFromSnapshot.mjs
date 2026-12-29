import fs from "node:fs/promises";
import path from "node:path";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import {
  planPosterCatalogueSync,
  SEEDED_PLATFORM_PRICES,
} from "./syncPosterCatalogue.mjs";

const ALLOWED_UAT_PROJECT = "greek-yogert-customer-uat-2026";
const FORBIDDEN_PROD_PROJECT = "greek-yogert";

function getArg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = stripUndefined(v);
    }
    return out;
  }
  return value;
}

async function deleteCollectionDocs(db, collectionRef) {
  const snap = await collectionRef.get();
  if (snap.empty) return 0;
  let deleted = 0;
  const batch = db.batch();
  for (const doc of snap.docs) {
    batch.delete(doc.ref);
    deleted += 1;
  }
  await batch.commit();
  return deleted;
}

async function main() {
  const projectId = getArg("project");
  const snapshotPath = getArg("snapshot");

  if (!projectId || projectId !== ALLOWED_UAT_PROJECT || projectId === FORBIDDEN_PROD_PROJECT) {
    throw new Error(
      `REFUSED: refreshUatCatalogueFromSnapshot only targets ${ALLOWED_UAT_PROJECT} (got "${projectId ?? ""}")`,
    );
  }
  if (!snapshotPath) {
    throw new Error("Missing --snapshot <path>");
  }

  // Verify credential JSON project_id matches UAT strictly (never Production).
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const credRaw = await fs.readFile(
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
      "utf8",
    );
    const cred = JSON.parse(credRaw);
    if (cred.project_id !== ALLOWED_UAT_PROJECT || cred.project_id === FORBIDDEN_PROD_PROJECT) {
      throw new Error(
        `REFUSED: credential project_id "${cred.project_id}" is not ${ALLOWED_UAT_PROJECT}`,
      );
    }
  }

  const rawText = await fs.readFile(path.resolve(snapshotPath), "utf8");
  const snapshot = JSON.parse(rawText);
  for (const forbidden of ["orders", "users", "customerOrderRequests"]) {
    if (forbidden in snapshot) {
      throw new Error(
        `REFUSED: snapshot contains forbidden private key "${forbidden}"`,
      );
    }
  }

  const products = Array.isArray(snapshot.products) ? snapshot.products : [];
  const optionGroups = Array.isArray(snapshot.optionGroups)
    ? snapshot.optionGroups
    : [];
  if (!products.length || !optionGroups.length) {
    throw new Error("Snapshot must contain non-empty products and optionGroups arrays");
  }

  const app = getApps().length
    ? getApps()[0]
    : initializeApp({ credential: applicationDefault(), projectId });
  const db = getFirestore(app);

  // Step A: Wipe stale UAT catalogue collections (products, optionGroups + choices, product_images).
  const deletedProducts = await deleteCollectionDocs(db, db.collection("products"));
  const existingGroupsSnap = await db.collection("optionGroups").get();
  let deletedChoices = 0;
  let deletedGroups = 0;
  for (const groupDoc of existingGroupsSnap.docs) {
    deletedChoices += await deleteCollectionDocs(
      db,
      groupDoc.ref.collection("choices"),
    );
    await groupDoc.ref.delete();
    deletedGroups += 1;
  }
  const deletedImages = await deleteCollectionDocs(
    db,
    db.collection("product_images"),
  );

  console.log(
    JSON.stringify({
      step: "wiped-stale-uat",
      projectId,
      deletedProducts,
      deletedGroups,
      deletedChoices,
      deletedImages,
    }),
  );

  // Step B: Clone exact Production catalogue snapshot into UAT (no orders, no users).
  const productBatch = db.batch();
  for (const product of products) {
    const clean = stripUndefined({ ...product, id: product.id });
    productBatch.set(db.collection("products").doc(product.id), clean);
  }
  await productBatch.commit();

  let writtenChoices = 0;
  for (const group of optionGroups) {
    const { choices = [], ...metadata } = group;
    const groupRef = db.collection("optionGroups").doc(group.id);
    await groupRef.set(stripUndefined({ ...metadata, id: group.id }));
    const choiceBatch = db.batch();
    for (const choice of choices) {
      const { id: choiceId, ...choiceData } = choice;
      if (!choiceId) {
        throw new Error(`Choice missing id in group ${group.id}`);
      }
      choiceBatch.set(
        groupRef.collection("choices").doc(choiceId),
        stripUndefined({
          ...choiceData,
          everUsed: Boolean(choiceData.everUsed),
        }),
      );
      writtenChoices += 1;
    }
    await choiceBatch.commit();
  }

  console.log(
    JSON.stringify({
      step: "cloned-prod-catalogue-to-uat",
      projectId,
      writtenProducts: products.length,
      writtenGroups: optionGroups.length,
      writtenChoices,
    }),
  );

  // Step C: Dry-run poster sync against freshly cloned UAT data.
  const uatProductsSnap = await db.collection("products").get();
  const uatToppingsSnap = await db
    .collection("optionGroups")
    .doc("toppings")
    .collection("choices")
    .get();
  const uatProducts = uatProductsSnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  }));
  const uatToppings = uatToppingsSnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  }));

  const preSyncPlan = planPosterCatalogueSync(uatProducts, uatToppings);
  console.log(
    JSON.stringify({
      step: "poster-sync-dry-run",
      projectId,
      writesPlanned: preSyncPlan.writesPlanned,
      updates: preSyncPlan.updates.map((u) => ({
        documentId: u.documentId,
        oldName: u.before.name,
        newName: u.after.name,
        oldWalkIn: u.before.price,
        newWalkIn: u.after.price,
        linemanBefore: u.before.channelPrices.Lineman ?? u.before.price,
        linemanAfter: u.after.channelPrices.Lineman,
        grabBefore: u.before.channelPrices.Grab ?? u.before.channelPrices.Lineman ?? u.before.price,
        grabAfter: u.after.channelPrices.Grab,
      })),
      creates: preSyncPlan.creates.map((c) => ({
        documentId: c.documentId,
        name: c.document.name,
        walkInPrice: c.document.price,
        lineman: c.document.channelPrices.Lineman,
        grab: c.document.channelPrices.Grab,
      })),
      unmatchedCount: preSyncPlan.unmatchedExisting.length,
    }),
  );

  // Apply poster sync to UAT products only (preserving Lineman & Grab strictly).
  if (preSyncPlan.updates.length > 0 || preSyncPlan.creates.length > 0) {
    const syncBatch = db.batch();
    for (const update of preSyncPlan.updates) {
      syncBatch.update(
        db.collection("products").doc(update.documentId),
        stripUndefined({
          name: update.patch.name,
          price: update.patch.price,
          channelPrices: update.patch.channelPrices,
        }),
      );
    }
    for (const create of preSyncPlan.creates) {
      syncBatch.set(
        db.collection("products").doc(create.documentId),
        stripUndefined(create.document),
      );
    }
    await syncBatch.commit();
  }

  // Step D: Post-apply idempotency & platform-price preservation verification.
  const verifySnap = await db.collection("products").get();
  const verifyProducts = verifySnap.docs.map((d) => ({
    ...d.data(),
    id: d.id,
  }));
  const expectedTotalProducts = products.length + preSyncPlan.creates.length;
  if (verifyProducts.length !== expectedTotalProducts) {
    throw new Error(
      `Product count mismatch after UAT poster sync: expected ${expectedTotalProducts}, got ${verifyProducts.length}`,
    );
  }
  const postSyncPlan = planPosterCatalogueSync(verifyProducts, uatToppings);
  if (postSyncPlan.writesPlanned !== 0) {
    throw new Error(
      `Idempotency check FAILED after UAT poster sync: ${postSyncPlan.writesPlanned} writes still planned`,
    );
  }

  // Verify every single original Lineman and Grab price matches pre-sync snapshot.
  const originalById = new Map(products.map((p) => [p.id, p]));
  for (const actual of verifyProducts) {
    const orig = originalById.get(actual.id);
    if (!orig) continue;
    const seeded = SEEDED_PLATFORM_PRICES[orig.id];
    const hasExplicitChannelPrices =
      orig.channelPrices &&
      typeof orig.channelPrices === "object" &&
      (orig.channelPrices.Lineman !== undefined ||
        orig.channelPrices.Grab !== undefined);
    const hasActualChannelPrices =
      actual.channelPrices &&
      typeof actual.channelPrices === "object" &&
      (actual.channelPrices.Lineman !== undefined ||
        actual.channelPrices.Grab !== undefined);
    if (!hasExplicitChannelPrices && !hasActualChannelPrices && seeded) continue;
    const expectedLineman =
      orig.channelPrices?.Lineman ?? seeded?.Lineman ?? orig.price;
    const expectedGrab =
      orig.channelPrices?.Grab ??
      seeded?.Grab ??
      orig.channelPrices?.Lineman ??
      expectedLineman;
    if (actual.channelPrices?.Lineman !== expectedLineman) {
      throw new Error(
        `Lineman price mismatch on ${actual.id}: expected ${expectedLineman}, got ${actual.channelPrices?.Lineman}`,
      );
    }
    if (actual.channelPrices?.Grab !== expectedGrab) {
      throw new Error(
        `Grab price mismatch on ${actual.id}: expected ${expectedGrab}, got ${actual.channelPrices?.Grab}`,
      );
    }
  }

  console.log(
    JSON.stringify({
      step: "poster-sync-applied-and-verified",
      projectId,
      updatesApplied: preSyncPlan.updates.length,
      createsApplied: preSyncPlan.creates.length,
      writesPerformed: preSyncPlan.updates.length + preSyncPlan.creates.length,
      totalProductsAfterSync: verifyProducts.length,
      postSyncWritesPlanned: postSyncPlan.writesPlanned,
      platformPricesPreserved: true,
    }),
  );
}

main().catch((error) => {
  console.error("refreshUatCatalogueFromSnapshot failed:", error);
  process.exitCode = 1;
});
