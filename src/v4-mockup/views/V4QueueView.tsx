import {
  BellPlus,
  Check,
  CheckCircle2,
  Clock,
  Inbox,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { formatThaiDateTime, money } from "../../lib";
import type { StaffPaymentMethod } from "../../types";
import { V4_CHANNEL_META, useV4Mockup } from "../mockContext";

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
  const {
    orders,
    customerRequests,
    checkedCups,
    toggleCupCheck,
    checkAllOrderCups,
    setOrderStatus,
    approveCustomerRequest,
    rejectCustomerRequest,
    simulateIncomingQrRequest,
  } = useV4Mockup();

  const [tab, setTab] = useState<"kds" | "qr">("kds");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [payChoice, setPayChoice] = useState<Record<string, StaffPaymentMethod>>({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const activeOrders = orders
    .filter((o) => o.status === "pending")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const pendingRequests = customerRequests.filter(
    (r) => r.status === "รอร้านยืนยัน",
  );
  const recentRequests = customerRequests.filter(
    (r) => r.status !== "รอร้านยืนยัน",
  );

  return (
    <div className="v4-page">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">Kitchen Display &amp; QR Inbox</p>
          <h1>คิวทำออเดอร์</h1>
          <p>แตะแต่ละแก้วเพื่อเช็กเมื่อทำเสร็จ · กดเสร็จสิ้นพร้อมปุ่มเลิกทำใน 5 วินาที</p>
        </div>
        <button
          type="button"
          className="v4-btn v4-btn-secondary"
          onClick={() => {
            simulateIncomingQrRequest();
            setTab("qr");
          }}
        >
          <BellPlus /> จำลองออเดอร์ QR เข้าใหม่
        </button>
      </div>

      <div className="v4-tabs" role="tablist" aria-label="มุมมองคิว">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "kds"}
          className={`v4-tab ${tab === "kds" ? "active" : ""}`}
          onClick={() => setTab("kds")}
        >
          <Clock size={18} /> คิวกำลังทำ ({activeOrders.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "qr"}
          className={`v4-tab ${tab === "qr" ? "active" : ""}`}
          onClick={() => setTab("qr")}
        >
          <Inbox size={18} /> คำขอ Customer QR ({pendingRequests.length})
        </button>
      </div>

      {tab === "kds" && (
        <>
          {activeOrders.length === 0 ? (
            <div className="v4-card" style={{ textAlign: "center", padding: "3rem 1rem" }}>
              <CheckCircle2 size={44} color="#2f9e59" />
              <h2 style={{ marginTop: "0.5rem" }}>เคลียร์คิวครบทุกออเดอร์แล้ว!</h2>
              <p style={{ color: "#68627a", marginTop: "0.25rem" }}>
                รับออเดอร์ใหม่ได้จากหน้ารับออเดอร์ หรือตรวจสอบคำขอ Customer QR
              </p>
            </div>
          ) : (
            <div className="v4-kds-grid">
              {activeOrders.map((order) => {
                const cMeta = V4_CHANNEL_META[order.channel];
                const mins = waitMinutes(order.createdAt, nowMs);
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
                    <div className="v4-kds-head">
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                          <span className="v4-kds-queue">{order.queueNumber}</span>
                          <span
                            className="v4-badge"
                            style={{ background: cMeta.bg, color: cMeta.color }}
                          >
                            {cMeta.label}
                          </span>
                        </div>
                        <p style={{ fontWeight: 750, fontSize: "0.9rem", marginTop: "0.15rem" }}>
                          {order.customerName}
                        </p>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.2rem" }}>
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
                          onClick={() =>
                            checkAllOrderCups(
                              order.id,
                              allCups.map((c) => c.key),
                            )
                          }
                        >
                          {doneCount === allCups.length
                            ? "ล้างติ๊ก"
                            : `ติ๊กครบ (${doneCount}/${allCups.length})`}
                        </button>
                      </div>
                    </div>
                    <div className="v4-kds-progress" aria-label={`ความคืบหน้า ${progressPct}%`}>
                      <i style={{ width: `${progressPct}%` }} />
                    </div>

                    <div className="v4-kds-items">
                      {allCups.map(({ key, item, cupNumber }) => {
                        const checked = Boolean(cupMap[key]);
                        const isSep = item.toppingPackaging === "separated";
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
                                item.selectedOptions.length === 0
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
                                {item.quantity > 1 ? ` (${cupNumber}/${item.quantity})` : ""}
                              </span>
                              {item.selectedOptions.length > 0 && (
                                <span className="v4-kds-cup-opts">
                                  {item.selectedOptions.join(" · ")}
                                </span>
                              )}
                              <span className={`v4-pack-badge ${isSep ? "sep" : "inc"}`}>
                                {isSep ? "📦 แยก" : "🥣 ราดเลย"}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="v4-kds-foot">
                      <button
                        type="button"
                        className="v4-btn v4-btn-success"
                        onClick={() => setOrderStatus(order.id, "completed")}
                      >
                        <CheckCircle2 /> เสร็จสิ้น · {money(order.total)}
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
        </>
      )}

      {tab === "qr" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          {pendingRequests.length === 0 ? (
            <div className="v4-card" style={{ textAlign: "center", padding: "2.5rem 1rem" }}>
              <Inbox size={40} color="#9e95b5" />
              <h2 style={{ marginTop: "0.4rem" }}>ไม่มีคำขอ Customer QR ค้างอยู่</h2>
              <p style={{ color: "#68627a", marginTop: "0.25rem" }}>
                ลองกด &quot;จำลองออเดอร์ QR เข้าใหม่&quot; หรือเปิดหน้า Customer QR สั่งจริง
              </p>
            </div>
          ) : (
            pendingRequests.map((req) => {
              const selectedPay = payChoice[req.id] ?? "โอน";
              return (
                <article
                  key={req.id}
                  className="v4-card"
                  style={{ borderLeft: "5px solid #7161ad", display: "flex", flexDirection: "column", gap: "0.7rem" }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.5rem", flexWrap: "wrap" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
                        <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
                          {req.customerName || "ลูกค้า QR"}
                        </h2>
                        <span className="v4-badge v4-badge-amber">รอร้านยืนยัน</span>
                        <span className="v4-badge v4-badge-purple">{req.id}</span>
                      </div>
                      <small style={{ color: "#68627a" }}>
                        {formatThaiDateTime(req.createdAt)} · {req.itemCount} แก้ว
                      </small>
                    </div>
                    <strong style={{ fontSize: "1.25rem", color: "#57468f" }}>
                      {money(req.total)}
                    </strong>
                  </div>

                  {req.customerNote && (
                    <div className="v4-notice info">หมายเหตุลูกค้า: {req.customerNote}</div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                    {req.items.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          padding: "0.55rem 0.7rem",
                          borderRadius: 12,
                          background: "#faf9fd",
                          border: "1px solid #e5e0ee",
                          display: "flex",
                          justifyContent: "space-between",
                          gap: "0.5rem",
                          flexWrap: "wrap",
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
                          <span
                            className={`v4-pack-badge ${
                              item.toppingPackaging === "separated" ? "sep" : "inc"
                            }`}
                            style={{ marginTop: "0.2rem" }}
                          >
                            {item.toppingPackaging === "separated" ? "📦 แยกท็อปปิ้ง" : "🥣 ราดเลย"}
                          </span>
                        </div>
                        <strong>{money(item.unitPrice * item.quantity)}</strong>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}>
                    <div className="v4-pay-row" role="radiogroup" aria-label="เลือกวิธีชำระเงินสำหรับคำขอ QR">
                      {(["สด", "โอน", "โครงการ"] as StaffPaymentMethod[]).map((method) => (
                        <button
                          key={method}
                          type="button"
                          role="radio"
                          aria-checked={selectedPay === method}
                          className={`v4-pay-pill ${selectedPay === method ? "active" : ""}`}
                          onClick={() =>
                            setPayChoice((prev) => ({ ...prev, [req.id]: method }))
                          }
                        >
                          รับชำระ: {method}
                        </button>
                      ))}
                    </div>
                    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="v4-btn v4-btn-success"
                        style={{ flex: "1 1 200px" }}
                        onClick={() => {
                          approveCustomerRequest(req.id, selectedPay);
                          setTab("kds");
                        }}
                      >
                        <CheckCircle2 /> รับออเดอร์ &amp; ออกคิว ({selectedPay})
                      </button>
                      <input
                        type="text"
                        placeholder="เหตุผลที่ปฏิเสธ (ถ้ามี)"
                        value={rejectReason[req.id] ?? ""}
                        onChange={(e) =>
                          setRejectReason((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                        style={{ flex: "1 1 180px" }}
                        aria-label="เหตุผลที่ปฏิเสธ"
                      />
                      <button
                        type="button"
                        className="v4-btn v4-btn-danger"
                        onClick={() =>
                          rejectCustomerRequest(req.id, rejectReason[req.id] ?? "")
                        }
                      >
                        <XCircle /> ปฏิเสธ
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}

          {recentRequests.length > 0 && (
            <section className="v4-card">
              <h2 style={{ fontSize: "1rem", marginBottom: "0.6rem" }}>
                คำขอ QR ที่ดำเนินการแล้ว ({recentRequests.length})
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                {recentRequests.map((req) => (
                  <div
                    key={req.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.55rem 0.7rem",
                      borderRadius: 12,
                      background: "#faf9fd",
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong>{req.customerName || req.id}</strong>{" "}
                      {req.queueNumber && (
                        <span className="v4-badge v4-badge-purple">{req.queueNumber}</span>
                      )}
                      {req.rejectionReason && (
                        <small style={{ display: "block", color: "#a8223d" }}>
                          เหตุผล: {req.rejectionReason}
                        </small>
                      )}
                    </div>
                    <span
                      className={`v4-badge ${
                        req.status === "ปฏิเสธ" ? "v4-badge-red" : "v4-badge-green"
                      }`}
                    >
                      {req.status} · {money(req.total)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
