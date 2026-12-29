import type {
  ExpenseCategory,
  ExpenseCategorySummaryRow,
  ExpenseEntry,
  ExpenseInputMode,
  ExpenseItem,
  ExpenseItemSummaryRow,
  ExpensePricingResult,
} from "./types";

const thbFormatter = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const thbCompactFormatter = new Intl.NumberFormat("th-TH", {
  style: "currency",
  currency: "THB",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const quantityFormatter = new Intl.NumberFormat("th-TH", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 4,
});

const thaiDateFormatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export const MAX_EXPENSE_QUANTITY = 1_000_000;
export const MAX_EXPENSE_PRICE = 100_000_000;

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundQuantity(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

export function formatMoneyThb(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return thbCompactFormatter.format(safe);
}

export function formatMoneyPrecise(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return thbFormatter.format(safe);
}

export function formatQuantity(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return quantityFormatter.format(safe);
}

export function formatThaiDate(dateStr: string): string {
  if (!isValidIsoDate(dateStr)) return dateStr || "-";
  const parsed = new Date(`${dateStr}T12:00:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return thaiDateFormatter.format(parsed);
}

export function isValidIsoDate(value: string): boolean {
  if (typeof value !== "string") return false;
  if (!/^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

export function normalizeCategoryPrefix(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

export function validateCategoryPrefix(prefix: string): string | null {
  const normalized = prefix.trim().toUpperCase();
  if (!/^[A-Z0-9]{2,8}$/.test(normalized)) {
    return "คำนำหน้ารหัสต้องเป็นตัวอักษรภาษาอังกฤษพิมพ์ใหญ่หรือตัวเลข 2–8 ตัว (เช่น ING, PKG)";
  }
  return null;
}

export function normalizeSkuCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function validateSkuCode(code: string): string | null {
  const normalized = normalizeSkuCode(code);
  if (!normalized) return "กรุณาระบุรหัสสินค้า";
  if (normalized.length > 32) return "รหัสสินค้าต้องไม่เกิน 32 ตัวอักษร";
  if (/[a-z]/.test(normalized)) {
    return "รหัสสินค้าต้องเป็นตัวพิมพ์ใหญ่";
  }
  return null;
}

export function suggestNextSkuCode(
  prefix: string,
  items: Pick<ExpenseItem, "code">[],
): string {
  const cleanPrefix = normalizeCategoryPrefix(prefix) || "EXP";
  const pattern = new RegExp(`^${cleanPrefix}-(\\d+)$`);
  let maxNumber = 0;
  const existingCodes = new Set<string>();

  for (const item of items) {
    const code = normalizeSkuCode(item.code);
    existingCodes.add(code);
    const match = pattern.exec(code);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }

  let candidateNum = maxNumber + 1;
  let candidate = `${cleanPrefix}-${String(candidateNum).padStart(3, "0")}`;
  while (existingCodes.has(candidate)) {
    candidateNum += 1;
    candidate = `${cleanPrefix}-${String(candidateNum).padStart(3, "0")}`;
  }
  return candidate;
}

export function isDuplicateSkuCode(
  code: string,
  items: Pick<ExpenseItem, "id" | "code">[],
  excludeItemId?: string,
): boolean {
  const target = normalizeSkuCode(code);
  if (!target) return false;
  return items.some(
    (item) =>
      item.id !== excludeItemId && normalizeSkuCode(item.code) === target,
  );
}

export function computeExpensePricing(input: {
  mode: ExpenseInputMode;
  quantity: number | string;
  rawPrice: number | string;
}): ExpensePricingResult {
  const qty =
    typeof input.quantity === "string"
      ? Number(input.quantity.trim())
      : input.quantity;
  const price =
    typeof input.rawPrice === "string"
      ? Number(input.rawPrice.trim())
      : input.rawPrice;

  if (!Number.isFinite(qty) || qty <= 0) {
    return {
      valid: false,
      quantity: 0,
      unitPrice: 0,
      totalPrice: 0,
      error: "กรุณาระบุจำนวนมากกว่า 0",
    };
  }
  if (qty > MAX_EXPENSE_QUANTITY) {
    return {
      valid: false,
      quantity: 0,
      unitPrice: 0,
      totalPrice: 0,
      error: "จำนวนต้องไม่เกิน 1,000,000",
    };
  }
  if (
    typeof input.rawPrice === "string" &&
    input.rawPrice.trim() === ""
  ) {
    return {
      valid: false,
      quantity: roundQuantity(qty),
      unitPrice: 0,
      totalPrice: 0,
      error: "กรุณาระบุราคา",
    };
  }
  if (!Number.isFinite(price) || price < 0) {
    return {
      valid: false,
      quantity: roundQuantity(qty),
      unitPrice: 0,
      totalPrice: 0,
      error: "ราคาต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป",
    };
  }

  const safeQty = roundQuantity(qty);
  if (safeQty <= 0) {
    return {
      valid: false,
      quantity: 0,
      unitPrice: 0,
      totalPrice: 0,
      error: "กรุณาระบุจำนวนมากกว่า 0 (ทศนิยมไม่เกิน 4 ตำแหน่ง)",
    };
  }
  const rawTotal = input.mode === "total" ? price : price * safeQty;
  const rawUnit = input.mode === "unit" ? price : price / safeQty;

  if (
    !Number.isFinite(rawTotal) ||
    !Number.isFinite(rawUnit) ||
    rawTotal > MAX_EXPENSE_PRICE ||
    rawUnit > MAX_EXPENSE_PRICE
  ) {
    return {
      valid: false,
      quantity: safeQty,
      unitPrice: 0,
      totalPrice: 0,
      error: "จำนวนเงินเกินขอบเขตที่ระบบรองรับ",
    };
  }

  return {
    valid: true,
    quantity: safeQty,
    unitPrice: roundCurrency(rawUnit),
    totalPrice: roundCurrency(rawTotal),
  };
}

export function sortEntriesDesc(entries: ExpenseEntry[]): ExpenseEntry[] {
  return [...entries].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function aggregateExpensesByItem(
  entries: ExpenseEntry[],
  items: ExpenseItem[],
  categories: ExpenseCategory[],
): ExpenseItemSummaryRow[] {
  const itemMap = new Map(items.map((item) => [item.id, item]));
  const catMap = new Map(categories.map((cat) => [cat.id, cat]));
  const grouped = new Map<string, ExpenseEntry[]>();

  for (const entry of entries) {
    if (entry.active === false) continue;
    const list = grouped.get(entry.itemId) ?? [];
    list.push(entry);
    grouped.set(entry.itemId, list);
  }

  const rows: ExpenseItemSummaryRow[] = [];

  for (const [itemId, groupEntries] of grouped.entries()) {
    const sorted = sortEntriesDesc(groupEntries);
    const latest = sorted[0];
    const currentItem = itemMap.get(itemId);
    const categoryId = currentItem?.categoryId ?? latest.categoryId;
    const categoryName = catMap.get(categoryId)?.name ?? "ไม่ระบุหมวดหมู่";

    const unitTotals = new Map<string, number>();
    let totalSpend = 0;

    for (const entry of sorted) {
      const unitKey = entry.unit.trim() || "-";
      unitTotals.set(unitKey, roundQuantity((unitTotals.get(unitKey) ?? 0) + entry.quantity));
      totalSpend += Number.isFinite(entry.totalPrice) ? entry.totalPrice : 0;
    }

    const units = [...unitTotals.entries()].map(([unit, quantity]) => ({
      unit,
      quantity,
    }));
    const hasMixedUnits = units.length > 1;
    const totalQuantity = hasMixedUnits ? null : units[0]?.quantity ?? 0;
    const unitLabel = hasMixedUnits ? "คละหน่วย" : units[0]?.unit ?? "";
    const quantityDisplay = units
      .map((u) => `${formatQuantity(u.quantity)} ${u.unit}`)
      .join(" + ");
    const roundedTotal = roundCurrency(totalSpend);
    const averageUnitPrice =
      !hasMixedUnits && totalQuantity && totalQuantity > 0
        ? roundCurrency(roundedTotal / totalQuantity)
        : null;

    rows.push({
      itemId,
      code: currentItem?.code ?? latest.itemCodeSnapshot,
      name: currentItem?.name ?? latest.itemNameSnapshot,
      categoryId,
      categoryName,
      entryCount: sorted.length,
      hasMixedUnits,
      units,
      totalQuantity,
      unitLabel,
      quantityDisplay,
      averageUnitPrice,
      totalSpend: roundedTotal,
      entries: sorted,
    });
  }

  return rows.sort((a, b) => {
    if (b.totalSpend !== a.totalSpend) return b.totalSpend - a.totalSpend;
    return a.code.localeCompare(b.code);
  });
}

export function aggregateExpensesByCategory(
  entries: ExpenseEntry[],
  categories: ExpenseCategory[],
): ExpenseCategorySummaryRow[] {
  const catMap = new Map(categories.map((cat) => [cat.id, cat]));
  const bucket = new Map<string, { count: number; total: number }>();
  let grandTotal = 0;

  for (const entry of entries) {
    if (entry.active === false) continue;
    const amount = Number.isFinite(entry.totalPrice) ? entry.totalPrice : 0;
    const prev = bucket.get(entry.categoryId) ?? { count: 0, total: 0 };
    prev.count += 1;
    prev.total += amount;
    bucket.set(entry.categoryId, prev);
    grandTotal += amount;
  }

  const safeGrand = roundCurrency(grandTotal);
  const rows: ExpenseCategorySummaryRow[] = [];

  for (const [categoryId, stats] of bucket.entries()) {
    const cat = catMap.get(categoryId);
    const totalSpend = roundCurrency(stats.total);
    rows.push({
      categoryId,
      categoryName: cat?.name ?? "ไม่ระบุหมวดหมู่",
      codePrefix: cat?.codePrefix ?? "-",
      entryCount: stats.count,
      totalSpend,
      sharePercent:
        safeGrand > 0 ? roundCurrency((totalSpend / safeGrand) * 100) : 0,
    });
  }

  return rows.sort((a, b) => {
    if (b.totalSpend !== a.totalSpend) return b.totalSpend - a.totalSpend;
    return a.categoryName.localeCompare(b.categoryName, "th");
  });
}

export function computeNetDifference(
  netSalesAfterGpVat: number,
  totalExpenses: number,
): number {
  const sales = Number.isFinite(netSalesAfterGpVat) ? netSalesAfterGpVat : 0;
  const expenses = Number.isFinite(totalExpenses) ? totalExpenses : 0;
  return roundCurrency(sales - expenses);
}

export function buildExpenseExcelSheets(
  itemRows: ExpenseItemSummaryRow[],
  categoryRows: ExpenseCategorySummaryRow[],
  entries: ExpenseEntry[],
  categories: ExpenseCategory[],
) {
  const catMap = new Map(categories.map((cat) => [cat.id, cat.name]));
  const activeEntries = sortEntriesDesc(
    entries.filter((entry) => entry.active !== false),
  );

  return {
    สรุปตามรหัสสินค้า: itemRows.map((row) => ({
      รหัสสินค้า: row.code,
      ชื่อสินค้า: row.name,
      หมวดหมู่: row.categoryName,
      จำนวนรายการซื้อ: row.entryCount,
      จำนวนรวม: row.quantityDisplay,
      "ราคาเฉลี่ยต่อหน่วย (บาท)":
        row.averageUnitPrice === null ? "คละหน่วย" : row.averageUnitPrice,
      "ยอดจ่ายรวม (บาท)": row.totalSpend,
    })),
    สรุปตามหมวดหมู่: categoryRows.map((row) => ({
      หมวดหมู่: row.categoryName,
      คำนำหน้ารหัส: row.codePrefix,
      จำนวนรายการ: row.entryCount,
      "ยอดจ่ายรวม (บาท)": row.totalSpend,
      "สัดส่วน (%)": row.sharePercent,
    })),
    รายการซื้อทั้งหมด: activeEntries.map((entry) => ({
      วันที่: entry.date,
      รหัสสินค้า: entry.itemCodeSnapshot,
      ชื่อสินค้า: entry.itemNameSnapshot,
      หมวดหมู่: catMap.get(entry.categoryId) ?? "ไม่ระบุหมวดหมู่",
      จำนวน: entry.quantity,
      หน่วย: entry.unit,
      "ราคาต่อหน่วย (บาท)": entry.unitPrice,
      "ราคารวม (บาท)": entry.totalPrice,
      โหมดกรอกราคา: entry.inputMode === "total" ? "กรอกราคารวม" : "กรอกราคาต่อหน่วย",
      หมายเหตุ: entry.note ?? "",
    })),
  };
}
