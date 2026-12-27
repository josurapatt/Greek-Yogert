import { BellPlus, CheckCircle2, Inbox, XCircle } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatThaiDateTime, money } from "../../lib";
import type { StaffPaymentMethod } from "../../types";
import { useV4Mockup } from "../mockContext";

export default function V4RequestsView() {
  const navigate = useNavigate();
  const {
    customerRequests,
    approveCustomerRequest,
    rejectCustomerRequest,
    simulateIncomingQrRequest,
  } = useV4Mockup();

  const [payChoice, setPayChoice] = useState<
    Record<string, StaffPaymentMethod>
  >({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});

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
          <p className="v4-eyebrow">Customer QR Inbox</p>
          <h1>คำขอ QR ({pendingRequests.length})</h1>
          <p>ตรวจสอบออเดอร์จากลูกค้า เลือกวิธีรับชำระเงิน และกดรับเพื่อส่งเข้าคิวทำออเดอร์</p>
        </div>
        <button
          type="button"
          className="v4-btn v4-btn-secondary"
          onClick={() => simulateIncomingQrRequest()}
        >
          <BellPlus /> จำลองออเดอร์ QR เข้าใหม่
        </button>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
        {pendingRequests.length === 0 ? (
          <div
            className="v4-card"
            style={{ textAlign: "center", padding: "2.5rem 1rem" }}
          >
            <Inbox size={42} color="#9e95b5" />
            <h2 style={{ marginTop: "0.45rem" }}>ไม่มีคำขอ Customer QR ค้างอยู่</h2>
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
                style={{
                  borderLeft: "5px solid #7161ad",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.7rem",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "0.5rem",
                    flexWrap: "wrap",
                  }}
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
                      <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
                        {req.customerName || "ลูกค้า QR"}
                      </h2>
                      <span className="v4-badge v4-badge-amber">
                        รอร้านยืนยัน
                      </span>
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
                  <div className="v4-notice info">
                    หมายเหตุลูกค้า: {req.customerNote}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.35rem",
                  }}
                >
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
                            item.toppingPackaging === "separated"
                              ? "sep"
                              : "inc"
                          }`}
                          style={{ marginTop: "0.2rem" }}
                        >
                          {item.toppingPackaging === "separated"
                            ? "📦 แยกท็อปปิ้ง"
                            : "🥣 ราดเลย"}
                        </span>
                      </div>
                      <strong>{money(item.unitPrice * item.quantity)}</strong>
                    </div>
                  ))}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.55rem",
                  }}
                >
                  <div
                    className="v4-pay-row"
                    role="radiogroup"
                    aria-label="เลือกวิธีชำระเงินสำหรับคำขอ QR"
                  >
                    {(["สด", "โอน", "โครงการ"] as StaffPaymentMethod[]).map(
                      (method) => (
                        <button
                          key={method}
                          type="button"
                          role="radio"
                          aria-checked={selectedPay === method}
                          className={`v4-pay-pill ${selectedPay === method ? "active" : ""}`}
                          onClick={() =>
                            setPayChoice((prev) => ({
                              ...prev,
                              [req.id]: method,
                            }))
                          }
                        >
                          รับชำระ: {method === "สด" ? "เงินสด" : method}
                        </button>
                      ),
                    )}
                  </div>
                  <div
                    style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}
                  >
                    <button
                      type="button"
                      className="v4-btn v4-btn-success"
                      style={{ flex: "1 1 200px" }}
                      onClick={() => {
                        const created = approveCustomerRequest(
                          req.id,
                          selectedPay,
                        );
                        if (created) navigate("/v4-mockup/queue");
                      }}
                    >
                      <CheckCircle2 /> รับออเดอร์ &amp; ออกคิว (
                      {selectedPay === "สด" ? "เงินสด" : selectedPay})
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
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.45rem",
              }}
            >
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
                      <span className="v4-badge v4-badge-purple">
                        {req.queueNumber}
                      </span>
                    )}
                    {req.rejectionReason && (
                      <small style={{ display: "block", color: "#a8223d" }}>
                        เหตุผล: {req.rejectionReason}
                      </small>
                    )}
                  </div>
                  <span
                    className={`v4-badge ${
                      req.status === "ปฏิเสธ"
                        ? "v4-badge-red"
                        : "v4-badge-green"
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
    </div>
  );
}
