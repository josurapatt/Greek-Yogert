import {
  BarChart3,
  ClipboardList,
  History,
  Menu,
  Package,
  QrCode,
  Settings,
  ShoppingBag,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useState } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useV4Mockup } from "./mockContext";
import { V4MockupProvider } from "./mockStore";
import "./v4-mockup.css";
import V4CatalogueView from "./views/V4CatalogueView";
import V4CustomerQrView from "./views/V4CustomerQrView";
import V4DevView from "./views/V4DevView";
import V4HistoryView from "./views/V4HistoryView";
import V4PosView from "./views/V4PosView";
import V4QueueView from "./views/V4QueueView";
import V4ReportsView from "./views/V4ReportsView";
import V4RequestsView from "./views/V4RequestsView";
import V4SettingsView from "./views/V4SettingsView";

const ROUTE_TITLES: Record<string, string> = {
  "/v4-mockup": "รับออเดอร์ (POS)",
  "/v4-mockup/requests": "คำขอ QR",
  "/v4-mockup/queue": "คิวทำออเดอร์",
  "/v4-mockup/catalogue": "จัดการเมนู & ของหมด",
  "/v4-mockup/history": "ประวัติออเดอร์",
  "/v4-mockup/reports": "รายงานยอดขาย",
  "/v4-mockup/settings": "ตั้งค่าร้าน",
  "/v4-mockup/dev": "โหมดผู้ดูแลระบบ (Dev)",
};

function V4Shell() {
  const location = useLocation();
  const {
    orders,
    customerRequests,
    soundEnabled,
    setSoundEnabled,
    syncStatus,
    toast,
    dismissToast,
    triggerUndo,
  } = useV4Mockup();
  const [moreOpen, setMoreOpen] = useState(false);

  const isCustomerQr = location.pathname.startsWith("/v4-mockup/customer-qr");

  // Keep Customer QR view 100% isolated (zero Staff/Dev chrome)
  if (isCustomerQr) {
    return (
      <div className="v4-root">
        <Routes>
          <Route path="/v4-mockup/customer-qr" element={<V4CustomerQrView />} />
          <Route
            path="/v4-mockup/customer-qr/status/:requestId"
            element={<V4CustomerQrView />}
          />
          <Route
            path="/customer-qr"
            element={<V4CustomerQrView />}
          />
          <Route
            path="/customer-qr/status/:requestId"
            element={<V4CustomerQrView />}
          />
        </Routes>
      </div>
    );
  }

  const activeQueueCount = orders.filter((o) => o.status === "pending").length;
  const pendingQrCount = customerRequests.filter(
    (r) => r.status === "รอร้านยืนยัน",
  ).length;
  const isPosMode =
    location.pathname === "/v4-mockup" || location.pathname === "/v4-mockup/";
  const pageTitle = ROUTE_TITLES[location.pathname] ?? "Greek & More V4";

  const navItems = [
    { to: "/v4-mockup", label: "รับออเดอร์", icon: ShoppingBag, end: true },
    {
      to: "/v4-mockup/requests",
      label: "คำขอ QR",
      icon: QrCode,
      badge: pendingQrCount,
      badgeClass: "",
    },
    {
      to: "/v4-mockup/queue",
      label: "คิวทำออเดอร์",
      shortLabel: "คิวทำ",
      icon: ClipboardList,
      badge: activeQueueCount,
      badgeClass: "purple",
    },
    { to: "/v4-mockup/catalogue", label: "เมนู/ของหมด", icon: Package },
    { to: "/v4-mockup/history", label: "ประวัติ", icon: History },
    { to: "/v4-mockup/reports", label: "รายงาน", icon: BarChart3 },
    { to: "/v4-mockup/settings", label: "ตั้งค่า", icon: Settings },
  ];

  return (
    <div className="v4-root">
      <div className="v4-shell">
        <aside className="v4-sidebar" aria-label="เมนูหลัก">
          <div className="v4-brand">
            <div className="v4-brand-mark">G&amp;M</div>
            <div className="v4-brand-text">
              <strong>Greek &amp; More</strong>
              <small>POS V4 Mockup</small>
            </div>
          </div>

          <nav className="v4-nav-list">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `v4-nav-link ${isActive ? "active" : ""}`
                  }
                >
                  <Icon />
                  <span className="v4-nav-label">
                    {item.shortLabel ? (
                      <>
                        <span className="v4-full-nav-text">{item.label}</span>
                        <span className="v4-slim-nav-text" aria-hidden="true">
                          {item.shortLabel}
                        </span>
                      </>
                    ) : (
                      item.label
                    )}
                  </span>
                  {item.badge ? (
                    <span className={`v4-nav-badge ${item.badgeClass ?? ""}`}>
                      {item.badge}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </nav>

          <div className="v4-sidebar-footer">
            <Link to="/v4-mockup/customer-qr" className="v4-nav-link">
              <QrCode />
              <span className="v4-nav-label">QR ลูกค้า</span>
            </Link>
          </div>
        </aside>

        <div className="v4-main-wrap">
          <header className="v4-topbar">
            <div className="v4-topbar-left">
              <strong className="v4-topbar-title">{pageTitle}</strong>
              <span className="v4-mockup-tag">V4 Mockup · ข้อมูลจำลอง</span>
            </div>
            <div className="v4-topbar-right">
              <Link
                to="/v4-mockup/customer-qr"
                className="v4-icon-pill"
                aria-label="เปิดตัวอย่างหน้า Customer QR"
              >
                <QrCode />
                <span className="v4-sync-label">QR ลูกค้า</span>
              </Link>
              <button
                type="button"
                className={`v4-icon-pill ${soundEnabled ? "active" : ""}`}
                onClick={() => setSoundEnabled(!soundEnabled)}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? "ปิดเสียงแจ้งเตือน" : "เปิดเสียงแจ้งเตือน"}
                title={soundEnabled ? "เปิดเสียงแจ้งเตือนอยู่" : "ปิดเสียงแจ้งเตือนอยู่"}
              >
                {soundEnabled ? <Volume2 /> : <VolumeX />}
              </button>
              <div
                className={`v4-sync-pill ${syncStatus === "saving" ? "saving" : ""}`}
                aria-live="polite"
              >
                <span aria-hidden="true">
                  {syncStatus === "saving" ? "🟡" : "🟢"}
                </span>
                <span className="v4-sync-label">
                  {syncStatus === "saving" ? "กำลังบันทึก" : "ออนไลน์"}
                </span>
              </div>
            </div>
          </header>

          <main className={`v4-content ${isPosMode ? "pos-mode" : ""}`}>
            <Routes>
              <Route path="/v4-mockup" element={<V4PosView />} />
              <Route path="/v4-mockup/" element={<V4PosView />} />
              <Route path="/v4-mockup/requests" element={<V4RequestsView />} />
              <Route path="/v4-mockup/queue" element={<V4QueueView />} />
              <Route path="/v4-mockup/catalogue" element={<V4CatalogueView />} />
              <Route path="/v4-mockup/history" element={<V4HistoryView />} />
              <Route path="/v4-mockup/reports" element={<V4ReportsView />} />
              <Route path="/v4-mockup/settings" element={<V4SettingsView />} />
              <Route path="/v4-mockup/dev" element={<V4DevView />} />
              <Route path="*" element={<Navigate to="/v4-mockup" replace />} />
            </Routes>
          </main>
        </div>

        {/* Mobile Bottom Navigation */}
        <nav className="v4-bottom-nav" aria-label="เมนูลัดมือถือ">
          <NavLink to="/v4-mockup" end className={({ isActive }) => (isActive ? "active" : "")}>
            <ShoppingBag />
            <span>รับออเดอร์</span>
          </NavLink>
          <NavLink to="/v4-mockup/requests" className={({ isActive }) => (isActive ? "active" : "")}>
            <QrCode />
            <span>คำขอ QR</span>
            {pendingQrCount > 0 && (
              <span className="v4-nav-badge">{pendingQrCount}</span>
            )}
          </NavLink>
          <NavLink to="/v4-mockup/queue" className={({ isActive }) => (isActive ? "active" : "")}>
            <ClipboardList />
            <span>คิวทำ</span>
            {activeQueueCount > 0 && (
              <span className="v4-nav-badge purple">{activeQueueCount}</span>
            )}
          </NavLink>
          <NavLink to="/v4-mockup/catalogue" className={({ isActive }) => (isActive ? "active" : "")}>
            <Package />
            <span>เมนู</span>
          </NavLink>
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-label="เมนูเพิ่มเติม"
          >
            <Menu />
            <span>เพิ่มเติม</span>
          </button>
        </nav>

        {moreOpen && (
          <div
            className="v4-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="เมนูเพิ่มเติม"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMoreOpen(false);
            }}
          >
            <div className="v4-modal">
              <div className="v4-modal-head">
                <h2 style={{ fontSize: "1.05rem", fontWeight: 900 }}>เมนูเพิ่มเติม</h2>
                <button
                  type="button"
                  className="v4-btn v4-btn-ghost v4-btn-icon"
                  aria-label="ปิดเมนู"
                  onClick={() => setMoreOpen(false)}
                >
                  <X />
                </button>
              </div>
              <div className="v4-modal-body">
                <Link
                  to="/v4-mockup/reports"
                  className="v4-btn v4-btn-secondary v4-btn-block"
                  onClick={() => setMoreOpen(false)}
                >
                  <BarChart3 /> รายงานยอดขาย
                </Link>
                <Link
                  to="/v4-mockup/history"
                  className="v4-btn v4-btn-secondary v4-btn-block"
                  onClick={() => setMoreOpen(false)}
                >
                  <History /> ประวัติออเดอร์
                </Link>
                <Link
                  to="/v4-mockup/settings"
                  className="v4-btn v4-btn-secondary v4-btn-block"
                  onClick={() => setMoreOpen(false)}
                >
                  <Settings /> ตั้งค่าร้าน &amp; Kill Switch
                </Link>
                <Link
                  to="/v4-mockup/dev"
                  className="v4-btn v4-btn-secondary v4-btn-block"
                  onClick={() => setMoreOpen(false)}
                >
                  โหมดผู้ดูแลระบบ (Dev)
                </Link>
                <Link
                  to="/v4-mockup/customer-qr"
                  className="v4-btn v4-btn-primary v4-btn-block"
                  onClick={() => setMoreOpen(false)}
                >
                  <QrCode /> ตัวอย่างหน้า Customer QR
                </Link>
              </div>
            </div>
          </div>
        )}

        {toast && (
          <div className="v4-toast" role="status" aria-live="polite">
            <span>{toast.message}</span>
            {toast.undoLabel && toast.onUndo ? (
              <button
                type="button"
                className="v4-toast-undo"
                onClick={triggerUndo}
              >
                {toast.undoLabel}
              </button>
            ) : (
              <button
                type="button"
                className="v4-btn v4-btn-ghost v4-btn-icon"
                style={{ color: "#fff" }}
                aria-label="ปิดข้อความ"
                onClick={dismissToast}
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function V4MockupApp() {
  return (
    <V4MockupProvider>
      <V4Shell />
    </V4MockupProvider>
  );
}
