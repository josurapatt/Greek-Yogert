import {
  FolderKanban,
  PackagePlus,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { businessDate } from "../lib";
import "./expenses.css";
import {
  computeExpensePricing,
  formatMoneyPrecise,
  formatQuantity,
  formatThaiDate,
  normalizeCategoryPrefix,
  validateCategoryPrefix,
} from "./expenseMath";
import ExpenseItemModal from "./ExpenseItemModal";
import type {
  ExpenseCategory,
  ExpenseEntry,
  ExpenseInputMode,
  ExpenseItem,
} from "./types";
import { useExpensesData } from "./useExpenses";

type ExpenseTabKey = "log" | "items" | "categories";

export default function ExpensesPage() {
  const {
    isDemo,
    categories,
    items,
    entries,
    hasMore,
    loading,
    loadingMore,
    saving,
    error,
    clearError,
    loadMore,
    seedStarterCategories,
    saveCategory,
    toggleCategoryActive,
    saveItem,
    toggleItemActive,
    saveEntry,
    softDeleteEntry,
  } = useExpensesData();

  const [activeTab, setActiveTab] = useState<ExpenseTabKey>("log");

  // Modal state shared between Tab 1 (+ สร้างรหัสใหม่) and Tab 2
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ExpenseItem | null>(null);
  const [autoSelectAfterCreate, setAutoSelectAfterCreate] = useState(false);

  // Tab 1: Quick Log / Edit Form state
  const [editingEntry, setEditingEntry] = useState<ExpenseEntry | null>(null);
  const [entryDate, setEntryDate] = useState(() => businessDate());
  const [selectedItemId, setSelectedItemId] = useState("");
  const [skuQuery, setSkuQuery] = useState("");
  const [skuMenuOpen, setSkuMenuOpen] = useState(false);
  const [quantity, setQuantity] = useState("1");
  const [unit, setUnit] = useState("");
  const [inputMode, setInputMode] = useState<ExpenseInputMode>("total");
  const [rawPrice, setRawPrice] = useState("");
  const [note, setNote] = useState("");
  const [entryFormError, setEntryFormError] = useState("");

  // Tab 1: History filters
  const [historySearch, setHistorySearch] = useState("");
  const [historyCategoryId, setHistoryCategoryId] = useState("all");
  const [historyStartDate, setHistoryStartDate] = useState("");
  const [historyEndDate, setHistoryEndDate] = useState("");

  // Tab 2: Items filters
  const [itemSearch, setItemSearch] = useState("");
  const [itemCategoryFilter, setItemCategoryFilter] = useState("all");
  const [showInactiveItems, setShowInactiveItems] = useState(false);

  // Tab 3: Category form state
  const [editingCategory, setEditingCategory] =
    useState<ExpenseCategory | null>(null);
  const [catName, setCatName] = useState("");
  const [catPrefix, setCatPrefix] = useState("");
  const [catFormError, setCatFormError] = useState("");

  // Per-action synchronous locks (keeps unrelated row actions independent)
  const entrySubmitLockRef = useRef(false);
  const [entrySubmitting, setEntrySubmitting] = useState(false);
  const categorySubmitLockRef = useRef(false);
  const [categorySubmitting, setCategorySubmitting] = useState(false);
  const deletingEntryIdsRef = useRef<Set<string>>(new Set());
  const togglingItemIdsRef = useRef<Set<string>>(new Set());
  const togglingCategoryIdsRef = useRef<Set<string>>(new Set());
  const seedingLockRef = useRef(false);
  const editingEntryIdRef = useRef<string | null>(null);
  const editingCategoryIdRef = useRef<string | null>(null);
  const skuBlurTimerRef = useRef<number | null>(null);

  const entryBusy = saving || entrySubmitting;
  const categoryBusy = saving || categorySubmitting;

  const clearSkuBlurTimer = () => {
    if (skuBlurTimerRef.current !== null) {
      window.clearTimeout(skuBlurTimerRef.current);
      skuBlurTimerRef.current = null;
    }
  };

  useEffect(() => {
    editingEntryIdRef.current = editingEntry?.id ?? null;
  }, [editingEntry]);

  useEffect(() => {
    editingCategoryIdRef.current = editingCategory?.id ?? null;
  }, [editingCategory]);

  useEffect(() => () => clearSkuBlurTimer(), []);

  const categoryMap = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat])),
    [categories],
  );

  const itemMap = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  const selectedItem = selectedItemId ? itemMap.get(selectedItemId) ?? null : null;
  const selectedSkuMatchesEditing = Boolean(
    editingEntry &&
      selectedItemId !== "" &&
      selectedItemId === editingEntry.itemId,
  );
  const fallbackEditingEntry = selectedSkuMatchesEditing ? editingEntry : null;

  const activeItems = useMemo(
    () => items.filter((item) => item.active !== false),
    [items],
  );

  const matchingPickerItems = useMemo(() => {
    const q = skuQuery.trim().toLocaleLowerCase("th");
    return activeItems
      .filter((item) => {
        if (!q) return true;
        return (
          item.code.toLocaleLowerCase("th").includes(q) ||
          item.name.toLocaleLowerCase("th").includes(q)
        );
      })
      .slice(0, 30);
  }, [activeItems, skuQuery]);

  const pricing = useMemo(
    () => computeExpensePricing({ mode: inputMode, quantity, rawPrice }),
    [inputMode, quantity, rawPrice],
  );

  const lastPurchaseByItem = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of entries) {
      if (entry.active === false) continue;
      const existing = map.get(entry.itemId);
      if (!existing || entry.date > existing) {
        map.set(entry.itemId, entry.date);
      }
    }
    return map;
  }, [entries]);

  const itemCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.categoryId, (map.get(item.categoryId) ?? 0) + 1);
    }
    return map;
  }, [items]);

  const filteredEntries = useMemo(() => {
    const q = historySearch.trim().toLocaleLowerCase("th");
    return entries.filter((entry) => {
      if (entry.active === false) return false;
      if (historyCategoryId !== "all" && entry.categoryId !== historyCategoryId) {
        return false;
      }
      if (historyStartDate && entry.date < historyStartDate) return false;
      if (historyEndDate && entry.date > historyEndDate) return false;
      if (q) {
        const matchesCode = entry.itemCodeSnapshot
          .toLocaleLowerCase("th")
          .includes(q);
        const matchesName = entry.itemNameSnapshot
          .toLocaleLowerCase("th")
          .includes(q);
        const matchesNote = (entry.note ?? "").toLocaleLowerCase("th").includes(q);
        if (!matchesCode && !matchesName && !matchesNote) return false;
      }
      return true;
    });
  }, [entries, historySearch, historyCategoryId, historyStartDate, historyEndDate]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLocaleLowerCase("th");
    return items.filter((item) => {
      if (!showInactiveItems && item.active === false) return false;
      if (
        itemCategoryFilter !== "all" &&
        item.categoryId !== itemCategoryFilter
      ) {
        return false;
      }
      if (q) {
        return (
          item.code.toLocaleLowerCase("th").includes(q) ||
          item.name.toLocaleLowerCase("th").includes(q)
        );
      }
      return true;
    });
  }, [items, showInactiveItems, itemCategoryFilter, itemSearch]);

  const selectSku = (item: ExpenseItem) => {
    clearSkuBlurTimer();
    setSelectedItemId(item.id);
    setSkuQuery(`${item.code} — ${item.name}`);
    setUnit(item.defaultUnit);
    setSkuMenuOpen(false);
    setEntryFormError("");
  };

  const resetEntryForm = () => {
    clearSkuBlurTimer();
    setEditingEntry(null);
    setEntryDate(businessDate());
    setSelectedItemId("");
    setSkuQuery("");
    setSkuMenuOpen(false);
    setQuantity("1");
    setUnit("");
    setInputMode("total");
    setRawPrice("");
    setNote("");
    setEntryFormError("");
  };

  const startEditEntry = (entry: ExpenseEntry) => {
    clearSkuBlurTimer();
    setActiveTab("log");
    setEditingEntry(entry);
    setEntryDate(entry.date);
    setSelectedItemId(entry.itemId);
    setSkuQuery(`${entry.itemCodeSnapshot} — ${entry.itemNameSnapshot}`);
    setSkuMenuOpen(false);
    setQuantity(String(entry.quantity));
    setUnit(entry.unit);
    setInputMode(entry.inputMode);
    setRawPrice(
      String(entry.inputMode === "unit" ? entry.unitPrice : entry.totalPrice),
    );
    setNote(entry.note ?? "");
    setEntryFormError("");
  };

  const handleEntrySubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (entrySubmitLockRef.current || saving) return;
    setEntryFormError("");

    const resolvedItem = selectedItem;
    const itemId = resolvedItem?.id ?? fallbackEditingEntry?.itemId ?? "";
    const itemCodeSnapshot =
      resolvedItem?.code ?? fallbackEditingEntry?.itemCodeSnapshot ?? "";
    const itemNameSnapshot =
      resolvedItem?.name ?? fallbackEditingEntry?.itemNameSnapshot ?? "";
    const categoryId =
      resolvedItem?.categoryId ?? fallbackEditingEntry?.categoryId ?? "";

    if (!itemId || !itemCodeSnapshot || !categoryId) {
      setEntryFormError("กรุณาเลือกรหัสสินค้า หรือกด + สร้างรหัสใหม่");
      return;
    }
    if (!pricing.valid) {
      setEntryFormError(pricing.error ?? "ข้อมูลจำนวนหรือราคาไม่ถูกต้อง");
      return;
    }
    const cleanUnit = unit.trim() || resolvedItem?.defaultUnit || "";
    if (!cleanUnit) {
      setEntryFormError("กรุณาระบุหน่วย");
      return;
    }

    entrySubmitLockRef.current = true;
    setEntrySubmitting(true);
    try {
      await saveEntry(
        {
          date: entryDate,
          itemId,
          itemCodeSnapshot,
          itemNameSnapshot,
          categoryId,
          quantity: pricing.quantity,
          unit: cleanUnit,
          unitPrice: pricing.unitPrice,
          totalPrice: pricing.totalPrice,
          inputMode,
          note: note.trim(),
        },
        editingEntry ?? undefined,
      );
      resetEntryForm();
    } catch (cause) {
      setEntryFormError(
        cause instanceof Error ? cause.message : "บันทึกรายจ่ายไม่สำเร็จ",
      );
    } finally {
      entrySubmitLockRef.current = false;
      setEntrySubmitting(false);
    }
  };

  const openCreateSkuModal = (autoSelect: boolean) => {
    setEditingItem(null);
    setAutoSelectAfterCreate(autoSelect);
    setItemModalOpen(true);
  };

  const openEditSkuModal = (item: ExpenseItem) => {
    setEditingItem(item);
    setAutoSelectAfterCreate(false);
    setItemModalOpen(true);
  };

  const handleSaveItemFromModal = async (
    input: Parameters<typeof saveItem>[0],
    existing?: ExpenseItem,
  ) => {
    const saved = await saveItem(input, existing);
    if (!existing && autoSelectAfterCreate) {
      selectSku(saved);
    }
    return saved;
  };

  const resetCategoryForm = () => {
    setEditingCategory(null);
    setCatName("");
    setCatPrefix("");
    setCatFormError("");
  };

  const handleCategorySubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (categorySubmitLockRef.current || saving) return;
    setCatFormError("");
    const cleanName = catName.trim();
    const cleanPrefix = normalizeCategoryPrefix(catPrefix);
    if (!cleanName || cleanName.length > 80) {
      setCatFormError("กรุณาระบุชื่อหมวดหมู่ (1–80 ตัวอักษร)");
      return;
    }
    const prefixError = validateCategoryPrefix(cleanPrefix);
    if (prefixError) {
      setCatFormError(prefixError);
      return;
    }
    categorySubmitLockRef.current = true;
    setCategorySubmitting(true);
    try {
      await saveCategory(
        {
          name: cleanName,
          codePrefix: cleanPrefix,
          active: editingCategory?.active ?? true,
        },
        editingCategory ?? undefined,
      );
      resetCategoryForm();
    } catch (cause) {
      setCatFormError(
        cause instanceof Error ? cause.message : "บันทึกหมวดหมู่ไม่สำเร็จ",
      );
    } finally {
      categorySubmitLockRef.current = false;
      setCategorySubmitting(false);
    }
  };

  const handleDeleteEntry = async (entry: ExpenseEntry) => {
    if (deletingEntryIdsRef.current.has(entry.id) || saving) return;
    deletingEntryIdsRef.current.add(entry.id);
    try {
      await softDeleteEntry(entry);
      if (editingEntryIdRef.current === entry.id) {
        resetEntryForm();
      }
    } catch {
      // Error banner handled by useExpensesData
    } finally {
      deletingEntryIdsRef.current.delete(entry.id);
    }
  };

  const handleToggleCategory = async (cat: ExpenseCategory) => {
    if (togglingCategoryIdsRef.current.has(cat.id) || saving) return;
    togglingCategoryIdsRef.current.add(cat.id);
    try {
      await toggleCategoryActive(cat);
      if (editingCategoryIdRef.current === cat.id) {
        resetCategoryForm();
      }
    } catch {
      // Error banner handled by useExpensesData
    } finally {
      togglingCategoryIdsRef.current.delete(cat.id);
    }
  };

  const handleToggleItem = async (item: ExpenseItem) => {
    if (togglingItemIdsRef.current.has(item.id) || saving) return;
    togglingItemIdsRef.current.add(item.id);
    try {
      await toggleItemActive(item);
    } catch {
      // Error banner handled by useExpensesData
    } finally {
      togglingItemIdsRef.current.delete(item.id);
    }
  };

  const handleSeedStarter = async () => {
    if (seedingLockRef.current || saving) return;
    seedingLockRef.current = true;
    try {
      await seedStarterCategories();
    } catch {
      // Error banner handled by useExpensesData
    } finally {
      seedingLockRef.current = false;
    }
  };

  const previewPrefix = normalizeCategoryPrefix(catPrefix) || "ING";

  const hasHistoryFilters = Boolean(
    historySearch.trim() ||
      historyCategoryId !== "all" ||
      historyStartDate ||
      historyEndDate,
  );

  return (
    <div className="page v4-exp-page">
      <div className="v4-exp-head">
        <div className="v4-exp-head-title">
          <p className="v4-exp-eyebrow">
            Purchase Tracking Only · ไม่ตัดสต๊อกอัตโนมัติ (Asia/Bangkok)
          </p>
          <h1>รายจ่ายและการจัดซื้อ</h1>
        </div>
        {isDemo && (
          <span className="v4-exp-demo-pill">โหมดทดลอง (บันทึกในเครื่อง)</span>
        )}
      </div>

      {error && (
        <div className="v4-exp-banner v4-exp-banner-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="v4-exp-action-btn"
            onClick={clearError}
          >
            ปิดข้อความ
          </button>
        </div>
      )}

      {!isDemo && !loading && !error && categories.length === 0 && (
        <div className="v4-exp-banner v4-exp-banner-info">
          <span>
            ยังไม่มีหมวดหมู่รายจ่ายในระบบ สามารถสร้างหมวดหมู่เริ่มต้น 5 หมวดได้ทันที
          </span>
          <button
            type="button"
            className="v4-btn v4-btn-primary"
            disabled={saving}
            onClick={() => void handleSeedStarter()}
          >
            <Plus size={16} /> สร้างหมวดหมู่เริ่มต้น
          </button>
        </div>
      )}

      <div
        className="v4-exp-tabs"
        role="tablist"
        aria-label="แท็บจัดการรายจ่าย"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "log"}
          className={`v4-exp-tab ${activeTab === "log" ? "v4-exp-is-active" : ""}`}
          onClick={() => setActiveTab("log")}
        >
          <Receipt size={17} aria-hidden="true" />
          <span>บันทึกรายจ่าย</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "items"}
          className={`v4-exp-tab ${activeTab === "items" ? "v4-exp-is-active" : ""}`}
          onClick={() => setActiveTab("items")}
        >
          <Tag size={17} aria-hidden="true" />
          <span>รหัสสินค้า</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "categories"}
          className={`v4-exp-tab ${activeTab === "categories" ? "v4-exp-is-active" : ""}`}
          onClick={() => setActiveTab("categories")}
        >
          <FolderKanban size={17} aria-hidden="true" />
          <span>หมวดหมู่</span>
        </button>
      </div>

      {loading && (
        <div className="v4-exp-card">
          <p className="v4-exp-card-sub">กำลังโหลดข้อมูลรายจ่าย…</p>
        </div>
      )}

      {!loading && activeTab === "log" && (
        <>
          <section className="v4-exp-card" aria-label="ฟอร์มบันทึกรายจ่าย">
            <div className="v4-exp-card-head">
              <div>
                <h2>
                  {editingEntry ? "แก้ไขรายการรายจ่าย" : "บันทึกรายจ่ายใหม่"}
                </h2>
                <p className="v4-exp-card-sub">
                  เลือกรหัสสินค้า กรอกจำนวน และสลับกรอกราคารวมหรือราคาต่อหน่วยได้ทันที
                </p>
              </div>
              {editingEntry && (
                <button
                  type="button"
                  className="v4-btn v4-btn-secondary"
                  disabled={entryBusy}
                  onClick={resetEntryForm}
                >
                  <X size={16} /> ยกเลิกแก้ไข
                </button>
              )}
            </div>

            <form
              className="v4-exp-form"
              onSubmit={(e) => void handleEntrySubmit(e)}
            >
              {entryFormError && (
                <p className="v4-exp-inline-error" role="alert">
                  {entryFormError}
                </p>
              )}

              <div className="v4-exp-form-grid">
                <label className="v4-exp-field v4-exp-col-3">
                  <span className="v4-exp-label">วันที่ซื้อ *</span>
                  <input
                    type="date"
                    className="v4-exp-input v4-exp-num"
                    disabled={entryBusy}
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    required
                  />
                </label>

                <div className="v4-exp-field v4-exp-col-9">
                  <span className="v4-exp-label">รหัสสินค้า / รายการ *</span>
                  <div className="v4-exp-picker-row">
                    <div className="v4-exp-picker-box">
                      <Search
                        size={16}
                        className="v4-exp-picker-icon"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        className="v4-exp-input v4-exp-picker-input"
                        aria-label="ค้นหารหัสหรือชื่อสินค้า"
                        placeholder="ค้นหาด้วยรหัส (เช่น ING-001) หรือชื่อสินค้า…"
                        disabled={entryBusy}
                        value={skuQuery}
                        onFocus={() => {
                          clearSkuBlurTimer();
                          setSkuMenuOpen(true);
                        }}
                        onBlur={() => {
                          clearSkuBlurTimer();
                          skuBlurTimerRef.current = window.setTimeout(() => {
                            skuBlurTimerRef.current = null;
                            setSkuMenuOpen(false);
                          }, 180);
                        }}
                        onChange={(e) => {
                          clearSkuBlurTimer();
                          setSkuQuery(e.target.value);
                          setSkuMenuOpen(true);
                          if (selectedItemId) setSelectedItemId("");
                        }}
                      />
                      {skuMenuOpen && (
                        <div
                          className="v4-exp-picker-menu"
                          role="listbox"
                          aria-label="รายการรหัสสินค้า"
                        >
                          {matchingPickerItems.length === 0 ? (
                            <p className="v4-exp-helper">
                              ไม่พบรหัสที่ตรงคำค้น กด “+ สร้างรหัสใหม่” ได้เลย
                            </p>
                          ) : (
                            matchingPickerItems.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                role="option"
                                aria-selected={selectedItemId === item.id}
                                className={`v4-exp-picker-option ${selectedItemId === item.id ? "v4-exp-is-selected" : ""}`}
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  selectSku(item);
                                }}
                                onClick={() => selectSku(item)}
                              >
                                <span className="v4-exp-picker-option-main">
                                  <span className="v4-exp-sku-badge">
                                    {item.code}
                                  </span>
                                  <span className="v4-exp-picker-option-name">
                                    {item.name}
                                  </span>
                                </span>
                                <span className="v4-exp-helper">
                                  {item.defaultUnit}
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-exp-new-sku-btn"
                      disabled={entryBusy}
                      onClick={() => openCreateSkuModal(true)}
                    >
                      <PackagePlus size={16} /> + สร้างรหัสใหม่
                    </button>
                  </div>
                  {(selectedItem || fallbackEditingEntry) && (
                    <div className="v4-exp-selected-sku">
                      <span>
                        <span className="v4-exp-sku-badge">
                          {selectedItem?.code ??
                            fallbackEditingEntry?.itemCodeSnapshot}
                        </span>{" "}
                        <strong>
                          {selectedItem?.name ??
                            fallbackEditingEntry?.itemNameSnapshot}
                        </strong>
                      </span>
                      <span className="v4-exp-helper">
                        หมวดหมู่:{" "}
                        {categoryMap.get(
                          selectedItem?.categoryId ??
                            fallbackEditingEntry?.categoryId ??
                            "",
                        )?.name ?? "ไม่ระบุหมวดหมู่"}
                      </span>
                    </div>
                  )}
                </div>

                <label className="v4-exp-field v4-exp-col-3">
                  <span className="v4-exp-label">จำนวน *</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.0001"
                    className="v4-exp-input v4-exp-input-mono"
                    placeholder="เช่น 2"
                    disabled={entryBusy}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    required
                  />
                </label>

                <label className="v4-exp-field v4-exp-col-3">
                  <span className="v4-exp-label">หน่วย *</span>
                  <input
                    type="text"
                    className="v4-exp-input"
                    placeholder="เช่น แกลลอน, กก."
                    maxLength={30}
                    disabled={entryBusy}
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    required
                  />
                </label>

                <div className="v4-exp-field v4-exp-col-6">
                  <span className="v4-exp-label">รูปแบบการกรอกราคา</span>
                  <div
                    className="v4-exp-mode-switch"
                    role="group"
                    aria-label="รูปแบบการกรอกราคา"
                  >
                    <button
                      type="button"
                      className={`v4-exp-mode-btn ${inputMode === "total" ? "v4-exp-is-active" : ""}`}
                      aria-pressed={inputMode === "total"}
                      disabled={entryBusy}
                      onClick={() => {
                        if (inputMode === "total") return;
                        setInputMode("total");
                        if (pricing.valid) {
                          setRawPrice(String(pricing.totalPrice));
                        }
                      }}
                    >
                      กรอกราคารวม
                    </button>
                    <button
                      type="button"
                      className={`v4-exp-mode-btn ${inputMode === "unit" ? "v4-exp-is-active" : ""}`}
                      aria-pressed={inputMode === "unit"}
                      disabled={entryBusy}
                      onClick={() => {
                        if (inputMode === "unit") return;
                        setInputMode("unit");
                        if (pricing.valid) {
                          setRawPrice(String(pricing.unitPrice));
                        }
                      }}
                    >
                      กรอกราคาต่อหน่วย
                    </button>
                  </div>
                </div>

                <label className="v4-exp-field v4-exp-col-4">
                  <span className="v4-exp-label">
                    {inputMode === "total"
                      ? "ราคารวมทั้งหมด (บาท) *"
                      : "ราคาต่อหน่วย (บาท) *"}
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    className="v4-exp-input v4-exp-input-mono"
                    placeholder="0.00"
                    disabled={entryBusy}
                    value={rawPrice}
                    onChange={(e) => setRawPrice(e.target.value)}
                    required
                  />
                </label>

                <div className="v4-exp-field v4-exp-col-4">
                  <span className="v4-exp-label">คำนวณคู่เทียบอัตโนมัติ</span>
                  <div
                    className={`v4-exp-price-preview ${rawPrice.trim() && !pricing.valid ? "v4-exp-is-invalid" : ""}`}
                    aria-live="polite"
                  >
                    {!rawPrice.trim() ? (
                      <span>กรอกจำนวนและราคาเพื่อคำนวณ</span>
                    ) : !pricing.valid ? (
                      <span>{pricing.error}</span>
                    ) : inputMode === "total" ? (
                      <>
                        <span>ราคาต่อหน่วย ≈</span>
                        <strong>{formatMoneyPrecise(pricing.unitPrice)}</strong>
                      </>
                    ) : (
                      <>
                        <span>ราคารวม =</span>
                        <strong>{formatMoneyPrecise(pricing.totalPrice)}</strong>
                      </>
                    )}
                  </div>
                </div>

                <label className="v4-exp-field v4-exp-col-4">
                  <span className="v4-exp-label">หมายเหตุ (ไม่บังคับ)</span>
                  <input
                    type="text"
                    className="v4-exp-input"
                    placeholder="เช่น ซื้อจากแม็คโคร / รอบเช้า"
                    maxLength={300}
                    disabled={entryBusy}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
              </div>

              <div className="v4-exp-form-actions">
                {editingEntry && (
                  <button
                    type="button"
                    className="v4-btn v4-btn-secondary"
                    disabled={entryBusy}
                    onClick={resetEntryForm}
                  >
                    ยกเลิกแก้ไข
                  </button>
                )}
                <button
                  type="submit"
                  className="v4-btn v4-btn-primary v4-exp-submit-btn"
                  disabled={entryBusy}
                >
                  {entryBusy
                    ? "กำลังบันทึก…"
                    : editingEntry
                      ? "อัปเดตรายการ"
                      : "บันทึกรายจ่าย"}
                </button>
              </div>
            </form>
          </section>

          <section className="v4-exp-card" aria-label="ประวัติรายจ่าย">
            <div className="v4-exp-card-head">
              <div>
                <h2>ประวัติรายจ่าย</h2>
                <p className="v4-exp-card-sub">
                  แสดง {filteredEntries.length} รายการ (โหลดทีละ 30 รายการ)
                </p>
              </div>
            </div>

            <div className="v4-exp-filters">
              <div className="v4-exp-search-wrap">
                <Search size={16} aria-hidden="true" />
                <input
                  type="text"
                  className="v4-exp-input v4-exp-search-input"
                  aria-label="ค้นหาประวัติรายจ่าย"
                  placeholder="ค้นหารหัส / ชื่อสินค้า / หมายเหตุ"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                />
              </div>
              <select
                className="v4-exp-select"
                aria-label="กรองตามหมวดหมู่"
                value={historyCategoryId}
                onChange={(e) => setHistoryCategoryId(e.target.value)}
              >
                <option value="all">ทุกหมวดหมู่</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                className="v4-exp-input v4-exp-num"
                aria-label="วันที่เริ่มต้น"
                value={historyStartDate}
                onChange={(e) => setHistoryStartDate(e.target.value)}
              />
              <input
                type="date"
                className="v4-exp-input v4-exp-num"
                aria-label="วันที่สิ้นสุด"
                value={historyEndDate}
                onChange={(e) => setHistoryEndDate(e.target.value)}
              />
              {hasHistoryFilters && (
                <button
                  type="button"
                  className="v4-exp-action-btn"
                  onClick={() => {
                    setHistorySearch("");
                    setHistoryCategoryId("all");
                    setHistoryStartDate("");
                    setHistoryEndDate("");
                  }}
                >
                  <RotateCcw size={15} /> ล้างตัวกรอง
                </button>
              )}
            </div>

            {filteredEntries.length === 0 ? (
              <div className="v4-exp-empty">
                <p>ยังไม่มีรายการรายจ่ายที่ตรงเงื่อนไข</p>
              </div>
            ) : (
              <div className="v4-exp-table-wrap">
                <table className="v4-exp-table v4-exp-table-cards">
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>รหัส</th>
                      <th>ชื่อสินค้า</th>
                      <th className="v4-exp-th-num">จำนวน</th>
                      <th className="v4-exp-th-num">ราคาต่อหน่วย</th>
                      <th className="v4-exp-th-num">ราคารวม</th>
                      <th className="v4-exp-th-num">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td data-label="วันที่" className="v4-exp-num">
                          {formatThaiDate(entry.date)}
                        </td>
                        <td data-label="รหัส">
                          <span className="v4-exp-sku-badge">
                            {entry.itemCodeSnapshot}
                          </span>
                        </td>
                        <td data-label="ชื่อสินค้า">
                          <div className="v4-exp-cell-stack">
                            <strong>{entry.itemNameSnapshot}</strong>
                            {entry.note && (
                              <span className="v4-exp-cell-note">
                                {entry.note}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="จำนวน" className="v4-exp-td-num">
                          {formatQuantity(entry.quantity)} {entry.unit}
                        </td>
                        <td data-label="ราคาต่อหน่วย" className="v4-exp-td-num">
                          {formatMoneyPrecise(entry.unitPrice)}
                        </td>
                        <td data-label="ราคารวม" className="v4-exp-td-num">
                          <strong>{formatMoneyPrecise(entry.totalPrice)}</strong>
                        </td>
                        <td className="v4-exp-td-actions">
                          <div className="v4-exp-row-actions">
                            <button
                              type="button"
                              className="v4-exp-action-btn"
                              aria-label={`แก้ไขรายการ ${entry.itemCodeSnapshot} ${entry.date}`}
                              onClick={() => startEditEntry(entry)}
                            >
                              <Pencil size={15} /> แก้ไข
                            </button>
                            <button
                              type="button"
                              className="v4-exp-action-btn v4-exp-action-btn-danger"
                              aria-label={`ลบรายการ ${entry.itemCodeSnapshot} ${entry.date}`}
                              disabled={saving}
                              onClick={() => void handleDeleteEntry(entry)}
                            >
                              <Trash2 size={15} /> ลบ
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {hasMore && (
              <div className="v4-exp-pagination">
                <button
                  type="button"
                  className="v4-btn v4-btn-secondary"
                  disabled={loadingMore}
                  onClick={() => void loadMore()}
                >
                  {loadingMore ? "กำลังโหลดเพิ่ม…" : "โหลดเพิ่ม"}
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {!loading && activeTab === "items" && (
        <section className="v4-exp-card" aria-label="จัดการรหัสสินค้า">
          <div className="v4-exp-card-head">
            <div>
              <h2>ทะเบียนรหัสสินค้า (SKU)</h2>
              <p className="v4-exp-card-sub">
                สร้างและจัดการรหัสวัตถุดิบ บรรจุภัณฑ์ และค่าใช้จ่ายของร้าน
              </p>
            </div>
            <button
              type="button"
              className="v4-btn v4-btn-primary"
              onClick={() => openCreateSkuModal(false)}
            >
              <Plus size={16} /> เพิ่มรหัสสินค้า
            </button>
          </div>

          <div className="v4-exp-filters">
            <div className="v4-exp-search-wrap">
              <Search size={16} aria-hidden="true" />
              <input
                type="text"
                className="v4-exp-input v4-exp-search-input"
                aria-label="ค้นหารหัสสินค้า"
                placeholder="ค้นหาด้วยรหัสหรือชื่อสินค้า…"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
              />
            </div>
            <select
              className="v4-exp-select"
              aria-label="กรองหมวดหมู่สินค้า"
              value={itemCategoryFilter}
              onChange={(e) => setItemCategoryFilter(e.target.value)}
            >
              <option value="all">ทุกหมวดหมู่</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            <label className="v4-exp-toggle-label">
              <input
                type="checkbox"
                checked={showInactiveItems}
                onChange={(e) => setShowInactiveItems(e.target.checked)}
              />
              แสดงรหัสที่ปิดใช้งาน
            </label>
          </div>

          {filteredItems.length === 0 ? (
            <div className="v4-exp-empty">
              <p>ไม่พบรหัสสินค้าที่ตรงเงื่อนไข</p>
            </div>
          ) : (
            <div className="v4-exp-table-wrap">
              <table className="v4-exp-table v4-exp-table-cards">
                <thead>
                  <tr>
                    <th>รหัส</th>
                    <th>ชื่อสินค้า</th>
                    <th>หมวดหมู่</th>
                    <th>หน่วยเริ่มต้น</th>
                    <th>สถานะ / ซื้อล่าสุด</th>
                    <th className="v4-exp-th-num">จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const lastDate = lastPurchaseByItem.get(item.id);
                    return (
                      <tr key={item.id}>
                        <td data-label="รหัส">
                          <span className="v4-exp-sku-badge">{item.code}</span>
                        </td>
                        <td data-label="ชื่อสินค้า">
                          <strong>{item.name}</strong>
                        </td>
                        <td data-label="หมวดหมู่">
                          {categoryMap.get(item.categoryId)?.name ??
                            "ไม่ระบุหมวดหมู่"}
                        </td>
                        <td data-label="หน่วยเริ่มต้น">{item.defaultUnit}</td>
                        <td data-label="สถานะ / ซื้อล่าสุด">
                          <span
                            className={
                              item.active
                                ? "v4-exp-status-active"
                                : "v4-exp-status-inactive"
                            }
                          >
                            {item.active ? "ใช้งานอยู่" : "ปิดใช้งาน"}
                          </span>
                          {lastDate && (
                            <span className="v4-exp-cell-note v4-exp-num">
                              ล่าสุด: {formatThaiDate(lastDate)}
                            </span>
                          )}
                        </td>
                        <td className="v4-exp-td-actions">
                          <div className="v4-exp-row-actions">
                            <button
                              type="button"
                              className="v4-exp-action-btn"
                              onClick={() => openEditSkuModal(item)}
                            >
                              <Pencil size={15} /> แก้ไข
                            </button>
                            <button
                              type="button"
                              className={`v4-exp-action-btn ${item.active ? "v4-exp-action-btn-danger" : "v4-exp-action-btn-success"}`}
                              disabled={saving}
                              onClick={() => void handleToggleItem(item)}
                            >
                              {item.active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {!loading && activeTab === "categories" && (
        <>
          <section className="v4-exp-card" aria-label="ฟอร์มจัดการหมวดหมู่">
            <div className="v4-exp-card-head">
              <div>
                <h2>
                  {editingCategory ? "แก้ไขหมวดหมู่" : "เพิ่มหมวดหมู่ใหม่"}
                </h2>
                <p className="v4-exp-card-sub">
                  คำนำหน้ารหัสใช้สำหรับแนะนำ SKU อัตโนมัติ (เช่น ING → ING-001)
                </p>
              </div>
              {editingCategory && (
                <button
                  type="button"
                  className="v4-btn v4-btn-secondary"
                  disabled={categoryBusy}
                  onClick={resetCategoryForm}
                >
                  <X size={16} /> ยกเลิกแก้ไข
                </button>
              )}
            </div>

            <form
              className="v4-exp-form"
              onSubmit={(e) => void handleCategorySubmit(e)}
            >
              {catFormError && (
                <p className="v4-exp-inline-error" role="alert">
                  {catFormError}
                </p>
              )}

              <div className="v4-exp-form-grid">
                <label className="v4-exp-field v4-exp-col-5">
                  <span className="v4-exp-label">ชื่อหมวดหมู่ *</span>
                  <input
                    type="text"
                    className="v4-exp-input"
                    placeholder="เช่น วัตถุดิบ, บรรจุภัณฑ์"
                    maxLength={80}
                    disabled={categoryBusy}
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    required
                  />
                </label>

                <label className="v4-exp-field v4-exp-col-3">
                  <span className="v4-exp-label">
                    คำนำหน้ารหัส (2–8 ตัว) *
                  </span>
                  <input
                    type="text"
                    className="v4-exp-input v4-exp-input-mono"
                    placeholder="ING"
                    maxLength={8}
                    disabled={categoryBusy}
                    value={catPrefix}
                    onChange={(e) =>
                      setCatPrefix(normalizeCategoryPrefix(e.target.value))
                    }
                    required
                  />
                </label>

                <div className="v4-exp-field v4-exp-col-4">
                  <span className="v4-exp-label">ตัวอย่างรูปแบบรหัส</span>
                  <div className="v4-exp-prefix-preview">
                    ตัวอย่างรหัส: {previewPrefix}-001
                  </div>
                </div>
              </div>

              <div className="v4-exp-form-actions">
                <button
                  type="submit"
                  className="v4-btn v4-btn-primary v4-exp-submit-btn"
                  disabled={categoryBusy}
                >
                  {categoryBusy
                    ? "กำลังบันทึก…"
                    : editingCategory
                      ? "บันทึกการแก้ไขหมวดหมู่"
                      : "เพิ่มหมวดหมู่"}
                </button>
              </div>
            </form>
          </section>

          <section className="v4-exp-card" aria-label="รายการหมวดหมู่">
            <div className="v4-exp-card-head">
              <h2>หมวดหมู่ทั้งหมด ({categories.length})</h2>
            </div>

            {categories.length === 0 ? (
              <div className="v4-exp-empty">
                <p>ยังไม่มีหมวดหมู่รายจ่าย</p>
                <button
                  type="button"
                  className="v4-btn v4-btn-primary"
                  disabled={saving}
                  onClick={() => void handleSeedStarter()}
                >
                  <Plus size={16} /> สร้างหมวดหมู่เริ่มต้น
                </button>
              </div>
            ) : (
              <div className="v4-exp-table-wrap">
                <table className="v4-exp-table v4-exp-table-cards">
                  <thead>
                    <tr>
                      <th>หมวดหมู่</th>
                      <th>คำนำหน้ารหัส</th>
                      <th className="v4-exp-th-num">จำนวนรหัสสินค้า</th>
                      <th>สถานะ</th>
                      <th className="v4-exp-th-num">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((cat) => (
                      <tr key={cat.id}>
                        <td data-label="หมวดหมู่">
                          <strong>{cat.name}</strong>
                        </td>
                        <td data-label="คำนำหน้ารหัส">
                          <span className="v4-exp-sku-badge">
                            {cat.codePrefix}
                          </span>
                        </td>
                        <td data-label="จำนวนรหัสสินค้า" className="v4-exp-td-num">
                          {itemCountByCategory.get(cat.id) ?? 0} รายการ
                        </td>
                        <td data-label="สถานะ">
                          <span
                            className={
                              cat.active
                                ? "v4-exp-status-active"
                                : "v4-exp-status-inactive"
                            }
                          >
                            {cat.active ? "ใช้งานอยู่" : "ปิดใช้งาน"}
                          </span>
                        </td>
                        <td className="v4-exp-td-actions">
                          <div className="v4-exp-row-actions">
                            <button
                              type="button"
                              className="v4-exp-action-btn"
                              onClick={() => {
                                setEditingCategory(cat);
                                setCatName(cat.name);
                                setCatPrefix(cat.codePrefix);
                                setCatFormError("");
                              }}
                            >
                              <Pencil size={15} /> แก้ไข
                            </button>
                            <button
                              type="button"
                              className={`v4-exp-action-btn ${cat.active ? "v4-exp-action-btn-danger" : "v4-exp-action-btn-success"}`}
                              disabled={saving}
                              onClick={() => void handleToggleCategory(cat)}
                            >
                              {cat.active ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <ExpenseItemModal
        open={itemModalOpen}
        categories={categories}
        items={items}
        editingItem={editingItem}
        defaultCategoryId={
          selectedItem?.categoryId ??
          (itemCategoryFilter !== "all" ? itemCategoryFilter : undefined)
        }
        saving={saving}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItem(null);
          setAutoSelectAfterCreate(false);
        }}
        onSave={handleSaveItemFromModal}
      />
    </div>
  );
}
