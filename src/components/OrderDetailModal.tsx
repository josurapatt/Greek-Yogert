import {
  Ban,
  Banknote,
  CheckCircle2,
  Pencil,
  RotateCcw,
  X,
} from "lucide-react";
import {
  channelLabels,
  formatThaiDateTime,
  money,
  orderPaymentLabel,
  paymentMethodLabel,
  toppingPackagingLabel,
} from "../lib";
import { getCashSettlement } from "../utils/posPreferences";
import type { OrderChannel, Product, ShopOrder } from "../types";

interface OrderDetailModalProps {
  order: ShopOrder;
  products: Product[];
  busy?: boolean;
  onClose: () => void;
  onEdit: (order: ShopOrder) => void;
  onComplete?: (order: ShopOrder) => void;
  onCancel?: (order: ShopOrder) => void;
  onRestoreToQueue?: (order: ShopOrder) => void;
}

const channelBadgeStyle: Record<OrderChannel, { bg: string; color: string }> = {
  หน้าร้าน: { bg: "#ebe6f6", color: "#57468f" },
  Openchat: { bg: "#e2f1fa", color: "#1d5d84" },
  Lineman: { bg: "#e0f3e6", color: "#1a6e39" },
  Grab: { bg: "#e0f5ec", color: "#156e4d" },
};

export default function OrderDetailModal({
  order,
  products,
  busy = false,
  onClose,
  onEdit,
  onComplete,
  onCancel,
  onRestoreToQueue,
}: OrderDetailModalProps) {
  const cashSettlement = getCashSettlement(order.id);
  const cStyle = channelBadgeStyle[order.channel] ?? {
    bg: "#ebe6f6",
    color: "#57468f",
  };
  const originalSubtotal =
    order.originalSubtotal ??
    order.items.reduce(
      (sum, item) =>
        sum + (item.originalUnitPrice ?? item.unitPrice) * item.quantity,
      0,
    );
  const promoDiscountTotal =
    order.promoDiscountTotal ??
    order.items.reduce(
      (sum, item) => sum + (item.discountAmount ?? 0) * item.quantity,
      0,
    );
  const totalDiscount = promoDiscountTotal + (order.discount || 0);

  const statusLabel =
    order.status === "pending"
      ? "กำลังทำ"
      : order.status === "completed"
        ? "เสร็จสิ้น"
        : "ยกเลิก";
  const statusClass =
    order.status === "pending"
      ? "v4-badge-amber"
      : order.status === "completed"
        ? "v4-badge-green"
        : "v4-badge-red";

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`รายละเอียดออเดอร์ ${order.queueNumber}`}
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal v4-modal-lg">
        <div className="v4-modal-head">
          <div className="v4-detail-head-left">
            <p className="v4-eyebrow">เลขคิว</p>
            <div className="v4-detail-queue-line">
              <h2>{order.queueNumber}</h2>
              <span className={`v4-badge ${statusClass}`}>{statusLabel}</span>
            </div>
          </div>
          <div className="v4-detail-head-right">
            <div className="v4-detail-net-box">
              <small>ยอดสุทธิ</small>
              <strong>{money(order.total)}</strong>
            </div>
            <button
              type="button"
              className="v4-btn v4-btn-ghost v4-btn-icon"
              aria-label="ปิดรายละเอียด"
              disabled={busy}
              onClick={onClose}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="v4-modal-body">
          <section className="v4-detail-meta-grid">
            <div>
              <small>เลขออเดอร์</small>
              <strong>{order.id}</strong>
            </div>
            <div>
              <small>ลูกค้า</small>
              <strong>{order.customerName}</strong>
            </div>
            <div>
              <small>ช่องทาง</small>
              <span
                className="v4-badge"
                style={{ background: cStyle.bg, color: cStyle.color }}
              >
                {channelLabels[order.channel] ?? order.channel}
              </span>
            </div>
            <div>
              <small>วิธีชำระเงิน</small>
              <strong>{orderPaymentLabel(order)}</strong>
            </div>
            <div>
              <small>เวลาสั่ง</small>
              <strong>{formatThaiDateTime(order.createdAt)}</strong>
            </div>
            <div>
              <small>เวลาเสร็จ</small>
              <strong>
                {order.completedAt
                  ? formatThaiDateTime(order.completedAt)
                  : order.status === "pending"
                    ? "กำลังทำ"
                    : "-"}
              </strong>
            </div>
          </section>

          {cashSettlement && (
            <section className="v4-detail-cash-banner">
              <Banknote size={18} />
              <span>
                รับเงินสด <strong>{money(cashSettlement.cashReceived)}</strong>{" "}
                • เงินทอน <strong>{money(cashSettlement.cashChange)}</strong>
              </span>
            </section>
          )}

          <section className="v4-detail-items-card">
            <h3>รายการสินค้า ({order.items.length} รายการ)</h3>
            <div className="v4-detail-items-list">
              {order.items.map((item) => {
                const product = products.find((p) => p.id === item.productId);
                const descriptions = product?.description?.filter(Boolean) ?? [];
                const options = Array.isArray(item.selectedOptions)
                  ? item.selectedOptions.filter(Boolean)
                  : [];
                const isSep = item.toppingPackaging === "separated";
                const origUnit = item.originalUnitPrice ?? item.unitPrice;
                const lineDiscount = (item.discountAmount ?? 0) * item.quantity;
                const lineFinal = item.lineTotal ?? item.unitPrice * item.quantity;
                const lineOrig = origUnit * item.quantity;

                return (
                  <article className="v4-detail-item-row" key={item.id}>
                    <div className="v4-detail-item-qty">×{item.quantity}</div>
                    <div className="v4-detail-item-info">
                      <div className="v4-detail-item-title-row">
                        <strong>{item.productName || "สินค้าเดิม"}</strong>
                        <span
                          className={`v4-pkg-badge ${isSep ? "is-sep" : "is-inc"}`}
                        >
                          {isSep ? "📦" : "🥣"} {toppingPackagingLabel(item)}
                          {(item.packagingSurchargePerUnit ?? 0) > 0
                            ? ` +${money(item.packagingSurchargePerUnit ?? 0)}`
                            : ""}
                        </span>
                      </div>

                      {descriptions.length > 0 && (
                        <div className="v4-desc-chips">
                          {descriptions.map((line) => (
                            <span className="v4-desc-chip" key={line}>
                              • {line}
                            </span>
                          ))}
                        </div>
                      )}

                      {options.length > 0 && (
                        <p className="v4-detail-item-opts">
                          ตัวเลือก: {options.join(" • ")}
                        </p>
                      )}

                      {item.paymentMethod && (
                        <small className="v4-detail-item-sub">
                          ชำระ {paymentMethodLabel(item.paymentMethod)}
                        </small>
                      )}

                      <div className="v4-detail-item-price-meta">
                        <span>ราคาเต็ม {money(lineOrig)}</span>
                        {lineDiscount > 0 && (
                          <span className="v4-discount-text">
                            ส่วนลด -{money(lineDiscount)}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="v4-detail-item-total">
                      {lineDiscount > 0 && <s>{money(lineOrig)}</s>}
                      <strong>{money(lineFinal)}</strong>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="v4-detail-totals-card">
            <div className="v4-total-row">
              <span>ยอดสินค้ารวม</span>
              <strong>{money(originalSubtotal)}</strong>
            </div>
            <div className="v4-total-row is-discount">
              <span>ยอดส่วนลดรวม</span>
              <strong>
                {totalDiscount > 0 ? `-${money(totalDiscount)}` : money(0)}
              </strong>
            </div>
            {promoDiscountTotal > 0 && (order.discount || 0) > 0 && (
              <div className="v4-total-row is-sub">
                <span>
                  (โปรโมชั่น -{money(promoDiscountTotal)} + ท้ายบิล -
                  {money(order.discount || 0)})
                </span>
              </div>
            )}
            <div className="v4-total-row is-grand">
              <span>ยอดสุทธิรวม</span>
              <strong>{money(order.total)}</strong>
            </div>
          </section>
        </div>

        <div className="v4-modal-foot v4-detail-foot">
          {order.status === "pending" ? (
            <>
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                disabled={busy}
                onClick={() => onEdit(order)}
              >
                <Pencil size={16} /> แก้ไขออเดอร์
              </button>
              {onCancel && (
                <button
                  type="button"
                  className="v4-btn v4-btn-danger"
                  disabled={busy}
                  onClick={() => onCancel(order)}
                >
                  <Ban size={16} /> ยกเลิกออเดอร์
                </button>
              )}
              {onComplete && (
                <button
                  type="button"
                  className="v4-btn v4-btn-primary"
                  disabled={busy}
                  onClick={() => onComplete(order)}
                >
                  <CheckCircle2 size={18} /> รายการพร้อมส่ง / เสร็จสิ้น
                </button>
              )}
            </>
          ) : (
            <>
              {onRestoreToQueue && (
                <button
                  type="button"
                  className="v4-btn v4-btn-primary"
                  disabled={busy}
                  onClick={() => onRestoreToQueue(order)}
                >
                  <RotateCcw size={16} /> นำกลับเข้าคิว
                </button>
              )}
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                disabled={busy}
                onClick={() => onEdit(order)}
              >
                <Pencil size={16} /> แก้ไขออเดอร์
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
