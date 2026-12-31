import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "../firebase";
import { useAuth } from "../store";
import { showStaffToast } from "../utils/staffToastBus";
import { sortEntriesDesc } from "./expenseMath";
import {
  formatExpenseError,
  loadExpenseCategories,
  loadExpenseEntriesInRange,
  loadExpenseEntriesPage,
  loadExpenseItems,
  restoreExpenseEntry,
  saveExpenseCategory,
  saveExpenseEntry,
  saveExpenseItem,
  seedStarterExpenseCategories,
  softDeleteExpenseEntry,
  toggleExpenseCategoryActive,
  toggleExpenseItemActive,
} from "./expenseRepository";
import type {
  ExpenseCategory,
  ExpenseCategoryInput,
  ExpenseEntry,
  ExpenseEntryInput,
  ExpenseItem,
  ExpenseItemInput,
} from "./types";

function sortCategoriesLocal(rows: ExpenseCategory[]): ExpenseCategory[] {
  return [...rows].sort((a, b) => {
    if (a.codePrefix !== b.codePrefix) return a.codePrefix.localeCompare(b.codePrefix);
    return a.name.localeCompare(b.name, "th");
  });
}

function sortItemsLocal(rows: ExpenseItem[]): ExpenseItem[] {
  return [...rows].sort((a, b) => a.code.localeCompare(b.code));
}

export function useExpensesData() {
  const { user, isDemo } = useAuth();
  const uid = user?.uid ?? "demo-user";
  const mountedRef = useRef(true);

  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [items, setItems] = useState<ExpenseItem[]>([]);
  const [entries, setEntries] = useState<ExpenseEntry[]>([]);
  const [cursor, setCursor] = useState<unknown | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pendingSavesRef = useRef(0);
  const loadingMoreRef = useRef(false);

  const runWithSaving = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    pendingSavesRef.current += 1;
    if (mountedRef.current) setSaving(true);
    try {
      return await task();
    } finally {
      pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
      if (mountedRef.current) {
        setSaving(pendingSavesRef.current > 0);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (mountedRef.current) {
      setLoading(true);
      setError("");
    }
    try {
      const [cats, loadedItems, page] = await Promise.all([
        loadExpenseCategories(db),
        loadExpenseItems(db),
        loadExpenseEntriesPage(db, { cursor: null }),
      ]);
      if (!mountedRef.current) return;
      setCategories(cats);
      setItems(loadedItems);
      setEntries(page.entries);
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } catch (cause) {
      if (!mountedRef.current) return;
      setError(formatExpenseError(cause));
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMoreRef.current || loadingMore || !cursor) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setError("");
    try {
      const page = await loadExpenseEntriesPage(db, { cursor });
      if (!mountedRef.current) return;
      setEntries((prev) => {
        const merged = new Map(prev.map((entry) => [entry.id, entry]));
        for (const entry of page.entries) merged.set(entry.id, entry);
        return sortEntriesDesc([...merged.values()]);
      });
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } catch (cause) {
      if (!mountedRef.current) return;
      setError(formatExpenseError(cause));
    } finally {
      loadingMoreRef.current = false;
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [cursor, hasMore, loadingMore]);

  const handleSeedStarterCategories = useCallback(
    async () =>
      runWithSaving(async () => {
        setError("");
        try {
          const seeded = await seedStarterExpenseCategories(db, uid);
          if (!mountedRef.current) return seeded;
          setCategories(seeded);
          showStaffToast({ message: "สร้างหมวดหมู่เริ่มต้นเรียบร้อยแล้ว" });
          return seeded;
        } catch (cause) {
          if (mountedRef.current) setError(formatExpenseError(cause));
          throw cause;
        }
      }),
    [runWithSaving, uid],
  );

  const handleSaveCategory = useCallback(
    async (input: ExpenseCategoryInput, existing?: ExpenseCategory) =>
      runWithSaving(async () => {
        setError("");
        try {
          const saved = await saveExpenseCategory(db, uid, input, existing);
          if (!mountedRef.current) return saved;
          setCategories((prev) => {
            const next = existing
              ? prev.map((cat) => (cat.id === saved.id ? saved : cat))
              : [...prev, saved];
            return sortCategoriesLocal(next);
          });
          showStaffToast({
            message: existing
              ? `อัปเดตหมวดหมู่ "${saved.name}" แล้ว`
              : `เพิ่มหมวดหมู่ "${saved.name}" แล้ว`,
          });
          return saved;
        } catch (cause) {
          if (mountedRef.current) setError(formatExpenseError(cause));
          throw cause;
        }
      }),
    [runWithSaving, uid],
  );

  const handleToggleCategoryActive = useCallback(
    async (category: ExpenseCategory) =>
      runWithSaving(async () => {
        setError("");
        try {
          const saved = await toggleExpenseCategoryActive(
            db,
            uid,
            category,
            !category.active,
          );
          if (!mountedRef.current) return saved;
          setCategories((prev) =>
            sortCategoriesLocal(
              prev.map((cat) => (cat.id === saved.id ? saved : cat)),
            ),
          );
          showStaffToast({
            message: saved.active
              ? `เปิดใช้งานหมวดหมู่ "${saved.name}" แล้ว`
              : `ปิดใช้งานหมวดหมู่ "${saved.name}" แล้ว`,
          });
          return saved;
        } catch (cause) {
          if (mountedRef.current) setError(formatExpenseError(cause));
          throw cause;
        }
      }),
    [runWithSaving, uid],
  );

  const handleSaveItem = useCallback(
    async (input: ExpenseItemInput, existing?: ExpenseItem) =>
      runWithSaving(async () => {
        setError("");
        try {
          const saved = await saveExpenseItem(db, uid, input, items, existing);
          if (!mountedRef.current) return saved;
          setItems((prev) => {
            const next = existing
              ? prev.map((item) => (item.id === saved.id ? saved : item))
              : [...prev, saved];
            return sortItemsLocal(next);
          });
          showStaffToast({
            message: existing
              ? `อัปเดตรหัส ${saved.code} แล้ว`
              : `เพิ่มรหัสสินค้า ${saved.code} แล้ว`,
          });
          return saved;
        } catch (cause) {
          if (mountedRef.current) setError(formatExpenseError(cause));
          throw cause;
        }
      }),
    [items, runWithSaving, uid],
  );

  const handleToggleItemActive = useCallback(
    async (item: ExpenseItem) =>
      runWithSaving(async () => {
        setError("");
        try {
          const saved = await toggleExpenseItemActive(
            db,
            uid,
            item,
            !item.active,
            items,
          );
          if (!mountedRef.current) return saved;
          setItems((prev) =>
            sortItemsLocal(
              prev.map((row) => (row.id === saved.id ? saved : row)),
            ),
          );
          showStaffToast({
            message: saved.active
              ? `เปิดใช้งานรหัส ${saved.code} แล้ว`
              : `ปิดใช้งานรหัส ${saved.code} แล้ว`,
          });
          return saved;
        } catch (cause) {
          if (mountedRef.current) setError(formatExpenseError(cause));
          throw cause;
        }
      }),
    [items, runWithSaving, uid],
  );

  const handleSaveEntry = useCallback(
    async (input: ExpenseEntryInput, existing?: ExpenseEntry) =>
      runWithSaving(async () => {
        setError("");
        try {
          const saved = await saveExpenseEntry(db, uid, input, existing);
          if (!mountedRef.current) return saved;
          setEntries((prev) => {
            const next = existing
              ? prev.map((row) => (row.id === saved.id ? saved : row))
              : [saved, ...prev];
            return sortEntriesDesc(next);
          });
          showStaffToast({
            message: existing
              ? `อัปเดตรายการ ${saved.itemCodeSnapshot} แล้ว`
              : `บันทึกรายจ่าย ${saved.itemCodeSnapshot} เรียบร้อย`,
          });
          return saved;
        } catch (cause) {
          if (mountedRef.current) setError(formatExpenseError(cause));
          throw cause;
        }
      }),
    [runWithSaving, uid],
  );

  const handleRestoreEntry = useCallback(
    async (entry: ExpenseEntry) =>
      runWithSaving(async () => {
        setError("");
        try {
          const restored = await restoreExpenseEntry(db, uid, entry);
          if (!mountedRef.current) return restored;
          setEntries((prev) => {
            const merged = new Map(prev.map((row) => [row.id, row]));
            merged.set(restored.id, restored);
            return sortEntriesDesc([...merged.values()]);
          });
          showStaffToast({
            message: `กู้คืนรายการ ${restored.itemCodeSnapshot} แล้ว`,
          });
          return restored;
        } catch (cause) {
          if (mountedRef.current) setError(formatExpenseError(cause));
          throw cause;
        }
      }),
    [runWithSaving, uid],
  );

  const handleSoftDeleteEntry = useCallback(
    async (entry: ExpenseEntry) =>
      runWithSaving(async () => {
        setError("");
        try {
          const deleted = await softDeleteExpenseEntry(db, uid, entry);
          if (!mountedRef.current) return;
          setEntries((prev) => prev.filter((row) => row.id !== entry.id));
          showStaffToast({
            message: `ลบรายการ ${entry.itemCodeSnapshot} แล้ว`,
            undoLabel: "เลิกทำ",
            durationMs: 5000,
            onUndo: async () => {
              await handleRestoreEntry(deleted);
            },
          });
        } catch (cause) {
          if (mountedRef.current) setError(formatExpenseError(cause));
          throw cause;
        }
      }),
    [handleRestoreEntry, runWithSaving, uid],
  );

  return {
    isDemo: !db || isDemo,
    categories,
    items,
    entries,
    hasMore,
    loading,
    loadingMore,
    saving,
    error,
    clearError: () => setError(""),
    reload,
    loadMore,
    seedStarterCategories: handleSeedStarterCategories,
    saveCategory: handleSaveCategory,
    toggleCategoryActive: handleToggleCategoryActive,
    saveItem: handleSaveItem,
    toggleItemActive: handleToggleItemActive,
    saveEntry: handleSaveEntry,
    softDeleteEntry: handleSoftDeleteEntry,
    restoreEntry: handleRestoreEntry,
  };
}

export function useExpensesReport(startDate: string, endDate: string) {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [items, setItems] = useState<ExpenseItem[]>([]);
  const [entries, setEntries] = useState<ExpenseEntry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    void Promise.all([
      loadExpenseCategories(db),
      loadExpenseItems(db),
      loadExpenseEntriesInRange(db, startDate, endDate),
    ])
      .then(([cats, loadedItems, result]) => {
        if (!active) return;
        setCategories(cats);
        setItems(loadedItems);
        setEntries(result.entries);
        setTruncated(result.truncated);
      })
      .catch((cause) => {
        if (!active) return;
        setError(formatExpenseError(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [startDate, endDate]);

  return {
    categories,
    items,
    entries,
    truncated,
    loading,
    error,
  };
}
