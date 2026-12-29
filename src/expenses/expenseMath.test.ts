import { describe, expect, it } from "vitest";
import {
  aggregateExpensesByCategory,
  aggregateExpensesByItem,
  buildExpenseExcelSheets,
  computeExpensePricing,
  computeNetDifference,
  isDuplicateSkuCode,
  isValidIsoDate,
  normalizeCategoryPrefix,
  normalizeSkuCode,
  suggestNextSkuCode,
  validateCategoryPrefix,
  validateSkuCode,
} from "./expenseMath";
import type { ExpenseCategory, ExpenseEntry, ExpenseItem } from "./types";

const categories: ExpenseCategory[] = [
  {
    id: "cat-ing",
    name: "วัตถุดิบ",
    codePrefix: "ING",
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    createdBy: "u1",
    updatedBy: "u1",
  },
  {
    id: "cat-pkg",
    name: "บรรจุภัณฑ์",
    codePrefix: "PKG",
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    createdBy: "u1",
    updatedBy: "u1",
  },
];

const items: ExpenseItem[] = [
  {
    id: "i1",
    code: "ING-001",
    name: "นมสด",
    categoryId: "cat-ing",
    defaultUnit: "แกลลอน",
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    createdBy: "u1",
    updatedBy: "u1",
  },
  {
    id: "i2",
    code: "ING-004",
    name: "น้ำผึ้ง",
    categoryId: "cat-ing",
    defaultUnit: "ขวด",
    active: false,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    createdBy: "u1",
    updatedBy: "u1",
  },
  {
    id: "i3",
    code: "PKG-002",
    name: "ถ้วย 200g",
    categoryId: "cat-pkg",
    defaultUnit: "แพ็ค",
    active: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    createdBy: "u1",
    updatedBy: "u1",
  },
];

function makeEntry(overrides: Partial<ExpenseEntry>): ExpenseEntry {
  return {
    id: "e1",
    date: "2026-12-28",
    itemId: "i1",
    itemCodeSnapshot: "ING-001",
    itemNameSnapshot: "นมสด",
    categoryId: "cat-ing",
    quantity: 2,
    unit: "แกลลอน",
    unitPrice: 200,
    totalPrice: 400,
    inputMode: "unit",
    note: "",
    active: true,
    createdAt: "2026-12-28T01:00:00.000Z",
    updatedAt: "2026-12-28T01:00:00.000Z",
    createdBy: "u1",
    updatedBy: "u1",
    ...overrides,
  };
}

describe("expenseMath", () => {
  it("computes 2-way pricing accurately and guards invalid numbers", () => {
    expect(
      computeExpensePricing({ mode: "total", quantity: "3", rawPrice: "100" }),
    ).toEqual({
      valid: true,
      quantity: 3,
      unitPrice: 33.33,
      totalPrice: 100,
    });

    expect(
      computeExpensePricing({ mode: "unit", quantity: 2.5, rawPrice: 120 }),
    ).toEqual({
      valid: true,
      quantity: 2.5,
      unitPrice: 120,
      totalPrice: 300,
    });

    expect(
      computeExpensePricing({ mode: "total", quantity: 0, rawPrice: 100 }).valid,
    ).toBe(false);
    expect(
      computeExpensePricing({ mode: "total", quantity: -1, rawPrice: 100 }).valid,
    ).toBe(false);
    expect(
      computeExpensePricing({ mode: "unit", quantity: 2, rawPrice: -5 }).valid,
    ).toBe(false);
    expect(
      computeExpensePricing({ mode: "total", quantity: Number.NaN, rawPrice: 10 }).valid,
    ).toBe(false);
    expect(
      computeExpensePricing({
        mode: "unit",
        quantity: 2,
        rawPrice: Number.POSITIVE_INFINITY,
      }).valid,
    ).toBe(false);
    expect(
      computeExpensePricing({ mode: "unit", quantity: 0.00001, rawPrice: 100 })
        .valid,
    ).toBe(false);
  });

  it("normalizes prefixes/SKUs, suggests next SKU scanning inactive items too, and detects duplicates", () => {
    expect(normalizeCategoryPrefix(" ing-! ")).toBe("ING");
    expect(validateCategoryPrefix("ING")).toBeNull();
    expect(validateCategoryPrefix("A")).not.toBeNull();
    expect(normalizeSkuCode("  ing-005  ")).toBe("ING-005");
    expect(validateSkuCode("ING-005")).toBeNull();
    expect(validateSkuCode("ing-005")).toBeNull(); // normalized internally
    expect(validateSkuCode("A".repeat(33))).not.toBeNull();
    expect(isValidIsoDate("2026-12-28")).toBe(true);
    expect(isValidIsoDate("2026-02-30")).toBe(false);

    // ING-004 is inactive, so next suggestion MUST be ING-005
    expect(suggestNextSkuCode("ING", items)).toBe("ING-005");
    expect(suggestNextSkuCode("PKG", items)).toBe("PKG-003");
    expect(suggestNextSkuCode("UTL", items)).toBe("UTL-001");

    expect(isDuplicateSkuCode("ing-001", items)).toBe(true);
    expect(isDuplicateSkuCode("ING-001", items, "i1")).toBe(false);
    expect(isDuplicateSkuCode("ING-004", items)).toBe(true);
    expect(isDuplicateSkuCode("ING-009", items)).toBe(false);
  });

  it("aggregates items with weighted average and handles mixed units gracefully", () => {
    const entries = [
      makeEntry({
        id: "e1",
        itemId: "i1",
        quantity: 2,
        unit: "แกลลอน",
        unitPrice: 200,
        totalPrice: 400,
      }),
      makeEntry({
        id: "e2",
        itemId: "i1",
        date: "2026-12-27",
        quantity: 3,
        unit: "แกลลอน",
        unitPrice: 250,
        totalPrice: 750,
      }),
      makeEntry({
        id: "e3",
        itemId: "i3",
        itemCodeSnapshot: "PKG-002",
        itemNameSnapshot: "ถ้วย 200g",
        categoryId: "cat-pkg",
        quantity: 2,
        unit: "ลัง",
        unitPrice: 500,
        totalPrice: 1000,
      }),
      makeEntry({
        id: "e4",
        itemId: "i3",
        itemCodeSnapshot: "PKG-002",
        itemNameSnapshot: "ถ้วย 200g",
        categoryId: "cat-pkg",
        quantity: 5,
        unit: "แพ็ค",
        unitPrice: 100,
        totalPrice: 500,
      }),
      makeEntry({
        id: "e-deleted",
        active: false,
        totalPrice: 9999,
      }),
    ];

    const itemRows = aggregateExpensesByItem(entries, items, categories);
    expect(itemRows).toHaveLength(2);
    // Highest spend first: PKG-002 (1500) before ING-001 (1150)
    expect(itemRows[0].code).toBe("PKG-002");
    expect(itemRows[0].hasMixedUnits).toBe(true);
    expect(itemRows[0].averageUnitPrice).toBeNull();
    expect(itemRows[0].quantityDisplay).toBe("2 ลัง + 5 แพ็ค");
    expect(itemRows[0].totalSpend).toBe(1500);

    expect(itemRows[1].code).toBe("ING-001");
    expect(itemRows[1].hasMixedUnits).toBe(false);
    expect(itemRows[1].totalQuantity).toBe(5);
    expect(itemRows[1].averageUnitPrice).toBe(230);
    expect(itemRows[1].totalSpend).toBe(1150);

    const catRows = aggregateExpensesByCategory(entries, categories);
    expect(catRows[0].categoryId).toBe("cat-pkg");
    expect(catRows[0].totalSpend).toBe(1500);
    expect(catRows[0].sharePercent).toBeCloseTo(56.6, 1);
    expect(catRows[1].categoryId).toBe("cat-ing");
    expect(catRows[1].totalSpend).toBe(1150);

    expect(computeNetDifference(3000, 2650)).toBe(350);
    expect(computeNetDifference(2000, 2650)).toBe(-650);

    const sheets = buildExpenseExcelSheets(itemRows, catRows, entries, categories);
    expect(Object.keys(sheets)).toEqual([
      "สรุปตามรหัสสินค้า",
      "สรุปตามหมวดหมู่",
      "รายการซื้อทั้งหมด",
    ]);
    expect(sheets.สรุปตามรหัสสินค้า[0]["ราคาเฉลี่ยต่อหน่วย (บาท)"]).toBe("คละหน่วย");
    expect(sheets.รายการซื้อทั้งหมด).toHaveLength(4);
  });
});
