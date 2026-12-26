import { Link } from "react-router-dom";
import CustomerOrderingOperationsPanel from "../components/CustomerOrderingOperationsPanel";

export default function SettingsPage() {
  return (
    <div className="page narrow">
      <div className="page-heading">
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
      <footer className="settings-footer-link">
        <Link className="dev-entry-link" to="/dev">
          โหมดผู้ดูแลระบบ (Dev)
        </Link>
      </footer>
    </div>
  );
}
