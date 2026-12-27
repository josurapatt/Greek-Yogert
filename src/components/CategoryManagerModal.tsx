import { ArrowDown, ArrowUp, Check, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { ManagedCategory } from "../utils/posPreferences";

interface CategoryManagerModalProps {
  categories: ManagedCategory[];
  usageCounts: Record<string, number>;
  onClose: () => void;
  onSave: (
    nextCategories: ManagedCategory[],
    renames: Array<{ oldName: string; newName: string }>,
  ) => void;
}

export default function CategoryManagerModal({
  categories,
  usageCounts,
  onClose,
  onSave,
}: CategoryManagerModalProps) {
  const [draft, setDraft] = useState<Array<ManagedCategory & { originalName?: string }>>(
    () => categories.map((c) => ({ ...c, originalName: c.name })),
  );
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  const addCategory = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError("กรุณากรอกชื่อหมวดหมู่");
      return;
    }
    if (draft.some((c) => c.name.trim() === trimmed)) {
      setError("มีชื่อหมวดหมู่นี้อยู่แล้ว");
      return;
    }
    setDraft((prev) => [
      ...prev,
      { id: `cat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: trimmed },
    ]);
    setNewName("");
    setError("");
  };

  const renameCategory = (id: string, value: string) => {
    setError("");
    setDraft((prev) =>
      prev.map((entry) => (entry.id === id ? { ...entry, name: value } : entry)),
    );
  };

  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.length) return;
    setDraft((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const remove = (id: string) => {
    const target = draft.find((c) => c.id === id);
    if (!target) return;
    const count =
      (target.originalName ? usageCounts[target.originalName] : 0) ?? 0;
    if (count > 0) {
      setError(`ลบไม่ได้: มีเมนู ${count} รายการอยู่ในหมวดหมู่ "${target.name}"`);
      return;
    }
    setDraft((prev) => prev.filter((c) => c.id !== id));
    setError("");
  };

  const handleSave = () => {
    const cleaned = draft.map((c) => ({ ...c, name: c.name.trim() }));
    if (cleaned.length === 0) {
      setError("ต้องมีหมวดหมู่อย่างน้อย 1 หมวด");
      return;
    }
    if (cleaned.some((c) => !c.name)) {
      setError("ชื่อหมวดหมู่ต้องไม่เว้นว่าง");
      return;
    }
    const seen = new Set<string>();
    for (const cat of cleaned) {
      if (seen.has(cat.name)) {
        setError(`ชื่อหมวดหมู่ "${cat.name}" ซ้ำกัน`);
        return;
      }
      seen.add(cat.name);
    }
    const renames = cleaned
      .filter((c) => c.originalName && c.originalName !== c.name)
      .map((c) => ({ oldName: c.originalName!, newName: c.name }));
    onSave(
      cleaned.map(({ id, name }) => ({ id, name })),
      renames,
    );
  };

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="จัดการหมวดหมู่เมนู"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal">
        <div className="v4-modal-head">
          <div>
            <p className="v4-eyebrow">ซิงก์กับ POS และรายงานอัตโนมัติ</p>
            <h2>จัดการหมวดหมู่เมนู</h2>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่างจัดการหมวดหมู่"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <div className="v4-modal-body">
          <div className="v4-cat-add-row">
            <input
              type="text"
              aria-label="ชื่อหมวดหมู่ใหม่"
              placeholder="เพิ่มหมวดหมู่ใหม่ เช่น เมนูพิเศษ, เครื่องดื่ม..."
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCategory();
                }
              }}
            />
            <button
              type="button"
              className="v4-btn v4-btn-primary"
              onClick={addCategory}
            >
              <Plus size={16} /> เพิ่มหมวดหมู่
            </button>
          </div>

          <div className="v4-cat-list">
            {draft.map((cat, idx) => {
              const count =
                (cat.originalName ? usageCounts[cat.originalName] : 0) ?? 0;
              return (
                <div className="v4-cat-row" key={cat.id}>
                  <input
                    type="text"
                    aria-label={`ชื่อหมวดหมู่ ${idx + 1}`}
                    value={cat.name}
                    onChange={(e) => renameCategory(cat.id, e.target.value)}
                  />
                  <span className="v4-cat-count">{count} เมนู</span>
                  <div className="v4-cat-row-actions">
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-btn-icon"
                      aria-label={`เลื่อนหมวดหมู่ ${cat.name} ขึ้น`}
                      disabled={idx === 0}
                      onClick={() => move(idx, -1)}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-btn-icon"
                      aria-label={`เลื่อนหมวดหมู่ ${cat.name} ลง`}
                      disabled={idx === draft.length - 1}
                      onClick={() => move(idx, 1)}
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="v4-btn v4-btn-danger v4-btn-icon"
                      aria-label={`ลบหมวดหมู่ ${cat.name}`}
                      disabled={count > 0 || draft.length <= 1}
                      title={
                        count > 0
                          ? `มี ${count} เมนูอยู่ในหมวดหมู่นี้`
                          : "ลบหมวดหมู่"
                      }
                      onClick={() => remove(cat.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {error && (
            <p className="validation" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="v4-modal-foot">
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            onClick={onClose}
          >
            ปิด
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-primary"
            onClick={handleSave}
          >
            <Check size={16} /> บันทึกหมวดหมู่
          </button>
        </div>
      </div>
    </div>
  );
}
