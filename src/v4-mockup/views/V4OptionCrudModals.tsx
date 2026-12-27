import {
  ArrowDown,
  ArrowUp,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import type {
  ChoiceSurchargeChannel,
  OptionChoice,
  OptionChoiceClassification,
  OptionGroup,
  OptionGroupPricingMode,
} from "../../types";
import type { V4CategoryItem } from "../mockData";

const SURCHARGE_CHANNELS: Array<{ key: ChoiceSurchargeChannel; label: string }> = [
  { key: "หน้าร้าน", label: "หน้าร้าน" },
  { key: "customerQr", label: "QR" },
  { key: "Openchat", label: "Openchat" },
  { key: "Lineman", label: "LINE MAN" },
  { key: "Grab", label: "Grab" },
];

interface GroupModalProps {
  group: OptionGroup | null;
  nextOrder: number;
  onClose: () => void;
  onSave: (group: OptionGroup) => void;
}

export function V4OptionGroupModal({
  group,
  nextOrder,
  onClose,
  onSave,
}: GroupModalProps) {
  const [displayName, setDisplayName] = useState(group?.displayName ?? "");
  const [required, setRequired] = useState(group?.required ?? false);
  const [minSelections, setMinSelections] = useState(group?.minSelections ?? 0);
  const [maxSelections, setMaxSelections] = useState(group?.maxSelections ?? 3);
  const [allowDuplicates, setAllowDuplicates] = useState(
    group?.allowDuplicates ?? false,
  );
  const [pricingMode, setPricingMode] = useState<OptionGroupPricingMode>(
    group?.pricingMode ?? "choice-surcharge",
  );
  const [error, setError] = useState("");

  const handleSave = () => {
    const name = displayName.trim();
    if (!name) {
      setError("กรุณากรอกชื่อกลุ่มตัวเลือก");
      return;
    }
    if (minSelections > maxSelections) {
      setError("จำนวนขั้นต่ำต้องไม่มากกว่าจำนวนสูงสุด");
      return;
    }
    const id =
      group?.id ??
      `group-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    onSave({
      id,
      displayName: name,
      active: group?.active ?? true,
      displayOrder: group?.displayOrder ?? nextOrder,
      required,
      minSelections: Math.max(0, minSelections),
      maxSelections: Math.max(1, maxSelections),
      allowDuplicates,
      pricingMode,
      choices: group?.choices ?? [],
    });
    onClose();
  };

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={group ? `แก้ไขกลุ่มตัวเลือก ${group.displayName}` : "เพิ่มกลุ่มตัวเลือกใหม่"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal">
        <div className="v4-modal-head">
          <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
            {group ? `แก้ไขกลุ่ม: ${group.displayName}` : "เพิ่มกลุ่มตัวเลือกใหม่"}
          </h2>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <div className="v4-modal-body">
          <div className="v4-form-grid">
            <label className="v4-field wide">
              <span>ชื่อกลุ่มตัวเลือก</span>
              <input
                type="text"
                placeholder="เช่น ซอสราด / ความหวาน"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  setError("");
                }}
                aria-label="ชื่อกลุ่มตัวเลือก"
              />
            </label>
            <label className="v4-field">
              <span>เลือกขั้นต่ำ (รายการ)</span>
              <input
                type="number"
                min={0}
                max={20}
                value={minSelections}
                onChange={(e) =>
                  setMinSelections(Math.max(0, Number(e.target.value) || 0))
                }
              />
            </label>
            <label className="v4-field">
              <span>เลือกสูงสุด (รายการ)</span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxSelections}
                onChange={(e) =>
                  setMaxSelections(Math.max(1, Number(e.target.value) || 1))
                }
              />
            </label>
            <label className="v4-field wide">
              <span>รูปแบบการคิดราคา</span>
              <select
                value={pricingMode}
                onChange={(e) =>
                  setPricingMode(e.target.value as OptionGroupPricingMode)
                }
              >
                <option value="choice-surcharge">คิดราคาเพิ่มรายตัวเลือก</option>
                <option value="legacy-topping">ท็อปปิ้งรวมในชุด (Legacy)</option>
              </select>
            </label>
          </div>

          <div
            className="v4-card"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <strong>บังคับเลือก (Required)</strong>
              <small style={{ display: "block", color: "#68627a" }}>
                ต้องเลือกอย่างน้อย 1 รายการก่อนเพิ่มลงตะกร้า
              </small>
            </div>
            <label className="v4-switch">
              <input
                type="checkbox"
                checked={required}
                onChange={(e) => setRequired(e.target.checked)}
                aria-label="บังคับเลือก"
              />
              <span />
            </label>
          </div>

          <div
            className="v4-card"
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <div>
              <strong>อนุญาตให้เลือกซ้ำได้</strong>
              <small style={{ display: "block", color: "#68627a" }}>
                ลูกค้ากดเพิ่มรายการเดิมหลายครั้งได้
              </small>
            </div>
            <label className="v4-switch">
              <input
                type="checkbox"
                checked={allowDuplicates}
                onChange={(e) => setAllowDuplicates(e.target.checked)}
                aria-label="อนุญาตให้เลือกซ้ำได้"
              />
              <span />
            </label>
          </div>

          {error && <div className="v4-notice error">{error}</div>}
        </div>
        <div className="v4-modal-foot">
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            onClick={onClose}
          >
            ยกเลิก
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-primary"
            onClick={handleSave}
          >
            บันทึกกลุ่มตัวเลือก
          </button>
        </div>
      </div>
    </div>
  );
}

interface ChoiceModalProps {
  groupName?: string;
  choice: OptionChoice | null;
  nextOrder: number;
  onClose: () => void;
  onSave: (choice: OptionChoice) => void;
}

export function V4OptionChoiceModal({
  groupName,
  choice,
  nextOrder,
  onClose,
  onSave,
}: ChoiceModalProps) {
  const [name, setName] = useState(choice?.name ?? "");
  const [classification, setClassification] =
    useState<OptionChoiceClassification>(choice?.classification ?? "normal");
  const [defaultSurcharge, setDefaultSurcharge] = useState(
    choice?.surcharge ?? 0,
  );
  const [channelSurcharges, setChannelSurcharges] = useState<
    Partial<Record<ChoiceSurchargeChannel, number>>
  >(() => ({ ...(choice?.channelSurcharges ?? {}) }));
  const [error, setError] = useState("");

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("กรุณากรอกชื่อตัวเลือก / ท็อปปิ้ง");
      return;
    }
    const id =
      choice?.id ??
      `choice-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    onSave({
      id,
      name: trimmed,
      active: choice?.active ?? true,
      displayOrder: choice?.displayOrder ?? nextOrder,
      classification,
      surcharge: Math.max(0, Number(defaultSurcharge) || 0),
      channelSurcharges,
      availabilityId: choice?.availabilityId ?? id,
      everUsed: choice?.everUsed ?? false,
    });
    onClose();
  };

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={
        choice
          ? `แก้ไขตัวเลือก ${choice.name}`
          : groupName
            ? `เพิ่มตัวเลือกใน ${groupName}`
            : "เพิ่มตัวเลือก / ท็อปปิ้งใหม่"
      }
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal">
        <div className="v4-modal-head">
          <div>
            <p className="v4-eyebrow">
              {groupName ?? "คลังตัวเลือก / ท็อปปิ้ง"}
            </p>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
              {choice
                ? `แก้ไข: ${choice.name}`
                : "เพิ่มตัวเลือก / ท็อปปิ้งใหม่"}
            </h2>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <div className="v4-modal-body">
          <div className="v4-form-grid">
            <label className="v4-field wide">
              <span>ชื่อรายการย่อย / ท็อปปิ้ง</span>
              <input
                type="text"
                placeholder="เช่น มะม่วงน้ำดอกไม้"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError("");
                }}
                aria-label="ชื่อรายการย่อย"
              />
            </label>
            <label className="v4-field">
              <span>ประเภท</span>
              <select
                value={classification}
                onChange={(e) =>
                  setClassification(e.target.value as OptionChoiceClassification)
                }
                aria-label="ประเภทตัวเลือก"
              >
                <option value="normal">ปกติ</option>
                <option value="premium">พรีเมียม</option>
              </select>
            </label>
            <label className="v4-field">
              <span>ราคาเพิ่มเริ่มต้น (฿)</span>
              <input
                type="number"
                min={0}
                value={defaultSurcharge}
                onChange={(e) =>
                  setDefaultSurcharge(Math.max(0, Number(e.target.value) || 0))
                }
                aria-label="ราคาเพิ่มเริ่มต้น"
              />
            </label>
          </div>

          <div className="v4-card">
            <strong style={{ display: "block", marginBottom: "0.5rem" }}>
              ราคาเพิ่มแยกตาม 5 ช่องทาง (เว้นว่าง = ใช้ค่าเริ่มต้น)
            </strong>
            <div className="v4-form-grid">
              {SURCHARGE_CHANNELS.map((ch) => (
                <label className="v4-field" key={ch.key}>
                  <span>{ch.label} (฿)</span>
                  <input
                    type="number"
                    min={0}
                    placeholder={String(defaultSurcharge)}
                    value={
                      channelSurcharges[ch.key] !== undefined
                        ? channelSurcharges[ch.key]
                        : ""
                    }
                    onChange={(e) => {
                      const raw = e.target.value;
                      setChannelSurcharges((prev) => {
                        const copy = { ...prev };
                        if (raw === "") delete copy[ch.key];
                        else copy[ch.key] = Math.max(0, Number(raw) || 0);
                        return copy;
                      });
                    }}
                  />
                </label>
              ))}
            </div>
          </div>

          {error && <div className="v4-notice error">{error}</div>}
        </div>
        <div className="v4-modal-foot">
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            onClick={onClose}
          >
            ยกเลิก
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-primary"
            onClick={handleSave}
          >
            บันทึกรายการย่อย
          </button>
        </div>
      </div>
    </div>
  );
}

interface MemberPickerModalProps {
  group: OptionGroup;
  choiceLibrary: OptionChoice[];
  initialMemberIds: string[];
  membershipLookup: Record<string, string[]>;
  onClose: () => void;
  onSave: (memberChoiceIds: string[]) => void;
}

export function V4GroupMemberPickerModal({
  group,
  choiceLibrary,
  initialMemberIds,
  membershipLookup,
  onClose,
  onSave,
}: MemberPickerModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => [
    ...initialMemberIds,
  ]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "floating">("all");

  const activeLibrary = choiceLibrary
    .filter((c) => c.active)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const visibleItems = activeLibrary.filter((item) => {
    const q = search.trim().toLowerCase();
    if (q && !item.name.toLowerCase().includes(q)) return false;
    if (filter === "floating") {
      return (membershipLookup[item.id] ?? []).length === 0;
    }
    return true;
  });

  const toggleMember = (choiceId: string) => {
    setSelectedIds((prev) =>
      prev.includes(choiceId)
        ? prev.filter((id) => id !== choiceId)
        : [...prev, choiceId],
    );
  };

  const handleSave = () => {
    // Preserve existing relative order for retained items, append newly selected items in library order
    const selectedSet = new Set(selectedIds);
    const retained = initialMemberIds.filter((id) => selectedSet.has(id));
    const retainedSet = new Set(retained);
    const added = activeLibrary
      .map((c) => c.id)
      .filter((id) => selectedSet.has(id) && !retainedSet.has(id));
    onSave([...retained, ...added]);
    onClose();
  };

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`เลือกสมาชิกเข้ากลุ่ม ${group.displayName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal">
        <div className="v4-modal-head">
          <div>
            <p className="v4-eyebrow">Many-to-Many Member Picker</p>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
              เลือกสมาชิกเข้ากลุ่ม: {group.displayName} ({selectedIds.length})
            </h2>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
          >
            <X />
          </button>
        </div>

        <div className="v4-modal-body">
          <div
            style={{
              display: "flex",
              gap: "0.5rem",
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <div className="v4-pos-search" style={{ flex: "1 1 200px" }}>
              <Search aria-hidden="true" />
              <input
                type="text"
                placeholder="ค้นหาตัวเลือกในคลัง…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="ค้นหาตัวเลือกในคลัง"
              />
            </div>
            <div style={{ display: "flex", gap: "0.35rem" }}>
              <button
                type="button"
                className={`v4-pill-btn ${filter === "all" ? "active" : ""}`}
                onClick={() => setFilter("all")}
              >
                ทั้งหมด ({activeLibrary.length})
              </button>
              <button
                type="button"
                className={`v4-pill-btn ${filter === "floating" ? "active" : ""}`}
                onClick={() => setFilter("floating")}
              >
                ยังไม่ผูกกลุ่ม
              </button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
            {visibleItems.map((item) => {
              const checked = selectedIds.includes(item.id);
              const groupNames = membershipLookup[item.id] ?? [];
              return (
                <label
                  key={item.id}
                  className={`v4-member-picker-row ${checked ? "checked" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMember(item.id)}
                    aria-label={`เลือก ${item.name}`}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <strong style={{ fontSize: "0.93rem" }}>{item.name}</strong>
                      {item.classification === "premium" && (
                        <span className="v4-badge v4-badge-amber">พรีเมียม</span>
                      )}
                    </div>
                    <div className="v4-membership-tags" style={{ marginTop: 3 }}>
                      {groupNames.length > 0 ? (
                        groupNames.map((gName) => (
                          <span key={gName} className="v4-membership-pill">
                            {gName}
                          </span>
                        ))
                      ) : (
                        <span className="v4-membership-pill floating">
                          ยังไม่ผูกกลุ่ม
                        </span>
                      )}
                    </div>
                  </div>
                </label>
              );
            })}
            {visibleItems.length === 0 && (
              <p style={{ color: "#68627a", textAlign: "center", padding: "1rem" }}>
                ไม่พบตัวเลือกที่ตรงกับเงื่อนไข
              </p>
            )}
          </div>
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
            style={{ flex: "1 1 200px" }}
            onClick={handleSave}
          >
            บันทึกสมาชิกในกลุ่ม ({selectedIds.length})
          </button>
        </div>
      </div>
    </div>
  );
}

interface CategoryManagerProps {
  categories: V4CategoryItem[];
  usageCounts: Record<string, number>;
  onClose: () => void;
  onAdd: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onReorder: (id: string, direction: "up" | "down") => void;
  onDelete: (id: string) => { ok: boolean; error?: string };
}

export function V4CategoryManagerModal({
  categories,
  usageCounts,
  onClose,
  onAdd,
  onRename,
  onReorder,
  onDelete,
}: CategoryManagerProps) {
  const [newName, setNewName] = useState("");
  const [error, setError] = useState("");

  const handleAdd = () => {
    const trimmed = newName.trim();
    if (!trimmed) {
      setError("กรุณากรอกชื่อหมวดหมู่ใหม่");
      return;
    }
    onAdd(trimmed);
    setNewName("");
    setError("");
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
            <p className="v4-eyebrow">Dynamic Categories</p>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
              จัดการหมวดหมู่เมนู ({categories.length})
            </h2>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <div className="v4-modal-body">
          <div style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
            <input
              type="text"
              placeholder="ชื่อหมวดหมู่ใหม่ เช่น เซ็ตของฝาก"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setError("");
              }}
              aria-label="ชื่อหมวดหมู่ใหม่"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="v4-btn v4-btn-primary"
              onClick={handleAdd}
            >
              <Plus /> เพิ่ม
            </button>
          </div>

          {error && <div className="v4-notice error">{error}</div>}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
            }}
          >
            {categories.map((cat, idx) => {
              const count = usageCounts[cat.id] ?? 0;
              return (
                <div
                  key={cat.id}
                  className="v4-card"
                  style={{
                    padding: "0.6rem 0.7rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.45rem",
                    flexWrap: "wrap",
                  }}
                >
                  <input
                    type="text"
                    value={cat.name}
                    onChange={(e) => onRename(cat.id, e.target.value)}
                    aria-label={`ชื่อหมวดหมู่ ${cat.name}`}
                    style={{ flex: "1 1 150px" }}
                  />
                  <span className="v4-badge v4-badge-purple">
                    {count} เมนู
                  </span>
                  <div style={{ display: "flex", gap: "0.25rem" }}>
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-btn-icon"
                      disabled={idx === 0}
                      aria-label={`เลื่อน ${cat.name} ขึ้น`}
                      onClick={() => onReorder(cat.id, "up")}
                    >
                      <ArrowUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-btn-icon"
                      disabled={idx === categories.length - 1}
                      aria-label={`เลื่อน ${cat.name} ลง`}
                      onClick={() => onReorder(cat.id, "down")}
                    >
                      <ArrowDown size={16} />
                    </button>
                    <button
                      type="button"
                      className="v4-btn v4-btn-danger v4-btn-icon"
                      aria-label={`ลบหมวดหมู่ ${cat.name}`}
                      onClick={() => {
                        const res = onDelete(cat.id);
                        if (!res.ok && res.error) setError(res.error);
                        else setError("");
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="v4-modal-foot">
          <button
            type="button"
            className="v4-btn v4-btn-primary v4-btn-block"
            onClick={onClose}
          >
            เสร็จสิ้น
          </button>
        </div>
      </div>
    </div>
  );
}
