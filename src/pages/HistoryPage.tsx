import { Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { useNavigate } from "react-router-dom";
import HistoryOrderCard from "../components/HistoryOrderCard";
import OrderDetailModal from "../components/OrderDetailModal";
import { db } from "../firebase";
import { filterHistoryOrders, type HistoryPaymentFilter } from "../history";
import { loadHistoryPage } from "../staffFirestore";
import { useCart, useData } from "../store";
import type { OrderChannel, ShopOrder } from "../types";
import { clearCashSettlement } from "../utils/posPreferences";
import { showStaffToast } from "../utils/staffToastBus";

export default function HistoryPage() {
  const navigate = useNavigate();
  const {
    orders: localOrders,
    products,
    optionGroups,
    promotions,
    packagingPricing,
    toppingAvailability,
    setOrderStatus,
  } = useData();
  const { editOrder } = useCart();

  const [queryText, setQueryText] = useState("");
  const [date, setDate] = useState("");
  const [status, setStatus] = useState<"all" | "completed" | "cancelled">(
    "all",
  );
  const [paymentMethod, setPaymentMethod] =
    useState<HistoryPaymentFilter>("all");
  const [channelFilter, setChannelFilter] = useState<"all" | OrderChannel>(
    "all",
  );
  const [orders, setOrders] = useState<ShopOrder[]>(() =>
    db ? [] : localOrders,
  );
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(Boolean(db));
  const [error, setError] = useState("");
  const [detailOrder, setDetailOrder] = useState<ShopOrder | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (db) return;
    setOrders(localOrders);
  }, [localOrders]);

  useEffect(() => {
    if (!db) return;
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setError("");
    void loadHistoryPage(db, { status, businessDate: date || undefined })
      .then((page) => {
        if (!mountedRef.current || reqId !== requestSeqRef.current) return;
        setOrders(page.rows);
        setCursor(page.cursor);
        setHasMore(page.hasMore);
      })
      .catch(() => {
        if (!mountedRef.current || reqId !== requestSeqRef.current) return;
        setOrders([]);
        setCursor(null);
        setHasMore(false);
        setError("เปิดประวัติออเดอร์ไม่สำเร็จ");
      })
      .finally(() => {
        if (!mountedRef.current || reqId !== requestSeqRef.current) return;
        setLoading(false);
      });
  }, [date, status]);

  const rows = useMemo(
    () =>
      filterHistoryOrders(orders, {
        query: queryText,
        date,
        status,
        paymentMethod,
      }).filter(
        (order) => channelFilter === "all" || order.channel === channelFilter,
      ),
    [orders, queryText, date, status, paymentMethod, channelFilter],
  );

  const loadMore = async () => {
    if (!db || !cursor || loading) return;
    const reqId = requestSeqRef.current;
    try {
      setLoading(true);
      const page = await loadHistoryPage(db, {
        status,
        businessDate: date || undefined,
        cursor,
      });
      if (!mountedRef.current || reqId !== requestSeqRef.current) return;
      setOrders((current) => [
        ...current,
        ...page.rows.filter(
          (row) => !current.some((existing) => existing.id === row.id),
        ),
      ]);
      setCursor(page.cursor);
      setHasMore(page.hasMore);
    } catch {
      if (!mountedRef.current || reqId !== requestSeqRef.current) return;
      setError("เปิดหน้าประวัติเพิ่มไม่สำเร็จ");
    } finally {
      if (mountedRef.current && reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const handleRestoreToQueue = async (order: ShopOrder) => {
    if (busyId) return;
    const prevStatus = order.status;
    setBusyId(order.id);
    try {
      await setOrderStatus(order.id, "pending");
      clearCashSettlement(order.id);
      setDetailOrder(null);
      if (db) {
        setOrders((current) => current.filter((row) => row.id !== order.id));
      }
      showStaffToast({
        message: `นำออเดอร์ ${order.queueNumber} กลับเข้าคิวแล้ว`,
        onUndo: async () => {
          await setOrderStatus(order.id, prevStatus);
          if (db) {
            setOrders((current) =>
              current.some((row) => row.id === order.id)
                ? current
                : [order, ...current],
            );
          }
        },
      });
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "นำออเดอร์กลับเข้าคิวไม่สำเร็จ",
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleEditOrder = (order: ShopOrder) => {
    setDetailOrder(null);
    editOrder(
      order,
      products,
      toppingAvailability,
      optionGroups,
      promotions,
      packagingPricing,
    );
    navigate("/order");
  };

  return (
    <div className="page">
      <div className="page-heading v4-page-heading">
        <div>
          <p className="eyebrow">ค้นหาและเรียกคืนได้</p>
          <h1>ประวัติออเดอร์</h1>
          <p>แตะออเดอร์เพื่อดูรายละเอียดฉบับเต็ม นำกลับเข้าคิว หรือแก้ไขได้ทันที</p>
        </div>
      </div>

      <section className="v4-card v4-history-filters" aria-label="ตัวกรองประวัติออเดอร์">
        <div className="v4-history-search-wrap">
          <Search size={17} aria-hidden="true" />
          <input
            type="text"
            aria-label="ค้นหาประวัติออเดอร์"
            placeholder="ค้นหาคิว ชื่อลูกค้า หรือเลขออเดอร์…"
            value={queryText}
            onChange={(event) => setQueryText(event.target.value)}
          />
        </div>
        <select
          aria-label="ช่องทางการขาย"
          value={channelFilter}
          onChange={(event) =>
            setChannelFilter(event.target.value as "all" | OrderChannel)
          }
        >
          <option value="all">ทุกช่องทาง</option>
          <option value="หน้าร้าน">หน้าร้าน</option>
          <option value="Openchat">OpenChat</option>
          <option value="Lineman">LINE MAN</option>
          <option value="Grab">Grab</option>
        </select>
        <select
          aria-label="สถานะออเดอร์"
          value={status}
          onChange={(event) => setStatus(event.target.value as typeof status)}
        >
          <option value="all">ทุกสถานะ</option>
          <option value="completed">เสร็จสิ้น</option>
          <option value="cancelled">ยกเลิก</option>
        </select>
        <input
          type="date"
          aria-label="วันที่ออเดอร์"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <select
          aria-label="วิธีชำระเงิน"
          value={paymentMethod}
          onChange={(event) =>
            setPaymentMethod(event.target.value as HistoryPaymentFilter)
          }
        >
          <option value="all">ทุกวิธีชำระเงิน</option>
          <option value="สด">สด</option>
          <option value="โอน">โอน</option>
          <option value="โครงการ">โครงการ</option>
          <option value="Platform">Platform</option>
          <option value="missing">ไม่ระบุ</option>
        </select>
      </section>

      {hasMore && (
        <p className="notice">
          กำลังแสดงข้อมูลเป็นหน้า การค้นหาจะครอบคลุมเฉพาะหน้าที่โหลดแล้ว
        </p>
      )}
      {error && <p className="validation">{error}</p>}

      <section className="v4-history-list">
        {rows.map((order) => (
          <HistoryOrderCard
            key={order.id}
            order={order}
            onOpenDetail={(target) => setDetailOrder(target)}
            onRestoreToQueue={(target) => void handleRestoreToQueue(target)}
            onEditOrder={handleEditOrder}
          />
        ))}
        {!rows.length && !loading && (
          <div className="empty">
            <h2>ไม่พบออเดอร์</h2>
            <p>ลองเปลี่ยนคำค้นหา วันที่ สถานะ หรือวิธีชำระเงิน</p>
          </div>
        )}
      </section>

      {hasMore && (
        <button
          type="button"
          className="secondary"
          disabled={loading}
          onClick={() => void loadMore()}
        >
          {loading ? "กำลังโหลด…" : "โหลดเพิ่ม 50 รายการ"}
        </button>
      )}

      {detailOrder && (
        <OrderDetailModal
          order={detailOrder}
          products={products}
          busy={busyId === detailOrder.id}
          onClose={() => setDetailOrder(null)}
          onRestoreToQueue={(target) => void handleRestoreToQueue(target)}
          onEdit={handleEditOrder}
        />
      )}
    </div>
  );
}
