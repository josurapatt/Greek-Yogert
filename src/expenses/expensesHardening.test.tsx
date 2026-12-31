import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExpenseItemModal from "./ExpenseItemModal";
import ExpensesPage from "./ExpensesPage";
import type { ExpenseCategory, ExpenseEntry, ExpenseItem } from "./types";
import { useExpensesData } from "./useExpenses";

function createDeferred<T = void>() {
  let resolveFn!: (value: T | PromiseLike<T>) => void;
  let rejectFn!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

const activeCat: ExpenseCategory = {
  id: "cat-active",
  name: "วัตถุดิบ",
  codePrefix: "ING",
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  createdBy: "u1",
  updatedAt: "2026-01-01T00:00:00.000Z",
  updatedBy: "u1",
};

const inactiveCat: ExpenseCategory = {
  id: "cat-inactive",
  name: "หมวดปิดแล้ว",
  codePrefix: "OLD",
  active: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  createdBy: "u1",
  updatedAt: "2026-01-01T00:00:00.000Z",
  updatedBy: "u1",
};

const sampleItem: ExpenseItem = {
  id: "item-1",
  code: "ING-001",
  name: "นมสด",
  categoryId: "cat-active",
  defaultUnit: "ลิตร",
  active: true,
  createdAt: "2026-01-01T00:00:00.000Z",
  createdBy: "u1",
  updatedAt: "2026-01-01T00:00:00.000Z",
  updatedBy: "u1",
};

const entryA: ExpenseEntry = {
  id: "entry-a",
  date: "2026-12-29",
  itemId: "item-1",
  itemCodeSnapshot: "ING-001",
  itemNameSnapshot: "นมสด",
  categoryId: "cat-active",
  quantity: 2,
  unit: "ลิตร",
  unitPrice: 50,
  totalPrice: 100,
  inputMode: "total",
  note: "รายการ A",
  active: true,
  createdAt: "2026-12-29T01:00:00.000Z",
  createdBy: "u1",
  updatedAt: "2026-12-29T01:00:00.000Z",
  updatedBy: "u1",
};

const entryB: ExpenseEntry = {
  id: "entry-b",
  date: "2026-12-28",
  itemId: "item-1",
  itemCodeSnapshot: "ING-001",
  itemNameSnapshot: "นมสด",
  categoryId: "cat-active",
  quantity: 3,
  unit: "ลิตร",
  unitPrice: 50,
  totalPrice: 150,
  inputMode: "total",
  note: "รายการ B",
  active: true,
  createdAt: "2026-12-28T01:00:00.000Z",
  createdBy: "u1",
  updatedAt: "2026-12-28T01:00:00.000Z",
  updatedBy: "u1",
};

const mocks = vi.hoisted(() => ({
  loadExpenseCategories: vi.fn(),
  loadExpenseItems: vi.fn(),
  loadExpenseEntriesPage: vi.fn(),
  saveExpenseCategory: vi.fn(),
  saveExpenseEntry: vi.fn(),
  softDeleteExpenseEntry: vi.fn(),
  toggleExpenseCategoryActive: vi.fn(),
  toggleExpenseItemActive: vi.fn(),
}));

vi.mock("../firebase", () => ({
  db: null,
  auth: null,
  firebaseReady: false,
  isAppleTouchSafari: () => false,
}));

vi.mock("../store", () => ({
  useAuth: () => ({ user: { uid: "u1" }, isDemo: true }),
}));

vi.mock("./expenseRepository", async () => {
  const actual = await vi.importActual<typeof import("./expenseRepository")>(
    "./expenseRepository",
  );
  return {
    ...actual,
    loadExpenseCategories: mocks.loadExpenseCategories,
    loadExpenseItems: mocks.loadExpenseItems,
    loadExpenseEntriesPage: mocks.loadExpenseEntriesPage,
    saveExpenseCategory: mocks.saveExpenseCategory,
    saveExpenseEntry: mocks.saveExpenseEntry,
    softDeleteExpenseEntry: mocks.softDeleteExpenseEntry,
    toggleExpenseCategoryActive: mocks.toggleExpenseCategoryActive,
    toggleExpenseItemActive: mocks.toggleExpenseItemActive,
  };
});

beforeEach(() => {
  mocks.loadExpenseCategories.mockReset().mockResolvedValue([activeCat, inactiveCat]);
  mocks.loadExpenseItems.mockReset().mockResolvedValue([sampleItem]);
  mocks.loadExpenseEntriesPage.mockReset().mockResolvedValue({
    entries: [entryA, entryB],
    cursor: null,
    hasMore: false,
  });
  mocks.saveExpenseCategory.mockReset().mockImplementation(async (_db, _uid, input, existing) => ({
    ...activeCat,
    ...existing,
    ...input,
    id: existing?.id ?? "cat-new",
  }));
  mocks.saveExpenseEntry.mockReset().mockImplementation(async (_db, _uid, input, existing) => ({
    ...entryA,
    ...existing,
    ...input,
    id: existing?.id ?? "entry-new",
  }));
  mocks.softDeleteExpenseEntry.mockReset().mockImplementation(async (_db, _uid, entry) => ({
    ...entry,
    active: false,
  }));
  mocks.toggleExpenseCategoryActive.mockReset().mockImplementation(async (_db, _uid, cat, next) => ({
    ...cat,
    active: next,
  }));
  mocks.toggleExpenseItemActive.mockReset().mockImplementation(async (_db, _uid, item, next) => ({
    ...item,
    active: next,
  }));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("PR-H2 useExpensesData ref-counter saving", () => {
  it("keeps saving=true across overlapping writes and clears after both settle (including rejection)", async () => {
    const first = createDeferred<ExpenseEntry>();
    const second = createDeferred<ExpenseCategory>();
    mocks.saveExpenseEntry.mockReturnValueOnce(first.promise);
    mocks.saveExpenseCategory.mockReturnValueOnce(second.promise);

    const { result } = renderHook(() => useExpensesData());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.saving).toBe(false);

    let p1!: Promise<ExpenseEntry>;
    let p2!: Promise<ExpenseCategory>;
    act(() => {
      p1 = result.current.saveEntry({
        date: "2026-12-30",
        itemId: sampleItem.id,
        itemCodeSnapshot: sampleItem.code,
        itemNameSnapshot: sampleItem.name,
        categoryId: activeCat.id,
        quantity: 1,
        unit: "ลิตร",
        unitPrice: 50,
        totalPrice: 50,
        inputMode: "total",
        note: "",
      });
      p2 = result.current.saveCategory({
        name: "บรรจุภัณฑ์",
        codePrefix: "PKG",
        active: true,
      });
    });

    expect(result.current.saving).toBe(true);

    await act(async () => {
      first.resolve(entryA);
      await p1;
    });
    // Second write is still in flight -> saving MUST stay true
    expect(result.current.saving).toBe(true);

    await act(async () => {
      second.reject(new Error("boom"));
      await expect(p2).rejects.toThrow("boom");
    });
    expect(result.current.saving).toBe(false);
    expect(result.current.error).toContain("boom");
  });
});

describe("PR-H2 ExpensesPage locks, soft-delete safety, and SKU picker", () => {
  it("prevents synchronous double-submit on entry, category, and delete while disabling form inputs", async () => {
    const entryDeferred = createDeferred<ExpenseEntry>();
    mocks.saveExpenseEntry.mockReturnValueOnce(entryDeferred.promise);

    const { container } = render(<ExpensesPage />);
    await waitFor(() => expect(screen.getByText("ประวัติรายจ่าย")).toBeTruthy());

    // Edit entry A so SKU & pricing are pre-populated
    fireEvent.click(
      screen.getByRole("button", { name: `แก้ไขรายการ ${entryA.itemCodeSnapshot} ${entryA.date}` }),
    );
    const form = container.querySelector("form.v4-exp-form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(mocks.saveExpenseEntry).toHaveBeenCalledTimes(1);
    expect((screen.getByLabelText("ค้นหารหัสหรือชื่อสินค้า") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText(/จำนวน/) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText(/ราคารวมทั้งหมด/) as HTMLInputElement).disabled).toBe(true);

    await act(async () => {
      entryDeferred.resolve(entryA);
      await entryDeferred.promise;
    });
    await waitFor(() => {
      expect((screen.getByLabelText("ค้นหารหัสหรือชื่อสินค้า") as HTMLInputElement).disabled).toBe(false);
    });

    // Double-click delete on entry A
    const deleteDeferred = createDeferred<ExpenseEntry>();
    mocks.softDeleteExpenseEntry.mockReturnValueOnce(deleteDeferred.promise);
    const deleteBtn = screen.getByRole("button", {
      name: `ลบรายการ ${entryA.itemCodeSnapshot} ${entryA.date}`,
    });
    fireEvent.click(deleteBtn);
    fireEvent.click(deleteBtn);
    expect(mocks.softDeleteExpenseEntry).toHaveBeenCalledTimes(1);
    await act(async () => {
      deleteDeferred.resolve({ ...entryA, active: false });
      await deleteDeferred.promise;
    });

    // Double-submit category form
    const catDeferred = createDeferred<ExpenseCategory>();
    mocks.saveExpenseCategory.mockReturnValueOnce(catDeferred.promise);
    fireEvent.click(screen.getByRole("tab", { name: "หมวดหมู่" }));
    const catNameInput = screen.getByLabelText(/ชื่อหมวดหมู่/) as HTMLInputElement;
    const catPrefixInput = screen.getByLabelText(/คำนำหน้ารหัส/) as HTMLInputElement;
    fireEvent.change(catNameInput, { target: { value: "อุปกรณ์" } });
    fireEvent.change(catPrefixInput, { target: { value: "EQP" } });
    const catForm = container.querySelector("form.v4-exp-form") as HTMLFormElement;
    fireEvent.submit(catForm);
    fireEvent.submit(catForm);
    expect(mocks.saveExpenseCategory).toHaveBeenCalledTimes(1);
    expect(catNameInput.disabled).toBe(true);
    expect(catPrefixInput.disabled).toBe(true);
    await act(async () => {
      catDeferred.resolve({ ...activeCat, id: "cat-eqp", name: "อุปกรณ์", codePrefix: "EQP" });
      await catDeferred.promise;
    });
  });

  it("clears editingEntry only when deleting the edited entry and clears editingCategory when toggling it", async () => {
    render(<ExpensesPage />);
    await waitFor(() => expect(screen.getByText("ประวัติรายจ่าย")).toBeTruthy());

    // Start editing entry A
    fireEvent.click(
      screen.getByRole("button", { name: `แก้ไขรายการ ${entryA.itemCodeSnapshot} ${entryA.date}` }),
    );
    expect(screen.getByRole("button", { name: "อัปเดตรายการ" })).toBeTruthy();

    // Deleting entry B keeps entry A editing state intact
    fireEvent.click(
      screen.getByRole("button", { name: `ลบรายการ ${entryB.itemCodeSnapshot} ${entryB.date}` }),
    );
    await waitFor(() => expect(mocks.softDeleteExpenseEntry).toHaveBeenCalledWith(null, "u1", entryB));
    expect(screen.getByRole("button", { name: "อัปเดตรายการ" })).toBeTruthy();

    // Deleting entry A clears editingEntry and resets form
    fireEvent.click(
      screen.getByRole("button", { name: `ลบรายการ ${entryA.itemCodeSnapshot} ${entryA.date}` }),
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "บันทึกรายจ่าย" })).toBeTruthy();
      expect((screen.getByLabelText("ค้นหารหัสหรือชื่อสินค้า") as HTMLInputElement).value).toBe("");
    });

    // Category tab: edit activeCat, then toggle its active status -> clears editingCategory
    fireEvent.click(screen.getByRole("tab", { name: "หมวดหมู่" }));
    const catRow = screen.getByText("วัตถุดิบ").closest("tr") as HTMLElement;
    fireEvent.click(within(catRow).getByRole("button", { name: /แก้ไข/ }));
    expect(screen.getByRole("button", { name: "บันทึกการแก้ไขหมวดหมู่" })).toBeTruthy();

    fireEvent.click(within(catRow).getByRole("button", { name: "ปิดใช้งาน" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "เพิ่มหมวดหมู่" })).toBeTruthy();
      expect((screen.getByLabelText(/ชื่อหมวดหมู่/) as HTMLInputElement).value).toBe("");
    });
  });

  it("cancels SKU blur timer on re-focus, cleans it up on unmount, and never falls back to stale SKU when cleared", async () => {
    const { container, unmount } = render(<ExpensesPage />);
    await waitFor(() => expect(screen.getByText("ประวัติรายจ่าย")).toBeTruthy());

    // Edit entry A, clear SKU input -> old SKU preview disappears & submit errors instead of falling back
    fireEvent.click(
      screen.getByRole("button", { name: `แก้ไขรายการ ${entryA.itemCodeSnapshot} ${entryA.date}` }),
    );
    expect(container.querySelector(".v4-exp-selected-sku")).toBeTruthy();

    const skuInput = screen.getByLabelText("ค้นหารหัสหรือชื่อสินค้า");
    fireEvent.change(skuInput, { target: { value: "" } });
    expect(container.querySelector(".v4-exp-selected-sku")).toBeNull();

    fireEvent.submit(container.querySelector("form.v4-exp-form") as HTMLFormElement);
    expect(mocks.saveExpenseEntry).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toContain("กรุณาเลือกรหัสสินค้า");

    // Re-focus within 180ms cancels blur timer so listbox remains open past 180ms
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
    fireEvent.focus(skuInput);
    expect(screen.getByRole("listbox", { name: "รายการรหัสสินค้า" })).toBeTruthy();
    fireEvent.blur(skuInput);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.focus(skuInput);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByRole("listbox", { name: "รายการรหัสสินค้า" })).toBeTruthy();

    // Unmounting while blur timer is pending clears it cleanly
    fireEvent.blur(skuInput);
    const beforeUnmount = clearTimeoutSpy.mock.calls.length;
    unmount();
    expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(beforeUnmount);
    clearTimeoutSpy.mockRestore();
  });
});

describe("PR-H2 ExpenseItemModal hardening", () => {
  it("filters inactive defaultCategoryId to first active category and disables submit when none are active", () => {
    const onSave = vi.fn();
    const { rerender } = render(
      <ExpenseItemModal
        open
        categories={[inactiveCat, activeCat]}
        items={[]}
        defaultCategoryId={inactiveCat.id}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    const select = screen.getByRole("combobox") as HTMLSelectElement;
    expect(select.value).toBe(activeCat.id);

    rerender(
      <ExpenseItemModal
        open
        categories={[inactiveCat]}
        items={[]}
        defaultCategoryId={inactiveCat.id}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("");
    expect(
      (screen.getByRole("button", { name: "เพิ่มรหัสสินค้า" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("prevents synchronous double-submit and locks all modal controls while saving", async () => {
    const deferred = createDeferred<ExpenseItem>();
    const onSave = vi.fn(() => deferred.promise);
    const onClose = vi.fn();

    const { container } = render(
      <ExpenseItemModal
        open
        categories={[activeCat]}
        items={[]}
        onClose={onClose}
        onSave={onSave}
      />,
    );

    const dialog = screen.getByRole("dialog");
    const nameInput = within(dialog).getByLabelText(/ชื่อสินค้า/) as HTMLInputElement;
    const skuInput = within(dialog).getByLabelText(/รหัสสินค้า/) as HTMLInputElement;
    const unitInput = within(dialog).getByLabelText(/หน่วยเริ่มต้น/) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "โยเกิร์ต" } });
    fireEvent.change(skuInput, { target: { value: "ING-009" } });

    const form = container.querySelector("form.v4-exp-modal-form") as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect((within(dialog).getByRole("combobox") as HTMLSelectElement).disabled).toBe(true);
    expect(nameInput.disabled).toBe(true);
    expect(skuInput.disabled).toBe(true);
    expect(unitInput.disabled).toBe(true);
    expect((within(dialog).getByRole("button", { name: "ยกเลิก" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(dialog).getByRole("button", { name: "ปิดหน้าต่าง" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      deferred.resolve({ ...sampleItem, id: "item-9", code: "ING-009", name: "โยเกิร์ต" });
      await deferred.promise;
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});
