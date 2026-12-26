import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildMissingProductDocument,
  buildProductSyncPatch,
  diffDiyToppings,
  matchPosterProduct,
  planPosterCatalogueSync,
  POSTER_DIY_TOPPINGS,
  POSTER_PRODUCTS,
} from "./syncPosterCatalogue.mjs";

describe("syncPosterCatalogue matching and Walk-in/QR pricing rules", () => {
  it("defines all poster product entries and 14 D.I.Y. toppings", () => {
    expect(POSTER_PRODUCTS).toHaveLength(15);
    expect(POSTER_DIY_TOPPINGS).toHaveLength(14);
    expect(
      POSTER_DIY_TOPPINGS.filter((t) => t.classification === "normal"),
    ).toHaveLength(11);
    expect(
      POSTER_DIY_TOPPINGS.filter((t) => t.classification === "premium"),
    ).toHaveLength(3);
  });

  it("matches canonical poster names and legacy aliases/typos", () => {
    expect(
      matchPosterProduct({ id: "abc", name: "Srawberry Yogurt" })?.canonicalName,
    ).toBe("Strawberry Yogurt");
    expect(
      matchPosterProduct({ id: "xyz", name: "3 ใบเถา" })?.canonicalName,
    ).toBe("Very Berry (3 ใบเถา)");
    expect(
      matchPosterProduct({ id: "g200", name: "กรีกเปล่า 200g." })?.canonicalName,
    ).toBe("Greek 250g.");
    expect(
      matchPosterProduct({ id: "plain-greek", name: "Plain Greek" })
        ?.canonicalName,
    ).toBe("Greek 1 Scoop");
    expect(
      matchPosterProduct({
        id: "prod-orig",
        name: "กรีกเปล่า 200g.-Original",
      })?.canonicalName,
    ).toBe("Greek 250g. - Original");
    expect(
      matchPosterProduct({
        id: "prod-van",
        name: "กรีกเปล่า 200g. - Vanila",
      })?.canonicalName,
    ).toBe("Greek 250g. - Vanilla");
  });

  it("never collides bundled Size S (89) or Size M (99) with Greek 1 Scoop / 2 Scoops", () => {
    expect(
      matchPosterProduct({
        id: "size-s",
        name: "Size S",
        price: 89,
        includedToppings: 3,
      }),
    ).toBeNull();
    expect(
      matchPosterProduct({
        id: "size-m",
        name: "Size M",
        price: 99,
        includedToppings: 4,
      }),
    ).toBeNull();
    expect(
      matchPosterProduct({
        id: "product-1798028270099",
        name: "Size S (1 scoop)",
        price: 59,
      }),
    ).toBeNull();
  });

  it("does not match unrelated products like plain-granola or combo sets", () => {
    expect(
      matchPosterProduct({ id: "plain-granola", name: "กราโนล่าเปล่า" }),
    ).toBeNull();
    expect(
      matchPosterProduct({
        id: "set-strawberry",
        name: "Set Strawberry Yogurt (3 ขวด)",
      }),
    ).toBeNull();
  });

  it("updates name and Walk-in price while strictly preserving existing LINE MAN and Grab prices", () => {
    const existing = {
      id: "legacy-berry",
      name: "3 ใบเถา",
      price: 99,
      channelPrices: {
        หน้าร้าน: 99,
        Openchat: 99,
        Lineman: 139,
        Grab: 145,
      },
    };
    const poster = matchPosterProduct(existing)!;
    const plan = buildProductSyncPatch(existing, poster);

    expect(plan.changed).toBe(true);
    expect(plan.patch.name).toBe("Very Berry (3 ใบเถา)");
    expect(plan.patch.price).toBe(104);
    expect(plan.patch.channelPrices["หน้าร้าน"]).toBe(104);
    // Platform & OpenChat prices MUST stay untouched.
    expect(plan.patch.channelPrices.Lineman).toBe(139);
    expect(plan.patch.channelPrices.Grab).toBe(145);
    expect(plan.patch.channelPrices.Openchat).toBe(99);
    expect(plan.preservedPlatformPrices).toEqual({ Lineman: 139, Grab: 145 });
  });

  it("preserves legacy base price as Lineman/Grab when channelPrices was missing", () => {
    const legacy = {
      id: "legacy-straw",
      name: "Srawberry Yogurt",
      price: 49,
    };
    const poster = matchPosterProduct(legacy)!;
    const plan = buildProductSyncPatch(legacy, poster);

    expect(plan.changed).toBe(true);
    expect(plan.patch.name).toBe("Strawberry Yogurt");
    expect(plan.patch.price).toBe(35);
    expect(plan.patch.channelPrices["หน้าร้าน"]).toBe(35);
    expect(plan.patch.channelPrices.Lineman).toBe(49);
    expect(plan.patch.channelPrices.Grab).toBe(49);
  });

  it("skips updating apple-ohlala when channelPrices is missing and name/price already match (preserves seeded Lineman/Grab 89)", () => {
    const appleWithoutChannelPrices = {
      id: "apple-ohlala",
      name: "Apple Ohlala",
      price: 69,
    };
    const poster = matchPosterProduct(appleWithoutChannelPrices)!;
    const patchPlan = buildProductSyncPatch(appleWithoutChannelPrices, poster);
    expect(patchPlan.changed).toBe(false);
    expect(patchPlan.patch.channelPrices).toBeUndefined();
    expect(patchPlan.preservedPlatformPrices).toEqual({
      Lineman: 89,
      Grab: 89,
    });

    const syncPlan = planPosterCatalogueSync([appleWithoutChannelPrices]);
    expect(syncPlan.updates).toHaveLength(0);
    expect(syncPlan.unchanged).toHaveLength(1);
    expect(syncPlan.platformPricesPreserved).toBe(true);
  });

  it("preserves seeded Lineman/Grab defaults when a seeded product without channelPrices changes base price", () => {
    const applePriceMismatch = {
      id: "apple-ohlala",
      name: "Apple Ohlala",
      price: 59,
    };
    const syncPlan = planPosterCatalogueSync([applePriceMismatch]);
    expect(syncPlan.updates).toHaveLength(1);
    expect(syncPlan.updates[0].patch.channelPrices).toEqual({
      หน้าร้าน: 69,
      Lineman: 89,
      Grab: 89,
    });
    expect(syncPlan.updates[0].preservedPlatformPrices).toEqual({
      Lineman: 89,
      Grab: 89,
    });
    expect(syncPlan.platformPricesPreserved).toBe(true);
  });

  it("is idempotent (second run plans zero writes)", () => {
    const first = {
      id: "legacy-g200",
      name: "กรีกเปล่า 200g.",
      price: 149,
      channelPrices: {
        หน้าร้าน: 149,
        Lineman: 189,
        Grab: 199,
      },
    };
    const run1 = planPosterCatalogueSync([first]);
    expect(run1.updates).toHaveLength(1);
    expect(run1.creates).toHaveLength(3);
    expect(run1.writesPlanned).toBe(4);
    const updated = { ...first, ...run1.updates[0].patch };
    const created = run1.creates.map((entry) => entry.document);
    const run2 = planPosterCatalogueSync([updated, ...created]);
    expect(run2.writesPlanned).toBe(0);
    expect(run2.updates).toHaveLength(0);
    expect(run2.creates).toHaveLength(0);
    expect(run2.unchanged).toHaveLength(4);
    expect(updated.channelPrices.Lineman).toBe(189);
    expect(updated.channelPrices.Grab).toBe(199);
  });

  it("plans creation of the 3 missing Recommended Menu items with Production schema", () => {
    const plan = planPosterCatalogueSync([]);
    expect(plan.creates.map((c) => c.documentId)).toEqual([
      "oreo-greek",
      "biscoff-greek",
      "strawberry-cream-pie",
    ]);
    expect(plan.writesPlanned).toBe(3);

    const oreo = plan.creates.find((c) => c.documentId === "oreo-greek")!.document;
    const biscoff = plan.creates.find((c) => c.documentId === "biscoff-greek")!.document;
    const strawPie = plan.creates.find((c) => c.documentId === "strawberry-cream-pie")!.document;

    for (const [doc, expectedName, expectedWalkIn, expectedPlatform] of [
      [oreo, "Oreo Greek", 69, 89],
      [biscoff, "Biscoff Greek", 69, 89],
      [strawPie, "Strawberry cream pie", 89, 109],
    ] as const) {
      expect(doc.name).toBe(expectedName);
      expect(doc.price).toBe(expectedWalkIn);
      expect(doc.active).toBe(true);
      expect(doc.optionMode).toBe("none");
      expect(doc.includedToppings).toBe(0);
      expect(doc.maxSelectedOptions).toBe(0);
      expect(doc.supportsSeparatedToppingPackaging).toBe(true);
      expect(doc.channelPrices).toEqual({
        หน้าร้าน: expectedWalkIn,
        Openchat: expectedWalkIn,
        Lineman: expectedPlatform,
        Grab: expectedPlatform,
      });
      expect(doc.channelRules.storefront.allowDuplicateToppings).toBe(true);
      expect(doc.channelRules.platform.allowDuplicateToppings).toBe(false);
    }

    expect(
      plan.missingPosterItems.some((m) => m.canonicalId === "plain-greek-2-scoops"),
    ).toBe(true);
    expect(
      plan.missingPosterItems.some((m) => m.canonicalId === "oreo-greek"),
    ).toBe(false);

    const directDoc = buildMissingProductDocument(
      POSTER_PRODUCTS.find((p) => p.canonicalId === "oreo-greek")!,
    );
    expect(directDoc).toEqual(oreo);
  });

  it("does not duplicate a Recommended Menu item when matched by name under a custom doc ID", () => {
    const customOreo = {
      id: "custom-123",
      name: "Oreo Greek",
      price: 69,
      channelPrices: { หน้าร้าน: 69, Lineman: 95, Grab: 95 },
    };
    const plan = planPosterCatalogueSync([customOreo]);
    expect(plan.creates.map((c) => c.documentId)).toEqual([
      "biscoff-greek",
      "strawberry-cream-pie",
    ]);
    expect(plan.updates).toHaveLength(0);
    expect(plan.unchanged).toHaveLength(1);
    expect(plan.unchanged[0].preservedPlatformPrices).toEqual({
      Lineman: 95,
      Grab: 95,
    });
  });

  it("plans 5 updates and 3 creates on Production snapshot while preserving Grab 159 and all platform prices", () => {
    const snapshotPath = path.resolve(
      process.cwd(),
      "scripts/fixtures/uat-prod-catalogue-snapshot.json",
    );
    const snapshot = JSON.parse(fs.readFileSync(snapshotPath, "utf8"));
    const toppings =
      snapshot.optionGroups.find((g: { id: string }) => g.id === "toppings")
        ?.choices ?? [];

    const run1 = planPosterCatalogueSync(snapshot.products, toppings);
    expect(run1.updates).toHaveLength(5);
    expect(run1.creates).toHaveLength(3);
    expect(run1.writesPlanned).toBe(8);
    expect(run1.platformPricesPreserved).toBe(true);

    const byId = new Map<string, any>(
      snapshot.products.map((p: any) => [p.id, structuredClone(p)]),
    );
    for (const update of run1.updates) {
      const existing = byId.get(update.documentId);
      byId.set(update.documentId, { ...existing, ...update.patch });
    }
    for (const create of run1.creates) {
      byId.set(create.documentId, structuredClone(create.document));
    }

    const syncedProducts = [...byId.values()];
    expect(syncedProducts).toHaveLength(21);

    const greekOrig = byId.get("product-1797421881561");
    expect(greekOrig.name).toBe("Greek 250g. - Original");
    expect(greekOrig.channelPrices.Lineman).toBe(189);
    expect(greekOrig.channelPrices.Grab).toBe(159);

    for (const orig of snapshot.products) {
      const after = byId.get(orig.id);
      const expectedLineman = orig.channelPrices?.Lineman ?? orig.price;
      const expectedGrab =
        orig.channelPrices?.Grab ?? orig.channelPrices?.Lineman ?? orig.price;
      expect(after.channelPrices.Lineman).toBe(expectedLineman);
      expect(after.channelPrices.Grab).toBe(expectedGrab);
    }

    const run2 = planPosterCatalogueSync(syncedProducts, toppings);
    expect(run2.writesPlanned).toBe(0);
    expect(run2.updates).toHaveLength(0);
    expect(run2.creates).toHaveLength(0);
  });

  it("reports D.I.Y. topping diffs read-only without mutating input", () => {
    const existingChoices = [
      { id: "banana", name: "กล้วย", surcharge: 10, classification: "normal" },
      {
        id: "blueberry",
        name: "บลูเบอร์รี่",
        surcharge: 10,
        classification: "premium",
      },
      { id: "extra", name: "ของแถมพิเศษ", surcharge: 0, classification: "normal" },
    ];
    const report = diffDiyToppings(existingChoices);
    expect(report.matched).toHaveLength(1);
    expect(report.mismatches).toEqual([
      {
        name: "บลูเบอร์รี่",
        expected: { surcharge: 15, classification: "premium" },
        actual: { surcharge: 10, classification: "premium" },
      },
    ]);
    expect(report.missingFromFirestore.length).toBe(12);
    expect(report.extraInFirestore).toHaveLength(1);
  });
});

describe("Sync Production Poster Catalogue workflow boundary", () => {
  const workflow = fs
    .readFileSync(
      ".github/workflows/sync-production-poster-catalogue.yml",
      "utf8",
    )
    .replace(/\r\n?/g, "\n");

  it("is manual workflow_dispatch only and bound to production environment", () => {
    expect(workflow).toContain("workflow_dispatch:");
    expect(workflow).not.toMatch(/^\s*push:/m);
    expect(workflow).not.toMatch(/^\s*pull_request:/m);
    expect(workflow).toContain("environment: production");
  });

  it("enforces exact greek-yogert project, confirmation flags, credential check, and cleanup", () => {
    expect(workflow).toContain('test "$FIREBASE_PROJECT_ID" = "greek-yogert"');
    expect(workflow).toContain(
      'test "$FIREBASE_PROJECT_ID" != "greek-yogert-customer-uat-2026"',
    );
    expect(workflow).toContain("APPLY_POSTER_CATALOGUE_SYNC_PRODUCTION");
    expect(workflow).toContain("--allow-production");
    expect(workflow).toContain("cred.project_id !== 'greek-yogert'");
    expect(workflow).toContain('trap \'rm -f "$GOOGLE_APPLICATION_CREDENTIALS"\' EXIT');
    expect(workflow).not.toMatch(/echo.*FIREBASE_SERVICE_ACCOUNT_JSON/);
    expect(workflow).not.toContain('cat "$GOOGLE_APPLICATION_CREDENTIALS"');
  });
});
