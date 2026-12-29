import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  GripVertical,
  X,
} from "lucide-react";
import type { ReorderDraftHandleProps } from "../utils/useReorderDraft";

interface ReorderBannerProps {
  label: string;
  helper?: string;
  saving?: boolean;
  onSave: () => void;
  onCancel: () => void;
}

export function ReorderBanner({
  label,
  helper = "ลากการ์ดหรือกดปุ่มลูกศรเพื่อย้ายตำแหน่ง",
  saving = false,
  onSave,
  onCancel,
}: ReorderBannerProps) {
  return (
    <div
      className="v4-reorder-banner"
      role="region"
      aria-label={label}
      aria-busy={saving}
    >
      <div className="v4-reorder-banner-text">
        <strong>↕ โหมดจัดลำดับการ์ด · {label}</strong>
        <small>{helper}</small>
      </div>
      <div className="v4-reorder-banner-actions">
        <button
          type="button"
          className="v4-btn v4-btn-secondary"
          disabled={saving}
          onClick={onCancel}
        >
          <X size={16} /> ยกเลิก
        </button>
        <button
          type="button"
          className="v4-btn v4-btn-primary"
          disabled={saving}
          onClick={onSave}
        >
          <Check size={16} /> {saving ? "กำลังบันทึก…" : "บันทึกลำดับ"}
        </button>
      </div>
    </div>
  );
}

interface ReorderCardControlsProps {
  index: number;
  total: number;
  label: string;
  axis?: "horizontal" | "vertical";
  handleProps: ReorderDraftHandleProps;
  onMovePrev: () => void;
  onMoveNext: () => void;
}

export function ReorderCardControls({
  index,
  total,
  label,
  axis = "horizontal",
  handleProps,
  onMovePrev,
  onMoveNext,
}: ReorderCardControlsProps) {
  const prevLabel =
    axis === "horizontal" ? `เลื่อน ${label} ไปซ้าย` : `เลื่อน ${label} ขึ้น`;
  const nextLabel =
    axis === "horizontal" ? `เลื่อน ${label} ไปขวา` : `เลื่อน ${label} ลง`;

  return (
    <div className="v4-reorder-controls">
      <button
        type="button"
        className="v4-reorder-handle"
        {...handleProps}
        title="ลากเพื่อจัดลำดับ"
      >
        <GripVertical size={18} />
        <span>#{index + 1}</span>
      </button>
      <div className="v4-reorder-arrows">
        <button
          type="button"
          className="v4-btn v4-btn-secondary v4-btn-icon"
          disabled={index === 0}
          aria-label={prevLabel}
          onClick={(e) => {
            e.stopPropagation();
            onMovePrev();
          }}
        >
          {axis === "horizontal" ? (
            <ArrowLeft size={16} />
          ) : (
            <ArrowUp size={16} />
          )}
        </button>
        <button
          type="button"
          className="v4-btn v4-btn-secondary v4-btn-icon"
          disabled={index === total - 1}
          aria-label={nextLabel}
          onClick={(e) => {
            e.stopPropagation();
            onMoveNext();
          }}
        >
          {axis === "horizontal" ? (
            <ArrowRight size={16} />
          ) : (
            <ArrowDown size={16} />
          )}
        </button>
      </div>
    </div>
  );
}
