import { describe, expect, it } from "vitest";
import { defaultProducts } from "./data";
import {
  allowedProductOptionChoices,
  effectiveProductSelectionLimits,
  fallbackOptionGroups,
  publicOptionGroupsToCatalogue,
} from "./optionCatalogue";
import {
  assertPublicProjectionVersionTransition,
  buildPublicProjection,
  diffPublicProjection,
  normalizePublicCustomerRequestPolicy,
  publicProjectionWritePlan,
  projectionFingerprint,
} from "./publicProjection";
import {
  customerPublicProductToProduct,
  toCustomerPublicProduct,
} from "./customerOrder";
import type { OptionGroup } from "./types";

describe("public Customer projection", () => {
  it("whitelists only approved Customer menu fields and emits V3 policy/control", () => {
    const projection = buildPublicProjection(defaultProducts, {
      banana: false,
    });
    const product = projection.menu["size-s"];
    expect(Object.keys(product).sort()).toEqual([
      "active",
      "availableToppingIds",
      "description",
      "emoji",
      "extraNormalPrice",
      "extraPremiumPrice",
      "granolaOptions",
      "id",
      "includedToppings",
      "maxSelectedOptions",
      "name",
      "optionMode",
      "premiumIncludedSurcharge",
      "premiumToppingIds",
      "storefrontPrice",
      "supportsSeparatedToppingPackaging",
    ]);
    expect(product).not.toHaveProperty("channelPrices");
    expect(product).not.toHaveProperty("channelRules");
    expect(product).not.toHaveProperty("price");
    expect(projection.requestPolicy.schemaVersion).toBe(3);
    expect(projection.control).toEqual({
      schemaVersion: 3,
      fingerprint: projection.fingerprint,
      menuIds: Object.keys(projection.menu).sort(),
      optionGroupIds: ["granola-flavour", "toppings"],
    });
    expect(projection.requestPolicy.productLimits["size-s"].groups).toEqual([
      expect.objectContaining({
        groupId: "toppings",
        minimum: 3,
        maximum: 10,
        allowDuplicates: true,
      }),
    ]);
  });

  it("projects active groups without private lifecycle fields", () => {
    const projection = buildPublicProjection(
      defaultProducts,
      {},
      fallbackOptionGroups,
    );
    expect(Object.keys(projection.optionGroups).sort()).toEqual([
      "granola-flavour",
      "toppings",
    ]);
    expect(projection.optionGroups.toppings.choices).toHaveLength(14);
    expect(projection.optionGroups.toppings.choices[0]).not.toHaveProperty(
      "everUsed",
    );
    const withInactive = fallbackOptionGroups.map((group) =>
      group.id === "toppings"
        ? {
            ...group,
            choices: group.choices.map((choice) =>
              choice.id === "banana" ? { ...choice, active: false } : choice,
            ),
          }
        : group,
    );
    expect(
      buildPublicProjection(defaultProducts, {}, withInactive).optionGroups
        .toppings.choices,
    ).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "banana" })]),
    );
  });

  it("projects an active custom group from the authoritative merged catalogue", () => {
    const customGroup = {
      id: "sauce",
      displayName: "ซอส",
      active: true,
      displayOrder: 5,
      required: true,
      minSelections: 1,
      maxSelections: 1,
      allowDuplicates: false,
      pricingMode: "choice-surcharge" as const,
      choices: [
        {
          id: "honey-sauce",
          name: "น้ำผึ้ง",
          active: true,
          displayOrder: 1,
          classification: "normal" as const,
          surcharge: 5,
          channelSurcharges: {
            หน้าร้าน: 6,
            customerQr: 7,
          },
          everUsed: true,
        },
      ],
    };
    const product = {
      ...defaultProducts[0],
      optionGroupAssignments: [{ groupId: customGroup.id }],
    };
    const projection = buildPublicProjection([product], {}, [
      ...fallbackOptionGroups,
      customGroup,
    ]);

    expect(projection.optionGroups.sauce).toMatchObject({
      id: "sauce",
      active: true,
      displayName: "ซอส",
    });
    expect(projection.optionGroups.sauce.choices).toEqual([
      expect.objectContaining({
        id: "honey-sauce",
        name: "น้ำผึ้ง",
        surcharge: 7,
      }),
    ]);
    expect(projection.menu[product.id].maxSelectedOptions).toBe(1);
    expect(projection.requestPolicy.productLimits[product.id].groups).toEqual([
      expect.objectContaining({
        groupId: "sauce",
        allowedIds: ["honey-sauce"],
        allowedLabels: ["ซอส: น้ำผึ้ง"],
      }),
    ]);
  });

  it("keeps an inactive persisted fallback group as an inactive public tombstone through reconstruction", () => {
    const toppingProduct = defaultProducts.find(
      (product) => product.id === "size-s",
    )!;
    const inactiveToppings = {
      ...fallbackOptionGroups.find((group) => group.id === "toppings")!,
      active: false,
    };
    const projection = buildPublicProjection(defaultProducts, {}, [
      inactiveToppings,
    ]);

    expect(projection.optionGroups.toppings).toMatchObject({
      id: "toppings",
      active: false,
    });
    expect(projection.control.optionGroupIds).toContain("toppings");
    expect(projection.menu["size-s"].maxSelectedOptions).toBe(0);
    expect(projection.requestPolicy.productLimits["size-s"]).toMatchObject({
      minimum: 0,
      maximum: 0,
      allowedIds: [],
      allowedLabels: [],
      groups: [],
    });
    const reconstructed = publicOptionGroupsToCatalogue(
      Object.values(projection.optionGroups),
    );
    expect(
      reconstructed.find((group) => group.id === "toppings"),
    ).toMatchObject({ id: "toppings", active: false });
    expect(
      effectiveProductSelectionLimits(toppingProduct, reconstructed),
    ).toEqual({ minimum: 0, maximum: 0 });
    expect(allowedProductOptionChoices(toppingProduct, reconstructed)).toEqual(
      [],
    );
  });

  it("has a stable fingerprint independent of source and group order", () => {
    const first = buildPublicProjection(defaultProducts, { banana: false });
    const second = buildPublicProjection(
      [...defaultProducts].reverse(),
      { banana: false },
      [...fallbackOptionGroups].reverse(),
    );
    expect(first.fingerprint).toBe(second.fingerprint);
    expect(first.fingerprint).not.toBe(
      buildPublicProjection(defaultProducts, { banana: true }).fingerprint,
    );
    expect(projectionFingerprint({ b: 1, a: [2] })).toBe(
      projectionFingerprint({ a: [2], b: 1 }),
    );
    expect(first.fingerprint).toMatch(/^cc3-[a-f0-9]{16}$/);
  });

  it("rejects ambiguous private product identities", () => {
    expect(() =>
      buildPublicProjection(
        [
          defaultProducts[0],
          { ...defaultProducts[1], id: defaultProducts[0].id },
        ],
        {},
      ),
    ).toThrow("duplicate product IDs");
    expect(() =>
      buildPublicProjection([{ ...defaultProducts[0], id: "" }], {}),
    ).toThrow("empty product ID");
  });

  it("reports menu and option-group create/current/update/stale state without mutation", () => {
    const projection = buildPublicProjection(defaultProducts.slice(0, 2), {});
    const current = projection.menu["apple-ohlala"];
    const changed = {
      ...projection.menu["healthy-banana"],
      storefrontPrice: 1,
    };
    const existing = {
      "apple-ohlala": current,
      "healthy-banana": changed,
      stale: { id: "stale" },
    };
    const diff = diffPublicProjection(projection, existing);
    expect(diff.current).toEqual(["apple-ohlala"]);
    expect(diff.update).toEqual(["healthy-banana"]);
    expect(diff.stale).toEqual(["stale"]);
    expect(diff.create).toEqual([]);
    expect(diff.groupsCreate).toEqual(["granola-flavour", "toppings"]);
    const currentGroups = diffPublicProjection(
      projection,
      existing,
      projection.optionGroups,
    );
    expect(currentGroups.groupsCurrent).toEqual([
      "granola-flavour",
      "toppings",
    ]);
    expect(currentGroups.groupsCreate).toEqual([]);
    expect(existing.stale).toEqual({ id: "stale" });
  });

  it("plans only changed public documents for a new unassigned group", () => {
    const current = buildPublicProjection(
      defaultProducts,
      {},
      fallbackOptionGroups,
    );
    const thaiGroup: OptionGroup = {
      id: "group-uat-2",
      displayName: "ทดสอบ UAT 2",
      active: true,
      displayOrder: 100,
      required: false,
      minSelections: 0,
      maxSelections: 1,
      allowDuplicates: false,
      pricingMode: "choice-surcharge",
      choices: [
        {
          id: "choice-mzin37",
          name: "ทดสอบ",
          active: true,
          displayOrder: 1,
          classification: "normal",
          surcharge: 0,
          everUsed: false,
        },
      ],
    };
    const next = buildPublicProjection(defaultProducts, {}, [
      ...fallbackOptionGroups,
      thaiGroup,
    ]);

    expect(publicProjectionWritePlan(current, next)).toEqual({
      menuIds: [],
      optionGroupIds: ["group-uat-2"],
      updatePolicyAndControl: true,
      updatePromotions: false,
      updatePackagingPricing: false,
    });
  });

  it("reads V2 and V3 policies but prevents a V3-to-V2 transition", () => {
    expect(
      normalizePublicCustomerRequestPolicy({
        schemaVersion: 2,
        fingerprint: "wp4-legacy",
        productLimits: {},
      }).schemaVersion,
    ).toBe(2);
    expect(
      normalizePublicCustomerRequestPolicy({
        schemaVersion: 3,
        fingerprint: "cc3-current",
        productLimits: {},
      }).schemaVersion,
    ).toBe(3);
    expect(() => assertPublicProjectionVersionTransition(3, 2)).toThrow(
      "cannot be downgraded",
    );
    expect(() => assertPublicProjectionVersionTransition(2, 3)).not.toThrow();
  });

  it("omits disabledSource for active products and round-trips it for inactive products", () => {
    const base = defaultProducts.find((product) => product.id === "plain-greek")!;
    const activeWithStaleSource = {
      ...base,
      active: true,
      disabledSource: "menu" as const,
    };
    const menuDiscontinued = {
      ...base,
      id: "menu-discontinued",
      active: false,
      disabledSource: "menu" as const,
    };
    const availabilityDisabled = {
      ...base,
      id: "availability-disabled",
      active: false,
      disabledSource: "availability" as const,
    };

    const projectedActive = toCustomerPublicProduct(activeWithStaleSource);
    expect("disabledSource" in projectedActive).toBe(false);
    expect(
      "disabledSource" in customerPublicProductToProduct(projectedActive),
    ).toBe(false);

    const projection = buildPublicProjection(
      [activeWithStaleSource, menuDiscontinued, availabilityDisabled],
      {},
    );
    expect("disabledSource" in projection.menu[base.id]).toBe(false);
    expect(projection.menu["menu-discontinued"].disabledSource).toBe("menu");
    expect(projection.menu["availability-disabled"].disabledSource).toBe(
      "availability",
    );
    expect(
      customerPublicProductToProduct(projection.menu["menu-discontinued"])
        .disabledSource,
    ).toBe("menu");
    expect(
      customerPublicProductToProduct(projection.menu["availability-disabled"])
        .disabledSource,
    ).toBe("availability");
  });

  it("filters archived choices and clamps min/max selections across menu, groups, and policy", () => {
    const customGroup: OptionGroup = {
      id: "sauce",
      displayName: "ซอส",
      active: true,
      displayOrder: 5,
      required: true,
      minSelections: 2,
      maxSelections: 2,
      allowDuplicates: false,
      pricingMode: "choice-surcharge",
      choices: [
        {
          id: "c1",
          name: "น้ำผึ้ง",
          active: true,
          displayOrder: 0,
          classification: "normal",
          surcharge: 0,
          everUsed: true,
        },
        {
          id: "c2",
          name: "คาราเมล",
          active: false,
          displayOrder: 1,
          classification: "normal",
          surcharge: 0,
          everUsed: true,
        },
      ],
    };
    const product = {
      ...defaultProducts.find((p) => p.id === "size-s")!,
      availableToppingIds: ["banana", "strawberry"],
      premiumToppingIds: ["strawberry"],
      granolaOptions: ["กล้วย", "ช็อกโกแลต"],
      optionGroupAssignments: [
        {
          groupId: "sauce",
          choiceIds: ["c1", "c2"],
          required: true,
          minSelections: 2,
          maxSelections: 2,
        },
      ],
    };
    const catalogue: OptionGroup[] = [
      ...fallbackOptionGroups.map((g) => {
        if (g.id === "toppings")
          return {
            ...g,
            choices: g.choices.map((c) =>
              c.id === "strawberry" ? { ...c, active: false } : c,
            ),
          };
        if (g.id === "granola-flavour")
          return {
            ...g,
            choices: g.choices.map((c) =>
              c.id === "ช็อกโกแลต" ? { ...c, active: false } : c,
            ),
          };
        return g;
      }),
      customGroup,
    ];

    const projection = buildPublicProjection([product], {}, catalogue);
    const projectedProduct = projection.menu[product.id];
    expect(projectedProduct.availableToppingIds).toEqual(["banana"]);
    expect(projectedProduct.premiumToppingIds).toEqual([]);
    expect(projectedProduct.granolaOptions).toEqual(["กล้วย"]);
    expect(projectedProduct.optionGroupAssignments).toEqual([
      {
        groupId: "sauce",
        choiceIds: ["c1"],
        required: true,
        minSelections: 1,
        maxSelections: 1,
      },
    ]);
    expect(projectedProduct.maxSelectedOptions).toBe(1);
    expect(projection.optionGroups.sauce.minSelections).toBe(1);
    expect(projection.optionGroups.sauce.maxSelections).toBe(1);
    expect(projection.requestPolicy.productLimits[product.id]).toMatchObject({
      minimum: 1,
      maximum: 1,
      allowedIds: ["c1"],
    });

    // All choices archived -> required resets to false and limits clamp to 0 without throwing
    const allArchivedCatalogue = catalogue.map((g) =>
      g.id === "sauce"
        ? { ...g, choices: g.choices.map((c) => ({ ...c, active: false })) }
        : g,
    );
    const zeroProjection = buildPublicProjection(
      [product],
      {},
      allArchivedCatalogue,
    );
    expect(zeroProjection.menu[product.id].optionGroupAssignments).toEqual([
      {
        groupId: "sauce",
        choiceIds: [],
        required: false,
        minSelections: 0,
        maxSelections: 0,
      },
    ]);
    expect(zeroProjection.optionGroups.sauce).toMatchObject({
      required: false,
      minSelections: 0,
      maxSelections: 0,
      choices: [],
    });
    const reconstructedCatalogue = publicOptionGroupsToCatalogue(
      Object.values(zeroProjection.optionGroups),
    );
    expect(() =>
      effectiveProductSelectionLimits(
        customerPublicProductToProduct(zeroProjection.menu[product.id]),
        reconstructedCatalogue,
      ),
    ).not.toThrow();
  });

  it("emits safe legacy fallback assignments when all granola choices or unique toppings drop below max", () => {
    const granolaProduct = defaultProducts.find(
      (p) => p.id === "plain-granola",
    )!;
    const toppingsProduct = {
      ...defaultProducts.find((p) => p.id === "size-s")!,
      includedToppings: 3,
      maxSelectedOptions: 5,
      availableToppingIds: ["banana", "strawberry"],
    };
    const catalogue: OptionGroup[] = fallbackOptionGroups.map((g) => {
      if (g.id === "granola-flavour")
        return {
          ...g,
          choices: g.choices.map((c) => ({ ...c, active: false })),
        };
      if (g.id === "toppings")
        return {
          ...g,
          allowDuplicates: false,
          choices: g.choices.map((c) =>
            c.id === "strawberry" ? { ...c, active: false } : c,
          ),
        };
      return g;
    });

    const projection = buildPublicProjection(
      [granolaProduct, toppingsProduct],
      {},
      catalogue,
    );
    const reconstructed = publicOptionGroupsToCatalogue(
      Object.values(projection.optionGroups),
    );
    expect(
      projection.menu[granolaProduct.id].optionGroupAssignments,
    ).toEqual([
      {
        groupId: "granola-flavour",
        choiceIds: [],
        required: false,
        minSelections: 0,
        maxSelections: 0,
      },
    ]);
    expect(
      effectiveProductSelectionLimits(
        customerPublicProductToProduct(projection.menu[granolaProduct.id]),
        reconstructed,
      ),
    ).toEqual({ minimum: 0, maximum: 0 });
    expect(
      projection.menu[toppingsProduct.id].optionGroupAssignments,
    ).toEqual([
      {
        groupId: "toppings",
        choiceIds: ["banana"],
        required: true,
        minSelections: 1,
        maxSelections: 1,
      },
    ]);
    expect(
      effectiveProductSelectionLimits(
        customerPublicProductToProduct(projection.menu[toppingsProduct.id]),
        reconstructed,
      ),
    ).toEqual({ minimum: 1, maximum: 1 });
  });

  it("ignores undefined object keys in stableStringify for fingerprints and diffs", () => {
    expect(projectionFingerprint({ a: 1, b: undefined })).toBe(
      projectionFingerprint({ a: 1 }),
    );
    const projection = buildPublicProjection(defaultProducts.slice(0, 1), {});
    const id = defaultProducts[0].id;
    const existingWithUndefined = {
      [id]: {
        ...projection.menu[id],
        disabledSource: undefined,
        optionGroupAssignments: undefined,
      },
    };
    const diff = diffPublicProjection(projection, existingWithUndefined);
    expect(diff.current).toEqual([id]);
    expect(diff.update).toEqual([]);
  });
});
