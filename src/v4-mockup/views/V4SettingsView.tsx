import { Power, Shield, Volume2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useV4Mockup } from "../mockContext";
import { V4_KILL_SWITCH_PRESETS } from "../mockData";

export default function V4SettingsView() {
  const {
    qrIntakeEnabled,
    qrDisabledReason,
    qrDisabledMessage,
    disableQrIntake,
    enableQrIntake,
    soundEnabled,
    setSoundEnabled,
    autoResetChannel,
    setAutoResetChannel,
  } = useV4Mockup();

  const [reason, setReason] = useState(
    qrDisabledReason || V4_KILL_SWITCH_PRESETS[0].reason,
  );
  const [message, setMessage] = useState(
    qrDisabledMessage || V4_KILL_SWITCH_PRESETS[0].message,
  );
  const [confirmEnable, setConfirmEnable] = useState(false);

  return (
    <div className="v4-page narrow">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">Store Operations</p>
          <h1>ตั้งค่าร้าน</h1>
          <p>ควบคุมสวิตช์ฉุกเฉิน Customer QR และการตั้งค่าเคาน์เตอร์ iPad</p>
        </div>
      </div>

      {/* Emergency Customer QR Kill Switch */}
      <section className="v4-card" style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "0.75rem", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
            <Power color={qrIntakeEnabled ? "#1f7a44" : "#a8223d"} />
            <div>
              <h2 style={{ fontSize: "1.08rem", fontWeight: 900 }}>
                สวิตช์ฉุกเฉิน Customer QR
              </h2>
              <small style={{ color: "#68627a" }}>
                ปิดรับคำสั่งซื้อออนไลน์ชั่วคราวเมื่อหน้าร้านยุ่งหรือวัตถุดิบหมด
              </small>
            </div>
          </div>
          <span
            className={`v4-badge ${qrIntakeEnabled ? "v4-badge-green" : "v4-badge-red"}`}
          >
            {qrIntakeEnabled ? "กำลังเปิดรับออเดอร์ QR" : "ปิดรับออเดอร์ QR ชั่วคราว"}
          </span>
        </div>

        {qrIntakeEnabled ? (
          <>
            <div>
              <p style={{ fontSize: "0.84rem", fontWeight: 750, marginBottom: "0.4rem" }}>
                เลือกข้อความสำเร็จรูปภาษาไทย
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                {V4_KILL_SWITCH_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className={`v4-pill-btn ${reason === preset.reason ? "active" : ""}`}
                    onClick={() => {
                      setReason(preset.reason);
                      setMessage(preset.message);
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="v4-field">
              <span>ข้อความที่ลูกค้าจะเห็นบนหน้า /order</span>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="v4-btn v4-btn-danger"
              onClick={() => disableQrIntake(reason, message)}
            >
              <Power /> ปิดรับคำสั่งซื้อ Customer QR ทันที
            </button>
          </>
        ) : (
          <>
            <div className="v4-notice error">
              <strong>เหตุผลปัจจุบัน:</strong> {qrDisabledReason || "ปิดชั่วคราว"}
              <br />
              <span>ข้อความถึงลูกค้า: {qrDisabledMessage}</span>
            </div>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.65rem",
                minHeight: 44,
                fontWeight: 700,
              }}
            >
              <input
                type="checkbox"
                style={{ width: 22, height: 22 }}
                checked={confirmEnable}
                onChange={(e) => setConfirmEnable(e.target.checked)}
              />
              <span>ตรวจสอบคิวและวัตถุดิบพร้อมรับออเดอร์ QR แล้ว</span>
            </label>
            <button
              type="button"
              className="v4-btn v4-btn-success"
              disabled={!confirmEnable}
              onClick={() => {
                enableQrIntake();
                setConfirmEnable(false);
              }}
            >
              เปิดรับคำสั่งซื้อ Customer QR อีกครั้ง
            </button>
          </>
        )}
      </section>

      {/* Counter Preferences */}
      <section className="v4-card" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
        <h2 style={{ fontSize: "1.05rem", fontWeight: 900 }}>การตั้งค่าเคาน์เตอร์ iPad</h2>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
            <Volume2 size={20} color="#57468f" />
            <div>
              <strong>เสียงแจ้งเตือนเมื่อส่งออเดอร์ / มี QR เข้าใหม่</strong>
              <small style={{ display: "block", color: "#68627a" }}>
                ใช้เสียงกระดิ่ง Web Audio แบบ opt-in
              </small>
            </div>
          </div>
          <label className="v4-switch">
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => setSoundEnabled(e.target.checked)}
              aria-label="เปิดปิดเสียงแจ้งเตือน"
            />
            <span />
          </label>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem", borderTop: "1px solid #e5e0ee", paddingTop: "0.75rem" }}>
          <div>
            <strong>รีเซ็ตช่องทางกลับ &quot;หน้าร้าน&quot; หลังส่งออเดอร์อัตโนมัติ</strong>
            <small style={{ display: "block", color: "#68627a" }}>
              ช่วยป้องกันการคิดราคาผิดช่องทางสำหรับลูกค้ารายถัดไป
            </small>
          </div>
          <label className="v4-switch">
            <input
              type="checkbox"
              checked={autoResetChannel}
              onChange={(e) => setAutoResetChannel(e.target.checked)}
              aria-label="รีเซ็ตช่องทางกลับหน้าร้านอัตโนมัติ"
            />
            <span />
          </label>
        </div>
      </section>

      <div style={{ textAlign: "center", paddingTop: "0.5rem" }}>
        <Link to="/v4-mockup/dev" className="v4-btn v4-btn-secondary">
          <Shield size={18} /> โหมดผู้ดูแลระบบ (Dev · PIN 1234)
        </Link>
      </div>
    </div>
  );
}
