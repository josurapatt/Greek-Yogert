import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExpensesPage from "./ExpensesPage";

const failingSeed = vi.fn(async () => {
  throw new Error("seed failed");
});
const failingSoftDelete = vi.fn(async () => {
  throw new Error("delete failed");
});
const failingToggleItem = vi.fn(async () => {
  throw new Error("item toggle failed");
});
const failingToggleCategory = vi.fn(async () => {
  throw new Error("category toggle failed");
});

vi.mock("./useExpenses", () => ({
  useExpensesData: () => ({
    isDemo: true,
    categories: [
      {
        id: "cat-1",
        name: "วัตถุดิบ",
        prefix: "ING",
        active: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        updatedBy: "test",
      },
    ],
    items: [
      {
        id: "item-1",
        code: "ING-001",
        name: "นมสด",
        categoryId: "cat-1",
        defaultUnit: "ลิตร",
        active: true,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        updatedBy: "test",
      },
    ],
    entries: [
      {
        id: "entry-1",
        date: "2026-12-29",
        itemId: "item-1",
        itemCodeSnapshot: "ING-001",
        itemNameSnapshot: "นมสด",
        categoryIdSnapshot: "cat-1",
        categoryNameSnapshot: "วัตถุดิบ",
        quantity: 2,
        unit: "ลิตร",
        unitPrice: 50,
        totalPrice: 100,
        inputMode: "total",
        note: "",
        active: true,
        createdAt: "2026-12-29T01:00:00.000Z",
        createdBy: "test",
        updatedAt: "2026-12-29T01:00:00.000Z",
        updatedBy: "test",
      },
    ],
    hasMore: false,
    loading: false,
    loadingMore: false,
    saving: false,
    error: "",
    clearError: vi.fn(),
    loadMore: vi.fn(async () => undefined),
    seedStarterCategories: failingSeed,
    saveCategory: vi.fn(async () => undefined),
    toggleCategoryActive: failingToggleCategory,
    saveItem: vi.fn(async () => undefined),
    toggleItemActive: failingToggleItem,
    saveEntry: vi.fn(async () => undefined),
    softDeleteEntry: failingSoftDelete,
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ExpensesPage unhandled rejection guard", () => {
  it("catches rejected async write actions without throwing unhandled rejections", async () => {
    const unhandled = vi.fn();
    const listener = (reason: unknown) => unhandled(reason);
    process.on("unhandledRejection", listener);
    try {
      render(<ExpensesPage />);

      fireEvent.click(
        screen.getByRole("button", { name: /ลบรายการ ING-001 2026-12-29/ }),
      );
      fireEvent.click(screen.getByRole("tab", { name: /รหัสสินค้า/ }));
      fireEvent.click(screen.getByRole("button", { name: "ปิดใช้งาน" }));
      fireEvent.click(screen.getByRole("tab", { name: /หมวดหมู่/ }));
      fireEvent.click(screen.getByRole("button", { name: "ปิดใช้งาน" }));

      await Promise.resolve();
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 20));

      expect(failingSoftDelete).toHaveBeenCalledTimes(1);
      expect(failingToggleItem).toHaveBeenCalledTimes(1);
      expect(failingToggleCategory).toHaveBeenCalledTimes(1);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", listener);
    }
  });
});
