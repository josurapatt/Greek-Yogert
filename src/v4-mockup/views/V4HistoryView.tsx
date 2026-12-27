import { Pencil, RotateCcw, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  formatThaiDateTime,
  money,
  orderChannels,
  orderPaymentLabel,
} from "../../lib";
import type { OrderChannel, ShopOrder } from "../../types";
import { V4_CHANNEL_META, useV4Mockup } from "../mockContext";
import V4OrderDetailModal from "./V4OrderDetailModal";

export default function V4HistoryView() {
  const navigate = useNavigate();
  const {
    orders,
    products,
    cashSettlements,
    setOrderStatus,
    startEditingOrder,
  } = useV4Mockup();
  const [query, setQuery] = useState("");
  const [channelFilter, setChannelFilter] = useState<OrderChannel | "all">(
    "all",
  );
  const [statusFilter, setStatusFilter] = useState<ShopOrder["status"] | "all">(
    "all",
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders
      .filter((o) => {
        if (channelFilter !== "all" && o.channel !== channelFilter)
          return false;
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

  const selected = selectedId
    ? orders.find((o) => o.id === selectedId) ?? null
    : null;

  return (
    <div className="v4-page">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">Immutable Order Snapshots</p>
          <h1>ประวัติออเดอร์</h1>
          <p>แตะการ์ดเพื่อดูรายละเอียดฉบับเต็ม · รองรับ &quot;นำกลับเข้าคิว&quot; และ &quot;แก้ไขออเดอร์&quot;</p>
        </div>
      </div>

      <div
        className="v4-card"
        style={{ display: "flex", gap: "0.55rem", flexWrap: "wrap" }}
      >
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
          onChange={(e) =>
            setChannelFilter(e.target.value as OrderChannel | "all")
          }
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
          const canRestore = order.status !== "pending";
          return (
            <div
              key={order.id}
              className="v4-history-card"
              role="button"
              tabIndex={0}
              onClick={() => setSelectedId(order.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setSelectedId(order.id);
                }
              }}
              aria-label={`เปิดรายละเอียดออเดอร์ ${order.queueNumber}`}
            >
              <strong style={{ fontSize: "1.15rem", color: "#57468f" }}>
                {order.queueNumber}
              </strong>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    flexWrap: "wrap",
                  }}
                >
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
                  {formatThaiDateTime(order.createdAt)} ·{" "}
                  {orderPaymentLabel(order)} ·{" "}
                  {order.items.reduce((s, i) => s + i.quantity, 0)} แก้ว
                </small>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.4rem",
                  flexWrap: "wrap",
                }}
              >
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
                <strong style={{ fontSize: "1.02rem", minWidth: 60, textAlign: "right" }}>
                  {money(order.total)}
                </strong>
                {canRestore && (
                  <button
                    type="button"
                    className="v4-btn v4-btn-secondary"
                    style={{ padding: "0 0.6rem", fontSize: "0.78rem" }}
                    aria-label={`นำกลับเข้าคิว ${order.queueNumber}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOrderStatus(order.id, "pending");
                    }}
                  >
                    <RotateCcw size={14} /> กลับคิว
                  </button>
                )}
                <button
                  type="button"
                  className="v4-btn v4-btn-secondary v4-btn-icon"
                  title="แก้ไขออเดอร์"
                  aria-label={`แก้ไขออเดอร์ ${order.queueNumber}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    startEditingOrder(order.id);
                    navigate("/v4-mockup");
                  }}
                >
                  <Pencil size={15} />
                </button>
              </div>
            </div>
          );
        })}
        {!filtered.length && (
          <div
            className="v4-card"
            style={{ textAlign: "center", padding: "2rem" }}
          >
            <p style={{ color: "#68627a" }}>ไม่พบออเดอร์ที่ตรงกับตัวกรอง</p>
          </div>
        )}
      </div>

      {selected && (
        <V4OrderDetailModal
          order={selected}
          products={products}
          cashSettlement={cashSettlements[selected.id]}
          onClose={() => setSelectedId(null)}
          onRestoreToQueue={
            selected.status !== "pending"
              ? (ord) => setOrderStatus(ord.id, "pending")
              : undefined
          }
          onEdit={(ord) => {
            startEditingOrder(ord.id);
            navigate("/v4-mockup");
          }}
        />
      )}
    </div>
  );
}
