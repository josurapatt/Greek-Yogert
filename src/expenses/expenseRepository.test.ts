import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Firestore } from "firebase/firestore";
import {
  EXPENSE_CATEGORIES_COLLECTION,
  EXPENSE_CATEGORIES_LIMIT,
  EXPENSE_ENTRIES_COLLECTION,
  EXPENSE_ENTRIES_PAGE_SIZE,
  EXPENSE_ITEMS_COLLECTION,
  EXPENSE_ITEMS_LIMIT,
  EXPENSE_REPORT_ENTRIES_LIMIT,
  formatExpenseError,
  loadExpenseCategories,
  loadExpenseEntriesInRange,
  loadExpenseEntriesPage,
  loadExpenseItems,
  restoreExpenseEntry,
  saveExpenseEntry,
  saveExpenseItem,
  softDeleteExpenseEntry,
} from "./expenseRepository";

const firestoreMocks = vi.hoisted(() => ({
  collection: vi.fn((_db, name: string) => ({ __kind: "collection", name })),
  doc: vi.fn((_db, name: string, id: string) => ({ __kind: "doc", name, id })),
  query: vi.fn((col, ...constraints: unknown[]) => ({
    __kind: "query",
    col,
    constraints,
  })),
  limit: vi.fn((n: number) => ({ __kind: "limit", value: n })),
  orderBy: vi.fn((field: string, dir: string) => ({
    __kind: "orderBy",
    field,
    dir,
  })),
  where: vi.fn((field: string, op: string, value: unknown) => ({
    __kind: "where",
    field,
    op,
    value,
  })),
  startAfter: vi.fn((cursor: unknown) => ({ __kind: "startAfter", cursor })),
  getDocs: vi.fn(),
  setDoc: vi.fn(),
}));

vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase/firestore")>()),
  ...firestoreMocks,
}));

const fakeDb = { name: "fake-firestore" } as unknown as Firestore;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe("expenseRepository", () => {
  it("seeds realistic demo data in localStorage when db is null and supports soft delete + restore", async () => {
    const categories = await loadExpenseCategories(null);
    const items = await loadExpenseItems(null);
    const page = await loadExpenseEntriesPage(null);

    expect(categories).toHaveLength(5);
    expect(items.length).toBeGreaterThanOrEqual(8);
    expect(page.entries.length).toBeGreaterThanOrEqual(8);

    const target = page.entries[0];
    const deleted = await softDeleteExpenseEntry(null, "demo-user", target);
    expect(deleted.active).toBe(false);

    const afterDelete = await loadExpenseEntriesPage(null);
    expect(afterDelete.entries.some((e) => e.id === target.id)).toBe(false);

    const restored = await restoreExpenseEntry(null, "demo-user", deleted);
    expect(restored.active).toBe(true);

    const afterRestore = await loadExpenseEntriesPage(null);
    expect(afterRestore.entries.some((e) => e.id === target.id)).toBe(true);
  });

  it("uses only bounded single-field Firestore queries matching rules limits", async () => {
    firestoreMocks.getDocs.mockResolvedValue({ docs: [], size: 0 });

    await loadExpenseCategories(fakeDb);
    expect(firestoreMocks.collection).toHaveBeenCalledWith(
      fakeDb,
      EXPENSE_CATEGORIES_COLLECTION,
    );
    expect(firestoreMocks.limit).toHaveBeenCalledWith(EXPENSE_CATEGORIES_LIMIT);

    await loadExpenseItems(fakeDb);
    expect(firestoreMocks.collection).toHaveBeenCalledWith(
      fakeDb,
      EXPENSE_ITEMS_COLLECTION,
    );
    expect(firestoreMocks.limit).toHaveBeenCalledWith(EXPENSE_ITEMS_LIMIT);

    await loadExpenseEntriesPage(fakeDb);
    expect(firestoreMocks.collection).toHaveBeenCalledWith(
      fakeDb,
      EXPENSE_ENTRIES_COLLECTION,
    );
    expect(firestoreMocks.orderBy).toHaveBeenCalledWith("date", "desc");
    expect(firestoreMocks.limit).toHaveBeenCalledWith(EXPENSE_ENTRIES_PAGE_SIZE);
    expect(firestoreMocks.where).not.toHaveBeenCalled();

    await loadExpenseEntriesInRange(fakeDb, "2026-12-01", "2026-12-31");
    expect(firestoreMocks.where).toHaveBeenCalledWith("date", ">=", "2026-12-01");
    expect(firestoreMocks.where).toHaveBeenCalledWith("date", "<=", "2026-12-31");
    expect(firestoreMocks.limit).toHaveBeenCalledWith(EXPENSE_REPORT_ENTRIES_LIMIT);
  });

  it("sets immutable createdBy/createdAt on create and preserves them on update/soft delete", async () => {
    firestoreMocks.setDoc.mockResolvedValue(undefined);
    const saved = await saveExpenseEntry(fakeDb, "staff-1", {
      date: "2026-12-28",
      itemId: "i1",
      itemCodeSnapshot: "ing-001",
      itemNameSnapshot: "นมสด",
      categoryId: "cat-ing",
      quantity: 2,
      unit: "แกลลอน",
      unitPrice: 200,
      totalPrice: 400,
      inputMode: "total",
      note: "  ซื้อเช้า  ",
    });

    expect(saved.itemCodeSnapshot).toBe("ING-001");
    expect(saved.note).toBe("ซื้อเช้า");
    expect(saved.createdBy).toBe("staff-1");
    expect(saved.updatedBy).toBe("staff-1");
    expect(firestoreMocks.setDoc).toHaveBeenCalledTimes(1);

    const softDeleted = await softDeleteExpenseEntry(fakeDb, "staff-2", saved);
    expect(softDeleted.id).toBe(saved.id);
    expect(softDeleted.createdAt).toBe(saved.createdAt);
    expect(softDeleted.createdBy).toBe("staff-1");
    expect(softDeleted.updatedBy).toBe("staff-2");
    expect(softDeleted.active).toBe(false);
  });

  it("rejects duplicate SKU codes across active and inactive items", async () => {
    await expect(
      saveExpenseItem(
        fakeDb,
        "staff-1",
        {
          code: " ing-001 ",
          name: "นมซ้ำ",
          categoryId: "cat-ing",
          defaultUnit: "ขวด",
        },
        [
          {
            id: "existing-1",
            code: "ING-001",
            name: "นมเดิม",
            categoryId: "cat-ing",
            defaultUnit: "ขวด",
            active: false,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
            createdBy: "staff-1",
            updatedBy: "staff-1",
          },
        ],
      ),
    ).rejects.toThrow("ING-001");
  });

  it("formats permission-denied errors into clear Thai messages", () => {
    const msg = formatExpenseError({ code: "permission-denied" });
    expect(msg).toContain("permission-denied");
    expect(msg).toContain("ไม่มีสิทธิ์");
  });
});
