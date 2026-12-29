import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRODUCTION_PROJECT = "greek-yogert";
const APPLY_CONFIRM = "APPLY_POSTER_CATALOGUE_SYNC";
const PROD_APPLY_CONFIRM = "APPLY_POSTER_CATALOGUE_SYNC_PRODUCTION";

const DEFAULT_GRANOLA_OPTIONS = ["กล้วย", "เบอร์รี่รวม", "ช็อกโกแลต", "น้ำผึ้ง"];
const DEFAULT_TOPPING_IDS = [
  "banana",
  "orange",
  "dragon-fruit",
  "apple",
  "grape",
  "granola-banana",
  "granola-berry",
  "granola-chocolate",
  "granola-honey",
  "biscoff",
  "oreo",
  "strawberry",
  "blueberry",
  "kiwi",
];
const DEFAULT_PREMIUM_TOPPING_IDS = ["strawberry", "blueberry", "kiwi"];
const DEFAULT_PLATFORM_EXTRA_TOPPING_IDS = [
  "granola-banana",
  "granola-berry",
  "granola-chocolate",
  "granola-honey",
  "biscoff",
];

/**
 * Mirrors default platform prices hydrated in `src/data.ts` (`defaultProducts`).
 * If a live Firestore document omits `channelPrices`, the app resolves `Lineman`/`Grab`
 * from these seeded defaults rather than falling back to the base walk-in price.
 */
export const SEEDED_PLATFORM_PRICES = {
  "apple-ohlala": { Lineman: 89, Grab: 89 },
  "healthy-banana": { Lineman: 99, Grab: 99 },
  "plain-greek": { Lineman: 79, Grab: 79 },
  "size-s": { Lineman: 109, Grab: 109 },
  "size-m": { Lineman: 119, Grab: 119 },
  "plain-granola": { Lineman: 10, Grab: 10 },
};

/**
 * Canonical menu items and Walk-in (หน้าร้าน) / Customer QR prices from the 4 shop posters.
 * IMPORTANT: Existing LINE MAN (`Lineman`) and Grab (`Grab`) prices MUST always be preserved.
 */
export const POSTER_PRODUCTS = [
  {
    canonicalId: "strawberry-yogurt",
    canonicalName: "Strawberry Yogurt",
    walkInPrice: 35,
    aliases: ["strawberry-yogurt", "strawberry yogurt", "srawberry yogurt", "srawberry-yogurt"],
  },
  {
    canonicalId: "oreo-greek",
    canonicalName: "Oreo Greek",
    walkInPrice: 69,
    aliases: ["oreo-greek", "oreo greek"],
    createIfMissing: true,
    defaultPlatformPrice: 89,
    defaultEmoji: "🍪",
    defaultDescription: ["กรีกโยเกิร์ต", "โอริโอ้", "แถมฟรี! น้ำผึ้ง"],
  },
  {
    canonicalId: "biscoff-greek",
    canonicalName: "Biscoff Greek",
    walkInPrice: 69,
    aliases: ["biscoff-greek", "biscoff greek"],
    createIfMissing: true,
    defaultPlatformPrice: 89,
    defaultEmoji: "🍪",
    defaultDescription: ["กรีกโยเกิร์ต", "บิสคอฟ", "แถมฟรี! น้ำผึ้ง"],
  },
  {
    canonicalId: "strawberry-biscoff",
    canonicalName: "Strawberry Biscoff",
    walkInPrice: 79,
    aliases: ["strawberry-biscoff", "strawberry biscoff"],
  },
  {
    canonicalId: "apple-ohlala",
    canonicalName: "Apple Ohlala",
    walkInPrice: 69,
    aliases: ["apple-ohlala", "apple ohlala"],
  },
  {
    canonicalId: "healthy-banana",
    canonicalName: "Healthy Banana",
    walkInPrice: 79,
    aliases: ["healthy-banana", "healthy banana"],
  },
  {
    canonicalId: "berry-shine",
    canonicalName: "Berry Shine",
    walkInPrice: 99,
    aliases: ["berry-shine", "berry shine"],
  },
  {
    canonicalId: "banana-cream-pie",
    canonicalName: "Banana cream pie",
    walkInPrice: 79,
    aliases: ["banana-cream-pie", "banana cream pie"],
  },
  {
    canonicalId: "strawberry-cream-pie",
    canonicalName: "Strawberry cream pie",
    walkInPrice: 89,
    aliases: ["strawberry-cream-pie", "strawberry cream pie"],
    createIfMissing: true,
    defaultPlatformPrice: 109,
    defaultEmoji: "🍓🥧",
    defaultDescription: [
      "กรีกโยเกิร์ต รสวนิลา",
      "สตรอว์เบอร์รี่",
      "บิสคอฟบด",
      "แถมฟรี! คอร์นเฟลก",
    ],
  },
  {
    canonicalId: "very-berry",
    canonicalName: "Very Berry (3 ใบเถา)",
    walkInPrice: 104,
    aliases: ["very-berry", "very berry (3 ใบเถา)", "very berry", "3 ใบเถา"],
  },
  {
    canonicalId: "plain-greek-1-scoop",
    canonicalName: "Greek 1 Scoop",
    walkInPrice: 59,
    vanillaNote: "Original 59 / Vanilla 65 (+6)",
    aliases: [
      "plain-greek-1-scoop",
      "plain-greek",
      "plain greek",
      "greek 1 scoop",
    ],
  },
  {
    canonicalId: "plain-greek-2-scoops",
    canonicalName: "Greek 2 Scoops",
    walkInPrice: 89,
    vanillaNote: "Original 89 / Vanilla 95 (+6)",
    aliases: [
      "plain-greek-2-scoops",
      "greek 2 scoops",
      "greek 2 scoop",
    ],
  },
  {
    canonicalId: "plain-greek-250g-original",
    canonicalName: "Greek 250g. - Original",
    walkInPrice: 159,
    aliases: [
      "plain-greek-250g-original",
      "กรีกเปล่า 200g.-original",
      "กรีกเปล่า 200g. - original",
      "greek 250g. - original",
      "greek 250g.-original",
    ],
  },
  {
    canonicalId: "plain-greek-250g-vanilla",
    canonicalName: "Greek 250g. - Vanilla",
    walkInPrice: 169,
    aliases: [
      "plain-greek-250g-vanilla",
      "กรีกเปล่า 200g. - vanila",
      "กรีกเปล่า 200g.-vanila",
      "กรีกเปล่า 200g. - vanilla",
      "กรีกเปล่า 200g.-vanilla",
      "greek 250g. - vanilla",
      "greek 250g.-vanilla",
    ],
  },
  {
    canonicalId: "plain-greek-250g",
    canonicalName: "Greek 250g.",
    walkInPrice: 159,
    vanillaNote: "Original 159 / Vanilla 169",
    aliases: [
      "plain-greek-250g",
      "กรีกเปล่า 200g.",
      "กรีกเปล่า 200g",
      "กรีกเปล่า 250g.",
      "กรีกเปล่า 250g",
      "greek 250g.",
      "greek 250g",
    ],
  },
];

/** D.I.Y. poster toppings reference (read-only verification/diff reporting only). */
export const POSTER_DIY_TOPPINGS = [
  { name: "กล้วย", surcharge: 10, classification: "normal" },
  { name: "ส้ม", surcharge: 10, classification: "normal" },
  { name: "แก้วมังกร", surcharge: 10, classification: "normal" },
  { name: "แอปเปิ้ล", surcharge: 10, classification: "normal" },
  { name: "องุ่น", surcharge: 10, classification: "normal" },
  { name: "กราโนล่ารสน้ำผึ้ง", surcharge: 10, classification: "normal" },
  { name: "กราโนล่ารสเบอร์รี่รวม", surcharge: 10, classification: "normal" },
  { name: "กราโนล่ารสช็อกโกแลต", surcharge: 10, classification: "normal" },
  { name: "บิสคอฟบด", surcharge: 10, classification: "normal" },
  { name: "โอริโอ้บด", surcharge: 10, classification: "normal" },
  { name: "บิสคอฟ (1 ชิ้น)", surcharge: 10, classification: "normal" },
  { name: "บลูเบอร์รี่", surcharge: 15, classification: "premium" },
  { name: "สตรอว์เบอร์รี่", surcharge: 15, classification: "premium" },
  { name: "กีวี่", surcharge: 15, classification: "premium" },
];

export function normalizeLookupKey(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function matchPosterProduct(product) {
  if (!product || typeof product !== "object") return null;
  const idKey = normalizeLookupKey(product.id);
  const nameKey = normalizeLookupKey(product.name);
  for (const entry of POSTER_PRODUCTS) {
    const aliasSet = new Set(entry.aliases.map(normalizeLookupKey));
    aliasSet.add(normalizeLookupKey(entry.canonicalId));
    aliasSet.add(normalizeLookupKey(entry.canonicalName));
    if (aliasSet.has(idKey) || aliasSet.has(nameKey)) {
      return entry;
    }
  }
  return null;
}

/**
 * Builds a minimal, idempotent patch that updates ONLY:
 * - `name` -> poster canonical name
 * - `price` -> poster Walk-in / Customer QR price
 * - `channelPrices["หน้าร้าน"]` -> poster Walk-in / Customer QR price
 *
 * Existing `channelPrices.Lineman` and `channelPrices.Grab` (and `Openchat` when present)
 * are strictly preserved untouched.
 */
export function buildProductSyncPatch(existingProduct, posterEntry) {
  const hasExplicitChannelPrices = Boolean(
    existingProduct.channelPrices &&
      typeof existingProduct.channelPrices === "object" &&
      Object.keys(existingProduct.channelPrices).length > 0,
  );
  const existingChannelPrices = hasExplicitChannelPrices
    ? { ...existingProduct.channelPrices }
    : {};
  const seededPlatform = SEEDED_PLATFORM_PRICES[existingProduct.id];

  const preservedLineman =
    existingChannelPrices.Lineman ??
    seededPlatform?.Lineman ??
    existingProduct.price;
  const preservedGrab =
    existingChannelPrices.Grab ??
    seededPlatform?.Grab ??
    existingChannelPrices.Lineman ??
    preservedLineman;

  const nameChanged = existingProduct.name !== posterEntry.canonicalName;
  const basePriceChanged = existingProduct.price !== posterEntry.walkInPrice;
  const walkInChanged =
    hasExplicitChannelPrices &&
    existingChannelPrices["หน้าร้าน"] !== posterEntry.walkInPrice;

  const changed = nameChanged || basePriceChanged || walkInChanged;

  const shouldWriteChannelPrices =
    hasExplicitChannelPrices || basePriceChanged;
  const nextChannelPrices = shouldWriteChannelPrices
    ? {
        ...existingChannelPrices,
        หน้าร้าน: posterEntry.walkInPrice,
        Lineman: preservedLineman,
        Grab: preservedGrab,
      }
    : existingChannelPrices;

  const before = {
    name: existingProduct.name,
    price: existingProduct.price,
    channelPrices: existingChannelPrices,
  };
  const after = {
    name: posterEntry.canonicalName,
    price: posterEntry.walkInPrice,
    channelPrices: nextChannelPrices,
  };
  const patch = shouldWriteChannelPrices
    ? {
        name: posterEntry.canonicalName,
        price: posterEntry.walkInPrice,
        channelPrices: nextChannelPrices,
      }
    : {
        name: posterEntry.canonicalName,
        price: posterEntry.walkInPrice,
      };

  return {
    changed,
    documentId: existingProduct.id,
    canonicalId: posterEntry.canonicalId,
    canonicalName: posterEntry.canonicalName,
    before,
    after,
    patch,
    preservedPlatformPrices: {
      Lineman: preservedLineman,
      Grab: preservedGrab,
    },
    vanillaNote: posterEntry.vanillaNote ?? null,
  };
}

/** Read-only diff of existing D.I.Y. toppings against the poster specification. */
export function diffDiyToppings(existingChoices = []) {
  const normalizedExisting = new Map();
  for (const choice of existingChoices) {
    if (!choice || typeof choice !== "object") continue;
    normalizedExisting.set(normalizeLookupKey(choice.name), choice);
  }

  const matched = [];
  const mismatches = [];
  const missingFromFirestore = [];
  const seenKeys = new Set();

  for (const expected of POSTER_DIY_TOPPINGS) {
    const key = normalizeLookupKey(expected.name);
    const actual = normalizedExisting.get(key);
    if (!actual) {
      missingFromFirestore.push(expected);
      continue;
    }
    seenKeys.add(key);
    const actualSurcharge = actual.surcharge ?? 0;
    const actualClass = actual.classification ?? "normal";
    if (
      actualSurcharge === expected.surcharge &&
      actualClass === expected.classification
    ) {
      matched.push({ name: expected.name, surcharge: actualSurcharge, classification: actualClass });
    } else {
      mismatches.push({
        name: expected.name,
        expected: {
          surcharge: expected.surcharge,
          classification: expected.classification,
        },
        actual: {
          surcharge: actualSurcharge,
          classification: actualClass,
        },
      });
    }
  }

  const extraInFirestore = existingChoices
    .filter((choice) => choice && !seenKeys.has(normalizeLookupKey(choice.name)))
    .map((choice) => ({
      id: choice.id ?? null,
      name: choice.name,
      surcharge: choice.surcharge ?? 0,
      classification: choice.classification ?? "normal",
    }));

  return { matched, mismatches, missingFromFirestore, extraInFirestore };
}

/**
 * Builds a complete Firestore product document for a missing Recommended Menu item
 * matching the existing Production schema (`Strawberry Biscoff`, `Berry Shine`).
 */
export function buildMissingProductDocument(posterEntry) {
  return {
    id: posterEntry.canonicalId,
    name: posterEntry.canonicalName,
    price: posterEntry.walkInPrice,
    active: true,
    emoji: posterEntry.defaultEmoji,
    description: [...posterEntry.defaultDescription],
    optionMode: "none",
    includedToppings: 0,
    maxSelectedOptions: 0,
    supportsSeparatedToppingPackaging: true,
    granolaOptions: [...DEFAULT_GRANOLA_OPTIONS],
    availableToppingIds: [...DEFAULT_TOPPING_IDS],
    premiumToppingIds: [...DEFAULT_PREMIUM_TOPPING_IDS],
    premiumIncludedSurcharge: 5,
    extraNormalPrice: 10,
    extraPremiumPrice: 15,
    channelPrices: {
      หน้าร้าน: posterEntry.walkInPrice,
      Openchat: posterEntry.walkInPrice,
      Lineman: posterEntry.defaultPlatformPrice,
      Grab: posterEntry.defaultPlatformPrice,
    },
    channelRules: {
      storefront: {
        allowDuplicateToppings: true,
        premiumIncludedSurcharge: 5,
        allowedExtraToppingIds: [...DEFAULT_TOPPING_IDS],
        extraNormalPrice: 10,
        extraPremiumPrice: 15,
      },
      platform: {
        allowDuplicateToppings: false,
        premiumIncludedSurcharge: 10,
        allowedExtraToppingIds: [...DEFAULT_PLATFORM_EXTRA_TOPPING_IDS],
        extraNormalPrice: 10,
        extraPremiumPrice: 10,
      },
    },
  };
}

export function planPosterCatalogueSync(
  existingProducts,
  existingToppingChoices = [],
) {
  const updates = [];
  const creates = [];
  const unchanged = [];
  const unmatchedExisting = [];
  const matchedCanonicalIds = new Set();

  for (const product of existingProducts) {
    const match = matchPosterProduct(product);
    if (!match) {
      unmatchedExisting.push({ id: product.id, name: product.name });
      continue;
    }
    matchedCanonicalIds.add(match.canonicalId);
    const plan = buildProductSyncPatch(product, match);
    if (plan.changed) updates.push(plan);
    else unchanged.push(plan);
  }

  const missingPosterItems = [];
  for (const entry of POSTER_PRODUCTS) {
    if (matchedCanonicalIds.has(entry.canonicalId)) continue;
    if (entry.createIfMissing === true) {
      creates.push({
        documentId: entry.canonicalId,
        canonicalId: entry.canonicalId,
        canonicalName: entry.canonicalName,
        walkInPrice: entry.walkInPrice,
        document: buildMissingProductDocument(entry),
      });
    } else {
      missingPosterItems.push({
        canonicalId: entry.canonicalId,
        canonicalName: entry.canonicalName,
        walkInPrice: entry.walkInPrice,
        vanillaNote: entry.vanillaNote ?? null,
      });
    }
  }

  const diyToppingsReport = diffDiyToppings(existingToppingChoices);

  const platformPricesPreserved = updates.every((u) => {
    if (u.patch.channelPrices === undefined) return true;
    const seeded = SEEDED_PLATFORM_PRICES[u.documentId];
    const expectedLineman = u.before.channelPrices?.Lineman ?? seeded?.Lineman;
    const expectedGrab = u.before.channelPrices?.Grab ?? seeded?.Grab;
    const linemanOk =
      expectedLineman === undefined ||
      u.after.channelPrices.Lineman === expectedLineman;
    const grabOk =
      expectedGrab === undefined ||
      u.after.channelPrices.Grab === expectedGrab;
    return linemanOk && grabOk;
  });

  return {
    updates,
    creates,
    unchanged,
    unmatchedExisting,
    missingPosterItems,
    diyToppingsReport,
    platformPricesPreserved,
    writesPlanned: updates.length + creates.length,
  };
}

function getArg(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

async function loadOfflineSample() {
  const fixturePath = getArg("fixture");
  if (fixturePath) {
    const raw = await fs.readFile(path.resolve(fixturePath), "utf8");
    const parsed = JSON.parse(raw);
    return {
      products: Array.isArray(parsed) ? parsed : (parsed.products ?? []),
      toppingChoices: Array.isArray(parsed?.toppingChoices)
        ? parsed.toppingChoices
        : [],
    };
  }
  // Default offline sample mirroring seeded defaults + legacy aliases for dry-run inspection.
  return {
    products: [
      {
        id: "apple-ohlala",
        name: "Apple Ohlala",
        price: 69,
        channelPrices: { หน้าร้าน: 69, Openchat: 69, Lineman: 89, Grab: 89 },
      },
      {
        id: "healthy-banana",
        name: "Healthy Banana",
        price: 79,
        channelPrices: { หน้าร้าน: 79, Openchat: 79, Lineman: 99, Grab: 99 },
      },
      {
        id: "plain-greek",
        name: "Plain Greek",
        price: 59,
        channelPrices: { หน้าร้าน: 59, Openchat: 59, Lineman: 79, Grab: 79 },
      },
      {
        id: "size-s",
        name: "Size S",
        price: 89,
        channelPrices: { หน้าร้าน: 89, Openchat: 89, Lineman: 109, Grab: 109 },
      },
      {
        id: "size-m",
        name: "Size M",
        price: 99,
        channelPrices: { หน้าร้าน: 99, Openchat: 99, Lineman: 119, Grab: 119 },
      },
      {
        id: "plain-granola",
        name: "กราโนล่าเปล่า",
        price: 10,
        channelPrices: { หน้าร้าน: 10, Openchat: 10, Lineman: 10, Grab: 10 },
      },
    ],
    toppingChoices: [],
  };
}

async function main() {
  const apply = hasFlag("apply");
  const offline = hasFlag("offline");
  const project = getArg("project");
  const confirm = getArg("confirm");
  const allowProduction = hasFlag("allow-production");

  if (offline) {
    if (apply) {
      throw new Error("--apply cannot be combined with --offline");
    }
    const { products, toppingChoices } = await loadOfflineSample();
    const report = planPosterCatalogueSync(products, toppingChoices);
    console.log(
      JSON.stringify(
        { mode: "offline-dry-run", writesPerformed: 0, ...report },
        null,
        2,
      ),
    );
    return;
  }

  if (!project) {
    throw new Error(
      "Specify --project <firebase-project-id> or run with --offline for a local dry-run.",
    );
  }

  if (apply) {
    if (confirm !== APPLY_CONFIRM && confirm !== PROD_APPLY_CONFIRM) {
      throw new Error(
        `--apply requires --confirm ${APPLY_CONFIRM} (or ${PROD_APPLY_CONFIRM} for Production)`,
      );
    }
    if (project === PRODUCTION_PROJECT) {
      if (!allowProduction || confirm !== PROD_APPLY_CONFIRM) {
        throw new Error(
          `Production apply on ${PRODUCTION_PROJECT} requires BOTH --allow-production AND --confirm ${PROD_APPLY_CONFIRM}`,
        );
      }
    }
  }

  const { initializeApp, applicationDefault, getApps } = await import(
    "firebase-admin/app"
  );
  const { getFirestore } = await import("firebase-admin/firestore");
  const app = getApps().length
    ? getApps()[0]
    : initializeApp({ credential: applicationDefault(), projectId: project });
  const db = getFirestore(app);

  const [productsSnap, toppingsSnap] = await Promise.all([
    db.collection("products").get(),
    db.collection("optionGroups").doc("toppings").collection("choices").get(),
  ]);

  const existingProducts = productsSnap.docs.map((doc) => ({
    ...doc.data(),
    id: doc.id,
  }));
  const existingToppingChoices = toppingsSnap.docs.map((doc) => ({
    ...doc.data(),
    id: doc.id,
  }));

  const report = planPosterCatalogueSync(
    existingProducts,
    existingToppingChoices,
  );

  if (!apply) {
    console.log(
      JSON.stringify(
        { mode: "dry-run", project, writesPerformed: 0, ...report },
        null,
        2,
      ),
    );
    return;
  }

  if (!report.platformPricesPreserved) {
    throw new Error(
      "Safety abort: existing Lineman/Grab channel prices would be modified.",
    );
  }

  const batch = db.batch();
  for (const update of report.updates) {
    const updatePayload = {
      name: update.patch.name,
      price: update.patch.price,
      ...(update.patch.channelPrices !== undefined
        ? { channelPrices: update.patch.channelPrices }
        : {}),
    };
    batch.update(
      db.collection("products").doc(update.documentId),
      updatePayload,
    );
  }
  for (const create of report.creates) {
    batch.set(db.collection("products").doc(create.documentId), create.document);
  }
  await batch.commit();

  console.log(
    JSON.stringify(
      {
        mode: "applied",
        project,
        updatesApplied: report.updates.length,
        createsApplied: report.creates.length,
        writesPerformed: report.updates.length + report.creates.length,
        reminder:
          "Run `pnpm projection:public` (dry-run then apply) to rebuild publicMenu Projection V3 cleanly.",
        ...report,
      },
      null,
      2,
    ),
  );
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((error) => {
    console.error("syncPosterCatalogue failed:", error);
    process.exitCode = 1;
  });
}
