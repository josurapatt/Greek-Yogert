import { Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { formatThaiDateTime, money, orderChannels, orderPaymentLabel } from "../../lib";
import type { OrderChannel, ShopOrder } from "../../types";
import { V4_CHANNEL_META, useV4Mockup } from "../mockContext";

export default function V4HistoryView() {
  const { orders, cashSettlements } = useV4Mockup();
  const [query, setQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState<OrderChannel | "all">("all");
  const [statusFilter, setStatusFilter] = useState<ShopOrder["status"] | "all">("all");
  const [selected, setSelected] = useState<ShopOrder | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (channelFilter !== "all" && o.channel !== channelFilter) return false;
        if (statusFilter !== "all" && o.status !== statusFilter) return false;
        if (
          q &&
          !o.queueNumber.toLowerCase().includes(q) &&
          !o.customerName.toLowerCase().includes(q) &&
          !o.id.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [channelFilter, orders, query, statusFilter]);

  return (
    <div className="v4-page">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">Immutable Order Snapshots</p>
          <h1>ประวัติออเดอร์</h1>
          <p>ราคา โปรโมชั่น และค่าแยกท็อปปิ้งถูกบันทึกเป็น Snapshot ถาวร ณ เวลาที่สั่ง</p>
        </div>
      </div>

      <div className="v4-card" style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <Search
            size={17}
            style={{
              position: "absolute",
              left: "0.75rem",
              top: "50%",
              transform: "translateY(-50%)",
              color: "#68627a",
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            placeholder="ค้นหาคิว ชื่อลูกค้า หรือเลขออเดอร์…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{ paddingLeft: "2.35rem" }}
            aria-label="ค้นหาประวัติออเดอร์"
          />
        </div>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value as OrderChannel | "all")}
          style={{ width: "auto", minWidth: 150 }}
          aria-label="กรองตามช่องทาง"
        >
          <option value="all">ทุกช่องทาง</option>
          {orderChannels.map((ch) => (
            <option key={ch} value={ch}>
              {V4_CHANNEL_META[ch].label}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as ShopOrder["status"] | "all")
          }
          style={{ width: "auto", minWidth: 140 }}
          aria-label="กรองตามสถานะ"
        >
          <option value="all">ทุกสถานะ</option>
          <option value="pending">กำลังทำ</option>
          <option value="completed">เสร็จสิ้น</option>
          <option value="cancelled">ยกเลิก</option>
        </select>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        {filtered.map((order) => {
          const cMeta = V4_CHANNEL_META[order.channel];
          return (
            <button
              key={order.id}
              type="button"
              className="v4-history-row"
              onClick={() => setSelected(order)}
            >
              <strong style={{ fontSize: "1.15rem", color: "#57468f" }}>
                {order.queueNumber}
              </strong>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", flexWrap: "wrap" }}>
                  <strong>{order.customerName}</strong>
                  <span
                    className="v4-badge"
                    style={{ background: cMeta.bg, color: cMeta.color }}
                  >
                    {cMeta.label}
                  </span>
                  {(order.promoDiscountTotal ?? 0) > 0 && (
                    <span className="v4-badge v4-badge-promo">
                      ลดโปร -{money(order.promoDiscountTotal ?? 0)}
                    </span>
                  )}
                </div>
                <small style={{ color: "#68627a" }}>
                  {formatThaiDateTime(order.createdAt)} · {orderPaymentLabel(order)} ·{" "}
                  {order.items.reduce((s, i) => s + i.quantity, 0)} แก้ว
                </small>
              </div>
              <span
                className={`v4-badge ${
                  order.status === "completed"
                    ? "v4-badge-green"
                    : order.status === "cancelled"
                      ? "v4-badge-red"
                      : "v4-badge-amber"
                }`}
              >
                {order.status === "completed"
                  ? "เสร็จสิ้น"
                  : order.status === "cancelled"
                    ? "ยกเลิก"
                    : "กำลังทำ"}
              </span>
              <strong className="v4-history-total" style={{ fontSize: "1.02rem" }}>
                {money(order.total)}
              </strong>
            </button>
          );
        })}
        {!filtered.length && (
          <div className="v4-card" style={{ textAlign: "center", padding: "2rem" }}>
            <p style={{ color: "#68627a" }}>ไม่พบออเดอร์ที่ตรงกับตัวกรอง</p>
          </div>
        )}
      </div>

      {selected && (
        <div
          className="v4-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`รายละเอียดออเดอร์ ${selected.queueNumber}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelected(null);
          }}
        >
          <div className="v4-modal">
            <div className="v4-modal-head">
              <div>
                <h2 style={{ fontSize: "1.2rem", fontWeight: 950 }}>
                  {selected.queueNumber} · {selected.customerName}
                </h2>
                <small style={{ color: "#68627a" }}>
                  {selected.id} · {formatThaiDateTime(selected.createdAt)}
                </small>
              </div>
              <button
                type="button"
                className="v4-btn v4-btn-ghost v4-btn-icon"
                aria-label="ปิดรายละเอียด"
                onClick={() => setSelected(null)}
              >
                <X />
              </button>
            </div>
            <div className="v4-modal-body">
              <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
                <span className="v4-badge v4-badge-purple">{V4_CHANNEL_META[selected.channel].label}</span>
                <span className="v4-badge v4-badge-blue">ชำระ: {orderPaymentLabel(selected)}</span>
                {selected.pricingSource === "customerQr" && (
                  <span className="v4-badge v4-badge-amber">ราคา Customer QR</span>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {selected.items.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      border: "1px solid #e5e0ee",
                      borderRadius: 14,
                      padding: "0.7rem",
                      background: "#faf9fd",
                      display: "flex",
                      justifyContent: "space-between",
                      gap: "0.5rem",
                    }}
                  >
                    <div>
                      <strong>
                        {item.productName} × {item.quantity}
                      </strong>
                      {item.selectedOptions.length > 0 && (
                        <p style={{ fontSize: "0.82rem", color: "#68627a" }}>
                          {item.selectedOptions.join(", ")}
                        </p>
                      )}
                      <div style={{ display: "flex", gap: "0.3rem", flexWrap: "wrap", marginTop: "0.25rem" }}>
                        <span
                          className={`v4-pack-badge ${
                            item.toppingPackaging === "separated" ? "sep" : "inc"
                          }`}
                        >
                          {item.toppingPackagingLabel ?? "ใส่ท็อปปิ้งเลย"}
                        </span>
                        {item.appliedPromotion?.source === "store_default" && (
                          <span className="v4-badge v4-badge-promo">
                            โปรทั้งร้าน (-{money(item.discountAmount ?? 0)}/แก้ว)
                          </span>
                        )}
                        {item.appliedPromotion?.source === "item_override" && (
                          <span className="v4-badge v4-badge-override">
                            โปรเฉพาะเมนู (-{money(item.discountAmount ?? 0)}/แก้ว)
                          </span>
                        )}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      {(item.discountAmount ?? 0) > 0 && (
                        <div className="v4-price-orig">
                          {money((item.originalUnitPrice ?? item.unitPrice) * item.quantity)}
                        </div>
                      )}
                      <strong>{money(item.unitPrice * item.quantity)}</strong>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ borderTop: "1px solid #e5e0ee", paddingTop: "0.6rem" }}>
                <div className="v4-total-row">
                  <span>ยอดก่อนส่วนลด</span>
                  <span>{money(selected.originalSubtotal ?? selected.subtotal)}</span>
                </div>
                {(selected.promoDiscountTotal ?? 0) > 0 && (
                  <div className="v4-total-row" style={{ color: "#b02655" }}>
                    <span>ส่วนลดโปรโมชั่น</span>
                    <span>-{money(selected.promoDiscountTotal ?? 0)}</span>
                  </div>
                )}
                {selected.discount > 0 && (
                  <div className="v4-total-row">
                    <span>ส่วนลดท้ายบิล</span>
                    <span>-{money(selected.discount)}</span>
                  </div>
                )}
                <div className="v4-total-row grand">
                  <span>ยอดสุทธิ</span>
                  <span>{money(selected.total)}</span>
                </div>
                {cashSettlements[selected.id] && (
                  <div className="v4-notice success" style={{ marginTop: "0.5rem" }}>
                    ชำระเงินสด: รับจริง{" "}
                    <strong>{money(cashSettlements[selected.id].cashReceived)}</strong> · เงินทอน{" "}
                    <strong>{money(cashSettlements[selected.id].cashChange)}</strong>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
