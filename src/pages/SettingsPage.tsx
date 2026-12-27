import { RotateCcw, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import CustomerOrderingOperationsPanel from "../components/CustomerOrderingOperationsPanel";
import {
  loadAutoResetChannel,
  loadSoundEnabled,
  playNotificationBeep,
  POS_PREFS_CHANGED_EVENT,
  saveAutoResetChannel,
  saveSoundEnabled,
} from "../utils/posPreferences";

export default function SettingsPage() {
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    loadSoundEnabled(),
  );
  const [autoResetChannel, setAutoResetChannel] = useState<boolean>(() =>
    loadAutoResetChannel(),
  );

  useEffect(() => {
    const sync = () => {
      setSoundEnabled(loadSoundEnabled());
      setAutoResetChannel(loadAutoResetChannel());
    };
    window.addEventListener(POS_PREFS_CHANGED_EVENT, sync);
    return () => window.removeEventListener(POS_PREFS_CHANGED_EVENT, sync);
  }, []);

  const handleToggleSound = (next: boolean) => {
    setSoundEnabled(next);
    saveSoundEnabled(next);
    if (next) playNotificationBeep();
  };

  const handleToggleAutoReset = (next: boolean) => {
    setAutoResetChannel(next);
    saveAutoResetChannel(next);
  };

  return (
    <div className="page narrow">
      <div className="page-heading v4-page-heading">
        <div>
          <p className="eyebrow">การรับคำสั่งซื้อ</p>
          <h1>ตั้งค่าร้าน</h1>
          <p>เปิดหรือปิดรับคำสั่งซื้อ Customer QR ชั่วคราวเมื่อหน้าร้านยุ่ง</p>
        </div>
      </div>
      <section
        className="customer-ordering-settings-section"
        id="customer-ordering"
      >
        <CustomerOrderingOperationsPanel mode="controls-only" />
      </section>

      <section
        className="v4-card v4-counter-prefs"
        aria-label="การตั้งค่าเคาน์เตอร์ iPad"
      >
        <div>
          <p className="v4-eyebrow">Counter Preferences</p>
          <h2>การตั้งค่าเคาน์เตอร์ iPad</h2>
        </div>

        <div className="v4-counter-pref-row">
          <div className="v4-counter-pref-info">
            <Volume2 size={20} color="#57468f" aria-hidden="true" />
            <div>
              <strong>เสียงแจ้งเตือนออเดอร์</strong>
              <small>แจ้งเตือนเมื่อมีออเดอร์หรือคำขอ Customer QR เข้าใหม่</small>
            </div>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              aria-label="เสียงแจ้งเตือนออเดอร์"
              checked={soundEnabled}
              onChange={(e) => handleToggleSound(e.target.checked)}
            />
            <span />
          </label>
        </div>

        <div className="v4-counter-pref-row">
          <div className="v4-counter-pref-info">
            <RotateCcw size={20} color="#57468f" aria-hidden="true" />
            <div>
              <strong>รีเซ็ตช่องทางกลับ &quot;หน้าร้าน&quot; อัตโนมัติ</strong>
              <small>ป้องกันคิดราคาผิดช่องทางให้ลูกค้ารายถัดไปหลังส่งออเดอร์</small>
            </div>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              aria-label="รีเซ็ตช่องทางกลับหน้าร้านอัตโนมัติ"
              checked={autoResetChannel}
              onChange={(e) => handleToggleAutoReset(e.target.checked)}
            />
            <span />
          </label>
        </div>
      </section>

      <footer className="settings-footer-link">
        <Link className="dev-entry-link" to="/dev">
          โหมดผู้ดูแลระบบ (Dev)
        </Link>
      </footer>
    </div>
  );
}
