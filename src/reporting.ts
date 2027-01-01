import {
  businessDate,
  channelLabels,
  orderPaymentLabel,
  paymentMethodLabel,
  toppingPackagingLabel,
} from "./lib";
import type { OrderChannel, PaymentMethod, ShopOrder } from "./types";

export type ReportTimeRange = "today" | "week" | "month" | "year" | "all";

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function safeNonNegative(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, value)
    : 0;
}

export function safeLineAmount(
  item: ShopOrder["items"][number],
): number {
  if (typeof item.lineTotal === "number" && Number.isFinite(item.lineTotal)) {
    return Math.max(0, item.lineTotal);
  }
  return safeNonNegative(item.unitPrice) * safeNonNegative(item.quantity);
}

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
  return orders.filter((order) => {
    if (typeof order.businessDate !== "string") return false;
    const orderDate = order.businessDate.slice(0, 10);
    return (
      /^\d{4}-\d{2}-\d{2}$/.test(orderDate) &&
      orderDate >= start &&
      orderDate <= end
    );
  });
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
  const safeSales = roundCurrency(safeNonNegative(postPromoSales));
  const safeRate = Number.isFinite(gpRatePercent)
    ? Math.max(0, Math.min(100, gpRatePercent))
    : 0;
  const gpFee = roundCurrency(safeSales * (safeRate / 100));
  const vatOnGp = roundCurrency(gpFee * 0.07);
  const totalDeduction = roundCurrency(gpFee + vatOnGp);
  const effectiveRatePercent = roundCurrency(safeRate * 1.07);
  const netPayout = roundCurrency(Math.max(0, safeSales - totalDeduction));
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
    return order.paymentMethod === "สด" ? safeNonNegative(order.total) : 0;
  }
  const grossAmounts = order.items.map((item) => safeLineAmount(item));
  const grossTotal = grossAmounts.reduce((sum, amt) => sum + amt, 0);
  if (grossTotal <= 0) return 0;
  const total = safeNonNegative(order.total);
  let cashSum = 0;
  order.items.forEach((item, idx) => {
    if (item.paymentMethod === "สด") {
      cashSum += (grossAmounts[idx] / grossTotal) * total;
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
  options: { completedOnlyCount?: boolean } = {},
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
      if (drop) {
        const safeQty = safeNonNegative(item.quantity);
        if (!options.completedOnlyCount || order.status === "completed") {
          excludedCount += safeQty;
        }
      }
      return !drop;
    });
    if (keptItems.length === 0) continue;
    if (keptItems.length === order.items.length) {
      filtered.push(order);
      continue;
    }
    const fullGross = order.items.reduce(
      (sum, item) => sum + safeLineAmount(item),
      0,
    );
    const keptGross = roundCurrency(
      keptItems.reduce((sum, item) => sum + safeLineAmount(item), 0),
    );
    const keptPromoDiscount = roundCurrency(
      keptItems.reduce(
        (sum, item) =>
          sum +
          safeNonNegative(item.discountAmount) * safeNonNegative(item.quantity),
        0,
      ),
    );
    const manualRatio = fullGross > 0 ? keptGross / fullGross : 0;
    const safeOrderDiscount = safeNonNegative(order.discount);
    const keptManualDiscount = Math.min(
      keptGross,
      Math.round(safeOrderDiscount * manualRatio),
    );
    const keptTotal = roundCurrency(Math.max(0, keptGross - keptManualDiscount));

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
      const total = safeNonNegative(order.total);
      const hasLinePayments = order.items.some((item) => item.paymentMethod);
      if (!hasLinePayments) {
        const method = normalizeReportPaymentMethod(order.paymentMethod);
        if (method) summary[method].sales += total;
        else unknown += total;
        return;
      }

      const grossAmounts = order.items.map((item) => safeLineAmount(item));
      const grossTotal = grossAmounts.reduce((sum, amount) => sum + amount, 0);
      if (grossTotal <= 0) {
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
    methods: reportPaymentMethods.map((method) => ({
      ...summary[method],
      sales: roundCurrency(summary[method].sales),
    })),
    unknown: roundCurrency(unknown),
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
    const total = safeNonNegative(order.total);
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
    .map(([hour, channels]) => {
      const roundedChannels = Object.fromEntries(
        reportChannels.map((channel) => [
          channel,
          roundCurrency(channels[channel]),
        ]),
      ) as Record<OrderChannel, number>;
      return {
        hour,
        label: `${String(hour).padStart(2, "0")}:00–${String(hour).padStart(2, "0")}:59`,
        channels: roundedChannels,
        total: roundCurrency(
          reportChannels.reduce(
            (sum, channel) => sum + roundedChannels[channel],
            0,
          ),
        ),
      };
    });

  return {
    channels: reportChannels.map((channel) => ({
      ...summary[channel],
      sales: roundCurrency(summary[channel].sales),
    })),
    hourly,
    unknown: {
      ...unknown,
      sales: roundCurrency(unknown.sales),
    },
  };
}

export function completedSalesSummary(orders: ShopOrder[]) {
  const completed = orders.filter((order) => order.status === "completed");
  const promoDiscountTotal = roundCurrency(
    completed.reduce((sum, order) => {
      if (
        typeof order.promoDiscountTotal === "number" &&
        Number.isFinite(order.promoDiscountTotal)
      )
        return sum + safeNonNegative(order.promoDiscountTotal);
      return (
        sum +
        order.items.reduce(
          (itemSum, item) =>
            itemSum +
            safeNonNegative(item.discountAmount) *
              safeNonNegative(item.quantity),
          0,
        )
      );
    }, 0),
  );
  const manualDiscountTotal = roundCurrency(
    completed.reduce(
      (sum, order) => sum + safeNonNegative(order.discount),
      0,
    ),
  );
  const sales = roundCurrency(
    completed.reduce(
      (sum, order) => sum + safeNonNegative(order.total),
      0,
    ),
  );
  const cups = completed
    .flatMap((order) => order.items)
    .reduce((sum, item) => sum + safeNonNegative(item.quantity), 0);
  return {
    completed,
    sales,
    cups,
    promoDiscountTotal,
    manualDiscountTotal,
    totalDiscount: roundCurrency(promoDiscountTotal + manualDiscountTotal),
  };
}

export function buildOrderExportRows(orders: ShopOrder[]) {
  return orders
    .filter((order) => order.status !== "pending")
    .flatMap((order) =>
      order.items.map((item) => {
        const quantity = safeNonNegative(item.quantity);
        const unitPrice = safeNonNegative(item.unitPrice);
        const promoDiscountPerUnit = safeNonNegative(item.discountAmount);
        const originalUnitPrice =
          typeof item.originalUnitPrice === "number" &&
          Number.isFinite(item.originalUnitPrice)
            ? item.originalUnitPrice
            : unitPrice;
        const orderPromoDiscount =
          typeof order.promoDiscountTotal === "number" &&
          Number.isFinite(order.promoDiscountTotal)
            ? safeNonNegative(order.promoDiscountTotal)
            : order.items.reduce(
                (sum, entry) =>
                  sum +
                  safeNonNegative(entry.discountAmount) *
                    safeNonNegative(entry.quantity),
                0,
              );
        const packagingPerUnit = safeNonNegative(
          item.packagingSurchargePerUnit,
        );
        const packagingTotal =
          typeof item.packagingSurchargeTotal === "number" &&
          Number.isFinite(item.packagingSurchargeTotal)
            ? safeNonNegative(item.packagingSurchargeTotal)
            : roundCurrency(packagingPerUnit * quantity);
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
          จำนวน: quantity,
          ราคาหลัก: safeNonNegative(
            item.priceBreakdown?.basePrice ?? item.basePrice,
          ),
          ค่าพรีเมียม: safeNonNegative(
            item.priceBreakdown?.premiumIncludedSurcharge,
          ),
          ค่าเพิ่มพิเศษ: safeNonNegative(
            item.priceBreakdown?.extraToppingCharges,
          ),
          รูปแบบท็อปปิ้ง: toppingPackagingLabel(item),
          ค่าบรรจุภัณฑ์ต่อถ้วย: packagingPerUnit,
          ค่าบรรจุภัณฑ์รวม: packagingTotal,
          ราคาปกติต่อชิ้น: originalUnitPrice,
          ส่วนลดโปรโมชั่นต่อชิ้น: promoDiscountPerUnit,
          แหล่งโปรโมชั่น: promoSource,
          ราคาต่อชิ้น: unitPrice,
          ยอดรวมรายการ: safeLineAmount(item),
          ส่วนลดโปรโมชั่นทั้งออเดอร์: orderPromoDiscount,
          ส่วนลดทั้งออเดอร์: safeNonNegative(order.discount),
          ยอดสุทธิทั้งออเดอร์: safeNonNegative(order.total),
          วิธีชำระเงิน: item.paymentMethod
            ? paymentMethodLabel(item.paymentMethod)
            : orderPaymentLabel(order),
          ช่องทางการขาย: channelLabels[order.channel] ?? order.channel,
          สถานะ: order.status === "completed" ? "พร้อมส่ง" : "ยกเลิก",
        };
      }),
    );
}
