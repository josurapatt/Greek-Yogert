import { granolaFlavorIdsByName, platformExtraToppingIds } from "./data";
import { productSelectedOptionLimits } from "./customerRequestPolicy";
import {
  allowedProductOptionChoices,
  isOptionChoiceAvailable,
  selectedChoicesByEffectiveGroup,
  validateCatalogueSelection,
} from "./optionCatalogue";
import type {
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

export function formatThaiDateTime(value?: string): string {
  if (!value) return "-";
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: "Asia/Bangkok",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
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

export function packagingSurchargePerUnit(
  channel: OrderChannel,
  packaging: ToppingPackaging,
): number {
  return packaging === "separated" && getChannelGroup(channel) === "platform"
    ? 5
    : 0;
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
  if (channel === "หน้าร้าน")
    return product.channelPrices?.[channel] ?? product.price;
  if (channel === "Openchat")
    return (
      product.channelPrices?.Openchat ??
      product.channelPrices?.["หน้าร้าน"] ??
      product.price
    );
  if (channel === "Grab")
    return (
      product.channelPrices?.Grab ??
      product.channelPrices?.Lineman ??
      product.price
    );
  return product.channelPrices?.Lineman ?? product.price;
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
      allowedExtraToppingIds: platformExtraToppingIds,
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

export function calculatePriceBreakdown(
  product: Product,
  selectedIds: string[],
  available: Topping[],
  channel: OrderChannel,
  optionGroups?: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
): PriceBreakdown {
  const basePrice = getProductPrice(product, channel);
  if (optionGroups) {
    const rules = getChannelRules(product, channel);
    let premiumIncludedSurcharge = 0;
    let extraToppingCharges = 0;
    selectedChoicesByEffectiveGroup(product, selectedIds, optionGroups).forEach(
      ({ group, choices }) => {
        if (group.pricingMode === "choice-surcharge") {
          extraToppingCharges += choices.reduce(
            (sum, choice) =>
              sum + getChoiceSurcharge(choice, choiceSurchargeChannel),
            0,
          );
          return;
        }
        choices.forEach((choice, index) => {
          const premium = choice.classification === "premium";
          if (index < group.minSelections)
            premiumIncludedSurcharge += premium
              ? rules.premiumIncludedSurcharge
              : 0;
          else if (rules.allowedExtraToppingIds.includes(choice.id))
            extraToppingCharges += premium
              ? rules.extraPremiumPrice
              : rules.extraNormalPrice;
        });
      },
    );
    return {
      basePrice,
      premiumIncludedSurcharge,
      extraToppingCharges,
      unitPrice: basePrice + premiumIncludedSurcharge + extraToppingCharges,
    };
  }
  if (product.optionMode !== "toppings")
    return {
      basePrice,
      premiumIncludedSurcharge: 0,
      extraToppingCharges: 0,
      unitPrice: basePrice,
    };
  const rules = getChannelRules(product, channel);
  let premiumIncludedSurcharge = 0;
  let extraToppingCharges = 0;
  selectedIds.forEach((id, index) => {
    const topping = available.find((entry) => entry.id === id);
    if (!topping) return;
    const premium = product.premiumToppingIds
      ? product.premiumToppingIds.includes(id)
      : topping.premium;
    if (index < product.includedToppings)
      premiumIncludedSurcharge += premium ? rules.premiumIncludedSurcharge : 0;
    else if (rules.allowedExtraToppingIds.includes(id))
      extraToppingCharges += premium
        ? rules.extraPremiumPrice
        : rules.extraNormalPrice;
  });
  return {
    basePrice,
    premiumIncludedSurcharge,
    extraToppingCharges,
    unitPrice: basePrice + premiumIncludedSurcharge + extraToppingCharges,
  };
}

export function calculateUnitPrice(
  product: Product,
  selectedIds: string[],
  available: Topping[],
  channel: OrderChannel = "หน้าร้าน",
  optionGroups?: OptionGroup[],
  choiceSurchargeChannel: ChoiceSurchargeChannel = channel,
): number {
  return calculatePriceBreakdown(
    product,
    selectedIds,
    available,
    channel,
    optionGroups,
    choiceSurchargeChannel,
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
    if (issue.code === "maximum")
      return `เลือกตัวเลือกได้ไม่เกิน ${productSelectedOptionLimits(product, optionGroups).maximum} อย่าง`;
    if (issue.code === "minimum")
      return `กรุณาเลือกตัวเลือกอย่างน้อย ${productSelectedOptionLimits(product, optionGroups).minimum} อย่าง`;
    if (issue.code === "duplicate")
      return "ช่องทางนี้ไม่อนุญาตให้เลือกตัวเลือกซ้ำ";
    if (issue.code === "channel-extra")
      return "ช่องทางนี้เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ";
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
    const unsupported = selectedIds
      .slice(product.includedToppings)
      .find((id) => !rules.allowedExtraToppingIds.includes(id));
    if (unsupported) return "ช่องทางนี้เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ";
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
): CartItem {
  const packaging = normalizeToppingPackaging(item.toppingPackaging);
  const packagingSurcharge = packagingSurchargePerUnit(channel, packaging);
  let priceBreakdown: PriceBreakdown;
  let validationError: string | null;
  try {
    priceBreakdown = calculatePriceBreakdown(
      product,
      item.selectedOptionIds,
      available,
      channel,
      optionGroups,
      choiceSurchargeChannel,
    );
    const packagingValueError = isValidToppingPackaging(item.toppingPackaging)
      ? null
      : "รูปแบบท็อปปิ้งไม่ถูกต้อง";
    const packagingError =
      packaging === "separated"
        ? separatedPackagingAvailabilityError(product, availability)
        : null;
    const unavailable = item.selectedOptionIds.flatMap((id, index) =>
      isSelectionAvailable(product, id, availability, optionGroups)
        ? []
        : [
            item.selectedOptions[index] ??
              available.find((entry) => entry.id === id)?.name ??
              id,
          ],
    );
    validationError = unavailable.length
      ? `หมด: ${unavailable.join(", ")}`
      : (validateSelection(
          product,
          item.selectedOptionIds,
          channel,
          availability,
          optionGroups,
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
  const unitPrice = priceBreakdown.unitPrice + packagingSurcharge;
  const priced: CartItem = {
    ...item,
    productName: product.name,
    basePrice: priceBreakdown.basePrice,
    selectedChannel: channel,
    priceBreakdown,
    unitPrice,
    toppingPackaging: packaging,
    toppingPackagingLabel: toppingPackagingLabels[packaging],
    packagingSurchargePerUnit: packagingSurcharge,
    packagingSurchargeTotal: packagingSurcharge * item.quantity,
    lineTotal: unitPrice * item.quantity,
  };
  if (validationError) priced.validationError = validationError;
  else delete priced.validationError;
  return priced;
}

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
  if (
    Object.prototype.hasOwnProperty.call(patch, "validationError") &&
    !patch.validationError
  )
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
): CartItem[] {
  const priced = repriceCartItems(
    items,
    products,
    channel,
    available,
    availability,
    optionGroups,
    choiceSurchargeChannel,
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

export function createOrder(
  draft: OrderDraft,
  id: string,
  queueNumber: string,
  userId?: string,
): ShopOrder {
  const now = new Date().toISOString();
  const items = draft.items.map((item) => {
    const packaging = normalizeToppingPackaging(item.toppingPackaging);
    const packagingSurcharge =
      item.packagingSurchargePerUnit ??
      packagingSurchargePerUnit(draft.channel, packaging);
    const snapshot = {
      ...item,
      selectedChannel: item.selectedChannel ?? draft.channel,
      toppingPackaging: packaging,
      toppingPackagingLabel:
        item.toppingPackagingLabel ?? toppingPackagingLabels[packaging],
      packagingSurchargePerUnit: packagingSurcharge,
      packagingSurchargeTotal: packagingSurcharge * item.quantity,
      lineTotal: item.unitPrice * item.quantity,
    };
    delete snapshot.validationError;
    if (snapshot.priceBreakdown === undefined) delete snapshot.priceBreakdown;
    return snapshot;
  });
  const totals = orderTotals(items, draft.discount);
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
    createdAt: now,
    updatedAt: now,
  };
  if (userId) order.createdBy = userId;
  return order;
}

export const money = (value: number) =>
  new Intl.NumberFormat("th-TH", {
    style: "currency",
    currency: "THB",
    maximumFractionDigits: 0,
  }).format(value);
