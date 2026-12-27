import { Pencil, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import {
  channelLabels,
  formatThaiDateTime,
  money,
  orderPaymentLabel,
} from "../lib";
import type { ShopOrder } from "../types";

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
          {order.status === "completed" ? "พร้อมส่ง" : "ยกเลิก"}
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
          <h3>{order.customerName}</h3>
          <p>
            {formatThaiDateTime(order.createdAt)} •{" "}
            {channelLabels[order.channel] ?? order.channel} • {quantity} ถ้วย •{" "}
            {orderPaymentLabel(order)}
          </p>
        </div>
        <div className="v4-history-right">
          <span className={`status ${order.status}`}>
            {order.status === "completed" ? "พร้อมส่ง" : "ยกเลิก"}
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
              <RotateCcw size={15} /> นำกลับเข้าคิว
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
