import { Pencil, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import {
  channelLabels,
  formatThaiDateTime,
  money,
  orderPaymentLabel,
} from "../lib";
import type { OrderChannel, ShopOrder } from "../types";

interface HistoryOrderCardProps {
  order: ShopOrder;
  onOpenDetail?: (order: ShopOrder) => void;
  onRestoreToQueue?: (order: ShopOrder) => void;
  onEditOrder?: (order: ShopOrder) => void;
}

const HISTORY_CHANNEL_STYLE: Record<
  OrderChannel,
  { bg: string; color: string }
> = {
  หน้าร้าน: { bg: "#ebe6f6", color: "#57468f" },
  Openchat: { bg: "#e2f1fa", color: "#1d5d84" },
  Lineman: { bg: "#e0f3e6", color: "#1a6e39" },
  Grab: { bg: "#e0f5ec", color: "#156e4d" },
};

export default function HistoryOrderCard({
  order,
  onOpenDetail,
  onRestoreToQueue,
  onEditOrder,
}: HistoryOrderCardProps) {
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const cStyle = HISTORY_CHANNEL_STYLE[order.channel] ?? {
    bg: "#ebe6f6",
    color: "#57468f",
  };
  const promoDiscount = order.promoDiscountTotal ?? 0;
  const canRestore = order.status !== "pending";
  const statusBadgeClass =
    order.status === "completed"
      ? "v4-badge-green"
      : order.status === "cancelled"
        ? "v4-badge-red"
        : "v4-badge-amber";
  const statusLabel =
    order.status === "completed"
      ? "เสร็จสิ้น"
      : order.status === "cancelled"
        ? "ยกเลิก"
        : "กำลังทำ";

  if (!onOpenDetail && !onRestoreToQueue && !onEditOrder) {
    return (
      <Link className="v4-history-card" to={`/orders/${order.id}`}>
        <strong className="v4-history-queue">{order.queueNumber}</strong>
        <div className="v4-history-main">
          <div className="v4-history-title-row">
            <strong>{order.customerName}</strong>
            <span
              className="v4-badge"
              style={{ background: cStyle.bg, color: cStyle.color }}
            >
              {channelLabels[order.channel] ?? order.channel}
            </span>
            {promoDiscount > 0 && (
              <span className="v4-badge v4-badge-promo">
                ลดโปร -{money(promoDiscount)}
              </span>
            )}
          </div>
          <small className="v4-history-meta">
            {formatThaiDateTime(order.createdAt)} · {orderPaymentLabel(order)} ·{" "}
            {quantity} แก้ว
          </small>
        </div>
        <div className="v4-history-right">
          <span className={`v4-badge ${statusBadgeClass}`}>{statusLabel}</span>
          <strong className="v4-history-total">{money(order.total)}</strong>
        </div>
      </Link>
    );
  }

  return (
    <div
      className="v4-history-card"
      role="button"
      tabIndex={0}
      aria-label={`เปิดรายละเอียดออเดอร์ ${order.queueNumber}`}
      onClick={() => onOpenDetail?.(order)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenDetail?.(order);
        }
      }}
    >
      <strong className="v4-history-queue">{order.queueNumber}</strong>
      <div className="v4-history-main">
        <div className="v4-history-title-row">
          <strong>{order.customerName}</strong>
          <span
            className="v4-badge"
            style={{ background: cStyle.bg, color: cStyle.color }}
          >
            {channelLabels[order.channel] ?? order.channel}
          </span>
          {promoDiscount > 0 && (
            <span className="v4-badge v4-badge-promo">
              ลดโปร -{money(promoDiscount)}
            </span>
          )}
        </div>
        <small className="v4-history-meta">
          {formatThaiDateTime(order.createdAt)} · {orderPaymentLabel(order)} ·{" "}
          {quantity} แก้ว
        </small>
      </div>
      <div className="v4-history-right">
        <span className={`v4-badge ${statusBadgeClass}`}>{statusLabel}</span>
        <strong className="v4-history-total">{money(order.total)}</strong>
        {onRestoreToQueue && canRestore && (
          <button
            type="button"
            className="v4-btn v4-btn-secondary v4-history-restore-btn"
            aria-label={`นำ ${order.queueNumber} กลับเข้าคิว`}
            onClick={(e) => {
              e.stopPropagation();
              onRestoreToQueue(order);
            }}
          >
            <RotateCcw size={14} /> กลับคิว
          </button>
        )}
        {onEditOrder && (
          <button
            type="button"
            className="v4-btn v4-btn-secondary v4-btn-icon"
            title="แก้ไขออเดอร์"
            aria-label={`แก้ไข ${order.queueNumber}`}
            onClick={(e) => {
              e.stopPropagation();
              onEditOrder(order);
            }}
          >
            <Pencil size={15} />
          </button>
        )}
      </div>
    </div>
  );
}
