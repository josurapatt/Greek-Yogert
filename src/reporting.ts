import {
  businessDate,
  channelLabels,
  orderPaymentLabel,
  paymentMethodLabel,
  toppingPackagingLabel,
} from "./lib";
import type { OrderChannel, PaymentMethod, ShopOrder } from "./types";

export type ReportTimeRange = "today" | "week" | "month" | "year" | "all";

function parseIsoDateUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatIsoDateUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns inclusive YYYY-MM-DD bounds in Asia/Bangkok for the 5 report presets.
 * - `week`: Monday of the current week through `todayStr`.
 */
export function getReportDateBounds(
  range: ReportTimeRange,
  todayStr = businessDate(),
): { start: string | null; end: string | null } {
  if (range === "all") return { start: null, end: null };
  if (range === "today") return { start: todayStr, end: todayStr };
  const [year, month] = todayStr.split("-");
  if (range === "month") return { start: `${year}-${month}-01`, end: todayStr };
  if (range === "year") return { start: `${year}-01-01`, end: todayStr };
  const d = parseIsoDateUtc(todayStr);
  const dow = d.getUTCDay();
  const daysFromMonday = dow === 0 ? 6 : dow - 1;
  d.setUTCDate(d.getUTCDate() - daysFromMonday);
  return { start: formatIsoDateUtc(d), end: todayStr };
}

export function filterOrdersByDateRange(
  orders: ShopOrder[],
  range: ReportTimeRange,
  todayStr = businessDate(),
): ShopOrder[] {
  const { start, end } = getReportDateBounds(range, todayStr);
  if (!start || !end) return orders;
  return orders.filter(
    (order) => order.businessDate >= start && order.businessDate <= end,
  );
}

export interface DeliveryPayoutBreakdown {
  postPromoSales: number;
  gpRatePercent: number;
  gpFee: number;
  vatOnGp: number;
  totalDeduction: number;
  effectiveRatePercent: number;
  netPayout: number;
}

/**
 * Exact Thai delivery platform payout formula:
 * 1. Base = post-promotion net sales (`postPromoSales`)
 * 2. GP fee = postPromoSales * (gpRatePercent / 100)
 * 3. VAT on GP = gpFee * 0.07 (7% VAT charged on the GP fee itself)
 * 4. Net payout = postPromoSales - gpFee - vatOnGp
 */
export function computeDeliveryPayout(
  postPromoSales: number,
  gpRatePercent: number,
): DeliveryPayoutBreakdown {
  const safeSales = Number.isFinite(postPromoSales)
    ? Math.max(0, postPromoSales)
    : 0;
  const safeRate = Number.isFinite(gpRatePercent)
    ? Math.max(0, Math.min(100, gpRatePercent))
    : 0;
  const gpFee = safeSales * (safeRate / 100);
  const vatOnGp = gpFee * 0.07;
  const totalDeduction = gpFee + vatOnGp;
  const effectiveRatePercent = Number((safeRate * 1.07).toFixed(2));
  const netPayout = safeSales - totalDeduction;
  return {
    postPromoSales: safeSales,
    gpRatePercent: safeRate,
    gpFee,
    vatOnGp,
    totalDeduction,
    effectiveRatePercent,
    netPayout,
  };
}

/**
 * Computes the exact cash portion due for an order (supports both whole-order
 * cash payment and mixed per-line payments containing a cash portion).
 */
export function computeOrderCashDue(order: ShopOrder): number {
  const hasLinePayments = order.items.some((item) => item.paymentMethod);
  if (!hasLinePayments) {
    return order.paymentMethod === "สด" ? Math.max(0, order.total) : 0;
  }
  const grossAmounts = order.items.map((item) =>
    Number.isFinite(item.lineTotal)
      ? (item.lineTotal as number)
      : item.unitPrice * item.quantity,
  );
  const grossTotal = grossAmounts.reduce((sum, amt) => sum + amt, 0);
  if (grossTotal <= 0) return 0;
  let cashSum = 0;
  order.items.forEach((item, idx) => {
    if (item.paymentMethod === "สด") {
      cashSum += (grossAmounts[idx] / grossTotal) * order.total;
    }
  });
  return Math.round(Math.max(0, cashSum));
}

export interface FilteredReportOrdersResult {
  orders: ShopOrder[];
  excludedCount: number;
}

/**
 * Returns orders with excluded categories/products stripped from line items
 * and totals proportionally recomputed for accurate cup/scoop & sales KPIs.
 */
export function filterOrdersByExclusions(
  orders: ShopOrder[],
  excludedCategoryIds: string[],
  excludedProductIds: string[],
  productCategoryMap: Record<string, string>,
): FilteredReportOrdersResult {
  if (!excludedCategoryIds.length && !excludedProductIds.length) {
    return { orders, excludedCount: 0 };
  }
  const catSet = new Set(excludedCategoryIds);
  const prodSet = new Set(excludedProductIds);
  let excludedCount = 0;

  const filtered: ShopOrder[] = [];
  for (const order of orders) {
    const keptItems = order.items.filter((item) => {
      const catId = productCategoryMap[item.productId];
      const drop =
        prodSet.has(item.productId) || (catId ? catSet.has(catId) : false);
      if (drop) excludedCount += item.quantity;
      return !drop;
    });
    if (keptItems.length === 0) continue;
    if (keptItems.length === order.items.length) {
      filtered.push(order);
      continue;
    }
    const lineAmount = (item: ShopOrder["items"][number]) =>
      Number.isFinite(item.lineTotal)
        ? (item.lineTotal as number)
        : item.unitPrice * item.quantity;
    const fullGross = order.items.reduce(
      (sum, item) => sum + lineAmount(item),
      0,
    );
    const keptGross = keptItems.reduce(
      (sum, item) => sum + lineAmount(item),
      0,
    );
    const keptPromoDiscount = keptItems.reduce(
      (sum, item) => sum + (item.discountAmount ?? 0) * item.quantity,
      0,
    );
    const manualRatio = fullGross > 0 ? keptGross / fullGross : 0;
    const keptManualDiscount = Math.round((order.discount || 0) * manualRatio);
    const keptTotal = Math.max(0, keptGross - keptManualDiscount);

    filtered.push({
      ...order,
      items: keptItems,
      subtotal: keptGross,
      discount: keptManualDiscount,
      promoDiscountTotal: keptPromoDiscount,
      total: keptTotal,
    });
  }

  return { orders: filtered, excludedCount };
}

export const reportPaymentMethods: PaymentMethod[] = [
  "สด",
  "โอน",
  "โครงการ",
  "Platform",
];

export interface PaymentMethodSalesValue {
  paymentMethod: PaymentMethod;
  sales: number;
}

export function normalizeReportPaymentMethod(
  value: unknown,
): PaymentMethod | null {
  return typeof value === "string" &&
    reportPaymentMethods.includes(value as PaymentMethod)
    ? (value as PaymentMethod)
    : null;
}

export function aggregatePaymentMethodSales(orders: ShopOrder[]) {
  const summary = Object.fromEntries(
    reportPaymentMethods.map((paymentMethod) => [
      paymentMethod,
      { paymentMethod, sales: 0 },
    ]),
  ) as Record<PaymentMethod, PaymentMethodSalesValue>;
  let unknown = 0;

  orders
    .filter((order) => order.status === "completed")
    .forEach((order) => {
      const total = Number.isFinite(order.total) ? order.total : 0;
      const hasLinePayments = order.items.some((item) => item.paymentMethod);
      if (!hasLinePayments) {
        const method = normalizeReportPaymentMethod(order.paymentMethod);
        if (method) summary[method].sales += total;
        else unknown += total;
        return;
      }

      const grossAmounts = order.items.map((item) =>
        Number.isFinite(item.lineTotal)
          ? (item.lineTotal as number)
          : item.unitPrice * item.quantity,
      );
      const grossTotal = grossAmounts.reduce((sum, amount) => sum + amount, 0);
      if (grossTotal === 0) {
        unknown += total;
        return;
      }
      order.items.forEach((item, index) => {
        const payableAmount = (grossAmounts[index] / grossTotal) * total;
        const method = normalizeReportPaymentMethod(item.paymentMethod);
        if (method) summary[method].sales += payableAmount;
        else unknown += payableAmount;
      });
    });

  return {
    methods: reportPaymentMethods.map((method) => summary[method]),
    unknown,
  };
}

export const reportChannels: OrderChannel[] = [
  "หน้าร้าน",
  "Lineman",
  "Grab",
  "Openchat",
];

export const salesChannelColors: Record<OrderChannel, string> = {
  หน้าร้าน: "#7161ad",
  Lineman: "#56a66f",
  Grab: "#e5b83f",
  Openchat: "#5797bd",
};

export interface ChannelSalesValue {
  channel: OrderChannel;
  sales: number;
  orderCount: number;
}

export interface HourlyChannelSales {
  hour: number;
  label: string;
  channels: Record<OrderChannel, number>;
  total: number;
}

const emptyChannelAmounts = (): Record<OrderChannel, number> => ({
  หน้าร้าน: 0,
  Lineman: 0,
  Grab: 0,
  Openchat: 0,
});

export function normalizeSalesChannel(value: unknown): OrderChannel | null {
  if (typeof value !== "string") return null;
  const compact = value
    .trim()
    .toLocaleLowerCase("en")
    .replace(/[\s_-]+/g, "");
  if (value.trim() === "หน้าร้าน" || compact === "storefront")
    return "หน้าร้าน";
  if (compact === "lineman") return "Lineman";
  if (compact === "grab") return "Grab";
  if (compact === "openchat") return "Openchat";
  return null;
}

const bangkokHourFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Bangkok",
  hour: "2-digit",
  hourCycle: "h23",
});

export function bangkokHour(value: string): number | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const hour = Number(bangkokHourFormatter.format(date));
  return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : null;
}

export function aggregateSalesChannels(orders: ShopOrder[]) {
  const completed = orders.filter((order) => order.status === "completed");
  const summary = Object.fromEntries(
    reportChannels.map((channel) => [
      channel,
      { channel, sales: 0, orderCount: 0 },
    ]),
  ) as Record<OrderChannel, ChannelSalesValue>;
  const byHour = new Map<number, Record<OrderChannel, number>>();
  const unknown = { sales: 0, orderCount: 0 };

  completed.forEach((order) => {
    const total = Number.isFinite(order.total) ? order.total : 0;
    const channel = normalizeSalesChannel(order.channel);
    if (!channel) {
      unknown.sales += total;
      unknown.orderCount += 1;
      return;
    }
    summary[channel].sales += total;
    summary[channel].orderCount += 1;
    const hour = bangkokHour(order.createdAt);
    if (hour === null) return;
    const amounts = byHour.get(hour) ?? emptyChannelAmounts();
    amounts[channel] += total;
    byHour.set(hour, amounts);
  });

  const hourly: HourlyChannelSales[] = [...byHour.entries()]
    .sort(([left], [right]) => left - right)
    .map(([hour, channels]) => ({
      hour,
      label: `${String(hour).padStart(2, "0")}:00–${String(hour).padStart(2, "0")}:59`,
      channels,
      total: reportChannels.reduce(
        (sum, channel) => sum + channels[channel],
        0,
      ),
    }));

  return {
    channels: reportChannels.map((channel) => summary[channel]),
    hourly,
    unknown,
  };
}

export function completedSalesSummary(orders: ShopOrder[]) {
  const completed = orders.filter((order) => order.status === "completed");
  const promoDiscountTotal = completed.reduce((sum, order) => {
    if (Number.isFinite(order.promoDiscountTotal))
      return sum + (order.promoDiscountTotal as number);
    return (
      sum +
      order.items.reduce(
        (itemSum, item) => itemSum + (item.discountAmount ?? 0) * item.quantity,
        0,
      )
    );
  }, 0);
  const manualDiscountTotal = completed.reduce(
    (sum, order) => sum + (Number.isFinite(order.discount) ? order.discount : 0),
    0,
  );
  return {
    completed,
    sales: completed.reduce((sum, order) => sum + order.total, 0),
    cups: completed
      .flatMap((order) => order.items)
      .reduce((sum, item) => sum + item.quantity, 0),
    promoDiscountTotal,
    manualDiscountTotal,
    totalDiscount: promoDiscountTotal + manualDiscountTotal,
  };
}

export function buildOrderExportRows(orders: ShopOrder[]) {
  return orders
    .filter((order) => order.status !== "pending")
    .flatMap((order) =>
      order.items.map((item) => {
        const promoDiscountPerUnit = item.discountAmount ?? 0;
        const originalUnitPrice = item.originalUnitPrice ?? item.unitPrice;
        const orderPromoDiscount =
          order.promoDiscountTotal ??
          order.items.reduce(
            (sum, entry) => sum + (entry.discountAmount ?? 0) * entry.quantity,
            0,
          );
        const promoSource =
          item.appliedPromotion?.source === "store_default"
            ? "โปรทั้งร้าน"
            : item.appliedPromotion?.source === "item_override"
              ? "โปรเฉพาะเมนู"
              : "ไม่มี";
        return {
          เลขออเดอร์: order.id,
          เลขคิว: order.queueNumber,
          วันที่และเวลา: order.createdAt,
          ชื่อลูกค้า: order.customerName,
          สินค้า: item.productName,
          "ท็อปปิ้ง/ตัวเลือก": (item.selectedOptions ?? []).join(", "),
          จำนวน: item.quantity,
          ราคาหลัก: item.priceBreakdown?.basePrice ?? item.basePrice,
          ค่าพรีเมียม: item.priceBreakdown?.premiumIncludedSurcharge ?? 0,
          ค่าเพิ่มพิเศษ: item.priceBreakdown?.extraToppingCharges ?? 0,
          รูปแบบท็อปปิ้ง: toppingPackagingLabel(item),
          ค่าบรรจุภัณฑ์ต่อถ้วย: item.packagingSurchargePerUnit ?? 0,
          ค่าบรรจุภัณฑ์รวม:
            item.packagingSurchargeTotal ??
            (item.packagingSurchargePerUnit ?? 0) * item.quantity,
          ราคาปกติต่อชิ้น: originalUnitPrice,
          ส่วนลดโปรโมชั่นต่อชิ้น: promoDiscountPerUnit,
          แหล่งโปรโมชั่น: promoSource,
          ราคาต่อชิ้น: item.unitPrice,
          ยอดรวมรายการ: item.lineTotal ?? item.unitPrice * item.quantity,
          ส่วนลดโปรโมชั่นทั้งออเดอร์: orderPromoDiscount,
          ส่วนลดทั้งออเดอร์: order.discount,
          ยอดสุทธิทั้งออเดอร์: order.total,
          วิธีชำระเงิน: item.paymentMethod
            ? paymentMethodLabel(item.paymentMethod)
            : orderPaymentLabel(order),
          ช่องทางการขาย: channelLabels[order.channel] ?? order.channel,
          สถานะ: order.status === "completed" ? "พร้อมส่ง" : "ยกเลิก",
        };
      }),
    );
}
