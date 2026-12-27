import { Pencil, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import {
  channelLabels,
  formatThaiDateTime,
  money,
  orderPaymentLabel,
} from "../lib";
import type { OrderChannel, ShopOrder } from "../types";

const HISTORY_CHANNEL_STYLE: Record<
  OrderChannel,
  { bg: string; color: string }
> = {
  หน้าร้าน: { bg: "#ebe6f6", color: "#57468f" },
  Openchat: { bg: "#e2f1fa", color: "#1d5d84" },
  Lineman: { bg: "#e0f3e6", color: "#1a6e39" },
  Grab: { bg: "#e0f5ec", color: "#156e4d" },
};

interface HistoryOrderCardProps {
  order: ShopOrder;
  onOpenDetail?: (order: ShopOrder) => void;
  onRestoreToQueue?: (order: ShopOrder) => void;
  onEditOrder?: (order: ShopOrder) => void;
}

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
  const hasActions = Boolean(onOpenDetail || onRestoreToQueue || onEditOrder);

  if (!hasActions) {
    return (
      <Link className="history-row" to={`/orders/${order.id}`}>
        <strong className="queue-small">{order.queueNumber}</strong>
        <div>
          <h3>{order.customerName}</h3>
          <p>
            {formatThaiDateTime(order.createdAt)} •{" "}
            {channelLabels[order.channel] ?? order.channel} • {quantity} ถ้วย •{" "}
            {orderPaymentLabel(order)}
          </p>
        </div>
        <span className={`status ${order.status}`}>
          {order.status === "completed" ? "เสร็จสิ้น" : "ยกเลิก"}
        </span>
        <b>{money(order.total)}</b>
      </Link>
    );
  }

  return (
    <article className="history-row v4-history-card">
      <Link
        to={`/orders/${order.id}`}
        className="v4-history-main-link"
        onClick={(e) => {
          if (onOpenDetail) {
            e.preventDefault();
            onOpenDetail(order);
          }
        }}
      >
        <strong className="queue-small">{order.queueNumber}</strong>
        <div className="v4-history-info">
          <div className="v4-history-badges">
            <h3>{order.customerName}</h3>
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
          <p>
            {formatThaiDateTime(order.createdAt)} • {quantity} ถ้วย •{" "}
            {orderPaymentLabel(order)}
          </p>
        </div>
        <div className="v4-history-right">
          <span className={`status ${order.status}`}>
            {order.status === "completed" ? "เสร็จสิ้น" : "ยกเลิก"}
          </span>
          <b>{money(order.total)}</b>
        </div>
      </Link>

      {(onRestoreToQueue || onEditOrder) && (
        <div className="v4-history-actions">
          {onRestoreToQueue && (
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              aria-label={`นำ ${order.queueNumber} กลับเข้าคิว`}
              onClick={() => onRestoreToQueue(order)}
            >
              <RotateCcw size={15} /> กลับคิว
            </button>
          )}
          {onEditOrder && (
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              aria-label={`แก้ไข ${order.queueNumber}`}
              onClick={() => onEditOrder(order)}
            >
              <Pencil size={15} /> แก้ไขออเดอร์
            </button>
          )}
        </div>
      )}
    </article>
  );
}
