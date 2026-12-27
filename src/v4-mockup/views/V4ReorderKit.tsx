import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  GripVertical,
  X,
} from "lucide-react";
import type { ReorderDraftHandleProps } from "../useV4ReorderDraft";

interface BannerProps {
  title?: string;
  subtitle?: string;
  onSave: () => void;
  onCancel: () => void;
}

export function V4ReorderBanner({
  title = "โหมดจัดลำดับการ์ด",
  subtitle = "ลากที่ปุ่มจับหรือกดปุ่มลูกศรเพื่อย้ายตำแหน่ง (ปุ่มปกติถูกล็อกชั่วคราว)",
  onSave,
  onCancel,
}: BannerProps) {
  return (
    <div className="v4-reorder-banner" role="region" aria-label={title}>
      <div style={{ minWidth: 0, flex: "1 1 220px" }}>
        <strong style={{ display: "block", fontSize: "0.95rem" }}>
          ↕ {title}
        </strong>
        <small style={{ color: "#4e4178" }}>{subtitle}</small>
      </div>
      <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
        <button
          type="button"
          className="v4-btn v4-btn-secondary"
          onClick={onCancel}
        >
          <X size={16} /> ยกเลิก
        </button>
        <button
          type="button"
          className="v4-btn v4-btn-primary"
          onClick={onSave}
        >
          <Check size={16} /> บันทึกลำดับ
        </button>
      </div>
    </div>
  );
}

interface ControlsProps {
  index: number;
  total: number;
  label: string;
  axis: "horizontal" | "vertical";
  onMovePrev: () => void;
  onMoveNext: () => void;
  dragHandleProps: ReorderDraftHandleProps;
}

export function V4ReorderCardControls({
  index,
  total,
  label,
  axis,
  onMovePrev,
  onMoveNext,
  dragHandleProps,
}: ControlsProps) {
  const prevLabel =
    axis === "horizontal"
      ? `เลื่อน ${label} ไปก่อนหน้า`
      : `เลื่อน ${label} ขึ้น`;
  const nextLabel =
    axis === "horizontal"
      ? `เลื่อน ${label} ไปถัดไป`
      : `เลื่อน ${label} ลง`;

  return (
    <div className="v4-reorder-controls">
      <div style={{ display: "flex", alignItems: "center", gap: "0.3rem" }}>
        <button
          type="button"
          className="v4-drag-handle"
          {...dragHandleProps}
        >
          <GripVertical size={18} />
        </button>
        <span className="v4-order-badge">#{index + 1}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}>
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
