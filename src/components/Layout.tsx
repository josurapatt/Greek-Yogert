import {
  BarChart3,
  ClipboardList,
  History,
  LogOut,
  MessageSquare,
  Package,
  PlusCircle,
  Receipt,
  Settings,
  Volume2,
  VolumeX,
} from "lucide-react";
import { runtimeConfig } from "@runtime-config";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { pendingCustomerRequests } from "../customerRequests";
import { staffExpensesPath, staffOrderPath } from "../routes";
import { useAuth, useData } from "../store";
import {
  loadSoundEnabled,
  playNotificationBeep,
  POS_PREFS_CHANGED_EVENT,
  saveSoundEnabled,
} from "../utils/posPreferences";
import PendingBadge from "./PendingBadge";
import StaffToastHost from "./StaffToastHost";

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: typeof PlusCircle;
  mobile: boolean;
}

interface NavSection {
  id: string;
  title: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    id: "pos",
    title: "หน้าร้าน (POS)",
    items: [
      {
        to: staffOrderPath,
        label: "รับออเดอร์",
        shortLabel: "รับออเดอร์",
        icon: PlusCircle,
        mobile: true,
      },
      ...(runtimeConfig.customerQrEnabled
        ? [
            {
              to: "/customer-requests",
              label: "คำขอ QR",
              shortLabel: "คำขอ QR",
              icon: MessageSquare,
              mobile: true,
            },
          ]
        : []),
      {
        to: "/queue",
        label: "คิวทำออเดอร์",
        shortLabel: "คิว",
        icon: ClipboardList,
        mobile: true,
      },
      {
        to: "/history",
        label: "ประวัติ",
        shortLabel: "ประวัติ",
        icon: History,
        mobile: true,
      },
      {
        to: "/products",
        label: "สินค้า",
        shortLabel: "สินค้า",
        icon: Package,
        mobile: true,
      },
    ],
  },
  {
    id: "summary",
    title: "สรุปยอด",
    items: [
      {
        to: "/reports",
        label: "รายงาน",
        shortLabel: "รายงาน",
        icon: BarChart3,
        mobile: true,
      },
    ],
  },
  {
    id: "backoffice",
    title: "หลังร้าน",
    items: [
      {
        to: staffExpensesPath,
        label: "รายจ่าย",
        shortLabel: "รายจ่าย",
        icon: Receipt,
        mobile: true,
      },
    ],
  },
  {
    id: "system",
    title: "ระบบ",
    items: [
      {
        to: "/settings",
        label: "ตั้งค่า",
        shortLabel: "ตั้งค่า",
        icon: Settings,
        mobile: false,
      },
    ],
  },
];

function parseTimestampMillis(value: unknown): number | null {
  if (typeof value === "number")
    return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (value && typeof value === "object" && "toMillis" in value) {
    const toMillis = (value as { toMillis?: unknown }).toMillis;
    if (typeof toMillis === "function") {
      const millis = (value as { toMillis: () => unknown }).toMillis();
      return typeof millis === "number" && Number.isFinite(millis)
        ? millis
        : null;
    }
  }
  return null;
}

export default function Layout({ children }: { children: ReactNode }) {
  const { logout, isDemo } = useAuth();
  const { orders, customerRequests, syncError, isSaving, loading } = useData();
  const location = useLocation();

  const waitingCount = orders.filter(
    (order) => order.status === "pending",
  ).length;
  const pendingRequestsCount =
    pendingCustomerRequests(customerRequests).length;

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() =>
    loadSoundEnabled(),
  );
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );

  const mountedAtRef = useRef(Date.now());
  const knownOrdersRef = useRef<Set<string>>(
    new Set(orders.filter((o) => o.status === "pending").map((o) => o.id)),
  );
  const knownRequestsRef = useRef<Set<string>>(
    new Set(pendingCustomerRequests(customerRequests).map((r) => r.id)),
  );
  const initializedRef = useRef(false);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onPrefs = () => setSoundEnabled(loadSoundEnabled());
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener(POS_PREFS_CHANGED_EVENT, onPrefs);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener(POS_PREFS_CHANGED_EVENT, onPrefs);
    };
  }, []);

  useEffect(() => {
    const pendingOrders = orders.filter((o) => o.status === "pending");
    const pendingRequests = pendingCustomerRequests(customerRequests);
    const currentOrders = new Set(pendingOrders.map((o) => o.id));
    const currentRequests = new Set(pendingRequests.map((r) => r.id));

    if (loading) {
      knownOrdersRef.current = currentOrders;
      knownRequestsRef.current = currentRequests;
      return;
    }

    if (initializedRef.current && soundEnabled) {
      const freshCutoff = mountedAtRef.current - 5_000;
      const isFresh = (value: unknown) => {
        const millis = parseTimestampMillis(value);
        return millis === null || millis >= freshCutoff;
      };
      const hasNewOrder = pendingOrders.some(
        (order) =>
          !knownOrdersRef.current.has(order.id) && isFresh(order.createdAt),
      );
      const hasNewRequest = pendingRequests.some(
        (request) =>
          !knownRequestsRef.current.has(request.id) &&
          isFresh(
            parseTimestampMillis(request.submittedAt) ??
              parseTimestampMillis(request.createdAt),
          ),
      );
      if (hasNewOrder || hasNewRequest) {
        if (!playNotificationBeep()) {
          setSoundEnabled(false);
          saveSoundEnabled(false);
        }
      }
    }
    initializedRef.current = true;
    knownOrdersRef.current = currentOrders;
    knownRequestsRef.current = currentRequests;
  }, [orders, customerRequests, soundEnabled, loading]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    saveSoundEnabled(next);
    if (next) {
      playNotificationBeep();
    }
  };

  const badgeFor = (to: string) =>
    to === "/queue"
      ? waitingCount
      : to === "/customer-requests"
        ? pendingRequestsCount
        : 0;

  const isOffline = !online || Boolean(syncError);
  const syncStateClass = isOffline
    ? "is-offline"
    : isSaving
      ? "is-saving"
      : "is-online";
  const syncLabel = isOffline
    ? "ออฟไลน์"
    : isSaving
      ? "กำลังบันทึก"
      : runtimeConfig.isCustomerQrUat || isDemo
        ? "โหมดทดลอง"
        : "ออนไลน์";

  const mobileNav = navSections
    .flatMap((section) => section.items)
    .filter((item) => item.mobile);
  const path = location.pathname;
  const pageTitle = path.startsWith("/orders/")
    ? "รายละเอียดออเดอร์"
    : path === "/" ||
        path === "/order" ||
        path === "/order/" ||
        path.startsWith("/cart")
      ? "รับออเดอร์ (POS)"
      : path.startsWith("/customer-requests")
        ? "คำขอ QR"
        : path.startsWith("/queue")
          ? "คิวทำออเดอร์"
          : path.startsWith("/history")
            ? "ประวัติออเดอร์"
            : path.startsWith("/reports")
              ? "รายงานยอดขาย"
              : path.startsWith("/expenses")
                ? "รายจ่ายและการจัดซื้อ"
                : path.startsWith("/products")
                  ? "จัดการสินค้า & โปรฯ"
                  : path.startsWith("/settings")
                    ? "ตั้งค่าร้าน"
                    : path.startsWith("/dev")
                      ? "โหมดผู้ดูแลระบบ (Dev)"
                      : "Greek & More";

  return (
    <div className="app-shell v4-app-shell">
      <aside className="sidebar v4-sidebar-nav" aria-label="เมนูหลัก">
        <NavLink className="brand" to={staffOrderPath}>
          <span className="brand-mark">G&amp;M</span>
          <span className="v4-brand-copy">
            <strong>Greek &amp; More</strong>
            <small>POS V4</small>
          </span>
        </NavLink>
        <nav className="v4-nav-groups" aria-label="หมวดหมู่เมนู">
          {navSections.map((section, sectionIndex) => (
            <div
              key={section.id}
              className="v4-nav-section"
              role="group"
              aria-labelledby={`v4-nav-section-${section.id}`}
            >
              {sectionIndex > 0 && (
                <hr className="v4-nav-divider" aria-hidden="true" />
              )}
              <span
                id={`v4-nav-section-${section.id}`}
                className="v4-nav-section-label"
              >
                {section.title}
              </span>
              <div className="v4-nav-section-items">
                {section.items.map(({ to, label, shortLabel, icon: Icon }) => {
                  const badge = badgeFor(to);
                  const isQueue = to === "/queue";
                  return (
                    <NavLink
                      key={to}
                      to={to}
                      className={({ isActive }) =>
                        `v4-nav-link${isQueue ? " is-queue-nav" : ""}${isActive || (to === staffOrderPath && location.pathname === "/") ? " active" : ""}`
                      }
                      aria-label={label}
                      title={label}
                    >
                      <span className="v4-nav-icon-wrap">
                        <Icon size={20} aria-hidden="true" />
                        {badge > 0 && (
                          <span
                            className={`v4-rail-badge${isQueue ? " is-purple" : ""}`}
                            aria-hidden="true"
                          >
                            {badge > 99 ? "99+" : badge}
                          </span>
                        )}
                      </span>
                      <span className="v4-nav-label-full">{label}</span>
                      <span className="v4-nav-label-short">{shortLabel}</span>
                      <PendingBadge count={badge} />
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <button
          type="button"
          className="logout v4-logout-btn"
          aria-label="ออกจากระบบ"
          title="ออกจากระบบ"
          onClick={() => void logout()}
        >
          <LogOut size={19} aria-hidden="true" />
          <span className="v4-nav-label-full">ออกจากระบบ</span>
        </button>
      </aside>

      <div className="content-shell v4-content-shell">
        <header className="topbar v4-topbar">
          <div className="v4-topbar-brand">
            <strong>{pageTitle}</strong>
            <span className={`v4-sync-pill ${syncStateClass}`} role="status">
              <i aria-hidden="true" />
              {syncLabel}
            </span>
          </div>
          <div className="v4-topbar-actions">
            <button
              type="button"
              className={`v4-sound-btn ${soundEnabled ? "is-on" : ""}`}
              aria-pressed={soundEnabled}
              aria-label={
                soundEnabled
                  ? "ปิดเสียงแจ้งเตือนออเดอร์"
                  : "เปิดเสียงแจ้งเตือนออเดอร์"
              }
              title={
                soundEnabled
                  ? "เปิดเสียงแจ้งเตือนอยู่ (แตะเพื่อปิด)"
                  : "ปิดเสียงแจ้งเตือนอยู่ (แตะเพื่อเปิด)"
              }
              onClick={toggleSound}
            >
              {soundEnabled ? (
                <Volume2 size={18} aria-hidden="true" />
              ) : (
                <VolumeX size={18} aria-hidden="true" />
              )}
              <span className="v4-sound-label">
                {soundEnabled ? "เสียงเปิด" : "เสียงปิด"}
              </span>
            </button>
            <NavLink
              to="/settings"
              className="v4-mobile-settings-btn"
              aria-label="ตั้งค่าร้าน"
              title="ตั้งค่าร้าน"
            >
              <Settings size={19} aria-hidden="true" />
            </NavLink>
          </div>
        </header>

        <main className="v4-main">{children}</main>

        <nav className="bottom-nav v4-bottom-nav" aria-label="เมนูหลักมือถือ">
          {mobileNav.map(({ to, shortLabel, label, icon: Icon }) => {
            const badge = badgeFor(to);
            const isQueue = to === "/queue";
            return (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  isActive || (to === staffOrderPath && location.pathname === "/")
                    ? "active"
                    : undefined
                }
                aria-label={label}
              >
                <span className="v4-nav-icon-wrap">
                  <Icon size={20} aria-hidden="true" />
                  {badge > 0 && (
                    <span
                      className={`v4-rail-badge${isQueue ? " is-purple" : ""}`}
                      aria-hidden="true"
                    >
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </span>
                <span>{shortLabel}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <StaffToastHost />
    </div>
  );
}
