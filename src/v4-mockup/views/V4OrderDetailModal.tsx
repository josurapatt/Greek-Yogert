import {
  Ban,
  Banknote,
  CheckCircle2,
  Pencil,
  RotateCcw,
  X,
} from "lucide-react";
import { formatThaiDateTime, money, orderPaymentLabel } from "../../lib";
import type { Product, ShopOrder } from "../../types";
import { V4_CHANNEL_META, type CashSettlementRecord } from "../mockContext";

interface Props {
  order: ShopOrder;
  products: Product[];
  cashSettlement?: CashSettlementRecord;
  onClose: () => void;
  onComplete?: (order: ShopOrder) => void;
  onCancel?: (order: ShopOrder) => void;
  onRestoreToQueue?: (order: ShopOrder) => void;
  onEdit: (order: ShopOrder) => void;
}

export default function V4OrderDetailModal({
  order,
  products,
  cashSettlement,
  onClose,
  onComplete,
  onCancel,
  onRestoreToQueue,
  onEdit,
}: Props) {
  const cMeta = V4_CHANNEL_META[order.channel];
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
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal" style={{ width: "min(720px, 100%)" }}>
        <div className="v4-modal-head">
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
            <div>
              <p className="v4-eyebrow">เลขคิว</p>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                <h2 style={{ fontSize: "2rem", fontWeight: 950, color: "#57468f", lineHeight: 1 }}>
                  {order.queueNumber}
                </h2>
                <span className={`v4-badge ${statusClass}`}>{statusLabel}</span>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
            <div style={{ textAlign: "right" }}>
              <small style={{ display: "block", color: "#68627a", fontWeight: 700 }}>
                ยอดสุทธิ
              </small>
              <strong style={{ fontSize: "1.65rem", fontWeight: 950, color: "#27233a" }}>
                {money(order.total)}
              </strong>
            </div>
            <button
              type="button"
              className="v4-btn v4-btn-ghost v4-btn-icon"
              aria-label="ปิดรายละเอียด"
              onClick={onClose}
            >
              <X />
            </button>
          </div>
        </div>

        <div className="v4-modal-body" style={{ padding: "0.7rem 1rem", gap: "0.6rem" }}>
          {/* Meta Grid */}
          <section
            className="v4-card"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "0.45rem 0.9rem",
              padding: "0.65rem 0.85rem",
              background: "#faf9fd",
            }}
          >
            <div>
              <small style={{ display: "block", color: "#68627a" }}>เลขออเดอร์</small>
              <strong>{order.id}</strong>
            </div>
            <div>
              <small style={{ display: "block", color: "#68627a" }}>ลูกค้า</small>
              <strong>{order.customerName}</strong>
            </div>
            <div>
              <small style={{ display: "block", color: "#68627a" }}>ช่องทาง</small>
              <span
                className="v4-badge"
                style={{ background: cMeta.bg, color: cMeta.color, marginTop: 2 }}
              >
                {cMeta.label}
              </span>
            </div>
            <div>
              <small style={{ display: "block", color: "#68627a" }}>ชำระเงิน</small>
              <strong>{orderPaymentLabel(order)}</strong>
            </div>
            <div>
              <small style={{ display: "block", color: "#68627a" }}>เวลาสั่ง</small>
              <strong>{formatThaiDateTime(order.createdAt)}</strong>
            </div>
            <div>
              <small style={{ display: "block", color: "#68627a" }}>เวลาเสร็จ</small>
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
            <div
              className="v4-notice success"
              style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
            >
              <Banknote size={18} />
              <span>
                บันทึกการรับเงินสด: ยอดต้องรับ{" "}
                <strong>{money(cashSettlement.cashDue)}</strong> · รับจริง{" "}
                <strong>{money(cashSettlement.cashReceived)}</strong> · เงินทอน{" "}
                <strong>{money(cashSettlement.cashChange)}</strong>
              </span>
            </div>
          )}

          {/* Full Itemized Breakdown */}
          <section>
            <h3 style={{ fontSize: "0.95rem", fontWeight: 900, marginBottom: "0.4rem" }}>
              รายการสินค้า ({order.items.reduce((s, i) => s + i.quantity, 0)} แก้ว/ชิ้น)
            </h3>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
              {order.items.map((item) => {
                const product = products.find((p) => p.id === item.productId);
                const descLines = product?.description ?? [];
                const itemOrig =
                  (item.originalUnitPrice ?? item.unitPrice) * item.quantity;
                const itemDiscount = (item.discountAmount ?? 0) * item.quantity;
                const itemFinal = item.unitPrice * item.quantity;
                const isSep = item.toppingPackaging === "separated";
                return (
                  <article
                    key={item.id}
                    className="v4-card"
                    style={{
                      padding: "0.55rem 0.72rem",
                      display: "grid",
                      gridTemplateColumns: "40px minmax(0, 1fr) auto",
                      gap: "0.6rem",
                      alignItems: "start",
                    }}
                  >
                    <span
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 11,
                        background: "#ebe6f6",
                        color: "#57468f",
                        fontWeight: 900,
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      x{item.quantity}
                    </span>
                    <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "0.22rem" }}>
                      <strong style={{ fontSize: "0.98rem" }}>{item.productName}</strong>
                      {descLines.length > 0 && (
                        <div className="v4-detail-desc">
                          {descLines.map((line, i) => (
                            <span key={`${item.id}-d-${i}`} className="v4-desc-chip">
                              • {line}
                            </span>
                          ))}
                        </div>
                      )}
                      {item.selectedOptions.length > 0 && (
                        <p style={{ fontSize: "0.84rem", color: "#4f4961" }}>
                          <strong>ตัวเลือก/ท็อปปิ้ง:</strong>{" "}
                          {item.selectedOptions.join(" · ")}
                        </p>
                      )}
                      <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap", alignItems: "center" }}>
                        <span className={`v4-pack-badge ${isSep ? "sep" : "inc"}`}>
                          {isSep
                            ? `📦 แยกท็อปปิ้ง${(item.packagingSurchargePerUnit ?? 0) > 0 ? ` +฿${item.packagingSurchargePerUnit}` : ""}`
                            : "🥣 ใส่ท็อปปิ้งเลย"}
                        </span>
                        {item.appliedPromotion?.source === "store_default" && (
                          <span className="v4-badge v4-badge-promo">โปรทั้งร้าน</span>
                        )}
                        {item.appliedPromotion?.source === "item_override" && (
                          <span className="v4-badge v4-badge-override">โปรเฉพาะเมนู</span>
                        )}
                      </div>
                      <small style={{ color: "#68627a" }}>
                        ราคาเต็ม {money(itemOrig)}
                        {itemDiscount > 0 ? ` · ส่วนลดรายการ -${money(itemDiscount)}` : ""}
                        {` · ราคาหลังลด ${money(itemFinal)}`}
                      </small>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      {itemDiscount > 0 && (
                        <div className="v4-price-orig">{money(itemOrig)}</div>
                      )}
                      <strong style={{ fontSize: "1.05rem", color: "#27233a" }}>
                        {money(itemFinal)}
                      </strong>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Order Totals Footer */}
          <section
            className="v4-card"
            style={{
              background: "#faf9fd",
              padding: "0.65rem 0.85rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.28rem",
            }}
          >
            <div className="v4-total-row">
              <span>ยอดสินค้ารวม</span>
              <span>{money(originalSubtotal)}</span>
            </div>
            <div
              className="v4-total-row"
              style={{ color: totalDiscount > 0 ? "#b02655" : "#68627a", fontWeight: totalDiscount > 0 ? 800 : 600 }}
            >
              <span>ยอดส่วนลดรวม</span>
              <span>{totalDiscount > 0 ? `-${money(totalDiscount)}` : money(0)}</span>
            </div>
            {promoDiscountTotal > 0 && order.discount > 0 && (
              <small style={{ color: "#68627a", textAlign: "right" }}>
                (โปรโมชั่น -{money(promoDiscountTotal)} · ส่วนลดท้ายบิล -{money(order.discount)})
              </small>
            )}
            <div className="v4-total-row grand">
              <span>ยอดสุทธิรวม</span>
              <span>{money(order.total)}</span>
            </div>
          </section>
        </div>

        {/* Action Controls */}
        <div className="v4-modal-foot">
          {order.status === "pending" ? (
            <>
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => {
                  onClose();
                  onEdit(order);
                }}
              >
                <Pencil size={16} /> แก้ไขออเดอร์
              </button>
              {onCancel && (
                <button
                  type="button"
                  className="v4-btn v4-btn-danger"
                  onClick={() => {
                    onClose();
                    onCancel(order);
                  }}
                >
                  <Ban size={16} /> ยกเลิกออเดอร์
                </button>
              )}
              {onComplete && (
                <button
                  type="button"
                  className="v4-btn v4-btn-success"
                  style={{ flex: "1 1 200px" }}
                  onClick={() => {
                    onClose();
                    onComplete(order);
                  }}
                >
                  <CheckCircle2 size={18} /> รายการพร้อมส่ง
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => {
                  onClose();
                  onEdit(order);
                }}
              >
                <Pencil size={16} /> แก้ไขออเดอร์
              </button>
              {onRestoreToQueue && (
                <button
                  type="button"
                  className="v4-btn v4-btn-primary"
                  style={{ flex: "1 1 200px" }}
                  onClick={() => {
                    onClose();
                    onRestoreToQueue(order);
                  }}
                >
                  <RotateCcw size={17} /> นำกลับเข้าคิว
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
