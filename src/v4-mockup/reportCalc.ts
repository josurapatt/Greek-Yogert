import { businessDate } from "../lib";
import type { ShopOrder } from "../types";

export type V4ReportRange = "today" | "week" | "month" | "year" | "all";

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
  range: V4ReportRange,
  todayStr = businessDate(),
): { start: string | null; end: string | null } {
  if (range === "all") return { start: null, end: null };
  if (range === "today") return { start: todayStr, end: todayStr };
  const [year, month] = todayStr.split("-");
  if (range === "month") return { start: `${year}-${month}-01`, end: todayStr };
  if (range === "year") return { start: `${year}-01-01`, end: todayStr };
  // Week: Monday..today
  const d = parseIsoDateUtc(todayStr);
  const dow = d.getUTCDay(); // 0=Sun..6=Sat
  const daysFromMonday = dow === 0 ? 6 : dow - 1;
  d.setUTCDate(d.getUTCDate() - daysFromMonday);
  return { start: formatIsoDateUtc(d), end: todayStr };
}

export function filterOrdersByDateRange(
  orders: ShopOrder[],
  range: V4ReportRange,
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
  const safeSales = Number.isFinite(postPromoSales) ? Math.max(0, postPromoSales) : 0;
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
      const drop = prodSet.has(item.productId) || (catId ? catSet.has(catId) : false);
      if (drop) excludedCount += item.quantity;
      return !drop;
    });
    if (!keptItems.length) continue;

    const fullGross = order.items.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
      0,
    );
    const keptGross = keptItems.reduce(
      (sum, item) => sum + item.unitPrice * item.quantity,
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
