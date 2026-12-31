import { Check, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { getChoiceSurcharge, money } from "../lib";
import type { OptionChoice, OptionGroup } from "../types";

export interface PoolChoiceEntry {
  key: string;
  choice: OptionChoice;
  groupNames: string[];
  activeGroupIds: string[];
}

interface GroupMemberPickerModalProps {
  group: OptionGroup;
  pool: PoolChoiceEntry[];
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onSave: (selectedKeys: string[]) => void | Promise<void>;
}

export default function GroupMemberPickerModal({
  group,
  pool,
  busy = false,
  error = "",
  onClose,
  onSave,
}: GroupMemberPickerModalProps) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    group.choices
      .filter((choice) => choice.active)
      .forEach((choice) => initial.add(choice.availabilityId ?? choice.id));
    return initial;
  });

  const activePool = useMemo(
    () => pool.filter((entry) => entry.choice.active),
    [pool],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("th");
    if (!q) return activePool;
    return activePool.filter((entry) =>
      entry.choice.name.toLocaleLowerCase("th").includes(q),
    );
  }, [activePool, search]);

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`เลือกสมาชิกเข้ากลุ่ม ${group.displayName}`}
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal v4-modal-lg">
        <div className="v4-modal-head">
          <div>
            <p className="v4-eyebrow">ผูกสมาชิกแบบหลายกลุ่ม (Many-to-Many)</p>
            <h2>เลือกสมาชิกเข้ากลุ่ม: {group.displayName}</h2>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่างเลือกสมาชิก"
            disabled={busy}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <div className="v4-modal-body">
          <div className="v4-picker-toolbar">
            <label className="v4-search-box">
              <Search size={17} aria-hidden="true" />
              <input
                type="text"
                aria-label="ค้นหาตัวเลือกในคลัง"
                placeholder="ค้นหาชื่อท็อปปิ้งหรือตัวเลือก..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <span className="v4-badge v4-badge-green">
              เลือกแล้ว {selected.size} รายการ
            </span>
          </div>

          <div className="v4-picker-list">
            {visible.length === 0 ? (
              <p className="hint">ไม่พบตัวเลือกที่ค้นหา</p>
            ) : (
              visible.map((entry) => {
                const isChecked = selected.has(entry.key);
                return (
                  <label
                    key={entry.key}
                    className={`v4-picker-item ${isChecked ? "is-checked" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggle(entry.key)}
                    />
                    <div className="v4-picker-item-body">
                      <div className="v4-picker-item-top">
                        <strong>{entry.choice.name}</strong>
                        {entry.choice.classification === "premium" && (
                          <span className="v4-badge v4-badge-amber">
                            พรีเมียม
                          </span>
                        )}
                        <span className="v4-picker-price">
                          +{money(getChoiceSurcharge(entry.choice, "หน้าร้าน"))}
                        </span>
                      </div>
                      <div className="v4-membership-tags">
                        {entry.groupNames.length === 0 ? (
                          <span className="v4-member-pill is-floating">
                            ยังไม่ผูกกลุ่ม
                          </span>
                        ) : (
                          entry.groupNames.map((gName) => (
                            <span className="v4-member-pill" key={gName}>
                              {gName}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  </label>
                );
              })
            )}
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
            disabled={busy}
            onClick={onClose}
          >
            ปิด
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-primary"
            disabled={busy}
            onClick={() => void onSave([...selected])}
          >
            <Check size={16} />{" "}
            {busy ? "กำลังบันทึก…" : "บันทึกสมาชิกในกลุ่ม"}
          </button>
        </div>
      </div>
    </div>
  );
}
