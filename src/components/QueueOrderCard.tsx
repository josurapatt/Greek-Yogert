import {
  Check,
  CheckCircle2,
  Clock,
  FileText,
  XCircle,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  channelLabels,
  formatThaiDateTime,
  money,
  orderPaymentLabel,
  toppingPackagingLabel,
} from "../lib";
import type { OrderChannel, Product, ShopOrder } from "../types";
import OrderItemSummary from "./OrderItemSummary";

interface QueueOrderCardProps {
  order: ShopOrder;
  products?: Product[];
  nowMs?: number;
  checkedCupKeys?: Set<string>;
  onToggleCup?: (cupKey: string) => void;
  onCheckAll?: (order: ShopOrder) => void;
  onComplete?: (order: ShopOrder) => void;
  onCancel?: (order: ShopOrder) => void;
  onOpenDetail?: (order: ShopOrder) => void;
  busy?: boolean;
}

const CHANNEL_BADGE_COLORS: Record<
  OrderChannel,
  { bg: string; color: string }
> = {
  หน้าร้าน: { bg: "#ebe6f6", color: "#57468f" },
  Openchat: { bg: "#e2f1fa", color: "#1d5d84" },
  Lineman: { bg: "#e0f3e6", color: "#1a6e39" },
  Grab: { bg: "#e0f5ec", color: "#156e4d" },
};

function computeWaitMinutes(createdAt: string, nowMs: number): number {
  const diff = nowMs - Date.parse(createdAt);
  if (!Number.isFinite(diff)) return 0;
  return Math.max(0, Math.floor(diff / 60_000));
}

function waitSeverity(mins: number): "ok" | "warn" | "urgent" {
  if (mins >= 12) return "urgent";
  if (mins >= 6) return "warn";
  return "ok";
}

export default function QueueOrderCard({
  order,
  products,
  nowMs,
  checkedCupKeys,
  onToggleCup,
  onCheckAll,
  onComplete,
  onCancel,
  onOpenDetail,
  busy = false,
}: QueueOrderCardProps) {
  const quantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const orderTime = formatThaiDateTime(order.createdAt)
    .split(" ")
    .slice(-1)
    .join(" ");
  const hasKdsMode = Boolean(onToggleCup || onComplete || onCancel || onOpenDetail);
  const waitMins =
    nowMs !== undefined ? computeWaitMinutes(order.createdAt, nowMs) : null;
  const severity = waitMins !== null ? waitSeverity(waitMins) : "ok";
  const cStyle = CHANNEL_BADGE_COLORS[order.channel] ?? {
    bg: "#ebe6f6",
    color: "#57468f",
  };

  const cupKeys = order.items.flatMap((item) =>
    Array.from({ length: item.quantity }, (_, idx) => `${order.id}:${item.id}:${idx}`),
  );
  const checkedCount = checkedCupKeys
    ? cupKeys.filter((k) => checkedCupKeys.has(k)).length
    : 0;
  const progressPct = cupKeys.length
    ? Math.round((checkedCount / cupKeys.length) * 100)
    : 0;

  if (!hasKdsMode) {
    return (
      <Link className="queue-card detailed" to={`/orders/${order.id}`}>
        <div className="queue-top">
          <strong>{order.queueNumber}</strong>
          <span>รอจัดเตรียม</span>
        </div>
        <h2>{order.customerName}</h2>
        <div className="queue-order-items">
          {order.items.map((item) => (
            <OrderItemSummary item={item} key={item.id} />
          ))}
        </div>
        <footer className="queue-detail-footer">
          <span>
            <Clock size={14} /> {orderTime}
          </span>
          <span>{channelLabels[order.channel] ?? order.channel}</span>
          <span>{orderPaymentLabel(order)}</span>
          <span>{quantity} ถ้วย</span>
          <strong>{money(order.total)}</strong>
        </footer>
      </Link>
    );
  }

  return (
    <article
      className={`queue-card detailed v4-kds-card wait-${severity}`}
      data-queue={order.queueNumber}
    >
      <Link
        to={`/orders/${order.id}`}
        className="v4-kds-header-link"
        onClick={(e) => {
          if (onOpenDetail) {
            e.preventDefault();
            onOpenDetail(order);
          }
        }}
      >
        <div className="v4-kds-head-row">
          <div className="v4-kds-queue-group">
            <strong className="v4-kds-queue-num">{order.queueNumber}</strong>
            <span
              className="v4-badge"
              style={{ background: cStyle.bg, color: cStyle.color }}
            >
              {channelLabels[order.channel] ?? order.channel}
            </span>
          </div>
          {waitMins !== null ? (
            <span className={`v4-wait-badge wait-${severity}`}>
              <Clock size={13} aria-hidden="true" /> รอ {waitMins} นาที
            </span>
          ) : (
            <span className="v4-wait-badge wait-ok">รอจัดเตรียม</span>
          )}
        </div>
        <div className="v4-kds-customer-row">
          <h2>{order.customerName}</h2>
          <span className="v4-kds-pay-meta">
            {orderPaymentLabel(order)} · {orderTime}
          </span>
        </div>
      </Link>

      {onToggleCup && cupKeys.length > 0 && (
        <div className="v4-kds-progress-row">
          <div className="v4-kds-progress-bar" aria-hidden="true">
            <i style={{ width: `${progressPct}%` }} />
          </div>
          <span className="v4-kds-progress-text">
            {checkedCount}/{cupKeys.length} ถ้วย
          </span>
          {onCheckAll && (
            <button
              type="button"
              className="v4-kds-checkall-btn"
              onClick={() => onCheckAll(order)}
            >
              <Check size={14} /> ติ๊กครบ
            </button>
          )}
        </div>
      )}

      <div className="v4-kds-items">
        {order.items.flatMap((item) => {
          const isSep = item.toppingPackaging === "separated";
          const product = products?.find((p) => p.id === item.productId);
          const descLines = product?.description?.filter(Boolean) ?? [];
          return Array.from({ length: item.quantity }, (_, cupIdx) => {
            const cupKey = `${order.id}:${item.id}:${cupIdx}`;
            const isChecked = checkedCupKeys?.has(cupKey) ?? false;
            return (
              <div
                key={cupKey}
                className={`v4-kds-item-row ${isChecked ? "is-checked" : ""}`}
              >
                {onToggleCup && (
                  <button
                    type="button"
                    className={`v4-kds-check-btn ${isChecked ? "is-checked" : ""}`}
                    aria-label={
                      item.quantity > 1
                        ? isChecked
                          ? `ยกเลิกติ๊ก ${item.productName} ถ้วยที่ ${cupIdx + 1}`
                          : `ติ๊กเสร็จ ${item.productName} ถ้วยที่ ${cupIdx + 1}`
                        : isChecked
                          ? `ยกเลิกติ๊ก ${item.productName}`
                          : `ติ๊กเสร็จ ${item.productName}`
                    }
                    aria-pressed={isChecked}
                    onClick={() => onToggleCup(cupKey)}
                  >
                    <Check size={18} strokeWidth={2.7} />
                  </button>
                )}

                <div className="v4-kds-item-body">
                  <div className="v4-kds-item-head">
                    <div>
                      <OrderItemSummary item={{ ...item, quantity: 1 }} />
                      {item.quantity > 1 && (
                        <span className="v4-cup-label">
                          ถ้วยที่ {cupIdx + 1}/{item.quantity}
                        </span>
                      )}
                    </div>
                    <span
                      className={`v4-pkg-badge ${isSep ? "is-sep" : "is-inc"}`}
                    >
                      {isSep ? "📦 แยกท็อปปิ้ง" : "🥣 ราดเลย"}
                      {isSep &&
                      toppingPackagingLabel(item) !== "แยกท็อปปิ้ง" &&
                      item.toppingPackagingLabel
                        ? ` (${item.toppingPackagingLabel})`
                        : ""}
                    </span>
                  </div>
                  {descLines.length > 0 && (
                    <div className="v4-desc-chips" aria-label="รายการรวมในเมนู">
                      {descLines.map((line) => (
                        <span className="v4-desc-chip" key={line}>
                          • {line}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          });
        })}
      </div>

      <footer className="v4-kds-footer">
        <div className="v4-kds-total">
          <small>{quantity} ถ้วย</small>
          <strong>{money(order.total)}</strong>
        </div>
        <div className="v4-kds-actions">
          {onOpenDetail && (
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              onClick={() => onOpenDetail(order)}
            >
              <FileText size={16} /> ดูรายละเอียด
            </button>
          )}
          {onCancel && (
            <button
              type="button"
              className="v4-btn v4-btn-danger"
              aria-label={`ยกเลิก ${order.queueNumber}`}
              disabled={busy}
              onClick={() => onCancel(order)}
            >
              <XCircle size={16} /> ยกเลิก
            </button>
          )}
          {onComplete && (
            <button
              type="button"
              className="v4-btn v4-btn-success"
              aria-label={`เสร็จสิ้น ${order.queueNumber}`}
              disabled={busy}
              onClick={() => onComplete(order)}
            >
              <CheckCircle2 size={17} /> เสร็จสิ้น
            </button>
          )}
        </div>
      </footer>
    </article>
  );
}
