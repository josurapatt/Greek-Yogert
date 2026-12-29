import { granolaFlavorIdsByName } from "./data";
import { productSelectedOptionLimits } from "./customerRequestPolicy";
import {
  allowedProductOptionChoices,
  effectiveProductOptionGroups,
  isOptionChoiceAvailable,
  mergeOptionGroupsWithFallback,
  selectedChoicesByEffectiveGroup,
  validateCatalogueSelection,
} from "./optionCatalogue";
import {
  getEffectiveBasePrice,
  resolveChoicePromotion,
  resolveProductPromotion,
  toPromotionChannel,
} from "./utils/discountPricing";
import type {
  AppliedPromotionSnapshot,
  CartItem,
  ChannelGroup,
  ChannelToppingRules,
  ChoiceSurchargeChannel,
  OptionChoice,
  OrderChannel,
  OrderDraft,
  OptionGroup,
  PaymentMethod,
  PriceBreakdown,
  Product,
  PromotionsSettings,
  PublicSeparatedPackagingPricing,
  SeparatedPackagingPricing,
  ShopOrder,
  Topping,
  ToppingAvailability,
  ToppingPackaging,
} from "./types";

export function getChoiceSurcharge(
  choice: OptionChoice,
  channel: ChoiceSurchargeChannel,
): number {
  const overrides = choice.channelSurcharges;
  if (channel === "customerQr")
    return overrides?.customerQr ?? overrides?.["หน้าร้าน"] ?? choice.surcharge;
  if (channel === "Openchat")
    return overrides?.Openchat ?? overrides?.["หน้าร้าน"] ?? choice.surcharge;
  if (channel === "Grab")
    return overrides?.Grab ?? overrides?.Lineman ?? choice.surcharge;
  return overrides?.[channel] ?? choice.surcharge;
}

export const cataloguePricingUnavailableError =
  "ไม่สามารถโหลดข้อมูลตัวเลือกและราคาได้ในขณะนี้ กรุณารอสักครู่หรือรีโหลดหน้าแล้วลองใหม่";

export function getChoiceSurchargeHint(
  choice: OptionChoice,
  channel: ChoiceSurchargeChannel,
): string {
  const overrides = choice.channelSurcharges;
  if (
    (channel === "customerQr" || channel === "Openchat") &&
    overrides?.["หน้าร้าน"] !== undefined
  )
    return `ใช้ราคาหน้าร้าน ${overrides["หน้าร้าน"]} บาท`;
  if (channel === "Grab" && overrides?.Lineman !== undefined)
    return `ใช้ราคา LINE MAN ${overrides.Lineman} บาท`;
  return `ใช้ค่าเริ่มต้น ${choice.surcharge} บาท`;
}

/** Choice surcharge channel to use when (re)pricing a Staff order. */
export function orderSurchargeChannel(
  order: Pick<ShopOrder, "pricingSource"> | null | undefined,
  channel: OrderChannel,
): ChoiceSurchargeChannel {
  return order?.pricingSource === "customerQr" && channel === "หน้าร้าน"
    ? "customerQr"
    : channel;
}

const bangkokDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function businessDate(date = new Date()): string {
  return bangkokDateFormatter.format(date);
}

const thaiDateTimeFormatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatThaiDateTime(value?: string): string {
  if (!value) return "-";
  return thaiDateTimeFormatter.format(new Date(value));
}

export const orderChannels: OrderChannel[] = [
  "หน้าร้าน",
  "Openchat",
  "Lineman",
  "Grab",
];
export const channelLabels: Record<OrderChannel, string> = {
  หน้าร้าน: "หน้าร้าน",
  Openchat: "OpenChat",
  Lineman: "LINE MAN",
  Grab: "Grab",
};
export const paymentMethodLabels: Record<PaymentMethod, string> = {
  สด: "สด",
  โอน: "โอน",
  โครงการ: "โครงการ",
  Platform: "Platform",
};
export const separatedPackagingAvailabilityId = "separated-topping-packaging";
export const toppingPackagingLabels: Record<ToppingPackaging, string> = {
  included: "ใส่ท็อปปิ้งเลย",
  separated: "แยกท็อปปิ้ง",
};

export function normalizeToppingPackaging(value?: unknown): ToppingPackaging {
  return value === "separated" ? "separated" : "included";
}

export function isValidToppingPackaging(value?: unknown): boolean {
  return value === undefined || value === "included" || value === "separated";
}

export function toppingPackagingLabel(
  item: Pick<CartItem, "toppingPackaging" | "toppingPackagingLabel">,
): string {
  return (
    item.toppingPackagingLabel ??
    toppingPackagingLabels[normalizeToppingPackaging(item.toppingPackaging)]
  );
}

export function productSupportsSeparatedPackaging(product: Product): boolean {
  return product.supportsSeparatedToppingPackaging !== false;
}

export function separatedPackagingAvailabilityError(
  product: Product,
  availability: ToppingAvailability = {},
): string | null {
  if (availability[separatedPackagingAvailabilityId] === false)
    return "แยกท็อปปิ้งหมดชั่วคราว";
  if (!productSupportsSeparatedPackaging(product))
    return "สินค้านี้ไม่รองรับแยกท็อปปิ้ง";
  return null;
}

export const DEFAULT_PACKAGING_PRICING: SeparatedPackagingPricing = {
  walkInQr: 0,
  lineman: 5,
  grab: 5,
};

export const DEFAULT_PUBLIC_PACKAGING_PRICING: PublicSeparatedPackagingPricing = {
  schemaVersion: 1,
  walkInQr: 0,
};

function isValidPackagingFee(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 5000
  );
}

export function normalizePackagingPricing(
  raw: unknown,
): SeparatedPackagingPricing {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_PACKAGING_PRICING };
  }
  const obj = raw as Record<string, unknown>;
  const walkInQr = isValidPackagingFee(obj.walkInQr)
    ? obj.walkInQr
    : DEFAULT_PACKAGING_PRICING.walkInQr;
  const lineman = isValidPackagingFee(obj.lineman)
    ? obj.lineman
    : DEFAULT_PACKAGING_PRICING.lineman;
  const grab = isValidPackagingFee(obj.grab)
    ? obj.grab
    : DEFAULT_PACKAGING_PRICING.grab;
  return {
    walkInQr,
    lineman,
    grab,
    ...(typeof obj.updatedAt === "string" && obj.updatedAt
      ? { updatedAt: obj.updatedAt }
      : {}),
  };
}

export function validatePackagingPricing(
  pricing: SeparatedPackagingPricing,
): string[] {
  const errors: string[] = [];
  const entries: Array<[string, number]> = [
    ["หน้าร้าน / QR / OpenChat", pricing.walkInQr],
    ["LINE MAN", pricing.lineman],
    ["Grab", pricing.grab],
  ];
  for (const [label, value] of entries) {
    if (!isValidPackagingFee(value)) {
      errors.push(`${label}: ราคาแยกท็อปปิ้งต้องเป็นจำนวนเต็มตั้งแต่ 0 ถึง 5,000 บาท`);
    }
  }
  return errors;
}

export function toPublicPackagingPricing(
  pricing?: SeparatedPackagingPricing,
): PublicSeparatedPackagingPricing {
  const normalized = normalizePackagingPricing(pricing);
  return {
    schemaVersion: 1,
    walkInQr: normalized.walkInQr,
  };
}

export function normalizePublicPackagingPricing(
  raw: unknown,
): PublicSeparatedPackagingPricing {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_PUBLIC_PACKAGING_PRICING };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1 || !isValidPackagingFee(obj.walkInQr)) {
    return { ...DEFAULT_PUBLIC_PACKAGING_PRICING };
  }
  return {
    schemaVersion: 1,
    walkInQr: obj.walkInQr,
  };
}

export function publicPackagingPricingToSettings(
  raw: unknown,
): SeparatedPackagingPricing {
  const pub = normalizePublicPackagingPricing(raw);
  return {
    walkInQr: pub.walkInQr,
    lineman: DEFAULT_PACKAGING_PRICING.lineman,
    grab: DEFAULT_PACKAGING_PRICING.grab,
  };
}

export function packagingSurchargePerUnit(
  channel: OrderChannel,
  packaging: ToppingPackaging,
  packagingPricing?: SeparatedPackagingPricing,
): number {
  if (packaging !== "separated") return 0;
  const pricing = normalizePackagingPricing(packagingPricing);
  if (channel === "Lineman") return pricing.lineman;
  if (channel === "Grab") return pricing.grab;
  return pricing.walkInQr;
}

export function paymentMethodLabel(value?: string): string {
  return value && value in paymentMethodLabels
    ? paymentMethodLabels[value as PaymentMethod]
    : "ไม่ระบุ";
}

export function orderPaymentMethods(order: ShopOrder): PaymentMethod[] {
  const lineMethods = order.items.flatMap((item) =>
    item.paymentMethod ? [item.paymentMethod] : [],
  );
  const methods = lineMethods.length
    ? lineMethods
    : order.paymentMethods?.length
      ? order.paymentMethods
      : order.paymentMethod
        ? [order.paymentMethod]
        : [];
  return [...new Set(methods)];
}

export function orderPaymentLabel(order: ShopOrder): string {
  const methods = orderPaymentMethods(order);
  return methods.length
    ? methods.map(paymentMethodLabel).join(" + ")
    : paymentMethodLabel();
}

export function paymentMethodsForChannel(
  channel: OrderChannel,
): PaymentMethod[] {
  return getChannelGroup(channel) === "platform"
    ? ["Platform"]
    : ["สด", "โอน", "โครงการ"];
}

export function normalizePaymentMethod(
  channel: OrderChannel,
  current?: PaymentMethod,
): PaymentMethod {
  const allowed = paymentMethodsForChannel(channel);
  return current && allowed.includes(current) ? current : allowed[0];
}

export function validatePaymentMethod(
  channel: OrderChannel,
  paymentMethod: PaymentMethod,
): string | null {
  return paymentMethodsForChannel(channel).includes(paymentMethod)
    ? null
    : "วิธีชำระเงินไม่ตรงกับช่องทางการขาย";
}

export function availabilityIdForSelection(
  product: Product,
  selectionId: string,
  optionGroups?: OptionGroup[],
): string {
  if (optionGroups) {
    try {
      const entry = allowedProductOptionChoices(product, optionGroups, {
        includeInactive: true,
      }).find(({ choice }) => choice.id === selectionId);
      if (entry) return entry.choice.availabilityId ?? entry.choice.id;
    } catch {
      return selectionId;
    }
  }
  return product.optionMode === "granola"
    ? (granolaFlavorIdsByName[selectionId] ?? selectionId)
    : selectionId;
}

export function isSelectionAvailable(
  product: Product,
  selectionId: string,
  availability: ToppingAvailability = {},
  optionGroups?: OptionGroup[],
): boolean {
  if (optionGroups) {
    try {
      const entry = allowedProductOptionChoices(product, optionGroups, {
        includeInactive: true,
      }).find(({ choice }) => choice.id === selectionId);
      return entry
        ? isOptionChoiceAvailable(entry.choice, availability)
        : false;
    } catch {
      return false;
    }
  }
  return (
    availability[
      availabilityIdForSelection(product, selectionId, optionGroups)
    ] !== false
  );
}

export function getChannelGroup(channel: OrderChannel): ChannelGroup {
  return channel === "Lineman" || channel === "Grab"
    ? "platform"
    : "storefront";
}

export function getProductPrice(
  product: Product,
  channel: OrderChannel,
): number {
  return getEffectiveBasePrice(product, channel);
}

export function getChannelRules(
  product: Product,
  channel: OrderChannel,
): ChannelToppingRules {
  const group = getChannelGroup(channel);
  const configured = product.channelRules?.[group];
  if (configured) return configured;
  if (group === "platform")
    return {
      allowDuplicateToppings: false,
      premiumIncludedSurcharge: 10,
      allowedExtraToppingIds: product.availableToppingIds,
      extraNormalPrice: 10,
      extraPremiumPrice: 10,
    };
  return {
    allowDuplicateToppings: true,
    premiumIncludedSurcharge: product.premiumIncludedSurcharge,
    allowedExtraToppingIds: product.availableToppingIds,
    extraNormalPrice: product.extraNormalPrice,
    extraPremiumPrice: product.extraPremiumPrice,
  };
}

export interface DiscountedPriceBreakdownResult {
  breakdown: PriceBreakdown;
  originalBreakdown: PriceBreakdown;
  baseDiscountAmount: number;
  toppingDiscountAmount: number;
  discountAmount: number;
  appliedPromotion: AppliedPromotionSnapshot;
}

export function calculateDiscountedPriceBreakdown(
  product: Product,
  selectedIds: string[],
  available: Topping[],
  channel: OrderChannel,
  optionGroups?: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now: Date | string | number = new Date(),
): DiscountedPriceBreakdownResult {
  const baseResolution = resolveProductPromotion(
    product,
    channel,
    promotions,
    now,
  );
  const originalBasePrice = baseResolution.originalPrice;
  const discountedBasePrice = baseResolution.finalPrice;
  const baseDiscountAmount = baseResolution.discountAmount;
  let originalPremiumIncludedSurcharge = 0;
  let discountedPremiumIncludedSurcharge = 0;
  let originalExtraToppingCharges = 0;
  let discountedExtraToppingCharges = 0;
  let firstChoicePromotion: AppliedPromotionSnapshot | undefined;

  const trackChoiceDiscount = (
    choiceId: string,
    charge: number,
    availabilityId?: string,
  ): number => {
    if (charge <= 0) return 0;
    const promoKey =
      availabilityId && promotions?.choicePromotions?.[availabilityId]
        ? availabilityId
        : choiceId;
    const resolved = resolveChoicePromotion(
      promoKey,
      charge,
      channel,
      promotions,
      now,
    );
    if (
      !firstChoicePromotion &&
      resolved.appliedPromotion.source !== "none"
    ) {
      firstChoicePromotion = resolved.appliedPromotion;
    }
    return resolved.finalPrice;
  };

  if (optionGroups) {
    const rules = getChannelRules(product, channel);
    selectedChoicesByEffectiveGroup(product, selectedIds, optionGroups).forEach(
      ({ group, choices }) => {
        if (group.pricingMode === "choice-surcharge") {
          choices.forEach((choice) => {
            const charge = getChoiceSurcharge(choice, choiceSurchargeChannel);
            originalExtraToppingCharges += charge;
            discountedExtraToppingCharges += trackChoiceDiscount(
              choice.id,
              charge,
              choice.availabilityId,
            );
          });
          return;
        }
        choices.forEach((choice, index) => {
          const premium = choice.classification === "premium";
          if (index < group.minSelections) {
            const charge = premium ? rules.premiumIncludedSurcharge : 0;
            originalPremiumIncludedSurcharge += charge;
            discountedPremiumIncludedSurcharge += trackChoiceDiscount(
              choice.id,
              charge,
              choice.availabilityId,
            );
          } else {
            const charge = premium
              ? rules.extraPremiumPrice
              : rules.extraNormalPrice;
            originalExtraToppingCharges += charge;
            discountedExtraToppingCharges += trackChoiceDiscount(
              choice.id,
              charge,
              choice.availabilityId,
            );
          }
        });
      },
    );
  } else if (product.optionMode === "toppings") {
    const rules = getChannelRules(product, channel);
    selectedIds.forEach((id, index) => {
      const topping = available.find((entry) => entry.id === id);
      if (!topping) return;
      const premium = product.premiumToppingIds
        ? product.premiumToppingIds.includes(id)
        : topping.premium;
      if (index < product.includedToppings) {
        const charge = premium ? rules.premiumIncludedSurcharge : 0;
        originalPremiumIncludedSurcharge += charge;
        discountedPremiumIncludedSurcharge += trackChoiceDiscount(id, charge);
      } else {
        const charge = premium
          ? rules.extraPremiumPrice
          : rules.extraNormalPrice;
        originalExtraToppingCharges += charge;
        discountedExtraToppingCharges += trackChoiceDiscount(id, charge);
      }
    });
  }

  const originalBreakdown: PriceBreakdown = {
    basePrice: originalBasePrice,
    premiumIncludedSurcharge: originalPremiumIncludedSurcharge,
    extraToppingCharges: originalExtraToppingCharges,
    unitPrice:
      originalBasePrice +
      originalPremiumIncludedSurcharge +
      originalExtraToppingCharges,
  };
  const breakdown: PriceBreakdown = {
    basePrice: discountedBasePrice,
    premiumIncludedSurcharge: discountedPremiumIncludedSurcharge,
    extraToppingCharges: discountedExtraToppingCharges,
    unitPrice:
      discountedBasePrice +
      discountedPremiumIncludedSurcharge +
      discountedExtraToppingCharges,
  };
  const toppingDiscountAmount =
    originalPremiumIncludedSurcharge -
    discountedPremiumIncludedSurcharge +
    (originalExtraToppingCharges - discountedExtraToppingCharges);
  const discountAmount = originalBreakdown.unitPrice - breakdown.unitPrice;
  const appliedPromotion =
    baseResolution.appliedPromotion.source !== "none"
      ? baseResolution.appliedPromotion
      : (firstChoicePromotion ?? baseResolution.appliedPromotion);

  return {
    breakdown,
    originalBreakdown,
    baseDiscountAmount,
    toppingDiscountAmount,
    discountAmount,
    appliedPromotion,
  };
}

export function calculatePriceBreakdown(
  product: Product,
  selectedIds: string[],
  available: Topping[],
  channel: OrderChannel,
  optionGroups?: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now?: Date | string | number,
): PriceBreakdown {
  return calculateDiscountedPriceBreakdown(
    product,
    selectedIds,
    available,
    channel,
    optionGroups,
    choiceSurchargeChannel,
    promotions,
    now,
  ).breakdown;
}

export function calculateUnitPrice(
  product: Product,
  selectedIds: string[],
  available: Topping[],
  channel: OrderChannel = "หน้าร้าน",
  optionGroups?: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now?: Date | string | number,
): number {
  return calculatePriceBreakdown(
    product,
    selectedIds,
    available,
    channel,
    optionGroups,
    choiceSurchargeChannel,
    promotions,
    now,
  ).unitPrice;
}

export function validateSelection(
  product: Product,
  selectedIds: string[],
  channel: OrderChannel = "หน้าร้าน",
  availability: ToppingAvailability = {},
  optionGroups?: OptionGroup[],
): string | null {
  if (optionGroups) {
    const issue = validateCatalogueSelection(
      product,
      selectedIds,
      optionGroups,
      availability,
      getChannelRules(product, channel),
    );
    if (!issue) return null;
    const issueGroup = issue.groupId
      ? effectiveProductOptionGroups(product, optionGroups).find(
          (group) => group.id === issue.groupId,
        )
      : undefined;
    if (issue.code === "maximum") {
      if (issueGroup)
        return `เลือกตัวเลือกในกลุ่ม ${issueGroup.displayName} ได้ไม่เกิน ${issueGroup.maxSelections} อย่าง`;
      return `เลือกตัวเลือกได้ไม่เกิน ${productSelectedOptionLimits(product, optionGroups).maximum} อย่าง`;
    }
    if (issue.code === "minimum") {
      if (issueGroup)
        return `กรุณาเลือกตัวเลือกในกลุ่ม ${issueGroup.displayName} อย่างน้อย ${issueGroup.minSelections} อย่าง`;
      return `กรุณาเลือกตัวเลือกอย่างน้อย ${productSelectedOptionLimits(product, optionGroups).minimum} อย่าง`;
    }
    if (issue.code === "duplicate")
      return "ช่องทางนี้ไม่อนุญาตให้เลือกตัวเลือกซ้ำ";
    if (issue.code === "unavailable-choice")
      return "ตัวเลือกที่เลือกหมด กรุณาเลือกใหม่";
    return issue.message;
  }
  const optionLimits = productSelectedOptionLimits(product, optionGroups);
  if (selectedIds.length > optionLimits.maximum)
    return `เลือกตัวเลือกได้ไม่เกิน ${optionLimits.maximum} อย่าง`;
  if (product.optionMode === "granola" && selectedIds.length !== 1)
    return "กรุณาเลือกรสกราโนล่า 1 รส";
  if (
    product.optionMode === "toppings" &&
    selectedIds.length < product.includedToppings
  )
    return `กรุณาเลือกท็อปปิ้งอย่างน้อย ${product.includedToppings} อย่าง`;
  if (
    selectedIds.some((id) => !isSelectionAvailable(product, id, availability))
  )
    return "ตัวเลือกที่เลือกหมด กรุณาเลือกใหม่";
  if (product.optionMode === "toppings") {
    const rules = getChannelRules(product, channel);
    if (
      !rules.allowDuplicateToppings &&
      new Set(selectedIds).size !== selectedIds.length
    )
      return "ช่องทางนี้ไม่อนุญาตให้เลือกท็อปปิ้งซ้ำ";
  }
  return null;
}

export function priceCartItem(
  item: CartItem,
  product: Product,
  channel: OrderChannel,
  available: Topping[],
  availability: ToppingAvailability = {},
  optionGroups?: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now?: Date | string | number,
  packagingPricing?: SeparatedPackagingPricing,
): CartItem {
  const packaging = normalizeToppingPackaging(item.toppingPackaging);
  const packagingSurcharge = packagingSurchargePerUnit(
    channel,
    packaging,
    packagingPricing,
  );
  let discounted: DiscountedPriceBreakdownResult;
  let validationError: string | null;
  try {
    const mergedOptionGroups = optionGroups
      ? mergeOptionGroupsWithFallback(optionGroups)
      : undefined;
    const effectiveOptionGroups = mergedOptionGroups
      ? effectiveProductOptionGroups(product, mergedOptionGroups)
      : undefined;
    const allowedChoices = effectiveOptionGroups
      ? new Map(
          effectiveOptionGroups.flatMap((group) =>
            group.choices.map((choice) => [choice.id, choice] as const),
          ),
        )
      : undefined;
    discounted = calculateDiscountedPriceBreakdown(
      product,
      item.selectedOptionIds,
      available,
      channel,
      mergedOptionGroups,
      choiceSurchargeChannel,
      promotions,
      now,
    );
    const packagingValueError = isValidToppingPackaging(item.toppingPackaging)
      ? null
      : "รูปแบบท็อปปิ้งไม่ถูกต้อง";
    const packagingError =
      packaging === "separated"
        ? separatedPackagingAvailabilityError(product, availability)
        : null;
    const unavailable = item.selectedOptionIds.flatMap((id, index) => {
      const choice = allowedChoices?.get(id);
      const selectionAvailable = effectiveOptionGroups
        ? Boolean(choice && isOptionChoiceAvailable(choice, availability))
        : isSelectionAvailable(product, id, availability);
      return selectionAvailable
        ? []
        : [
            item.selectedOptions[index] ??
              available.find((entry) => entry.id === id)?.name ??
              id,
          ];
    });
    validationError = unavailable.length
      ? `หมด: ${unavailable.join(", ")}`
      : (validateSelection(
          product,
          item.selectedOptionIds,
          channel,
          availability,
          mergedOptionGroups,
        ) ??
        packagingValueError ??
        packagingError);
  } catch {
    const basePrice = getProductPrice(product, channel);
    const unitPrice =
      Number.isFinite(item.unitPrice) && item.unitPrice >= 0
        ? item.unitPrice
        : basePrice + packagingSurcharge;
    return {
      ...item,
      productName: product.name,
      basePrice,
      selectedChannel: channel,
      unitPrice,
      toppingPackaging: packaging,
      toppingPackagingLabel: toppingPackagingLabels[packaging],
      packagingSurchargePerUnit: packagingSurcharge,
      packagingSurchargeTotal: packagingSurcharge * item.quantity,
      lineTotal: unitPrice * item.quantity,
      validationError: cataloguePricingUnavailableError,
    };
  }
  const priceBreakdown = discounted.breakdown;
  const originalUnitPrice =
    discounted.originalBreakdown.unitPrice + packagingSurcharge;
  const finalUnitPrice = priceBreakdown.unitPrice + packagingSurcharge;
  const discountAmount = originalUnitPrice - finalUnitPrice;
  const priced: CartItem = {
    ...item,
    productName: product.name,
    basePrice: priceBreakdown.basePrice,
    selectedChannel: channel,
    priceBreakdown,
    unitPrice: finalUnitPrice,
    toppingPackaging: packaging,
    toppingPackagingLabel: toppingPackagingLabels[packaging],
    packagingSurchargePerUnit: packagingSurcharge,
    packagingSurchargeTotal: packagingSurcharge * item.quantity,
    lineTotal: finalUnitPrice * item.quantity,
  };
  if (discountAmount > 0) {
    priced.originalUnitPrice = originalUnitPrice;
    priced.discountAmount = discountAmount;
    priced.finalUnitPrice = finalUnitPrice;
    priced.appliedPromotion = discounted.appliedPromotion;
  } else {
    delete priced.originalUnitPrice;
    delete priced.discountAmount;
    delete priced.finalUnitPrice;
    delete priced.appliedPromotion;
  }
  delete priced.baseOriginalPrice;
  delete priced.baseDiscountAmount;
  delete priced.toppingDiscountAmount;
  if (validationError) priced.validationError = validationError;
  else delete priced.validationError;
  return priced;
}

const cartItemPromoSnapshotKeys = [
  "validationError",
  "originalUnitPrice",
  "discountAmount",
  "finalUnitPrice",
  "appliedPromotion",
] as const;

export function applyCartItemUpdate(
  item: CartItem,
  patch: Partial<CartItem>,
): CartItem {
  const quantity = patch.quantity ?? item.quantity;
  const unitPrice = patch.unitPrice ?? item.unitPrice;
  const packagingSurcharge =
    patch.packagingSurchargePerUnit ?? item.packagingSurchargePerUnit ?? 0;
  const updated: CartItem = {
    ...item,
    ...patch,
    lineTotal: unitPrice * quantity,
    packagingSurchargeTotal: packagingSurcharge * quantity,
  };
  const has = (key: keyof CartItem) =>
    Object.prototype.hasOwnProperty.call(patch, key);
  if (has("priceBreakdown")) {
    for (const key of [
      ...cartItemPromoSnapshotKeys,
      "priceBreakdown",
    ] as const) {
      if (!has(key) || patch[key] === undefined)
        delete (updated as unknown as Record<string, unknown>)[key];
      else
        (updated as unknown as Record<string, unknown>)[key] = patch[key];
    }
  } else {
    for (const key of [...cartItemPromoSnapshotKeys, "priceBreakdown"] as const) {
      if (has(key) && patch[key] === undefined)
        delete (updated as unknown as Record<string, unknown>)[key];
    }
  }
  if (has("validationError") && !updated.validationError)
    delete updated.validationError;
  return updated;
}

export function repriceCartItems(
  items: CartItem[],
  products: Product[],
  channel: OrderChannel,
  available: Topping[],
  availability: ToppingAvailability = {},
  optionGroups?: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now?: Date | string | number,
  packagingPricing?: SeparatedPackagingPricing,
): CartItem[] {
  return items.map((item) => {
    const product = products.find((entry) => entry.id === item.productId);
    return product
      ? priceCartItem(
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
        )
      : {
          ...item,
          selectedChannel: channel,
          validationError: "ไม่พบสินค้านี้ในเมนูปัจจุบัน",
        };
  });
}

export function prepareOrderItems(
  items: CartItem[],
  products: Product[],
  channel: OrderChannel,
  available: Topping[],
  availability: ToppingAvailability = {},
  optionGroups?: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
  promotions?: PromotionsSettings,
  now?: Date | string | number,
  packagingPricing?: SeparatedPackagingPricing,
): CartItem[] {
  const priced = repriceCartItems(
    items,
    products,
    channel,
    available,
    availability,
    optionGroups,
    choiceSurchargeChannel,
    promotions,
    now,
    packagingPricing,
  );
  const invalid = priced.find((item) => item.validationError);
  if (invalid)
    throw new Error(`${invalid.productName}: ${invalid.validationError}`);
  return priced.map((item) => {
    const prepared = {
      ...item,
      selectedChannel: channel,
      lineTotal: item.unitPrice * item.quantity,
      packagingSurchargeTotal:
        (item.packagingSurchargePerUnit ?? 0) * item.quantity,
    };
    delete prepared.validationError;
    return prepared;
  });
}

export function orderTotals(items: CartItem[], discount = 0) {
  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  const safeDiscount = Math.max(0, Math.min(discount, subtotal));
  return { subtotal, discount: safeDiscount, total: subtotal - safeDiscount };
}

export function nextLocalQueue(
  orders: ShopOrder[],
  date = businessDate(),
): { sequence: number; id: string; queue: string } {
  const sequence =
    orders
      .filter((order) => order.businessDate === date)
      .reduce(
        (max, order) =>
          Math.max(max, Number(order.queueNumber.replace(/\D/g, "")) || 0),
        0,
      ) + 1;
  const padded = String(sequence).padStart(3, "0");
  return {
    sequence,
    id: `${date.replaceAll("-", "")}-${padded}`,
    queue: `Q${padded}`,
  };
}

export function normalizeOrderItemsForSave(
  items: CartItem[],
  channel: OrderChannel,
): CartItem[] {
  return items.map((item) => {
    const packaging = normalizeToppingPackaging(item.toppingPackaging);
    const packagingSurcharge =
      item.packagingSurchargePerUnit ??
      packagingSurchargePerUnit(channel, packaging);
    const finalUnitPrice = item.unitPrice;
    const matchesPromoSnapshot =
      item.finalUnitPrice === item.unitPrice &&
      item.originalUnitPrice !== undefined &&
      item.appliedPromotion !== undefined;
    const originalUnitPrice = matchesPromoSnapshot
      ? (item.originalUnitPrice as number)
      : finalUnitPrice;
    const discountAmount = originalUnitPrice - finalUnitPrice;
    const appliedPromotion: AppliedPromotionSnapshot = matchesPromoSnapshot
      ? (item.appliedPromotion as AppliedPromotionSnapshot)
      : {
          source: "none",
          type: null,
          value: 0,
          channel: toPromotionChannel(item.selectedChannel ?? channel),
        };
    const snapshot: CartItem = {
      ...item,
      selectedChannel: item.selectedChannel ?? channel,
      toppingPackaging: packaging,
      toppingPackagingLabel:
        item.toppingPackagingLabel ?? toppingPackagingLabels[packaging],
      packagingSurchargePerUnit: packagingSurcharge,
      packagingSurchargeTotal: packagingSurcharge * item.quantity,
      lineTotal: finalUnitPrice * item.quantity,
      originalUnitPrice,
      discountAmount,
      finalUnitPrice,
      appliedPromotion,
    };
    delete snapshot.validationError;
    delete snapshot.paymentMethod;
    if (snapshot.priceBreakdown === undefined) delete snapshot.priceBreakdown;
    return snapshot;
  });
}

export function createOrder(
  draft: OrderDraft,
  id: string,
  queueNumber: string,
  userId?: string,
): ShopOrder {
  const now = new Date().toISOString();
  const items = normalizeOrderItemsForSave(draft.items, draft.channel);
  const totals = orderTotals(items, draft.discount);
  const originalSubtotal = items.reduce(
    (sum, item) => sum + (item.originalUnitPrice ?? item.unitPrice) * item.quantity,
    0,
  );
  const promoDiscountTotal = items.reduce(
    (sum, item) => sum + (item.discountAmount ?? 0) * item.quantity,
    0,
  );
  const order: ShopOrder = {
    id,
    queueNumber,
    businessDate: businessDate(new Date(now)),
    customerName: draft.customerName.trim() || "ลูกค้าทั่วไป",
    channel: draft.channel,
    paymentMethod: draft.paymentMethod,
    status: "pending",
    items,
    ...totals,
    originalSubtotal,
    promoDiscountTotal,
    createdAt: now,
    updatedAt: now,
  };
  if (userId) order.createdBy = userId;
  return order;
}

const thbCurrencyFormatter = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  maximumFractionDigits: 0,
});

export const money = (value: number) => thbCurrencyFormatter.format(value);
