export type OrderStatus = "pending" | "completed" | "cancelled";
export type OrderChannel = "หน้าร้าน" | "Openchat" | "Lineman" | "Grab";
export type ChoiceSurchargeChannel = OrderChannel | "customerQr";
export type PaymentMethod = "สด" | "โอน" | "โครงการ" | "Platform";
export type StaffPaymentMethod = Exclude<PaymentMethod, "Platform">;
export type ToppingPackaging = "included" | "separated";
export type ProductDisabledSource = "menu" | "availability";

export interface SeparatedPackagingPricing {
  walkInQr: number;
  lineman: number;
  grab: number;
  updatedAt?: string;
}

export interface PublicSeparatedPackagingPricing {
  schemaVersion: 1;
  walkInQr: number;
}
export type OptionMode = "none" | "granola" | "toppings";
export type ChannelGroup = "storefront" | "platform";

export type PromotionChannel = "walkInQr" | "lineman" | "grab";
export type DiscountType = "fixed_baht" | "percent";
export type PromotionScheduleMode = "manual" | "date_range";
export type AppliedPromotionSource = "store_default" | "item_override" | "none";

export interface ChannelDiscountConfig {
  enabled: boolean;
  type: DiscountType;
  value: number;
}

export interface PromotionSchedule {
  mode: PromotionScheduleMode;
  startDate?: string;
  endDate?: string;
}

export interface PromotionChannelMap {
  walkInQr?: ChannelDiscountConfig;
  lineman?: ChannelDiscountConfig;
  grab?: ChannelDiscountConfig;
}

export interface StorePromotionConfig {
  enabled: boolean;
  applyToToppings: boolean;
  schedule: PromotionSchedule;
  channels: PromotionChannelMap;
}

export interface ProductPromotionConfig {
  inheritStoreDiscount: boolean;
  overrideMode?: "none" | "custom";
  schedule?: PromotionSchedule;
  channels?: PromotionChannelMap;
}

export interface ChoicePromotionConfig {
  inheritStoreDiscount: boolean;
  overrideMode?: "none" | "custom";
  schedule?: PromotionSchedule;
  channels?: PromotionChannelMap;
}

export interface PromotionsSettings {
  storePromotion: StorePromotionConfig;
  choicePromotions: Record<string, ChoicePromotionConfig>;
  updatedAt?: string;
}

export interface PublicWalkInPromoRule {
  enabled: boolean;
  type: DiscountType;
  value: number;
  scheduleMode: PromotionScheduleMode;
  startDate?: string;
  endDate?: string;
}

export type PublicPromoOverrideEntry =
  | { mode: "none" }
  | { mode: "custom"; rule: PublicWalkInPromoRule };

export interface PublicPromotionsProjection {
  schemaVersion: 1;
  storePromotion: (PublicWalkInPromoRule & { applyToToppings: boolean }) | null;
  productOverrides: Record<string, PublicPromoOverrideEntry>;
  choiceOverrides: Record<string, PublicPromoOverrideEntry>;
}

export interface AppliedPromotionSnapshot {
  source: AppliedPromotionSource;
  type: DiscountType | null;
  value: number;
  channel: PromotionChannel;
}

export interface Topping {
  id: string;
  name: string;
  premium: boolean;
}
export type ToppingAvailability = Record<string, boolean>;

export interface ChannelToppingRules {
  allowDuplicateToppings: boolean;
  premiumIncludedSurcharge: number;
  allowedExtraToppingIds: string[];
  extraNormalPrice: number;
  extraPremiumPrice: number;
}

export type OptionChoiceClassification = "normal" | "premium";
export type OptionGroupPricingMode = "legacy-topping" | "choice-surcharge";

export interface OptionChoice {
  id: string;
  name: string;
  active: boolean;
  displayOrder: number;
  classification: OptionChoiceClassification;
  surcharge: number;
  channelSurcharges?: Partial<Record<ChoiceSurchargeChannel, number>>;
  availabilityId?: string;
  everUsed: boolean;
}

export interface PublicOptionChoice
  extends Omit<OptionChoice, "everUsed" | "channelSurcharges"> {}

export interface OptionGroup {
  id: string;
  displayName: string;
  active: boolean;
  displayOrder: number;
  required: boolean;
  minSelections: number;
  maxSelections: number;
  allowDuplicates: boolean;
  pricingMode: OptionGroupPricingMode;
  choices: OptionChoice[];
}

export interface PublicOptionGroup extends Omit<OptionGroup, "choices"> {
  choices: PublicOptionChoice[];
}

export interface ProductOptionGroupAssignment {
  groupId: string;
  choiceIds?: string[];
  required?: boolean;
  minSelections?: number;
  maxSelections?: number;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  emoji: string;
  description: string[];
  optionMode: OptionMode;
  includedToppings: number;
  maxSelectedOptions?: number;
  granolaOptions: string[];
  availableToppingIds: string[];
  premiumToppingIds?: string[];
  premiumIncludedSurcharge: number;
  extraNormalPrice: number;
  extraPremiumPrice: number;
  active: boolean;
  channelPrices?: Partial<Record<OrderChannel, number>>;
  channelRules?: Partial<Record<ChannelGroup, ChannelToppingRules>>;
  supportsSeparatedToppingPackaging?: boolean;
  optionGroupAssignments?: ProductOptionGroupAssignment[];
  promotion?: ProductPromotionConfig;
  disabledSource?: ProductDisabledSource | null;
}

/** The only product fields that may be written to the Customer QR public menu. */
export interface PublicCustomerProduct {
  id: string;
  name: string;
  emoji: string;
  description: string[];
  active: boolean;
  storefrontPrice: number;
  optionMode: OptionMode;
  includedToppings: number;
  maxSelectedOptions: number;
  granolaOptions: string[];
  availableToppingIds: string[];
  premiumToppingIds?: string[];
  premiumIncludedSurcharge: number;
  extraNormalPrice: number;
  extraPremiumPrice: number;
  supportsSeparatedToppingPackaging: boolean;
  optionGroupAssignments?: ProductOptionGroupAssignment[];
  disabledSource?: ProductDisabledSource;
}

export interface PriceBreakdown {
  basePrice: number;
  premiumIncludedSurcharge: number;
  extraToppingCharges: number;
  unitPrice: number;
}

export interface CartItem {
  id: string;
  productId: string;
  productName: string;
  basePrice: number;
  selectedOptions: string[];
  selectedOptionIds: string[];
  quantity: number;
  unitPrice: number;
  selectedChannel?: OrderChannel;
  priceBreakdown?: PriceBreakdown;
  lineTotal?: number;
  validationError?: string;
  paymentMethod?: StaffPaymentMethod;
  toppingPackaging?: ToppingPackaging;
  toppingPackagingLabel?: string;
  packagingSurchargePerUnit?: number;
  packagingSurchargeTotal?: number;
  originalUnitPrice?: number;
  discountAmount?: number;
  finalUnitPrice?: number;
  appliedPromotion?: AppliedPromotionSnapshot;
  baseOriginalPrice?: number;
  baseDiscountAmount?: number;
  toppingDiscountAmount?: number;
}

export interface ShopOrder {
  id: string;
  queueNumber: string;
  businessDate: string;
  customerName: string;
  channel: OrderChannel;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  items: CartItem[];
  subtotal: number;
  discount: number;
  total: number;
  originalSubtotal?: number;
  promoDiscountTotal?: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  cancelledAt?: string;
  createdBy?: string;
  paymentMethods?: StaffPaymentMethod[];
  pricingSource?: "customerQr";
}

export interface OrderDraft {
  customerName: string;
  channel: OrderChannel;
  paymentMethod: PaymentMethod;
  items: CartItem[];
  discount?: number;
}

export type CustomerRequestStatus =
  | "รอร้านยืนยัน"
  | "ร้านรับออเดอร์แล้ว"
  | "กำลังจัดเตรียม"
  | "พร้อมรับ / พร้อมจัดส่ง"
  | "ปฏิเสธ"
  | "ยกเลิก";

export interface CustomerOrderRequest {
  schemaVersion?: number;
  id: string;
  retryId?: string;
  ownerUid: string;
  status: CustomerRequestStatus;
  channel: "หน้าร้าน";
  customerName?: string;
  customerNote?: string;
  items: CartItem[];
  subtotal: number;
  total: number;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
  submittedAt?: unknown;
  confirmedOrderId?: string;
  queueNumber?: string;
  paymentMethod?: StaffPaymentMethod;
  paymentMethods?: StaffPaymentMethod[];
  linePaymentMethods?: Record<string, StaffPaymentMethod>;
  confirmedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
}
