import { X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  isDuplicateSkuCode,
  normalizeSkuCode,
  suggestNextSkuCode,
  validateSkuCode,
} from "./expenseMath";
import type { ExpenseCategory, ExpenseItem, ExpenseItemInput } from "./types";

const QUICK_UNITS = ["กก.", "กรัม", "ลิตร", "แพ็ค", "ขวด", "ชิ้น", "เดือน"];

interface ExpenseItemModalProps {
  open: boolean;
  categories: ExpenseCategory[];
  items: ExpenseItem[];
  editingItem?: ExpenseItem | null;
  defaultCategoryId?: string;
  saving?: boolean;
  onClose: () => void;
  onSave: (
    input: ExpenseItemInput,
    existing?: ExpenseItem,
  ) => Promise<ExpenseItem>;
}

export default function ExpenseItemModal({
  open,
  categories,
  items,
  editingItem,
  defaultCategoryId,
  saving = false,
  onClose,
  onSave,
}: ExpenseItemModalProps) {
  const selectableCategories = useMemo(
    () =>
      categories.filter(
        (cat) => cat.active || (editingItem && cat.id === editingItem.categoryId),
      ),
    [categories, editingItem],
  );

  const [categoryId, setCategoryId] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [defaultUnit, setDefaultUnit] = useState("ชิ้น");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!open) return;
    const initialCat =
      editingItem?.categoryId ||
      defaultCategoryId ||
      selectableCategories[0]?.id ||
      categories[0]?.id ||
      "";
    setCategoryId(initialCat);
    setCode(editingItem?.code ?? "");
    setName(editingItem?.name ?? "");
    setDefaultUnit(editingItem?.defaultUnit ?? "ชิ้น");
    setFormError("");
  }, [open, editingItem, defaultCategoryId, selectableCategories, categories]);

  const selectedCategory = useMemo(
    () => categories.find((cat) => cat.id === categoryId) ?? null,
    [categories, categoryId],
  );

  const suggestedCode = useMemo(
    () => suggestNextSkuCode(selectedCategory?.codePrefix ?? "EXP", items),
    [selectedCategory, items],
  );

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError("");

    if (!categoryId) {
      setFormError("กรุณาเลือกหมวดหมู่");
      return;
    }

    const finalCode = code.trim()
      ? normalizeSkuCode(code)
      : editingItem
        ? editingItem.code
        : suggestedCode;

    const codeError = validateSkuCode(finalCode);
    if (codeError) {
      setFormError(codeError);
      return;
    }
    if (isDuplicateSkuCode(finalCode, items, editingItem?.id)) {
      setFormError(`รหัสสินค้า "${finalCode}" มีอยู่แล้ว กรุณาใช้รหัสอื่น`);
      return;
    }
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 120) {
      setFormError("กรุณาระบุชื่อสินค้า (1–120 ตัวอักษร)");
      return;
    }
    const cleanUnit = defaultUnit.trim();
    if (!cleanUnit || cleanUnit.length > 30) {
      setFormError("กรุณาระบุหน่วยเริ่มต้น (1–30 ตัวอักษร)");
      return;
    }

    try {
      await onSave(
        {
          code: finalCode,
          name: cleanName,
          categoryId,
          defaultUnit: cleanUnit,
          active: editingItem?.active ?? true,
        },
        editingItem ?? undefined,
      );
      onClose();
    } catch (cause) {
      setFormError(
        cause instanceof Error ? cause.message : "บันทึกรหัสสินค้าไม่สำเร็จ",
      );
    }
  };

  return (
    <div
      className="v4-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className="v4-modal v4-modal-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="v4-exp-item-modal-title"
      >
        <div className="v4-modal-head">
          <div className="v4-modal-head-title">
            <h2 id="v4-exp-item-modal-title">
              {editingItem ? "แก้ไขรหัสสินค้า" : "เพิ่มรหัสสินค้าใหม่"}
            </h2>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่าง"
            disabled={saving}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <form className="v4-exp-modal-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="v4-modal-body">
            {formError && (
              <p className="v4-exp-inline-error" role="alert">
                {formError}
              </p>
            )}

            <label className="v4-exp-field">
              <span className="v4-exp-label">หมวดหมู่ *</span>
              <select
                className="v4-exp-select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                required
              >
                {selectableCategories.length === 0 && (
                  <option value="">ยังไม่มีหมวดหมู่ที่เปิดใช้งาน</option>
                )}
                {selectableCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.codePrefix})
                  </option>
                ))}
              </select>
            </label>

            <label className="v4-exp-field">
              <span className="v4-exp-label">รหัสสินค้า (SKU)</span>
              <input
                type="text"
                className="v4-exp-input v4-exp-input-mono"
                placeholder={suggestedCode}
                maxLength={32}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
              <p className="v4-exp-helper">
                {editingItem
                  ? "แก้ไขรหัสได้โดยต้องไม่ซ้ำกับรายการอื่น"
                  : `รหัสแนะนำ: ${suggestedCode} · เว้นว่างเพื่อใช้รหัสนี้ หรือพิมพ์รหัสเอง`}
              </p>
            </label>

            <label className="v4-exp-field">
              <span className="v4-exp-label">ชื่อสินค้า / รายจ่าย *</span>
              <input
                type="text"
                className="v4-exp-input"
                placeholder="เช่น นมสดพาสเจอร์ไรส์ 5 ลิตร"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>

            <div className="v4-exp-field">
              <label className="v4-exp-label" htmlFor="v4-exp-default-unit">
                หน่วยเริ่มต้น *
              </label>
              <input
                id="v4-exp-default-unit"
                type="text"
                className="v4-exp-input"
                placeholder="เช่น กก., แกลลอน, แพ็ค"
                maxLength={30}
                value={defaultUnit}
                onChange={(e) => setDefaultUnit(e.target.value)}
                required
              />
              <div className="v4-exp-unit-chips" aria-label="หน่วยที่ใช้บ่อย">
                {QUICK_UNITS.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    className={`v4-exp-chip ${defaultUnit === unit ? "v4-exp-is-active" : ""}`}
                    onClick={() => setDefaultUnit(unit)}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="v4-modal-foot">
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              disabled={saving}
              onClick={onClose}
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="v4-btn v4-btn-primary v4-exp-submit-btn"
              disabled={saving || selectableCategories.length === 0}
            >
              {saving
                ? "กำลังบันทึก…"
                : editingItem
                  ? "บันทึกรหัสสินค้า"
                  : "เพิ่มรหัสสินค้า"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
