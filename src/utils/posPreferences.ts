import type { OptionChoice, Product } from "../types";

const PRODUCT_ORDER_KEY = "gym-pos-product-order-v1";
const CASH_SETTLEMENTS_KEY = "gym-pos-cash-settlements-v1";
const AUTO_RESET_CHANNEL_KEY = "gym-pos-auto-reset-channel-v1";
const SOUND_KEY = "gym-sound";
const REPORT_GP_KEY = "gym-pos-report-gp-v1";
const CATEGORIES_KEY = "gym-pos-categories-v1";
const PRODUCT_CATEGORY_OVERRIDES_KEY = "gym-pos-product-categories-v1";
const FLOATING_CHOICES_KEY = "gym-pos-floating-choices-v1";
const CHOICE_POOL_ORDER_KEY = "gym-pos-choice-pool-order-v1";
const OPTION_GROUP_ORDER_KEY = "gym-pos-group-order-v1";
const REPORT_EXCLUSIONS_KEY = "gym-pos-report-exclusions-v1";
const MAX_CASH_SETTLEMENTS = 200;

export const POS_PREFS_CHANGED_EVENT = "gym-pos-prefs-changed";

function notifyPrefsChanged(): void {
  try {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(POS_PREFS_CHANGED_EVENT));
    }
  } catch {
    // Ignore in non-DOM test environments
  }
}

export interface ManagedCategory {
  id: string;
  name: string;
}

export const DEFAULT_MANAGED_CATEGORIES: ManagedCategory[] = [
  { id: "recommended", name: "เมนูแนะนำ" },
  { id: "diy", name: "กรีกเปล่า / D.I.Y." },
  { id: "bottle", name: "โยเกิร์ตขวด" },
  { id: "addons", name: "ท็อปปิ้ง / อื่นๆ" },
];

export interface CashSettlementRecord {
  cashDue: number;
  cashReceived: number;
  cashChange: number;
  settledAt: string;
}

export interface ReportGpRates {
  lineman: number;
  grab: number;
}

export const DEFAULT_REPORT_GP_RATES: ReportGpRates = {
  lineman: 30,
  grab: 30,
};

export const POS_CATEGORIES = [
  "เมนูแนะนำ",
  "กรีกเปล่า / D.I.Y.",
  "โยเกิร์ตขวด",
  "ท็อปปิ้ง / อื่นๆ",
] as const;

export type PosCategory = (typeof POS_CATEGORIES)[number];

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

export function classifyProductCategory(product: Product): PosCategory {
  const idLower = product.id.toLowerCase();
  const nameLower = product.name.toLowerCase();
  if (
    idLower.includes("plain-granola") ||
    nameLower.includes("กราโนล่าเปล่า") ||
    nameLower.includes("น้ำผึ้ง") ||
    nameLower.includes("ท็อปปิ้ง") ||
    (product.price <= 25 && product.optionMode !== "toppings")
  ) {
    return "ท็อปปิ้ง / อื่นๆ";
  }
  if (/ขวด|ดื่ม|bottle|drink/i.test(product.name)) {
    return "โยเกิร์ตขวด";
  }
  if (
    product.optionMode === "toppings" ||
    /plain-greek|size-s|size-m|d\.?i\.?y|กรีกเปล่า/i.test(
      `${product.id} ${product.name}`,
    )
  ) {
    return "กรีกเปล่า / D.I.Y.";
  }
  return "เมนูแนะนำ";
}

export function loadProductOrder(): string[] {
  const parsed = safeReadJson<unknown>(PRODUCT_ORDER_KEY, []);
  return Array.isArray(parsed)
    ? parsed.filter((entry): entry is string => typeof entry === "string")
    : [];
}

export function saveProductOrder(ids: string[]): void {
  safeWriteJson(PRODUCT_ORDER_KEY, ids);
  notifyPrefsChanged();
}

export function applyProductOrder(
  products: Product[],
  orderIds: string[],
): Product[] {
  if (!orderIds.length) return products;
  const rank = new Map<string, number>();
  orderIds.forEach((id, index) => {
    if (!rank.has(id)) rank.set(id, index);
  });
  return [...products].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
}

/**
 * Swaps only the slots occupied by `visibleIds` inside `allIds` so hidden
 * categories keep their exact positions when reordering inside a filtered view.
 */
export function swapSubsetOrder(
  allIds: string[],
  visibleIds: string[],
  nextVisibleIds: string[],
): string[] {
  if (
    visibleIds.length !== nextVisibleIds.length ||
    visibleIds.length === 0
  ) {
    return allIds;
  }
  const visibleSet = new Set(visibleIds);
  const result = [...allIds];
  let cursor = 0;
  for (let i = 0; i < result.length; i += 1) {
    if (visibleSet.has(result[i])) {
      result[i] = nextVisibleIds[cursor];
      cursor += 1;
    }
  }
  return result;
}

export function loadCashSettlements(): Record<string, CashSettlementRecord> {
  const parsed = safeReadJson<unknown>(CASH_SETTLEMENTS_KEY, {});
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  return parsed as Record<string, CashSettlementRecord>;
}

export function getCashSettlement(
  orderId: string,
): CashSettlementRecord | undefined {
  return loadCashSettlements()[orderId];
}

export function saveCashSettlement(
  orderId: string,
  record: CashSettlementRecord,
): void {
  const current = loadCashSettlements();
  current[orderId] = record;
  const entries = Object.entries(current);
  if (entries.length > MAX_CASH_SETTLEMENTS) {
    entries.sort(([, a], [, b]) => b.settledAt.localeCompare(a.settledAt));
    safeWriteJson(
      CASH_SETTLEMENTS_KEY,
      Object.fromEntries(entries.slice(0, MAX_CASH_SETTLEMENTS)),
    );
    return;
  }
  safeWriteJson(CASH_SETTLEMENTS_KEY, current);
}

export function clearCashSettlement(orderId: string): void {
  const current = loadCashSettlements();
  if (!Object.prototype.hasOwnProperty.call(current, orderId)) return;
  delete current[orderId];
  safeWriteJson(CASH_SETTLEMENTS_KEY, current);
}

export function loadAutoResetChannel(): boolean {
  try {
    return localStorage.getItem(AUTO_RESET_CHANNEL_KEY) === "on";
  } catch {
    return false;
  }
}

export function saveAutoResetChannel(enabled: boolean): void {
  try {
    localStorage.setItem(AUTO_RESET_CHANNEL_KEY, enabled ? "on" : "off");
  } catch {
    // Ignore storage errors
  }
  notifyPrefsChanged();
}

export function loadSoundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === "on";
  } catch {
    return false;
  }
}

export function saveSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, enabled ? "on" : "off");
  } catch {
    // Ignore storage errors
  }
  notifyPrefsChanged();
}

let notificationAudioContext: AudioContext | null = null;

export function playNotificationBeep(): boolean {
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as typeof window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtor) return false;
    if (
      !notificationAudioContext ||
      notificationAudioContext.state === "closed"
    ) {
      notificationAudioContext = new AudioCtor();
    }
    const state = notificationAudioContext.state as
      | AudioContextState
      | "interrupted";
    if (state === "suspended" || state === "interrupted")
      void Promise.resolve(notificationAudioContext.resume()).catch(
        () => undefined,
      );
    const context = notificationAudioContext;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = 880;
    gain.gain.value = 0.08;
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.18);
    return true;
  } catch {
    return false;
  }
}

function clampGpRate(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, num));
}

export function loadReportGpRates(): ReportGpRates {
  const parsed = safeReadJson<Partial<ReportGpRates>>(
    REPORT_GP_KEY,
    DEFAULT_REPORT_GP_RATES,
  );
  return {
    lineman: clampGpRate(parsed?.lineman, DEFAULT_REPORT_GP_RATES.lineman),
    grab: clampGpRate(parsed?.grab, DEFAULT_REPORT_GP_RATES.grab),
  };
}

export function saveReportGpRates(rates: ReportGpRates): void {
  safeWriteJson(REPORT_GP_KEY, {
    lineman: clampGpRate(rates.lineman, DEFAULT_REPORT_GP_RATES.lineman),
    grab: clampGpRate(rates.grab, DEFAULT_REPORT_GP_RATES.grab),
  });
}

export function applyIdOrder<T>(
  items: T[],
  orderIds: string[],
  getId: (item: T) => string,
): T[] {
  if (!orderIds.length) return items;
  const rank = new Map<string, number>();
  orderIds.forEach((id, index) => {
    if (!rank.has(id)) rank.set(id, index);
  });
  return [...items].sort((a, b) => {
    const ra = rank.get(getId(a));
    const rb = rank.get(getId(b));
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return 0;
  });
}

export function loadManagedCategories(): ManagedCategory[] {
  const parsed = safeReadJson<unknown>(CATEGORIES_KEY, null);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    return DEFAULT_MANAGED_CATEGORIES.map((c) => ({ ...c }));
  }
  const valid = parsed.filter(
    (entry): entry is ManagedCategory =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as ManagedCategory).id === "string" &&
      typeof (entry as ManagedCategory).name === "string" &&
      (entry as ManagedCategory).name.trim().length > 0,
  );
  return valid.length > 0
    ? valid
    : DEFAULT_MANAGED_CATEGORIES.map((c) => ({ ...c }));
}

export function saveManagedCategories(categories: ManagedCategory[]): void {
  safeWriteJson(CATEGORIES_KEY, categories);
  notifyPrefsChanged();
}

export function loadProductCategoryOverrides(): Record<string, string> {
  const parsed = safeReadJson<unknown>(PRODUCT_CATEGORY_OVERRIDES_KEY, {});
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(parsed)) {
    if (typeof val === "string" && val.trim()) out[key] = val;
  }
  return out;
}

export function saveProductCategoryOverrides(
  overrides: Record<string, string>,
): void {
  safeWriteJson(PRODUCT_CATEGORY_OVERRIDES_KEY, overrides);
  notifyPrefsChanged();
}

export function getProductCategoryName(
  product: Product,
  overrides: Record<string, string> = {},
  categories?: ManagedCategory[],
): string {
  const override = overrides[product.id];
  if (override) {
    if (!categories || categories.some((c) => c.name === override)) {
      return override;
    }
  }
  return classifyProductCategory(product);
}

export function loadFloatingChoices(): OptionChoice[] {
  const parsed = safeReadJson<unknown>(FLOATING_CHOICES_KEY, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (entry): entry is OptionChoice =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as OptionChoice).id === "string" &&
      typeof (entry as OptionChoice).name === "string",
  );
}

export function saveFloatingChoices(choices: OptionChoice[]): void {
  safeWriteJson(FLOATING_CHOICES_KEY, choices);
  notifyPrefsChanged();
}

export interface ReportExclusions {
  categories: string[];
  products: string[];
}

export function loadReportExclusions(): ReportExclusions {
  const parsed = safeReadJson<Partial<ReportExclusions>>(
    REPORT_EXCLUSIONS_KEY,
    {},
  );
  return {
    categories: Array.isArray(parsed?.categories)
      ? parsed.categories.filter((c): c is string => typeof c === "string")
      : [],
    products: Array.isArray(parsed?.products)
      ? parsed.products.filter((p): p is string => typeof p === "string")
      : [],
  };
}

export function saveReportExclusions(
  categories: string[],
  products: string[],
): void {
  safeWriteJson(REPORT_EXCLUSIONS_KEY, { categories, products });
}

export function loadChoicePoolOrder(): string[] {
  const parsed = safeReadJson<unknown>(CHOICE_POOL_ORDER_KEY, []);
  return Array.isArray(parsed)
    ? parsed.filter((entry): entry is string => typeof entry === "string")
    : [];
}

export function saveChoicePoolOrder(ids: string[]): void {
  safeWriteJson(CHOICE_POOL_ORDER_KEY, ids);
}

export function loadOptionGroupOrder(): string[] {
  const parsed = safeReadJson<unknown>(OPTION_GROUP_ORDER_KEY, []);
  return Array.isArray(parsed)
    ? parsed.filter((entry): entry is string => typeof entry === "string")
    : [];
}

export function saveOptionGroupOrder(ids: string[]): void {
  safeWriteJson(OPTION_GROUP_ORDER_KEY, ids);
}
