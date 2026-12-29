import { CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import CashChangeModal from "../components/CashChangeModal";
import OrderDetailModal from "../components/OrderDetailModal";
import QueueOrderCard from "../components/QueueOrderCard";
import { money } from "../lib";
import { computeOrderCashDue } from "../reporting";
import { useCart, useData } from "../store";
import type { ShopOrder } from "../types";
import {
  clearCashSettlement,
  saveCashSettlement,
} from "../utils/posPreferences";
import { showStaffToast } from "../utils/staffToastBus";

export default function QueuePage() {
  const navigate = useNavigate();
  const {
    orders,
    products,
    optionGroups,
    promotions,
    packagingPricing,
    toppingAvailability,
    queueIncomplete,
    setOrderStatus,
  } = useData();
  const { editOrder } = useCart();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [checkedCups, setCheckedCups] = useState<Set<string>>(() => new Set());
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [cashTarget, setCashTarget] = useState<{
    order: ShopOrder;
    cashDue: number;
  } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const waiting = orders
    .filter((order) => order.status === "pending")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const detailOrder = detailOrderId
    ? orders.find((o) => o.id === detailOrderId) ?? null
    : null;

  const toggleCup = (cupKey: string) => {
    setCheckedCups((prev) => {
      const next = new Set(prev);
      if (next.has(cupKey)) next.delete(cupKey);
      else next.add(cupKey);
      return next;
    });
  };

  const checkAllCups = (order: ShopOrder) => {
    setCheckedCups((prev) => {
      const next = new Set(prev);
      order.items.forEach((item) => {
        for (let idx = 0; idx < item.quantity; idx += 1) {
          next.add(`${order.id}:${item.id}:${idx}`);
        }
      });
      return next;
    });
  };

  const clearOrderChecks = (orderId: string) => {
    setCheckedCups((prev) => {
      const next = new Set<string>();
      prev.forEach((key) => {
        if (!key.startsWith(`${orderId}:`)) next.add(key);
      });
      return next;
    });
  };

  const handleCompleteRequest = async (order: ShopOrder) => {
    if (busyOrderId) return;
    const cashDue = computeOrderCashDue(order);
    if (cashDue > 0) {
      setDetailOrderId(null);
      setCashTarget({ order, cashDue });
      return;
    }
    setBusyOrderId(order.id);
    try {
      await setOrderStatus(order.id, "completed");
      clearOrderChecks(order.id);
      setDetailOrderId(null);
      showStaffToast({
        message: `ปิดคิว ${order.queueNumber} เสร็จสิ้นแล้ว`,
        onUndo: () => setOrderStatus(order.id, "pending"),
      });
    } catch (reason) {
      showStaffToast({
        message:
          reason instanceof Error ? reason.message : "ปิดคิวไม่สำเร็จ",
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleConfirmCashComplete = async (
    cashReceived: number,
    cashChange: number,
  ) => {
    if (!cashTarget || busyOrderId) return;
    const { order, cashDue } = cashTarget;
    setBusyOrderId(order.id);
    try {
      await setOrderStatus(order.id, "completed");
      saveCashSettlement(order.id, {
        cashDue,
        cashReceived,
        cashChange,
        settledAt: new Date().toISOString(),
      });
      clearOrderChecks(order.id);
      setCashTarget(null);
      showStaffToast({
        message: `ปิดคิว ${order.queueNumber} แล้ว · เงินทอน ${money(cashChange)}`,
        onUndo: async () => {
          await setOrderStatus(order.id, "pending");
          clearCashSettlement(order.id);
        },
      });
    } catch (reason) {
      showStaffToast({
        message:
          reason instanceof Error ? reason.message : "ปิดคิวเงินสดไม่สำเร็จ",
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleCancelOrder = async (order: ShopOrder) => {
    if (busyOrderId) return;
    setBusyOrderId(order.id);
    try {
      await setOrderStatus(order.id, "cancelled");
      clearOrderChecks(order.id);
      setDetailOrderId(null);
      showStaffToast({
        message: `ยกเลิกคิว ${order.queueNumber} แล้ว`,
        onUndo: () => setOrderStatus(order.id, "pending"),
      });
    } catch (reason) {
      showStaffToast({
        message:
          reason instanceof Error ? reason.message : "ยกเลิกคิวไม่สำเร็จ",
      });
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleEditOrder = (order: ShopOrder) => {
    setDetailOrderId(null);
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
    <div className="page v4-queue-page">
      <div className="page-heading v4-page-heading">
        <div>
          <p className="eyebrow">Kitchen Display System</p>
          <h1>
            คิวทำออเดอร์{" "}
            <span className="count-bubble">{waiting.length}</span>
          </h1>
          <p>
            แตะชื่อ/หัวการ์ดเพื่อดูรายละเอียด · บิลเงินสดจะเปิดหน้าคำนวณเงินทอนก่อนปิดคิว
          </p>
        </div>
      </div>

      {queueIncomplete && (
        <p className="validation">
          แสดงคิวล่าสุดสูงสุด 50 รายการ อาจมีคิวเก่ากว่านี้
        </p>
      )}

      {!waiting.length ? (
        <div className="empty v4-empty-card">
          <CheckCircle2 size={44} color="#2f9e59" />
          <h2>จัดเตรียมครบทุกคิวแล้ว</h2>
          <p>ออเดอร์ใหม่จะปรากฏที่นี่อัตโนมัติ</p>
        </div>
      ) : (
        <section className="queue-grid v4-kds-grid">
          {waiting.map((order) => (
            <QueueOrderCard
              key={order.id}
              order={order}
              products={products}
              nowMs={nowMs}
              busy={busyOrderId === order.id}
              checkedCupKeys={checkedCups}
              onToggleCup={toggleCup}
              onCheckAll={checkAllCups}
              onComplete={(target) => void handleCompleteRequest(target)}
              onCancel={(target) => void handleCancelOrder(target)}
              onOpenDetail={(target) => setDetailOrderId(target.id)}
            />
          ))}
        </section>
      )}

      {detailOrder && (
        <OrderDetailModal
          order={detailOrder}
          products={products}
          busy={busyOrderId === detailOrder.id}
          onClose={() => setDetailOrderId(null)}
          onEdit={handleEditOrder}
          onComplete={(target) => void handleCompleteRequest(target)}
          onCancel={(target) => void handleCancelOrder(target)}
        />
      )}

      {cashTarget && (
        <CashChangeModal
          order={cashTarget.order}
          cashDue={cashTarget.cashDue}
          busy={busyOrderId === cashTarget.order.id}
          onClose={() => setCashTarget(null)}
          onConfirm={handleConfirmCashComplete}
        />
      )}
    </div>
  );
}
