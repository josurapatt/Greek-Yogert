import {
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { money, orderPaymentLabel } from "../../lib";
import type { ShopOrder } from "../../types";
import { V4_CHANNEL_META, useV4Mockup } from "../mockContext";
import { computeOrderCashDue } from "../reportCalc";
import V4OrderDetailModal from "./V4OrderDetailModal";

function waitMinutes(createdAt: string, nowMs: number): number {
  const diff = nowMs - new Date(createdAt).getTime();
  return Math.max(0, Math.floor(diff / 60_000));
}

function waitBadgeClass(mins: number): string {
  if (mins >= 12) return "v4-badge-red";
  if (mins >= 6) return "v4-badge-amber";
  return "v4-badge-green";
}

function waitUrgencyClass(mins: number): string {
  if (mins >= 12) return "urgency-red";
  if (mins >= 6) return "urgency-amber";
  return "urgency-green";
}

export default function V4QueueView() {
  const navigate = useNavigate();
  const {
    orders,
    products,
    cashSettlements,
    checkedCups,
    toggleCupCheck,
    checkAllOrderCups,
    setOrderStatus,
    completeOrderWithCash,
    startEditingOrder,
  } = useV4Mockup();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [cashModalOrder, setCashModalOrder] = useState<{
    order: ShopOrder;
    cashDue: number;
  } | null>(null);
  const [cashReceivedInput, setCashReceivedInput] = useState<string>("");

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const activeOrders = orders
    .filter((o) => o.status === "pending")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const handleCompleteClick = (order: ShopOrder) => {
    const cashDue = computeOrderCashDue(order);
    if (cashDue > 0) {
      setCashModalOrder({ order, cashDue });
      setCashReceivedInput(String(cashDue));
      return;
    }
    setOrderStatus(order.id, "completed");
  };

  const parsedReceived = Number(cashReceivedInput);
  const validReceived =
    cashReceivedInput.trim() !== "" &&
    Number.isFinite(parsedReceived) &&
    parsedReceived >= 0;
  const cashChange =
    cashModalOrder && validReceived
      ? parsedReceived - cashModalOrder.cashDue
      : null;

  const confirmCashComplete = () => {
    if (!cashModalOrder || !validReceived) return;
    if (parsedReceived < cashModalOrder.cashDue) return;
    completeOrderWithCash(
      cashModalOrder.order.id,
      cashModalOrder.cashDue,
      parsedReceived,
    );
    setCashModalOrder(null);
    setCashReceivedInput("");
  };

  return (
    <div className="v4-page">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">Kitchen Display System</p>
          <h1>คิวทำออเดอร์ ({activeOrders.length})</h1>
          <p>
            แตะแต่ละแก้วเพื่อเช็กเมื่อทำเสร็จ · บิลเงินสดจะเปิดหน้าคำนวณเงินทอนก่อนปิดคิว
          </p>
        </div>
      </div>

      {activeOrders.length === 0 ? (
        <div
          className="v4-card"
          style={{ textAlign: "center", padding: "3rem 1rem" }}
        >
          <CheckCircle2 size={44} color="#2f9e59" />
          <h2 style={{ marginTop: "0.5rem" }}>เคลียร์คิวครบทุกออเดอร์แล้ว!</h2>
          <p style={{ color: "#68627a", marginTop: "0.25rem" }}>
            รับออเดอร์ใหม่ได้จากหน้ารับออเดอร์ หรือเมนู &quot;คำขอ QR&quot;
          </p>
        </div>
      ) : (
        <div className="v4-kds-grid">
          {activeOrders.map((order) => {
            const cMeta = V4_CHANNEL_META[order.channel];
            const mins = waitMinutes(order.createdAt, nowMs);
            const cashDue = computeOrderCashDue(order);
            const cupMap = checkedCups[order.id] ?? {};
            const allCups = order.items.flatMap((item) =>
              Array.from({ length: item.quantity }, (_, idx) => ({
                key: `${item.id}-${idx}`,
                item,
                cupNumber: idx + 1,
              })),
            );
            const doneCount = allCups.filter((c) => cupMap[c.key]).length;
            const progressPct = allCups.length
              ? Math.round((doneCount / allCups.length) * 100)
              : 0;

            return (
              <article
                key={order.id}
                className={`v4-kds-card ${waitUrgencyClass(mins)}`}
              >
                <div
                  className="v4-kds-head"
                  role="button"
                  tabIndex={0}
                  style={{ cursor: "pointer" }}
                  onClick={() => setDetailOrderId(order.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setDetailOrderId(order.id);
                    }
                  }}
                  aria-label={`ดูรายละเอียดคิว ${order.queueNumber}`}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.45rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <span className="v4-kds-queue">{order.queueNumber}</span>
                      <span
                        className="v4-badge"
                        style={{ background: cMeta.bg, color: cMeta.color }}
                      >
                        {cMeta.label}
                      </span>
                      {cashDue > 0 && (
                        <span className="v4-badge v4-badge-green">
                          <Banknote size={13} /> เงินสด
                        </span>
                      )}
                    </div>
                    <p
                      style={{
                        fontWeight: 750,
                        fontSize: "0.9rem",
                        marginTop: "0.15rem",
                      }}
                    >
                      {order.customerName}
                      <span
                        style={{
                          fontWeight: 600,
                          color: "#68627a",
                          fontSize: "0.78rem",
                          marginLeft: "0.4rem",
                        }}
                      >
                        · {orderPaymentLabel(order)}
                      </span>
                    </p>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "flex-end",
                      gap: "0.2rem",
                    }}
                  >
                    <span className={`v4-badge ${waitBadgeClass(mins)}`}>
                      <Clock size={13} /> รอ {mins} นาที
                    </span>
                    <button
                      type="button"
                      className="v4-btn v4-btn-ghost"
                      style={{
                        minHeight: 44,
                        padding: "0 0.45rem",
                        fontSize: "0.78rem",
                        color: "#57468f",
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        checkAllOrderCups(
                          order.id,
                          allCups.map((c) => c.key),
                        );
                      }}
                    >
                      {doneCount === allCups.length
                        ? "ล้างติ๊ก"
                        : `ติ๊กครบ (${doneCount}/${allCups.length})`}
                    </button>
                  </div>
                </div>
                <div
                  className="v4-kds-progress"
                  aria-label={`ความคืบหน้า ${progressPct}%`}
                >
                  <i style={{ width: `${progressPct}%` }} />
                </div>

                <div className="v4-kds-items">
                  {allCups.map(({ key, item, cupNumber }) => {
                    const checked = Boolean(cupMap[key]);
                    const isSep = item.toppingPackaging === "separated";
                    const product = products.find(
                      (p) => p.id === item.productId,
                    );
                    const descLines = product?.description ?? [];
                    const hasSubDetails =
                      item.selectedOptions.length > 0 || descLines.length > 0;
                    return (
                      <button
                        key={key}
                        type="button"
                        className={`v4-kds-cup ${checked ? "checked" : ""}`}
                        onClick={() => toggleCupCheck(order.id, key)}
                        aria-pressed={checked}
                      >
                        <span className="v4-kds-check" aria-hidden="true">
                          {checked && <Check size={17} strokeWidth={3} />}
                        </span>
                        <span
                          className="v4-kds-cup-body"
                          style={
                            !hasSubDetails
                              ? {
                                  flexDirection: "row",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "0.45rem",
                                }
                              : undefined
                          }
                        >
                          <span className="v4-kds-cup-name">
                            {item.productName}
                            {item.quantity > 1
                              ? ` (${cupNumber}/${item.quantity})`
                              : ""}
                          </span>
                          {descLines.length > 0 && (
                            <span className="v4-detail-desc">
                              {descLines.map((line, idx) => (
                                <span
                                  key={`${key}-desc-${idx}`}
                                  className="v4-desc-chip"
                                >
                                  • {line}
                                </span>
                              ))}
                            </span>
                          )}
                          {item.selectedOptions.length > 0 && (
                            <span className="v4-kds-cup-opts">
                              {item.selectedOptions.join(" · ")}
                            </span>
                          )}
                          <span
                            className={`v4-pack-badge ${isSep ? "sep" : "inc"}`}
                          >
                            {isSep ? "📦 แยก" : "🥣 ราดเลย"}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="v4-kds-foot"
                  style={{ gridTemplateColumns: "1fr auto auto" }}
                >
                  <button
                    type="button"
                    className="v4-btn v4-btn-success"
                    onClick={() => handleCompleteClick(order)}
                  >
                    {cashDue > 0 ? <Banknote /> : <CheckCircle2 />} เสร็จสิ้น ·{" "}
                    {money(order.total)}
                  </button>
                  <button
                    type="button"
                    className="v4-btn v4-btn-secondary v4-btn-icon"
                    title="ดูรายละเอียดออเดอร์"
                    aria-label={`เปิดรายละเอียด ${order.queueNumber}`}
                    onClick={() => setDetailOrderId(order.id)}
                  >
                    <FileText size={17} />
                  </button>
                  <button
                    type="button"
                    className="v4-btn v4-btn-danger"
                    onClick={() => setOrderStatus(order.id, "cancelled")}
                    aria-label={`ยกเลิกคิว ${order.queueNumber}`}
                  >
                    <XCircle /> ยกเลิก
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full Order Detail Modal (V3 OrderDetailPage Parity) */}
      {detailOrderId && (() => {
        const target = orders.find((o) => o.id === detailOrderId);
        if (!target) return null;
        return (
          <V4OrderDetailModal
            order={target}
            products={products}
            cashSettlement={cashSettlements[target.id]}
            onClose={() => setDetailOrderId(null)}
            onComplete={(ord) => handleCompleteClick(ord)}
            onCancel={(ord) => setOrderStatus(ord.id, "cancelled")}
            onEdit={(ord) => {
              startEditingOrder(ord.id);
              navigate("/v4-mockup");
            }}
          />
        );
      })()}

      {/* Cash Change Confirmation Modal (shown on Queue completion for cash orders) */}
      {cashModalOrder && (
        <div
          className="v4-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`รับเงินสดและทอนเงิน ${cashModalOrder.order.queueNumber}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setCashModalOrder(null);
          }}
        >
          <div className="v4-modal" style={{ maxWidth: 480 }}>
            <div className="v4-modal-head">
              <div>
                <p className="v4-eyebrow">คำนวณเงินทอนก่อนปิดคิว</p>
                <h2 style={{ fontSize: "1.2rem", fontWeight: 950 }}>
                  {cashModalOrder.order.queueNumber} ·{" "}
                  {cashModalOrder.order.customerName}
                </h2>
              </div>
              <button
                type="button"
                className="v4-btn v4-btn-ghost v4-btn-icon"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setCashModalOrder(null)}
              >
                <X />
              </button>
            </div>
            <div className="v4-modal-body">
              <div
                style={{
                  background: "#ebe6f6",
                  borderRadius: 16,
                  padding: "0.85rem 1rem",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                }}
              >
                <span style={{ fontWeight: 800, color: "#57468f" }}>
                  ยอดเงินสดที่ต้องรับ
                </span>
                <strong
                  style={{
                    fontSize: "1.8rem",
                    fontWeight: 950,
                    color: "#3f2e78",
                  }}
                >
                  {money(cashModalOrder.cashDue)}
                </strong>
              </div>

              <div className="v4-cash-box">
                <div className="v4-cash-presets">
                  <button
                    type="button"
                    className={`v4-cash-btn ${parsedReceived === cashModalOrder.cashDue && validReceived ? "active" : ""}`}
                    onClick={() =>
                      setCashReceivedInput(String(cashModalOrder.cashDue))
                    }
                  >
                    รับพอดี
                  </button>
                  {[100, 500, 1000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={`v4-cash-btn ${parsedReceived === amt && validReceived ? "active" : ""}`}
                      onClick={() => setCashReceivedInput(String(amt))}
                    >
                      {amt.toLocaleString()}
                    </button>
                  ))}
                </div>
                <label className="v4-field">
                  <span>รับเงินสดจริง (บาท)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={cashReceivedInput}
                    onChange={(e) => setCashReceivedInput(e.target.value)}
                    style={{
                      fontSize: "1.35rem",
                      fontWeight: 900,
                      textAlign: "right",
                    }}
                    aria-label="รับเงินสดจริง"
                  />
                </label>
              </div>

              {cashChange !== null && (
                <div
                  style={{
                    borderRadius: 16,
                    padding: "0.95rem 1.1rem",
                    background: cashChange >= 0 ? "#e0f3e6" : "#fde4e8",
                    border: `2px solid ${cashChange >= 0 ? "#7bc694" : "#e58999"}`,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    gap: "0.5rem",
                  }}
                >
                  <span
                    style={{
                      fontSize: "1rem",
                      fontWeight: 850,
                      color: cashChange >= 0 ? "#186436" : "#a8223d",
                    }}
                  >
                    {cashChange >= 0 ? "เงินทอน" : "เงินที่รับไม่พอ (ขาดอีก)"}
                  </span>
                  <strong
                    style={{
                      fontSize: "2.1rem",
                      fontWeight: 950,
                      color: cashChange >= 0 ? "#14572e" : "#a8223d",
                    }}
                  >
                    {money(Math.abs(cashChange))}
                  </strong>
                </div>
              )}
            </div>
            <div className="v4-modal-foot">
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => setCashModalOrder(null)}
              >
                ยกเลิก
              </button>
              <button
                type="button"
                className="v4-btn v4-btn-success"
                style={{ flex: 1, minHeight: 50, fontSize: "0.98rem" }}
                disabled={!validReceived || parsedReceived < cashModalOrder.cashDue}
                onClick={confirmCashComplete}
              >
                <CheckCircle2 /> ยืนยันรับเงิน &amp; ปิดคิว
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
