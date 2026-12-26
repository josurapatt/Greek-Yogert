import { describe, expect, it } from "vitest";
import {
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
    expect(run1.writesPlanned).toBe(1);
    const updated = { ...first, ...run1.updates[0].patch };
    const run2 = planPosterCatalogueSync([updated]);
    expect(run2.writesPlanned).toBe(0);
    expect(run2.unchanged).toHaveLength(1);
    expect(updated.channelPrices.Lineman).toBe(189);
    expect(updated.channelPrices.Grab).toBe(199);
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
