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

export const V4_SCOPED_CHOICE_SEP = "::";

const compareDisplayOrder = <T extends { displayOrder: number; id: string }>(
  left: T,
  right: T,
) => left.displayOrder - right.displayOrder || left.id.localeCompare(right.id);

export function encodeScopedChoiceId(
  groupId: string,
  choiceId: string,
): string {
  return `${groupId}${V4_SCOPED_CHOICE_SEP}${choiceId}`;
}

export function decodeScopedChoiceId(id: string): {
  groupId: string | null;
  choiceId: string;
} {
  const idx = id.indexOf(V4_SCOPED_CHOICE_SEP);
  if (idx < 0) return { groupId: null, choiceId: id };
  return {
    groupId: id.slice(0, idx),
    choiceId: id.slice(idx + V4_SCOPED_CHOICE_SEP.length),
  };
}

export function decodeCanonicalChoiceId(id: string): string {
  return decodeScopedChoiceId(id).choiceId;
}

/**
 * Returns the set of canonical choice IDs shared across 2+ active Option Groups.
 * Non-shared choices keep their exact canonical IDs so V3 compatibility and
 * seeded order snapshots remain untouched.
 */
export function getSharedChoiceIds(optionGroups: OptionGroup[]): Set<string> {
  const counts = new Map<string, number>();
  for (const group of optionGroups) {
    if (!group.active) continue;
    const seenInGroup = new Set<string>();
    for (const choice of group.choices) {
      if (seenInGroup.has(choice.id)) continue;
      seenInGroup.add(choice.id);
      counts.set(choice.id, (counts.get(choice.id) ?? 0) + 1);
    }
  }
  const shared = new Set<string>();
  for (const [id, count] of counts.entries()) {
    if (count > 1) shared.add(id);
  }
  return shared;
}

/**
 * Formats the selection ID written into CartItem.selectedOptionIds for a given
 * (groupId, canonicalChoiceId). Shared choices are scoped as `${groupId}::${id}`
 * so V3's globally-unique choice ID validator handles many-to-many groups safely.
 */
export function toEngineChoiceId(
  groupId: string,
  canonicalChoiceId: string,
  sharedIds: Set<string>,
): string {
  return sharedIds.has(canonicalChoiceId)
    ? encodeScopedChoiceId(groupId, canonicalChoiceId)
    : canonicalChoiceId;
}

/**
 * Builds an engine-safe view of `optionGroups` and `promotions` where any
 * canonical choice shared across multiple active groups is assigned a unique
 * scoped ID (`${groupId}::${choiceId}`) while preserving its canonical
 * `availabilityId` and per-choice promotion override.
 */
export function buildEngineOptionContext(
  optionGroups: OptionGroup[],
  promotions?: PromotionsSettings,
): {
  sharedIds: Set<string>;
  engineOptionGroups: OptionGroup[];
  enginePromotions?: PromotionsSettings;
} {
  const sharedIds = getSharedChoiceIds(optionGroups);
  if (sharedIds.size === 0) {
    return {
      sharedIds,
      engineOptionGroups: optionGroups,
      enginePromotions: promotions,
    };
  }

  const engineChoicePromotions = promotions
    ? { ...promotions.choicePromotions }
    : undefined;

  const engineOptionGroups: OptionGroup[] = optionGroups.map((group) => ({
    ...group,
    choices: group.choices.map((choice) => {
      if (!sharedIds.has(choice.id)) return choice;
      const scopedId = encodeScopedChoiceId(group.id, choice.id);
      if (
        engineChoicePromotions &&
        promotions?.choicePromotions[choice.id] !== undefined
      ) {
        engineChoicePromotions[scopedId] =
          promotions.choicePromotions[choice.id];
      }
      return {
        ...choice,
        id: scopedId,
        availabilityId: choice.availabilityId ?? choice.id,
      };
    }),
  }));

  const enginePromotions =
    promotions && engineChoicePromotions
      ? { ...promotions, choicePromotions: engineChoicePromotions }
      : promotions;

  return { sharedIds, engineOptionGroups, enginePromotions };
}

/**
 * Normalizes a list of selected IDs (raw or scoped) to match the exact IDs
 * inside `engineOptionGroups` for a product's bound groups.
 */
function mapSelectionIdsForEngine(
  selectedIds: string[],
  effectiveGroups: EffectiveOptionGroup[],
  sharedIds: Set<string>,
): string[] {
  if (sharedIds.size === 0) return selectedIds;
  const groupChoiceLookup = new Map<string, Set<string>>();
  for (const g of effectiveGroups) {
    groupChoiceLookup.set(
      g.id,
      new Set(g.choices.map((c) => decodeCanonicalChoiceId(c.id))),
    );
  }
  return selectedIds.map((rawId) => {
    const { groupId, choiceId } = decodeScopedChoiceId(rawId);
    if (groupId) {
      return sharedIds.has(choiceId)
        ? encodeScopedChoiceId(groupId, choiceId)
        : choiceId;
    }
    if (!sharedIds.has(choiceId)) return choiceId;
    const owner = effectiveGroups.find((g) =>
      groupChoiceLookup.get(g.id)?.has(choiceId),
    );
    return owner ? encodeScopedChoiceId(owner.id, choiceId) : choiceId;
  });
}

/**
 * Resolves all active Option Groups bound to a product using live `optionGroups`
 * state from `mockStore`. Preserves each group's exact member choice order and
 * group `displayOrder`.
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
 * Produces a shallow hydrated clone of `product` synchronized with the
 * engine-safe `engineOptionGroups` (so many-to-many shared choices and newly
 * added toppings work seamlessly across all channels without stale V3 blocks).
 */
export function hydrateV4ProductForOptionEngine(
  product: Product,
  optionGroups: OptionGroup[],
): {
  hydrated: Product;
  effectiveGroups: EffectiveOptionGroup[];
  engineOptionGroups: OptionGroup[];
  sharedIds: Set<string>;
} {
  const { sharedIds, engineOptionGroups } =
    buildEngineOptionContext(optionGroups);
  const effectiveGroups = resolveV4ProductOptionGroups(
    product,
    engineOptionGroups,
  );
  const toppingGroup = engineOptionGroups.find(
    (g) => g.id === toppingsOptionGroupId && g.active,
  );
  const activeToppingChoices = toppingGroup
    ? toppingGroup.choices.filter((c) => c.active)
    : [];
  const allActiveToppingIds = Array.from(
    new Set([
      ...activeToppingChoices.map((c) => c.id),
      ...product.availableToppingIds.map((id) =>
        toEngineChoiceId(toppingsOptionGroupId, id, sharedIds),
      ),
    ]),
  );
  const allActivePremiumToppingIds = Array.from(
    new Set([
      ...activeToppingChoices
        .filter((c) => c.classification === "premium")
        .map((c) => c.id),
      ...(product.premiumToppingIds ?? []).map((id) =>
        toEngineChoiceId(toppingsOptionGroupId, id, sharedIds),
      ),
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

  const hydrated: Product = {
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

  return { hydrated, effectiveGroups, engineOptionGroups, sharedIds };
}

/**
 * Formats selected option IDs (raw or scoped) into human-readable Thai labels
 * for Cart, Queue, Order Detail, and Customer QR using live `optionGroups`.
 */
export function v4FormatOptionLabels(
  product: Product,
  selectedIds: string[],
  optionGroups: OptionGroup[],
): string[] {
  const { effectiveGroups, sharedIds } = hydrateV4ProductForOptionEngine(
    product,
    optionGroups,
  );
  const mappedIds = mapSelectionIdsForEngine(
    selectedIds,
    effectiveGroups,
    sharedIds,
  );
  const byChoiceId = new Map<
    string,
    { group: EffectiveOptionGroup; choice: OptionChoice }
  >();
  for (const group of effectiveGroups) {
    for (const choice of group.choices) {
      byChoiceId.set(choice.id, { group, choice });
    }
  }
  return mappedIds.map((id) => {
    const entry = byChoiceId.get(id);
    if (!entry) return decodeCanonicalChoiceId(id);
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
  engineSelectedIds: string[],
  channel: OrderChannel,
  choiceSurchargeChannel: ChoiceSurchargeChannel,
  enginePromotions?: PromotionsSettings,
  now: Date | string | number = new Date(),
): { originalExtra: number; discountedExtra: number } {
  let originalExtra = 0;
  let discountedExtra = 0;
  for (const group of effectiveGroups) {
    if (group.pricingMode !== "legacy-topping") continue;
    const byId = new Map(group.choices.map((c) => [c.id, c]));
    for (const id of engineSelectedIds) {
      const choice = byId.get(id);
      if (!choice) continue;
      const surcharge = getChoiceSurcharge(choice, choiceSurchargeChannel);
      if (surcharge <= 0) continue;
      originalExtra += surcharge;
      const resolved = resolveChoicePromotion(
        choice.id,
        surcharge,
        channel,
        enginePromotions,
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
  const { hydrated, effectiveGroups, engineOptionGroups, sharedIds } =
    hydrateV4ProductForOptionEngine(product, optionGroups);
  const { enginePromotions } = buildEngineOptionContext(
    optionGroups,
    promotions,
  );
  const mappedIds = mapSelectionIdsForEngine(
    selectedIds,
    effectiveGroups,
    sharedIds,
  );
  const baseResult = calculateDiscountedPriceBreakdown(
    hydrated,
    mappedIds,
    available,
    channel,
    engineOptionGroups,
    choiceSurchargeChannel,
    enginePromotions,
    now,
  );
  const custom = computeLegacyToppingCustomSurcharges(
    effectiveGroups,
    mappedIds,
    channel,
    choiceSurchargeChannel,
    enginePromotions,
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
  const { hydrated, effectiveGroups, engineOptionGroups, sharedIds } =
    hydrateV4ProductForOptionEngine(product, optionGroups);
  const mappedIds = mapSelectionIdsForEngine(
    selectedIds,
    effectiveGroups,
    sharedIds,
  );
  for (const group of effectiveGroups) {
    const idsInGroup = new Set(group.choices.map((c) => c.id));
    const count = mappedIds.filter((id) => idsInGroup.has(id)).length;
    if (count < group.minSelections) {
      return `กรุณาเลือก "${group.displayName}" อย่างน้อย ${group.minSelections} รายการ`;
    }
    if (count > group.maxSelections) {
      return `เลือก "${group.displayName}" ได้ไม่เกิน ${group.maxSelections} รายการ`;
    }
  }
  return validateSelection(
    hydrated,
    mappedIds,
    channel,
    availability,
    engineOptionGroups,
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
  const { hydrated, effectiveGroups, engineOptionGroups, sharedIds } =
    hydrateV4ProductForOptionEngine(product, optionGroups);
  const { enginePromotions } = buildEngineOptionContext(
    optionGroups,
    promotions,
  );
  const mappedIds = mapSelectionIdsForEngine(
    item.selectedOptionIds,
    effectiveGroups,
    sharedIds,
  );
  const priced = priceCartItem(
    { ...item, selectedOptionIds: mappedIds },
    hydrated,
    channel,
    available,
    availability,
    engineOptionGroups,
    choiceSurchargeChannel,
    enginePromotions,
    now,
    packagingPricing,
  );
  const custom = computeLegacyToppingCustomSurcharges(
    effectiveGroups,
    mappedIds,
    channel,
    choiceSurchargeChannel,
    enginePromotions,
    now,
  );
  const labels = v4FormatOptionLabels(product, item.selectedOptionIds, optionGroups);
  const baseWithLabels: CartItem = {
    ...priced,
    selectedOptions: labels,
    selectedOptionIds: item.selectedOptionIds,
  };
  if (custom.originalExtra === 0 && custom.discountedExtra === 0) {
    return baseWithLabels;
  }
  const nextUnit = baseWithLabels.unitPrice + custom.discountedExtra;
  const nextOrigUnit =
    (baseWithLabels.originalUnitPrice ?? baseWithLabels.unitPrice) +
    custom.originalExtra;
  return {
    ...baseWithLabels,
    unitPrice: nextUnit,
    finalUnitPrice: nextUnit,
    originalUnitPrice: nextOrigUnit,
    discountAmount: nextOrigUnit - nextUnit,
    toppingDiscountAmount:
      (baseWithLabels.toppingDiscountAmount ?? 0) +
      (custom.originalExtra - custom.discountedExtra),
    lineTotal: nextUnit * baseWithLabels.quantity,
    ...(baseWithLabels.priceBreakdown
      ? {
          priceBreakdown: {
            ...baseWithLabels.priceBreakdown,
            extraToppingCharges:
              baseWithLabels.priceBreakdown.extraToppingCharges +
              custom.discountedExtra,
            unitPrice:
              baseWithLabels.priceBreakdown.unitPrice + custom.discountedExtra,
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
