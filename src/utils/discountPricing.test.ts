import { describe, expect, it } from "vitest";
import { defaultProducts } from "../data";
import {
  applyPublicProductOverrides,
  computeDiscountedAmount,
  DEFAULT_PROMOTIONS_SETTINGS,
  findStoreFixedDiscountWarnings,
  formatOverrideChannelsSummary,
  getBangkokDateString,
  getChoicePromotionConfig,
  getChoicePromotionKey,
  getEffectiveBasePrice,
  hasAnyPublicPromotion,
  isScheduleActive,
  isValidDateString,
  publicPromotionsToSettings,
  resolveChoicePromotion,
  resolveProductPromotion,
  roundDiscountedPrice,
  toPromotionChannel,
  toPublicPromotionsProjection,
  validateChannelDiscount,
  validateChoicePromotion,
  validateProductPromotion,
  validateStorePromotion,
} from "./discountPricing";
import type { OptionChoice, Product, PromotionsSettings } from "../types";

const apple = defaultProducts.find((product) => product.id === "apple-ohlala")!;

function makeStorePromo(
  overrides: Partial<PromotionsSettings["storePromotion"]> = {},
): PromotionsSettings {
  return {
    storePromotion: {
      enabled: true,
      applyToToppings: false,
      schedule: { mode: "manual" },
      channels: {
        walkInQr: { enabled: true, type: "percent", value: 10 },
        lineman: { enabled: true, type: "percent", value: 10 },
        grab: { enabled: true, type: "percent", value: 10 },
      },
      ...overrides,
    },
    choicePromotions: {},
  };
}

describe("discountPricing rounding rules", () => {
  it("rounds LINE MAN UP and Grab / Walk-in/QR with standard mathematical rounding", () => {
    const cases: Array<[number, number, number, number]> = [
      // [rawPrice, linemanCeil, grabRound, walkInRound]
      [62.01, 63, 62, 62],
      [62.4, 63, 62, 62],
      [62.5, 63, 63, 63],
      [62.9, 63, 63, 63],
      [63.0, 63, 63, 63],
    ];
    for (const [raw, expectedLineman, expectedGrab, expectedWalkIn] of cases) {
      expect(roundDiscountedPrice(raw, "lineman")).toBe(expectedLineman);
      expect(roundDiscountedPrice(raw, "grab")).toBe(expectedGrab);
      expect(roundDiscountedPrice(raw, "walkInQr")).toBe(expectedWalkIn);
    }
  });

  it("handles IEEE-754 float noise cleanly (e.g. 70 * 0.7 = 48.99999999999999 -> 49)", () => {
    const resLineman = computeDiscountedAmount(
      70,
      { enabled: true, type: "percent", value: 30 },
      "lineman",
    );
    expect(resLineman.finalPrice).toBe(49);
    expect(resLineman.discountAmount).toBe(21);
    expect(resLineman.originalPrice - resLineman.discountAmount).toBe(
      resLineman.finalPrice,
    );
  });

  it("computes discountAmount AFTER rounding so original - discount === final holds exactly", () => {
    const promo = makeStorePromo();
    const walkIn = resolveProductPromotion(apple, "หน้าร้าน", promo);
    // 69 * 0.9 = 62.1 -> round -> 62, discount = 7
    expect(walkIn.originalPrice).toBe(69);
    expect(walkIn.finalPrice).toBe(62);
    expect(walkIn.discountAmount).toBe(7);
    expect(walkIn.originalPrice - walkIn.discountAmount).toBe(walkIn.finalPrice);

    const openchat = resolveProductPromotion(apple, "Openchat", promo);
    expect(openchat.finalPrice).toBe(62);
    expect(openchat.discountAmount).toBe(7);
    expect(openchat.appliedPromotion.channel).toBe("walkInQr");

    const lineman = resolveProductPromotion(apple, "Lineman", promo);
    // 89 * 0.9 = 80.1 -> ceil -> 81, discount = 8
    expect(lineman.originalPrice).toBe(89);
    expect(lineman.finalPrice).toBe(81);
    expect(lineman.discountAmount).toBe(8);
    expect(lineman.originalPrice - lineman.discountAmount).toBe(
      lineman.finalPrice,
    );

    const grab = resolveProductPromotion(apple, "Grab", promo);
    // 89 * 0.9 = 80.1 -> round -> 80, discount = 9
    expect(grab.originalPrice).toBe(89);
    expect(grab.finalPrice).toBe(80);
    expect(grab.discountAmount).toBe(9);
    expect(grab.originalPrice - grab.discountAmount).toBe(grab.finalPrice);
  });

  it("maps Openchat and customerQr into walkInQr", () => {
    expect(toPromotionChannel("หน้าร้าน")).toBe("walkInQr");
    expect(toPromotionChannel("Openchat")).toBe("walkInQr");
    expect(toPromotionChannel("customerQr")).toBe("walkInQr");
    expect(toPromotionChannel("Lineman")).toBe("lineman");
    expect(toPromotionChannel("Grab")).toBe("grab");
  });
});

describe("seeded channel price hydration (apple-ohlala guard)", () => {
  it("preserves seeded Lineman/Grab prices when Firestore channelPrices is absent", () => {
    const bareApple: Product = {
      ...apple,
      price: 69,
      channelPrices: undefined,
    };
    expect(getEffectiveBasePrice(bareApple, "หน้าร้าน")).toBe(69);
    expect(getEffectiveBasePrice(bareApple, "Openchat")).toBe(69);
    expect(getEffectiveBasePrice(bareApple, "Lineman")).toBe(89);
    expect(getEffectiveBasePrice(bareApple, "Grab")).toBe(89);

    const promo = makeStorePromo();
    const lineman = resolveProductPromotion(bareApple, "Lineman", promo);
    expect(lineman.originalPrice).toBe(89);
    expect(lineman.finalPrice).toBe(81);
  });
});

describe("Asia/Bangkok UTC+7 schedule boundaries", () => {
  it("validates real calendar YYYY-MM-DD dates strictly", () => {
    expect(isValidDateString("2026-12-27")).toBe(true);
    expect(isValidDateString("2026-02-30")).toBe(false);
    expect(isValidDateString("2026-13-01")).toBe(false);
    expect(isValidDateString("27-12-2026")).toBe(false);
  });

  it("evaluates startDate 00:00:00+07:00 through endDate 23:59:59+07:00 accurately", () => {
    const schedule = {
      mode: "date_range" as const,
      startDate: "2026-05-01",
      endDate: "2026-05-03",
    };

    // 2026-04-30 23:59:59+07:00 === 2026-04-30T16:59:59Z
    expect(getBangkokDateString("2026-04-30T16:59:59Z")).toBe("2026-04-30");
    expect(isScheduleActive(schedule, "2026-04-30T16:59:59Z")).toBe(false);

    // 2026-05-01 00:00:00+07:00 === 2026-04-30T17:00:00Z
    expect(getBangkokDateString("2026-04-30T17:00:00Z")).toBe("2026-05-01");
    expect(isScheduleActive(schedule, "2026-04-30T17:00:00Z")).toBe(true);

    // 2026-05-03 23:59:59+07:00 === 2026-05-03T16:59:59Z
    expect(getBangkokDateString("2026-05-03T16:59:59Z")).toBe("2026-05-03");
    expect(isScheduleActive(schedule, "2026-05-03T16:59:59Z")).toBe(true);

    // 2026-05-04 00:00:00+07:00 === 2026-05-03T17:00:00Z
    expect(getBangkokDateString("2026-05-03T17:00:00Z")).toBe("2026-05-04");
    expect(isScheduleActive(schedule, "2026-05-03T17:00:00Z")).toBe(false);
  });

  it("returns inactive when startDate > endDate", () => {
    expect(
      isScheduleActive(
        {
          mode: "date_range",
          startDate: "2026-05-10",
          endDate: "2026-05-05",
        },
        "2026-05-07T05:00:00Z",
      ),
    ).toBe(false);
  });
});

describe("two-level inheritance and topping rules", () => {
  it("inherits store-wide default by default, honors opt-out, and honors higher/lower overrides", () => {
    const store = makeStorePromo();

    const inheriting = resolveProductPromotion(apple, "หน้าร้าน", store);
    expect(inheriting.appliedPromotion.source).toBe("store_default");
    expect(inheriting.finalPrice).toBe(62);

    const optedOutProduct: Product = {
      ...apple,
      promotion: { inheritStoreDiscount: false, overrideMode: "none" },
    };
    const optedOut = resolveProductPromotion(
      optedOutProduct,
      "หน้าร้าน",
      store,
    );
    expect(optedOut.appliedPromotion.source).toBe("none");
    expect(optedOut.finalPrice).toBe(69);
    expect(optedOut.discountAmount).toBe(0);

    const higherOverrideProduct: Product = {
      ...apple,
      promotion: {
        inheritStoreDiscount: false,
        overrideMode: "custom",
        schedule: { mode: "manual" },
        channels: {
          walkInQr: { enabled: true, type: "fixed_baht", value: 20 },
        },
      },
    };
    const higher = resolveProductPromotion(
      higherOverrideProduct,
      "หน้าร้าน",
      store,
    );
    expect(higher.appliedPromotion.source).toBe("item_override");
    expect(higher.finalPrice).toBe(49);
    expect(higher.discountAmount).toBe(20);

    const lowerOverrideProduct: Product = {
      ...apple,
      promotion: {
        inheritStoreDiscount: false,
        overrideMode: "custom",
        schedule: { mode: "manual" },
        channels: {
          walkInQr: { enabled: true, type: "fixed_baht", value: 3 },
        },
      },
    };
    const lower = resolveProductPromotion(
      lowerOverrideProduct,
      "หน้าร้าน",
      store,
    );
    expect(lower.appliedPromotion.source).toBe("item_override");
    expect(lower.finalPrice).toBe(66);
    expect(lower.discountAmount).toBe(3);
  });

  it("excludes toppings by default, includes when store applyToToppings is true, and respects per-topping overrides", () => {
    const storeOff = makeStorePromo({ applyToToppings: false });
    expect(
      resolveChoicePromotion("strawberry", 15, "หน้าร้าน", storeOff)
        .discountAmount,
    ).toBe(0);

    const storeOn = makeStorePromo({ applyToToppings: true });
    // 15 * 0.9 = 13.5 -> round 14 (walkInQr), ceil 14 (lineman)
    const walkInChoice = resolveChoicePromotion(
      "strawberry",
      15,
      "หน้าร้าน",
      storeOn,
    );
    expect(walkInChoice.finalPrice).toBe(14);
    expect(walkInChoice.discountAmount).toBe(1);
    expect(walkInChoice.appliedPromotion.source).toBe("store_default");

    const customTopping: PromotionsSettings = {
      ...storeOff,
      choicePromotions: {
        strawberry: {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          schedule: { mode: "manual" },
          channels: {
            walkInQr: { enabled: true, type: "fixed_baht", value: 5 },
          },
        },
      },
    };
    const override = resolveChoicePromotion(
      "strawberry",
      15,
      "หน้าร้าน",
      customTopping,
    );
    expect(override.finalPrice).toBe(10);
    expect(override.discountAmount).toBe(5);
    expect(override.appliedPromotion.source).toBe("item_override");

    // Opt-out topping ignores store applyToToppings: true
    const optedOutTopping: PromotionsSettings = {
      ...storeOn,
      choicePromotions: {
        strawberry: { inheritStoreDiscount: false, overrideMode: "none" },
      },
    };
    expect(
      resolveChoicePromotion("strawberry", 15, "หน้าร้าน", optedOutTopping)
        .discountAmount,
    ).toBe(0);
  });
});

describe("strict form validation bounds", () => {
  it("rejects fixed_baht <= 0, fixed_baht >= basePrice, percent < 1 or > 99, and inverted dates", () => {
    expect(
      validateChannelDiscount({ enabled: true, type: "fixed_baht", value: 0 }, 69),
    ).not.toBeNull();
    expect(
      validateChannelDiscount(
        { enabled: true, type: "fixed_baht", value: 69 },
        69,
      ),
    ).not.toBeNull();
    expect(
      validateChannelDiscount(
        { enabled: true, type: "fixed_baht", value: 100 },
        69,
      ),
    ).not.toBeNull();
    expect(
      validateChannelDiscount(
        { enabled: true, type: "fixed_baht", value: 68 },
        69,
      ),
    ).toBeNull();
    expect(
      validateChannelDiscount({ enabled: true, type: "percent", value: 0 }, 69),
    ).not.toBeNull();
    expect(
      validateChannelDiscount(
        { enabled: true, type: "percent", value: 100 },
        69,
      ),
    ).not.toBeNull();
    expect(
      validateChannelDiscount({ enabled: true, type: "percent", value: 50 }, 69),
    ).toBeNull();

    const storeErrors = validateStorePromotion({
      enabled: true,
      applyToToppings: false,
      schedule: {
        mode: "date_range",
        startDate: "2026-08-10",
        endDate: "2026-08-01",
      },
      channels: {
        walkInQr: { enabled: false, type: "percent", value: 10 },
      },
    });
    expect(storeErrors.length).toBeGreaterThanOrEqual(2);

    const productErrors = validateProductPromotion(
      {
        inheritStoreDiscount: false,
        overrideMode: "custom",
        schedule: { mode: "manual" },
        channels: {
          walkInQr: { enabled: true, type: "fixed_baht", value: 69 },
        },
      },
      apple,
    );
    expect(productErrors).toHaveLength(1);

    const choice: OptionChoice = {
      id: "strawberry",
      name: "สตรอว์เบอร์รี่",
      active: true,
      displayOrder: 1,
      classification: "premium",
      surcharge: 10,
      everUsed: true,
    };
    expect(
      validateChoicePromotion(
        {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          schedule: { mode: "manual" },
          channels: {
            walkInQr: { enabled: true, type: "fixed_baht", value: 10 },
          },
        },
        choice,
        (c) => c.surcharge,
      ),
    ).toHaveLength(0);
    expect(
      validateChoicePromotion(
        {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          schedule: { mode: "manual" },
          channels: {
            walkInQr: { enabled: true, type: "fixed_baht", value: 11 },
          },
        },
        choice,
        (c) => c.surcharge,
      ),
    ).toHaveLength(1);
  });

  it("warns when a store-wide fixed_baht discount meets or exceeds an inheriting product price", () => {
    const warnings = findStoreFixedDiscountWarnings(
      {
        enabled: true,
        applyToToppings: false,
        schedule: { mode: "manual" },
        channels: {
          walkInQr: { enabled: true, type: "fixed_baht", value: 10 },
        },
      },
      defaultProducts,
    );
    expect(warnings.some((warning) => warning.includes("กราโนล่าเปล่า"))).toBe(
      true,
    );
    // Runtime safety: never produces <= 0 price on plain-granola (10 THB)
    const plainGranola = defaultProducts.find(
      (product) => product.id === "plain-granola",
    )!;
    const resolved = resolveProductPromotion(plainGranola, "หน้าร้าน", {
      storePromotion: {
        enabled: true,
        applyToToppings: false,
        schedule: { mode: "manual" },
        channels: {
          walkInQr: { enabled: true, type: "fixed_baht", value: 10 },
        },
      },
      choicePromotions: {},
    });
    expect(resolved.finalPrice).toBe(10);
    expect(resolved.discountAmount).toBe(0);
  });
});

describe("choice promotion key helpers and override summaries", () => {
  const choiceWithAvailability: OptionChoice = {
    id: "choice-copy",
    availabilityId: "shared-availability",
    name: "ตัวเลือก",
    active: true,
    displayOrder: 0,
    classification: "normal",
    surcharge: 10,
    everUsed: false,
  };

  it("prefers availabilityId as the canonical choice promotion key and falls back to id", () => {
    expect(getChoicePromotionKey(choiceWithAvailability)).toBe(
      "shared-availability",
    );
    expect(getChoicePromotionKey({ ...choiceWithAvailability, availabilityId: undefined })).toBe(
      "choice-copy",
    );
    const config = {
      inheritStoreDiscount: false,
      overrideMode: "none" as const,
    };
    expect(
      getChoicePromotionConfig(choiceWithAvailability, {
        "shared-availability": config,
        "choice-copy": {
          inheritStoreDiscount: false,
          overrideMode: "custom" as const,
        },
      }),
    ).toBe(config);
    expect(
      getChoicePromotionConfig(
        { ...choiceWithAvailability, availabilityId: undefined },
        { "choice-copy": config },
      ),
    ).toBe(config);
  });

  it("validates legacy topping fixed discounts against zero base prices up to 5000", () => {
    const choice: OptionChoice = {
      ...choiceWithAvailability,
      surcharge: 0,
    };
    expect(
      validateChannelDiscount(
        { enabled: true, type: "fixed_baht", value: 10 },
        0,
        { ignoreZeroBasePrice: true },
      ),
    ).toBeNull();
    expect(
      validateChannelDiscount(
        { enabled: true, type: "fixed_baht", value: 5001 },
        0,
        { ignoreZeroBasePrice: true },
      ),
    ).toContain("5,000");
    expect(
      validateChoicePromotion(
        {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          channels: {
            walkInQr: { enabled: true, type: "fixed_baht", value: 10 },
          },
        },
        choice,
        (entry) => entry.surcharge,
        { isLegacyTopping: true },
      ),
    ).toEqual([]);
    expect(
      validateChoicePromotion(
        {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          channels: {
            walkInQr: { enabled: true, type: "fixed_baht", value: 10 },
          },
        },
        choice,
        (entry) => entry.surcharge,
        { isLegacyTopping: false },
      ),
    ).toHaveLength(1);
  });

  it("summarizes all enabled custom override channels or falls back to disabled text", () => {
    expect(formatOverrideChannelsSummary(undefined)).toBe("ปิดใช้งาน");
    expect(
      formatOverrideChannelsSummary({
        inheritStoreDiscount: false,
        overrideMode: "custom",
        channels: {
          walkInQr: { enabled: true, type: "percent", value: 10 },
          lineman: { enabled: true, type: "fixed_baht", value: 20 },
          grab: { enabled: false, type: "percent", value: 5 },
        },
      }),
    ).toBe("หน้าร้าน/QR ลด 10% · LINE MAN ลด 20 ฿");
    expect(
      formatOverrideChannelsSummary({
        inheritStoreDiscount: false,
        overrideMode: "custom",
        channels: {
          walkInQr: { enabled: false, type: "percent", value: 10 },
        },
      }),
    ).toBe("ปิดใช้งาน");
  });
});

describe("public promotions projection sanitization", () => {
  it("strips lineman, grab, and updatedAt and reconstructs walkInQr cleanly", () => {
    const products: Product[] = [
      {
        ...apple,
        promotion: {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          schedule: {
            mode: "date_range",
            startDate: "2026-05-01",
            endDate: "2026-05-31",
          },
          channels: {
            walkInQr: { enabled: true, type: "fixed_baht", value: 9 },
            lineman: { enabled: true, type: "fixed_baht", value: 25 },
            grab: { enabled: true, type: "percent", value: 30 },
          },
        },
      },
    ];
    const privateSettings: PromotionsSettings = {
      ...makeStorePromo(),
      updatedAt: "2026-05-01T00:00:00.000Z",
    };

    const pub = toPublicPromotionsProjection(products, privateSettings);
    const json = JSON.stringify(pub);
    expect(json).not.toContain("lineman");
    expect(json).not.toContain("grab");
    expect(json).not.toContain("updatedAt");
    expect(hasAnyPublicPromotion(pub)).toBe(true);

    const reconstructedSettings = publicPromotionsToSettings(pub);
    const reconstructedProducts = applyPublicProductOverrides(
      defaultProducts,
      pub,
    );
    const resolvedApple = resolveProductPromotion(
      reconstructedProducts.find((p) => p.id === "apple-ohlala")!,
      "หน้าร้าน",
      reconstructedSettings,
      "2026-05-10T05:00:00Z",
    );
    expect(resolvedApple.finalPrice).toBe(60);
    expect(resolvedApple.discountAmount).toBe(9);
    expect(resolvedApple.appliedPromotion.source).toBe("item_override");
  });

  it("reports empty public projection when no promotions are active", () => {
    const pub = toPublicPromotionsProjection(
      defaultProducts,
      DEFAULT_PROMOTIONS_SETTINGS,
    );
    expect(hasAnyPublicPromotion(pub)).toBe(false);
    expect(pub.storePromotion).toBeNull();
    expect(pub.productOverrides).toEqual({});
    expect(pub.choiceOverrides).toEqual({});
  });
});
