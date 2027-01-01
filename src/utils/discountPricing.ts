import { defaultProducts } from "../data";
import type {
  AppliedPromotionSnapshot,
  ChannelDiscountConfig,
  ChoicePromotionConfig,
  ChoiceSurchargeChannel,
  DiscountType,
  OptionChoice,
  OrderChannel,
  Product,
  ProductPromotionConfig,
  PromotionChannel,
  PromotionChannelMap,
  PromotionSchedule,
  PromotionScheduleMode,
  PromotionsSettings,
  PublicPromoOverrideEntry,
  PublicPromotionsProjection,
  PublicWalkInPromoRule,
  StorePromotionConfig,
} from "../types";

export const PROMOTION_CHANNELS: PromotionChannel[] = [
  "walkInQr",
  "lineman",
  "grab",
];

export const PROMOTION_CHANNEL_LABELS: Record<PromotionChannel, string> = {
  walkInQr: "หน้าร้าน / QR / OpenChat",
  lineman: "LINE MAN",
  grab: "Grab",
};

export const PROMOTION_ROUNDING_LABELS: Record<PromotionChannel, string> = {
  walkInQr: "ปัดเศษตามหลักคณิตศาสตร์ (.5 ปัดขึ้น)",
  lineman: "ปัดขึ้นเป็นจำนวนเต็มบาท",
  grab: "ปัดเศษตามหลักคณิตศาสตร์ (.5 ปัดขึ้น)",
};

const PROMOTION_CHANNEL_SHORT_LABELS: Record<PromotionChannel, string> = {
  walkInQr: "หน้าร้าน/QR",
  lineman: "LINE MAN",
  grab: "Grab",
};

export function getChoicePromotionKey(choice: Pick<OptionChoice, "id" | "availabilityId">): string {
  return choice.availabilityId ?? choice.id;
}

export function getChoicePromotionConfig(
  choice: Pick<OptionChoice, "id" | "availabilityId">,
  choicePromotions: Record<string, ChoicePromotionConfig> | undefined,
): ChoicePromotionConfig | undefined {
  if (!choicePromotions) return undefined;
  const key = getChoicePromotionKey(choice);
  return choicePromotions[key] ?? choicePromotions[choice.id];
}

export const DEFAULT_CHANNEL_DISCOUNT: ChannelDiscountConfig = {
  enabled: false,
  type: "percent",
  value: 10,
};

export const DEFAULT_PROMOTION_SCHEDULE: PromotionSchedule = {
  mode: "manual",
};

export const DEFAULT_STORE_PROMOTION: StorePromotionConfig = {
  enabled: false,
  applyToToppings: false,
  schedule: { mode: "manual" },
  channels: {
    walkInQr: { enabled: false, type: "percent", value: 10 },
    lineman: { enabled: false, type: "percent", value: 10 },
    grab: { enabled: false, type: "percent", value: 10 },
  },
};

export const DEFAULT_PROMOTIONS_SETTINGS: PromotionsSettings = {
  storePromotion: DEFAULT_STORE_PROMOTION,
  choicePromotions: {},
};

export const DEFAULT_PUBLIC_PROMOTIONS: PublicPromotionsProjection = {
  schemaVersion: 1,
  storePromotion: null,
  productOverrides: {},
  choiceOverrides: {},
};

const bangkokDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Bangkok",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isDiscountType(value: unknown): value is DiscountType {
  return value === "fixed_baht" || value === "percent";
}

function isScheduleMode(value: unknown): value is PromotionScheduleMode {
  return value === "manual" || value === "date_range";
}

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !datePattern.test(value)) return false;
  const [yearText, monthText, dayText] = value.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  )
    return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/**
 * Returns the YYYY-MM-DD calendar date in Thailand time (Asia/Bangkok, UTC+7).
 */
export function getBangkokDateString(
  now: Date | string | number = new Date(),
): string {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return bangkokDateFormatter.format(new Date());
  return bangkokDateFormatter.format(date);
}

/**
 * Evaluates a promotion schedule strictly in Thailand time (Asia/Bangkok, UTC+7).
 * - `manual`: always active while the promotion's enabled flag is true.
 * - `date_range`: active from 00:00:00+07:00 on startDate through 23:59:59+07:00 on endDate.
 */
export function isScheduleActive(
  schedule: PromotionSchedule | undefined,
  now: Date | string | number = new Date(),
): boolean {
  if (!schedule || schedule.mode === "manual") return true;
  if (schedule.mode !== "date_range") return false;
  if (
    !isValidDateString(schedule.startDate) ||
    !isValidDateString(schedule.endDate)
  )
    return false;
  if (schedule.startDate > schedule.endDate) return false;
  const today = getBangkokDateString(now);
  return schedule.startDate <= today && today <= schedule.endDate;
}

/**
 * Maps an OrderChannel or ChoiceSurchargeChannel to its PromotionChannel bucket.
 * Openchat shares the Walk-in/QR storefront pricing & promotion tier.
 */
export function toPromotionChannel(
  channel: OrderChannel | ChoiceSurchargeChannel,
): PromotionChannel {
  if (channel === "Lineman") return "lineman";
  if (channel === "Grab") return "grab";
  return "walkInQr";
}

/**
 * Maps a PromotionChannel to a representative OrderChannel for base-price lookup.
 */
export function representativeOrderChannel(
  channel: PromotionChannel,
): OrderChannel {
  if (channel === "lineman") return "Lineman";
  if (channel === "grab") return "Grab";
  return "หน้าร้าน";
}

/**
 * Resolves the effective base price for a product on a channel, respecting both
 * explicit Firestore `channelPrices` and `src/data.ts` seeded defaults so items
 * without explicit `channelPrices` (such as `apple-ohlala`) never downgrade.
 */
export function getEffectiveBasePrice(
  product: Product,
  channel: OrderChannel,
): number {
  const seeded = defaultProducts.find((entry) => entry.id === product.id);
  const walkInPrice =
    product.channelPrices?.["หน้าร้าน"] ?? product.price ?? seeded?.price ?? 0;
  if (channel === "หน้าร้าน") return walkInPrice;
  if (channel === "Openchat")
    return product.channelPrices?.Openchat ?? walkInPrice;
  if (channel === "Lineman")
    return (
      product.channelPrices?.Lineman ??
      seeded?.channelPrices?.Lineman ??
      walkInPrice
    );
  return (
    product.channelPrices?.Grab ??
    product.channelPrices?.Lineman ??
    seeded?.channelPrices?.Grab ??
    seeded?.channelPrices?.Lineman ??
    walkInPrice
  );
}

/**
 * Applies channel-specific rounding to the discounted unit price.
 * - `lineman`: Round UP (`Math.ceil`) to nearest whole baht.
 * - `grab` & `walkInQr`: Standard mathematical rounding (`Math.round`, .5 up).
 */
export function roundDiscountedPrice(
  rawFinalPrice: number,
  channel: PromotionChannel,
): number {
  const cleanRaw = Number(rawFinalPrice.toFixed(10));
  if (channel === "lineman") return Math.ceil(cleanRaw);
  return Math.round(cleanRaw);
}

export interface DiscountComputationResult {
  originalPrice: number;
  finalPrice: number;
  discountAmount: number;
  applied: boolean;
}

export function computeDiscountedAmount(
  originalPrice: number,
  rule: ChannelDiscountConfig | undefined,
  channel: PromotionChannel,
  options: { allowZero?: boolean } = {},
): DiscountComputationResult {
  if (!Number.isFinite(originalPrice) || originalPrice <= 0 || !rule?.enabled) {
    return {
      originalPrice,
      finalPrice: originalPrice,
      discountAmount: 0,
      applied: false,
    };
  }
  if (!Number.isFinite(rule.value) || rule.value <= 0) {
    return {
      originalPrice,
      finalPrice: originalPrice,
      discountAmount: 0,
      applied: false,
    };
  }

  let rawFinal: number;
  if (rule.type === "fixed_baht") {
    if (!options.allowZero && rule.value >= originalPrice) {
      return {
        originalPrice,
        finalPrice: originalPrice,
        discountAmount: 0,
        applied: false,
      };
    }
    rawFinal = Math.max(0, originalPrice - rule.value);
  } else if (rule.type === "percent") {
    if (rule.value < 1 || rule.value > 99) {
      return {
        originalPrice,
        finalPrice: originalPrice,
        discountAmount: 0,
        applied: false,
      };
    }
    rawFinal = (originalPrice * (100 - rule.value)) / 100;
  } else {
    return {
      originalPrice,
      finalPrice: originalPrice,
      discountAmount: 0,
      applied: false,
    };
  }

  const rounded = roundDiscountedPrice(rawFinal, channel);
  const minFinal = options.allowZero ? 0 : 1;
  const finalPrice = Math.max(minFinal, Math.min(originalPrice, rounded));
  // Always compute discountAmount AFTER rounding so invariant holds exactly.
  const discountAmount = originalPrice - finalPrice;
  return {
    originalPrice,
    finalPrice,
    discountAmount,
    applied: discountAmount > 0,
  };
}

export interface ResolvedPromotion {
  originalPrice: number;
  finalPrice: number;
  discountAmount: number;
  appliedPromotion: AppliedPromotionSnapshot;
}

function noPromotionSnapshot(
  originalPrice: number,
  channel: PromotionChannel,
): ResolvedPromotion {
  return {
    originalPrice,
    finalPrice: originalPrice,
    discountAmount: 0,
    appliedPromotion: {
      source: "none",
      type: null,
      value: 0,
      channel,
    },
  };
}

export function resolveProductPromotion(
  product: Product,
  channel: OrderChannel,
  promotions?: PromotionsSettings,
  now: Date | string | number = new Date(),
): ResolvedPromotion {
  const promoChannel = toPromotionChannel(channel);
  const originalPrice = getEffectiveBasePrice(product, channel);
  if (originalPrice <= 0)
    return noPromotionSnapshot(originalPrice, promoChannel);

  const productPromo = product.promotion;
  const inherit = productPromo?.inheritStoreDiscount !== false;

  if (!inherit) {
    if (productPromo?.overrideMode !== "custom") {
      return noPromotionSnapshot(originalPrice, promoChannel);
    }
    if (!isScheduleActive(productPromo.schedule, now)) {
      return noPromotionSnapshot(originalPrice, promoChannel);
    }
    const rule = productPromo.channels?.[promoChannel];
    const computed = computeDiscountedAmount(originalPrice, rule, promoChannel);
    if (!computed.applied || !rule) {
      return noPromotionSnapshot(originalPrice, promoChannel);
    }
    return {
      originalPrice: computed.originalPrice,
      finalPrice: computed.finalPrice,
      discountAmount: computed.discountAmount,
      appliedPromotion: {
        source: "item_override",
        type: rule.type,
        value: rule.value,
        channel: promoChannel,
      },
    };
  }

  const store = promotions?.storePromotion;
  if (!store?.enabled || !isScheduleActive(store.schedule, now)) {
    return noPromotionSnapshot(originalPrice, promoChannel);
  }
  const storeRule = store.channels?.[promoChannel];
  const computed = computeDiscountedAmount(
    originalPrice,
    storeRule,
    promoChannel,
  );
  if (!computed.applied || !storeRule) {
    return noPromotionSnapshot(originalPrice, promoChannel);
  }
  return {
    originalPrice: computed.originalPrice,
    finalPrice: computed.finalPrice,
    discountAmount: computed.discountAmount,
    appliedPromotion: {
      source: "store_default",
      type: storeRule.type,
      value: storeRule.value,
      channel: promoChannel,
    },
  };
}

export function resolveChoicePromotion(
  choiceId: string,
  originalSurcharge: number,
  channel: OrderChannel,
  promotions?: PromotionsSettings,
  now: Date | string | number = new Date(),
): ResolvedPromotion {
  const promoChannel = toPromotionChannel(channel);
  if (originalSurcharge <= 0) {
    return noPromotionSnapshot(originalSurcharge, promoChannel);
  }

  const override = promotions?.choicePromotions?.[choiceId];
  const inherit = override?.inheritStoreDiscount !== false;

  if (!inherit) {
    if (override?.overrideMode !== "custom") {
      return noPromotionSnapshot(originalSurcharge, promoChannel);
    }
    if (!isScheduleActive(override.schedule, now)) {
      return noPromotionSnapshot(originalSurcharge, promoChannel);
    }
    const rule = override.channels?.[promoChannel];
    const computed = computeDiscountedAmount(
      originalSurcharge,
      rule,
      promoChannel,
      { allowZero: true },
    );
    if (!computed.applied || !rule) {
      return noPromotionSnapshot(originalSurcharge, promoChannel);
    }
    return {
      originalPrice: computed.originalPrice,
      finalPrice: computed.finalPrice,
      discountAmount: computed.discountAmount,
      appliedPromotion: {
        source: "item_override",
        type: rule.type,
        value: rule.value,
        channel: promoChannel,
      },
    };
  }

  const store = promotions?.storePromotion;
  if (
    !store?.enabled ||
    store.applyToToppings !== true ||
    !isScheduleActive(store.schedule, now)
  ) {
    return noPromotionSnapshot(originalSurcharge, promoChannel);
  }
  const storeRule = store.channels?.[promoChannel];
  const computed = computeDiscountedAmount(
    originalSurcharge,
    storeRule,
    promoChannel,
    { allowZero: true },
  );
  if (!computed.applied || !storeRule) {
    return noPromotionSnapshot(originalSurcharge, promoChannel);
  }
  return {
    originalPrice: computed.originalPrice,
    finalPrice: computed.finalPrice,
    discountAmount: computed.discountAmount,
    appliedPromotion: {
      source: "store_default",
      type: storeRule.type,
      value: storeRule.value,
      channel: promoChannel,
    },
  };
}

export function validateChannelDiscount(
  config: ChannelDiscountConfig | undefined,
  basePrice?: number,
  options: { allowZero?: boolean; ignoreZeroBasePrice?: boolean } = {},
): string | null {
  if (!config || !config.enabled) return null;
  if (!isDiscountType(config.type)) return "ประเภทส่วนลดไม่ถูกต้อง";
  if (!Number.isFinite(config.value)) return "กรุณากรอกมูลค่าส่วนลดเป็นตัวเลข";
  if (config.type === "fixed_baht") {
    if (!Number.isInteger(config.value) || config.value <= 0)
      return "ส่วนลดแบบบาทต้องเป็นจำนวนเต็มมากกว่า 0 บาท";
    if (
      options.ignoreZeroBasePrice &&
      basePrice !== undefined &&
      basePrice === 0
    ) {
      if (config.value > 5000)
        return "ส่วนลดต้องไม่เกิน 5,000 บาท";
      return null;
    }
    if (basePrice !== undefined) {
      if (basePrice <= 0) return "ไม่สามารถตั้งส่วนลดสำหรับสินค้าราคา 0 บาทได้";
      if (!options.allowZero && config.value >= basePrice)
        return `ส่วนลดต้องน้อยกว่าราคาสินค้า (${basePrice} บาท)`;
      if (options.allowZero && config.value > basePrice)
        return `ส่วนลดต้องไม่เกินราคาตัวเลือก (${basePrice} บาท)`;
    } else if (config.value > 5000) {
      return "ส่วนลดต้องไม่เกิน 5,000 บาท";
    }
    return null;
  }
  if (config.value < 1 || config.value > 99) {
    return "ส่วนลดแบบเปอร์เซ็นต์ต้องอยู่ระหว่าง 1% ถึง 99%";
  }
  return null;
}

export function validatePromotionSchedule(
  schedule: PromotionSchedule | undefined,
): string | null {
  if (!schedule || schedule.mode === "manual") return null;
  if (schedule.mode !== "date_range") return "รูปแบบระยะเวลาโปรโมชั่นไม่ถูกต้อง";
  if (!isValidDateString(schedule.startDate))
    return "กรุณาระบุวันที่เริ่มต้นให้ถูกต้อง (YYYY-MM-DD)";
  if (!isValidDateString(schedule.endDate))
    return "กรุณาระบุวันที่สิ้นสุดให้ถูกต้อง (YYYY-MM-DD)";
  if (schedule.startDate > schedule.endDate)
    return "วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด";
  return null;
}

export function validateStorePromotion(config: StorePromotionConfig): string[] {
  const errors: string[] = [];
  if (!config.enabled) return errors;
  const scheduleError = validatePromotionSchedule(config.schedule);
  if (scheduleError) errors.push(scheduleError);
  let anyChannelEnabled = false;
  for (const channel of PROMOTION_CHANNELS) {
    const rule = config.channels[channel];
    if (!rule?.enabled) continue;
    anyChannelEnabled = true;
    const error = validateChannelDiscount(rule);
    if (error) errors.push(`${PROMOTION_CHANNEL_LABELS[channel]}: ${error}`);
  }
  if (!anyChannelEnabled) {
    errors.push("กรุณาเปิดใช้งานส่วนลดอย่างน้อย 1 ช่องทาง");
  }
  return errors;
}

export function validateProductPromotion(
  config: ProductPromotionConfig | undefined,
  product: Product,
): string[] {
  if (!config || config.inheritStoreDiscount !== false) return [];
  if (config.overrideMode !== "custom") return [];
  const errors: string[] = [];
  const scheduleError = validatePromotionSchedule(config.schedule);
  if (scheduleError) errors.push(scheduleError);
  let anyChannelEnabled = false;
  for (const channel of PROMOTION_CHANNELS) {
    const rule = config.channels?.[channel];
    if (!rule?.enabled) continue;
    anyChannelEnabled = true;
    const basePrice = getEffectiveBasePrice(
      product,
      representativeOrderChannel(channel),
    );
    const error = validateChannelDiscount(rule, basePrice);
    if (error) errors.push(`${PROMOTION_CHANNEL_LABELS[channel]}: ${error}`);
  }
  if (!anyChannelEnabled) {
    errors.push("กรุณาเปิดใช้งานส่วนลดอย่างน้อย 1 ช่องทาง");
  }
  return errors;
}

export function validateChoicePromotion(
  config: ChoicePromotionConfig | undefined,
  choice: OptionChoice,
  getSurcharge: (choice: OptionChoice, channel: ChoiceSurchargeChannel) => number,
  options: { isLegacyTopping?: boolean } = {},
): string[] {
  if (!config || config.inheritStoreDiscount !== false) return [];
  if (config.overrideMode !== "custom") return [];
  const errors: string[] = [];
  const scheduleError = validatePromotionSchedule(config.schedule);
  if (scheduleError) errors.push(scheduleError);
  let anyChannelEnabled = false;
  for (const channel of PROMOTION_CHANNELS) {
    const rule = config.channels?.[channel];
    if (!rule?.enabled) continue;
    anyChannelEnabled = true;
    const basePrice = getSurcharge(
      choice,
      representativeOrderChannel(channel),
    );
    const error = validateChannelDiscount(rule, basePrice, {
      allowZero: true,
      ignoreZeroBasePrice: options.isLegacyTopping,
    });
    if (error) errors.push(`${PROMOTION_CHANNEL_LABELS[channel]}: ${error}`);
  }
  if (!anyChannelEnabled) {
    errors.push("กรุณาเปิดใช้งานส่วนลดอย่างน้อย 1 ช่องทาง");
  }
  return errors;
}

/**
 * Returns non-blocking warnings when a store-wide `fixed_baht` discount is
 * greater than or equal to any inheriting product's channel base price (those
 * items will safely keep their original price at runtime).
 */
export function findStoreFixedDiscountWarnings(
  config: StorePromotionConfig,
  products: Product[],
): string[] {
  if (!config.enabled) return [];
  const warnings: string[] = [];
  for (const channel of PROMOTION_CHANNELS) {
    const rule = config.channels[channel];
    if (!rule?.enabled || rule.type !== "fixed_baht" || rule.value <= 0)
      continue;
    const affected = products.filter((product) => {
      if (product.promotion?.inheritStoreDiscount === false) return false;
      const basePrice = getEffectiveBasePrice(
        product,
        representativeOrderChannel(channel),
      );
      return basePrice > 0 && rule.value >= basePrice;
    });
    if (affected.length > 0) {
      const names = affected
        .slice(0, 3)
        .map((product) => product.name)
        .join(", ");
      const extra = affected.length > 3 ? ` และอีก ${affected.length - 3} รายการ` : "";
      warnings.push(
        `${PROMOTION_CHANNEL_LABELS[channel]}: ส่วนลด ${rule.value} บาท มากกว่าหรือเท่ากับราคาสินค้า (${names}${extra}) รายการเหล่านี้จะไม่ถูกหักส่วนลดเพื่อป้องกันราคา 0 บาท`,
      );
    }
  }
  return warnings;
}

function normalizeChannelDiscount(raw: unknown): ChannelDiscountConfig {
  if (!isRecord(raw)) return { ...DEFAULT_CHANNEL_DISCOUNT };
  const type: DiscountType = isDiscountType(raw.type) ? raw.type : "percent";
  const value =
    typeof raw.value === "number" && Number.isFinite(raw.value) ? raw.value : 0;
  return {
    enabled: raw.enabled === true,
    type,
    value,
  };
}

function normalizeSchedule(raw: unknown): PromotionSchedule {
  if (!isRecord(raw)) return { mode: "manual" };
  const mode: PromotionScheduleMode = isScheduleMode(raw.mode)
    ? raw.mode
    : "manual";
  if (mode === "date_range") {
    return {
      mode,
      ...(typeof raw.startDate === "string" && raw.startDate
        ? { startDate: raw.startDate }
        : {}),
      ...(typeof raw.endDate === "string" && raw.endDate
        ? { endDate: raw.endDate }
        : {}),
    };
  }
  return { mode: "manual" };
}

function normalizeChannelMap(raw: unknown): PromotionChannelMap {
  if (!isRecord(raw)) {
    return {
      walkInQr: { ...DEFAULT_CHANNEL_DISCOUNT },
      lineman: { ...DEFAULT_CHANNEL_DISCOUNT },
      grab: { ...DEFAULT_CHANNEL_DISCOUNT },
    };
  }
  return {
    walkInQr: normalizeChannelDiscount(raw.walkInQr),
    lineman: normalizeChannelDiscount(raw.lineman),
    grab: normalizeChannelDiscount(raw.grab),
  };
}

export function normalizeOverrideConfig(
  raw: unknown,
): ProductPromotionConfig | undefined {
  if (!isRecord(raw)) return undefined;
  const inheritStoreDiscount = raw.inheritStoreDiscount !== false;
  if (inheritStoreDiscount) return { inheritStoreDiscount: true };
  const overrideMode = raw.overrideMode === "custom" ? "custom" : "none";
  if (overrideMode === "none") {
    return { inheritStoreDiscount: false, overrideMode: "none" };
  }
  return {
    inheritStoreDiscount: false,
    overrideMode: "custom",
    schedule: normalizeSchedule(raw.schedule),
    channels: normalizeChannelMap(raw.channels),
  };
}

export function normalizePromotionsSettings(raw: unknown): PromotionsSettings {
  if (!isRecord(raw)) {
    return structuredClone(DEFAULT_PROMOTIONS_SETTINGS);
  }
  const rawStore = isRecord(raw.storePromotion) ? raw.storePromotion : null;
  const storePromotion: StorePromotionConfig = rawStore
    ? {
        enabled: rawStore.enabled === true,
        applyToToppings: rawStore.applyToToppings === true,
        schedule: normalizeSchedule(rawStore.schedule),
        channels: normalizeChannelMap(rawStore.channels),
      }
    : structuredClone(DEFAULT_STORE_PROMOTION);

  const choicePromotions: Record<string, ChoicePromotionConfig> = {};
  if (isRecord(raw.choicePromotions)) {
    Object.entries(raw.choicePromotions)
      .sort(([left], [right]) => left.localeCompare(right))
      .forEach(([choiceId, value]) => {
        const normalized = normalizeOverrideConfig(value);
        if (normalized) choicePromotions[choiceId] = normalized;
      });
  }

  return {
    storePromotion,
    choicePromotions,
    ...(typeof raw.updatedAt === "string" && raw.updatedAt
      ? { updatedAt: raw.updatedAt }
      : {}),
  };
}

function toPublicWalkInRule(
  enabled: boolean,
  rule: ChannelDiscountConfig | undefined,
  schedule: PromotionSchedule | undefined,
): PublicWalkInPromoRule | null {
  if (!enabled || !rule?.enabled) return null;
  if (!isDiscountType(rule.type) || !Number.isFinite(rule.value) || rule.value <= 0)
    return null;
  const normalizedSchedule = normalizeSchedule(schedule);
  if (
    normalizedSchedule.mode === "date_range" &&
    (!isValidDateString(normalizedSchedule.startDate) ||
      !isValidDateString(normalizedSchedule.endDate) ||
      normalizedSchedule.startDate > normalizedSchedule.endDate)
  )
    return null;
  return {
    enabled: true,
    type: rule.type,
    value: rule.value,
    scheduleMode: normalizedSchedule.mode,
    ...(normalizedSchedule.mode === "date_range"
      ? {
          startDate: normalizedSchedule.startDate,
          endDate: normalizedSchedule.endDate,
        }
      : {}),
  };
}

function toPublicOverrideEntry(
  config: ProductPromotionConfig | ChoicePromotionConfig | undefined,
): PublicPromoOverrideEntry | null {
  if (!config || config.inheritStoreDiscount !== false) return null;
  if (config.overrideMode !== "custom") return { mode: "none" };
  const rule = toPublicWalkInRule(
    true,
    config.channels?.walkInQr,
    config.schedule,
  );
  if (!rule) return { mode: "none" };
  return { mode: "custom", rule };
}

/**
 * Produces the strict Customer-safe public promotions projection containing
 * ONLY `walkInQr` rules. Never exposes `lineman`, `grab`, or `updatedAt`.
 */
export function toPublicPromotionsProjection(
  products: Product[],
  promotions?: PromotionsSettings,
): PublicPromotionsProjection {
  const settings = normalizePromotionsSettings(promotions);
  const storeRule = toPublicWalkInRule(
    settings.storePromotion.enabled,
    settings.storePromotion.channels.walkInQr,
    settings.storePromotion.schedule,
  );
  const storePromotion = storeRule
    ? { ...storeRule, applyToToppings: settings.storePromotion.applyToToppings }
    : null;

  const productOverrides: Record<string, PublicPromoOverrideEntry> = {};
  [...products]
    .sort((left, right) => left.id.localeCompare(right.id))
    .forEach((product) => {
      const entry = toPublicOverrideEntry(product.promotion);
      if (entry) productOverrides[product.id] = entry;
    });

  const choiceOverrides: Record<string, PublicPromoOverrideEntry> = {};
  Object.entries(settings.choicePromotions)
    .sort(([left], [right]) => left.localeCompare(right))
    .forEach(([choiceId, config]) => {
      const entry = toPublicOverrideEntry(config);
      if (entry) choiceOverrides[choiceId] = entry;
    });

  return {
    schemaVersion: 1,
    storePromotion,
    productOverrides,
    choiceOverrides,
  };
}

export function hasAnyPublicPromotion(
  pub: PublicPromotionsProjection | null | undefined,
): boolean {
  if (!pub) return false;
  return Boolean(
    pub.storePromotion ||
      Object.keys(pub.productOverrides).length > 0 ||
      Object.keys(pub.choiceOverrides).length > 0,
  );
}

function normalizePublicWalkInRule(raw: unknown): PublicWalkInPromoRule | null {
  if (!isRecord(raw) || raw.enabled !== true) return null;
  if (
    !isDiscountType(raw.type) ||
    typeof raw.value !== "number" ||
    !Number.isFinite(raw.value) ||
    raw.value <= 0
  )
    return null;
  const scheduleMode: PromotionScheduleMode = isScheduleMode(raw.scheduleMode)
    ? raw.scheduleMode
    : "manual";
  if (scheduleMode === "date_range") {
    if (
      !isValidDateString(raw.startDate) ||
      !isValidDateString(raw.endDate) ||
      raw.startDate > raw.endDate
    )
      return null;
    return {
      enabled: true,
      type: raw.type,
      value: raw.value,
      scheduleMode,
      startDate: raw.startDate,
      endDate: raw.endDate,
    };
  }
  return {
    enabled: true,
    type: raw.type,
    value: raw.value,
    scheduleMode: "manual",
  };
}

function normalizePublicOverrideMap(
  raw: unknown,
): Record<string, PublicPromoOverrideEntry> {
  if (!isRecord(raw)) return {};
  const result: Record<string, PublicPromoOverrideEntry> = {};
  Object.entries(raw)
    .sort(([left], [right]) => left.localeCompare(right))
    .forEach(([id, entry]) => {
      if (!isRecord(entry)) return;
      if (entry.mode === "none") {
        result[id] = { mode: "none" };
      } else if (entry.mode === "custom") {
        const rule = normalizePublicWalkInRule(entry.rule);
        if (rule) result[id] = { mode: "custom", rule };
      }
    });
  return result;
}

export function normalizePublicPromotionsProjection(
  raw: unknown,
): PublicPromotionsProjection {
  if (!isRecord(raw) || raw.schemaVersion !== 1) {
    return structuredClone(DEFAULT_PUBLIC_PROMOTIONS);
  }
  let storePromotion: PublicPromotionsProjection["storePromotion"] = null;
  if (isRecord(raw.storePromotion)) {
    const rule = normalizePublicWalkInRule(raw.storePromotion);
    if (rule) {
      storePromotion = {
        ...rule,
        applyToToppings: raw.storePromotion.applyToToppings === true,
      };
    }
  }
  return {
    schemaVersion: 1,
    storePromotion,
    productOverrides: normalizePublicOverrideMap(raw.productOverrides),
    choiceOverrides: normalizePublicOverrideMap(raw.choiceOverrides),
  };
}

function publicRuleToSchedule(rule: PublicWalkInPromoRule): PromotionSchedule {
  return rule.scheduleMode === "date_range"
    ? {
        mode: "date_range",
        startDate: rule.startDate,
        endDate: rule.endDate,
      }
    : { mode: "manual" };
}

function publicOverrideToConfig(
  entry: PublicPromoOverrideEntry,
): ProductPromotionConfig {
  if (entry.mode === "none") {
    return { inheritStoreDiscount: false, overrideMode: "none" };
  }
  return {
    inheritStoreDiscount: false,
    overrideMode: "custom",
    schedule: publicRuleToSchedule(entry.rule),
    channels: {
      walkInQr: {
        enabled: entry.rule.enabled,
        type: entry.rule.type,
        value: entry.rule.value,
      },
    },
  };
}

export function publicPromotionsToSettings(
  pub: PublicPromotionsProjection | null | undefined,
): PromotionsSettings {
  const normalized = normalizePublicPromotionsProjection(pub);
  const storeRule = normalized.storePromotion;
  const storePromotion: StorePromotionConfig = storeRule
    ? {
        enabled: true,
        applyToToppings: storeRule.applyToToppings,
        schedule: publicRuleToSchedule(storeRule),
        channels: {
          walkInQr: {
            enabled: storeRule.enabled,
            type: storeRule.type,
            value: storeRule.value,
          },
          lineman: { ...DEFAULT_CHANNEL_DISCOUNT },
          grab: { ...DEFAULT_CHANNEL_DISCOUNT },
        },
      }
    : structuredClone(DEFAULT_STORE_PROMOTION);

  const choicePromotions: Record<string, ChoicePromotionConfig> = {};
  Object.entries(normalized.choiceOverrides).forEach(([choiceId, entry]) => {
    choicePromotions[choiceId] = publicOverrideToConfig(entry);
  });
  return { storePromotion, choicePromotions };
}

export function applyPublicProductOverrides(
  products: Product[],
  pub: PublicPromotionsProjection | null | undefined,
): Product[] {
  const normalized = normalizePublicPromotionsProjection(pub);
  return products.map((product) => {
    const override = normalized.productOverrides[product.id];
    if (!override) {
      if (!product.promotion) return product;
      return { ...product, promotion: undefined };
    }
    return { ...product, promotion: publicOverrideToConfig(override) };
  });
}

export function formatPromotionBadge(
  applied: AppliedPromotionSnapshot | undefined,
): string {
  if (!applied || applied.source === "none" || !applied.type || applied.value <= 0)
    return "";
  return applied.type === "percent"
    ? `-${applied.value}%`
    : `-${applied.value} ฿`;
}

export function formatChannelRuleSummary(
  rule: ChannelDiscountConfig | undefined,
): string {
  if (!rule?.enabled || rule.value <= 0) return "ไม่ลด";
  return rule.type === "percent" ? `ลด ${rule.value}%` : `ลด ${rule.value} ฿`;
}

export function formatScheduleSummary(
  schedule: PromotionSchedule | undefined,
): string {
  if (!schedule || schedule.mode === "manual") return "เปิด/ปิดเอง";
  return `${schedule.startDate ?? "?"} ถึง ${schedule.endDate ?? "?"} (เวลาไทย)`;
}

export function formatOverrideChannelsSummary(
  config: ProductPromotionConfig | undefined,
): string {
  if (
    !config ||
    config.inheritStoreDiscount !== false ||
    config.overrideMode !== "custom"
  )
    return "ปิดใช้งาน";
  const parts = PROMOTION_CHANNELS.flatMap((channel) => {
    const rule = config.channels?.[channel];
    if (!rule?.enabled) return [];
    return [
      `${PROMOTION_CHANNEL_SHORT_LABELS[channel]} ${formatChannelRuleSummary(rule)}`,
    ];
  });
  return parts.length > 0 ? parts.join(" · ") : "ปิดใช้งาน";
}

export function cloneStorePromotion(
  config: StorePromotionConfig,
): StorePromotionConfig {
  return structuredClone(normalizePromotionsSettings({ storePromotion: config }).storePromotion);
}

export function createDefaultCustomOverride(): ProductPromotionConfig {
  return {
    inheritStoreDiscount: false,
    overrideMode: "custom",
    schedule: { mode: "manual" },
    channels: {
      walkInQr: { enabled: false, type: "percent", value: 10 },
      lineman: { enabled: false, type: "percent", value: 10 },
      grab: { enabled: false, type: "percent", value: 10 },
    },
  };
}
