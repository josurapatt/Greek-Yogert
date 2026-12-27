import { formatGranolaOptionLabel } from "../data";
import {
  calculateDiscountedPriceBreakdown,
  getChoiceSurcharge,
  priceCartItem,
  validateSelection,
  type DiscountedPriceBreakdownResult,
} from "../lib";
import {
  granolaFlavourOptionGroupId,
  maxCustomerSelectionsPerProduct,
  toppingsOptionGroupId,
  type EffectiveOptionGroup,
} from "../optionCatalogue";
import type {
  CartItem,
  ChoiceSurchargeChannel,
  OptionChoice,
  OptionGroup,
  OrderChannel,
  Product,
  ProductOptionGroupAssignment,
  PromotionsSettings,
  SeparatedPackagingPricing,
  Topping,
  ToppingAvailability,
} from "../types";
import { resolveChoicePromotion } from "../utils/discountPricing";

const compareDisplayOrder = <T extends { displayOrder: number; id: string }>(
  left: T,
  right: T,
) => left.displayOrder - right.displayOrder || left.id.localeCompare(right.id);

/**
 * Resolves all active Option Groups bound to a product using live `optionGroups`
 * state from `mockStore`.
 *
 * - Explicit `optionGroupAssignments`:
 *   - Empty or omitted `choiceIds` means "bind whole group" (automatically
 *     includes newly added active choices).
 *   - Non-empty `choiceIds` includes matching active choices plus any brand-new
 *     choice (`!everUsed`) so newly added sub-items are immediately selectable.
 * - Legacy products (`optionGroupAssignments === undefined`):
 *   - `optionMode === "none"` -> `[]`
 *   - `optionMode === "granola"` -> live `granola-flavour` group matching
 *     `product.granolaOptions` (by id or name) plus `!everUsed` choices
 *   - `optionMode === "toppings"` -> ALL active choices in live `toppings` group
 */
export function resolveV4ProductOptionGroups(
  product: Product,
  optionGroups: OptionGroup[],
): EffectiveOptionGroup[] {
  const activeGroups = optionGroups
    .filter((g) => g.active)
    .sort(compareDisplayOrder);
  const byId = new Map(activeGroups.map((g) => [g.id, g]));

  const resolveLegacy = (): EffectiveOptionGroup[] => {
    if (product.optionMode === "none") return [];

    if (product.optionMode === "granola") {
      const group = byId.get(granolaFlavourOptionGroupId);
      if (!group) return [];
      const allowedSet = new Set(product.granolaOptions);
      const choices = group.choices
        .filter(
          (c) =>
            c.active &&
            (!allowedSet.size ||
              allowedSet.has(c.id) ||
              allowedSet.has(c.name) ||
              !c.everUsed),
        )
        .sort(compareDisplayOrder);
      if (!choices.length) return [];
      return [
        {
          ...group,
          required: true,
          minSelections: 1,
          maxSelections: Math.min(1, choices.length),
          allowDuplicates: false,
          choices,
        },
      ];
    }

    const toppingGroup = byId.get(toppingsOptionGroupId);
    if (!toppingGroup) return [];
    const choices = toppingGroup.choices
      .filter((c) => c.active)
      .sort(compareDisplayOrder);
    if (!choices.length) return [];
    const maxAllowed = Math.min(
      product.maxSelectedOptions || toppingGroup.maxSelections || 10,
      maxCustomerSelectionsPerProduct,
    );
    const minAllowed = Math.min(product.includedToppings || 0, maxAllowed);
    return [
      {
        ...toppingGroup,
        required: minAllowed > 0,
        minSelections: minAllowed,
        maxSelections: maxAllowed,
        allowDuplicates: true,
        choices,
      },
    ];
  };

  if (product.optionGroupAssignments === undefined) {
    return resolveLegacy();
  }

  const resolved: EffectiveOptionGroup[] = [];
  for (const assignment of product.optionGroupAssignments) {
    const group = byId.get(assignment.groupId);
    if (!group) continue;

    const bindWholeGroup =
      !assignment.choiceIds || assignment.choiceIds.length === 0;
    const allowedSet = bindWholeGroup ? null : new Set(assignment.choiceIds);
    const choices = group.choices
      .filter(
        (c) =>
          c.active &&
          (!allowedSet ||
            allowedSet.has(c.id) ||
            allowedSet.has(c.name) ||
            !c.everUsed),
      )
      .sort(compareDisplayOrder);
    if (!choices.length) continue;

    let required: boolean;
    let minSelections: number;
    let maxSelections: number;

    if (
      group.id === toppingsOptionGroupId &&
      product.optionMode === "toppings" &&
      assignment.minSelections === undefined
    ) {
      minSelections = product.includedToppings || 0;
      required = minSelections > 0;
      maxSelections = Math.min(
        assignment.maxSelections ??
          (product.maxSelectedOptions || group.maxSelections || 10),
        maxCustomerSelectionsPerProduct,
      );
    } else {
      required = assignment.required ?? group.required;
      minSelections = assignment.minSelections ?? group.minSelections;
      maxSelections = Math.min(
        assignment.maxSelections ?? group.maxSelections,
        maxCustomerSelectionsPerProduct,
      );
    }

    if (!group.allowDuplicates) {
      maxSelections = Math.min(maxSelections, choices.length);
    }
    minSelections = Math.min(minSelections, maxSelections);

    resolved.push({
      ...group,
      required,
      minSelections,
      maxSelections,
      choices,
    });
  }

  return resolved.sort(compareDisplayOrder);
}

/**
 * Produces a shallow hydrated clone of `product` whose assignments and
 * `channelRules.allowedExtraToppingIds` stay strictly synchronized with live
 * `optionGroups`, ensuring newly added toppings and extra choices work across
 * all channels without triggering stale V3 "granola/biscoff only" errors.
 */
export function hydrateV4ProductForOptionEngine(
  product: Product,
  optionGroups: OptionGroup[],
): Product {
  const effectiveGroups = resolveV4ProductOptionGroups(product, optionGroups);
  const toppingGroup = optionGroups.find(
    (g) => g.id === toppingsOptionGroupId && g.active,
  );
  const activeToppingChoices = toppingGroup
    ? toppingGroup.choices.filter((c) => c.active)
    : [];
  const allActiveToppingIds = Array.from(
    new Set([
      ...activeToppingChoices.map((c) => c.id),
      ...product.availableToppingIds,
    ]),
  );
  const allActivePremiumToppingIds = Array.from(
    new Set([
      ...activeToppingChoices
        .filter((c) => c.classification === "premium")
        .map((c) => c.id),
      ...(product.premiumToppingIds ?? []),
    ]),
  );

  const hydratedAssignments: ProductOptionGroupAssignment[] =
    effectiveGroups.map((group) => ({
      groupId: group.id,
      choiceIds: group.choices.map((c) => c.id),
      required: group.required,
      minSelections: group.minSelections,
      maxSelections: group.maxSelections,
    }));

  const existingStorefront = product.channelRules?.storefront;
  const existingPlatform = product.channelRules?.platform;

  return {
    ...product,
    optionGroupAssignments: hydratedAssignments,
    availableToppingIds: allActiveToppingIds,
    premiumToppingIds: allActivePremiumToppingIds,
    channelRules: {
      storefront: {
        allowDuplicateToppings:
          existingStorefront?.allowDuplicateToppings ?? true,
        premiumIncludedSurcharge:
          existingStorefront?.premiumIncludedSurcharge ??
          product.premiumIncludedSurcharge,
        allowedExtraToppingIds: allActiveToppingIds,
        extraNormalPrice:
          existingStorefront?.extraNormalPrice ?? product.extraNormalPrice,
        extraPremiumPrice:
          existingStorefront?.extraPremiumPrice ?? product.extraPremiumPrice,
      },
      platform: {
        allowDuplicateToppings:
          existingPlatform?.allowDuplicateToppings ?? false,
        premiumIncludedSurcharge:
          existingPlatform?.premiumIncludedSurcharge ?? 10,
        allowedExtraToppingIds: allActiveToppingIds,
        extraNormalPrice: existingPlatform?.extraNormalPrice ?? 10,
        extraPremiumPrice: existingPlatform?.extraPremiumPrice ?? 10,
      },
    },
  };
}

/**
 * Formats selected option IDs into human-readable Thai labels for Cart, Queue,
 * Order Detail, and Customer QR using live `optionGroups`.
 */
export function v4FormatOptionLabels(
  product: Product,
  selectedIds: string[],
  optionGroups: OptionGroup[],
): string[] {
  const effectiveGroups = resolveV4ProductOptionGroups(product, optionGroups);
  const byChoiceId = new Map<
    string,
    { group: EffectiveOptionGroup; choice: OptionChoice }
  >();
  for (const group of effectiveGroups) {
    for (const choice of group.choices) {
      byChoiceId.set(choice.id, { group, choice });
    }
  }
  return selectedIds.map((id) => {
    const entry = byChoiceId.get(id);
    if (!entry) return id;
    if (entry.group.id === toppingsOptionGroupId) return entry.choice.name;
    if (entry.group.id === granolaFlavourOptionGroupId)
      return formatGranolaOptionLabel(entry.choice.name);
    return `${entry.group.displayName}: ${entry.choice.name}`;
  });
}

/**
 * Computes explicit non-zero choice surcharges configured on choices inside a
 * `legacy-topping` group (e.g., a newly added topping with a custom 5-channel
 * surcharge like +15฿). Seeded legacy toppings have surcharge 0, so this adds
 * 0 for them and keeps Production V3 pricing 100% identical.
 */
function computeLegacyToppingCustomSurcharges(
  effectiveGroups: EffectiveOptionGroup[],
  selectedIds: string[],
  channel: OrderChannel,
  choiceSurchargeChannel: ChoiceSurchargeChannel,
  promotions?: PromotionsSettings,
  now: Date | string | number = new Date(),
): { originalExtra: number; discountedExtra: number } {
  let originalExtra = 0;
  let discountedExtra = 0;
  for (const group of effectiveGroups) {
    if (group.pricingMode !== "legacy-topping") continue;
    const byId = new Map(group.choices.map((c) => [c.id, c]));
    for (const id of selectedIds) {
      const choice = byId.get(id);
      if (!choice) continue;
      const surcharge = getChoiceSurcharge(choice, choiceSurchargeChannel);
      if (surcharge <= 0) continue;
      originalExtra += surcharge;
      const resolved = resolveChoicePromotion(
        choice.id,
        surcharge,
        channel,
        promotions,
        now,
      );
      discountedExtra += resolved.finalPrice;
    }
  }
  return { originalExtra, discountedExtra };
}

export function v4CalculateDiscountedPriceBreakdown(
  product: Product,
  selectedIds: string[],
  available: Topping[],
  channel: OrderChannel,
  optionGroups: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now: Date | string | number = new Date(),
): DiscountedPriceBreakdownResult {
  const hydrated = hydrateV4ProductForOptionEngine(product, optionGroups);
  const effectiveGroups = resolveV4ProductOptionGroups(product, optionGroups);
  const baseResult = calculateDiscountedPriceBreakdown(
    hydrated,
    selectedIds,
    available,
    channel,
    optionGroups,
    choiceSurchargeChannel,
    promotions,
    now,
  );
  const custom = computeLegacyToppingCustomSurcharges(
    effectiveGroups,
    selectedIds,
    channel,
    choiceSurchargeChannel,
    promotions,
    now,
  );
  if (custom.originalExtra === 0 && custom.discountedExtra === 0) {
    return baseResult;
  }
  const origUnit = baseResult.originalBreakdown.unitPrice + custom.originalExtra;
  const discUnit = baseResult.breakdown.unitPrice + custom.discountedExtra;
  const toppingDiscountDelta = custom.originalExtra - custom.discountedExtra;
  return {
    ...baseResult,
    originalBreakdown: {
      ...baseResult.originalBreakdown,
      extraToppingCharges:
        baseResult.originalBreakdown.extraToppingCharges + custom.originalExtra,
      unitPrice: origUnit,
    },
    breakdown: {
      ...baseResult.breakdown,
      extraToppingCharges:
        baseResult.breakdown.extraToppingCharges + custom.discountedExtra,
      unitPrice: discUnit,
    },
    toppingDiscountAmount:
      baseResult.toppingDiscountAmount + toppingDiscountDelta,
    discountAmount: origUnit - discUnit,
  };
}

export function v4ValidateSelection(
  product: Product,
  selectedIds: string[],
  channel: OrderChannel,
  availability: ToppingAvailability,
  optionGroups: OptionGroup[],
): string | null {
  const effectiveGroups = resolveV4ProductOptionGroups(product, optionGroups);
  for (const group of effectiveGroups) {
    const idsInGroup = new Set(group.choices.map((c) => c.id));
    const count = selectedIds.filter((id) => idsInGroup.has(id)).length;
    if (count < group.minSelections) {
      return `กรุณาเลือก "${group.displayName}" อย่างน้อย ${group.minSelections} รายการ`;
    }
    if (count > group.maxSelections) {
      return `เลือก "${group.displayName}" ได้ไม่เกิน ${group.maxSelections} รายการ`;
    }
  }
  const hydrated = hydrateV4ProductForOptionEngine(product, optionGroups);
  return validateSelection(
    hydrated,
    selectedIds,
    channel,
    availability,
    optionGroups,
  );
}

export function v4PriceCartItem(
  item: CartItem,
  product: Product,
  channel: OrderChannel,
  available: Topping[],
  availability: ToppingAvailability,
  optionGroups: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now: Date | string | number = new Date(),
  packagingPricing?: SeparatedPackagingPricing,
): CartItem {
  const hydrated = hydrateV4ProductForOptionEngine(product, optionGroups);
  const priced = priceCartItem(
    item,
    hydrated,
    channel,
    available,
    availability,
    optionGroups,
    choiceSurchargeChannel,
    promotions,
    now,
    packagingPricing,
  );
  const effectiveGroups = resolveV4ProductOptionGroups(product, optionGroups);
  const custom = computeLegacyToppingCustomSurcharges(
    effectiveGroups,
    item.selectedOptionIds,
    channel,
    choiceSurchargeChannel,
    promotions,
    now,
  );
  if (custom.originalExtra === 0 && custom.discountedExtra === 0) {
    return priced;
  }
  const nextUnit = priced.unitPrice + custom.discountedExtra;
  const nextOrigUnit = (priced.originalUnitPrice ?? priced.unitPrice) + custom.originalExtra;
  return {
    ...priced,
    unitPrice: nextUnit,
    finalUnitPrice: nextUnit,
    originalUnitPrice: nextOrigUnit,
    discountAmount: nextOrigUnit - nextUnit,
    toppingDiscountAmount:
      (priced.toppingDiscountAmount ?? 0) +
      (custom.originalExtra - custom.discountedExtra),
    lineTotal: nextUnit * priced.quantity,
    ...(priced.priceBreakdown
      ? {
          priceBreakdown: {
            ...priced.priceBreakdown,
            extraToppingCharges:
              priced.priceBreakdown.extraToppingCharges +
              custom.discountedExtra,
            unitPrice:
              priced.priceBreakdown.unitPrice + custom.discountedExtra,
          },
        }
      : {}),
  };
}

export function v4RepriceCartItems(
  items: CartItem[],
  products: Product[],
  channel: OrderChannel,
  available: Topping[],
  availability: ToppingAvailability,
  optionGroups: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now: Date | string | number = new Date(),
  packagingPricing?: SeparatedPackagingPricing,
): CartItem[] {
  return items.map((item) => {
    const product = products.find((p) => p.id === item.productId);
    if (!product) return item;
    return v4PriceCartItem(
      item,
      product,
      channel,
      available,
      availability,
      optionGroups,
      choiceSurchargeChannel,
      promotions,
      now,
      packagingPricing,
    );
  });
}
