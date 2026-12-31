import {
  ArrowLeft,
  Ban,
  Banknote,
  CheckCircle2,
  Pencil,
  RotateCcw,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import CashChangeModal from "../components/CashChangeModal";
import ToppingPackagingDetails from "../components/ToppingPackagingDetails";
import { db } from "../firebase";
import {
  channelLabels,
  formatThaiDateTime,
  money,
  orderPaymentLabel,
  paymentMethodLabel,
} from "../lib";
import { updateOrderStatusAndNavigate } from "../orderActions";
import { computeOrderCashDue } from "../reporting";
import { orderDetailBackPath } from "../routes";
import { getOrderById } from "../staffFirestore";
import { useCart, useData } from "../store";
import type { ShopOrder } from "../types";
import {
  clearCashSettlement,
  getCashSettlement,
  saveCashSettlement,
} from "../utils/posPreferences";
import { showStaffToast } from "../utils/staffToastBus";

export default function OrderDetailPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const {
    orders,
    products,
    optionGroups,
    promotions,
    packagingPricing,
    toppingAvailability,
    setOrderStatus,
  } = useData();
  const { editOrder } = useCart();
  const navigate = useNavigate();
  const mountedRef = useRef(true);
  const actionLockRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadedOrder, setLoadedOrder] = useState<ShopOrder | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(Boolean(db));
  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [, setSettlementVersion] = useState(0);

  const cachedOrder = orders.find((entry) => entry.id === id);
  const order = cachedOrder ?? loadedOrder;
  const liveCashDue = order ? computeOrderCashDue(order) : 0;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setLoadedOrder(null);
    setError("");
    setCashModalOpen(false);
  }, [id]);

  useEffect(() => {
    if (
      cashModalOpen &&
      (!order || order.status !== "pending" || liveCashDue <= 0)
    ) {
      setCashModalOpen(false);
    }
  }, [cashModalOpen, order, liveCashDue]);

  useEffect(() => {
    if (!db || !id || cachedOrder) {
      setLoadingOrder(false);
      return;
    }
    let active = true;
    setLoadingOrder(true);
    void getOrderById(db, id)
      .then((value) => active && setLoadedOrder(value))
      .catch(() => active && setError("เปิดออเดอร์ไม่สำเร็จ"))
      .finally(() => active && setLoadingOrder(false));
    return () => {
      active = false;
    };
  }, [cachedOrder, id]);

  if (loadingOrder && !order)
    return (
      <div className="page">
        <p>กำลังเปิดออเดอร์…</p>
      </div>
    );
  if (!order)
    return (
      <div className="page">
        <div className="empty">
          {error && <p className="validation">{error}</p>}
          <h2>ไม่พบออเดอร์</h2>
          <Link className="primary" to="/queue">
            กลับไปหน้าคิว
          </Link>
        </div>
      </div>
    );

  const cashSettlement = getCashSettlement(order.id);
  const originalSubtotal =
    order.originalSubtotal ??
    order.items.reduce(
      (sum, item) =>
        sum + (item.originalUnitPrice ?? item.unitPrice) * item.quantity,
      0,
    );
  const promoDiscountTotal =
    order.promoDiscountTotal ??
    order.items.reduce(
      (sum, item) => sum + (item.discountAmount ?? 0) * item.quantity,
      0,
    );
  const totalDiscount = promoDiscountTotal + (order.discount || 0);

  const restoreSettlement = (
    orderId: string,
    previousSettlement: ReturnType<typeof getCashSettlement>,
  ) => {
    if (previousSettlement) {
      saveCashSettlement(orderId, previousSettlement);
    } else {
      clearCashSettlement(orderId);
    }
    if (mountedRef.current) {
      setSettlementVersion((version) => version + 1);
    }
  };

  const changeStatus = async (status: typeof order.status) => {
    if (actionLockRef.current || busy) return;
    if (status === "completed" && order.status !== "pending") return;
    actionLockRef.current = true;
    setBusy(true);
    setError("");
    try {
      const previousStatus = order.status;
      const previousSettlement = getCashSettlement(order.id);
      await updateOrderStatusAndNavigate(
        order.id,
        status,
        setOrderStatus,
        navigate,
      );
      if (status === "pending") clearCashSettlement(order.id);
      showStaffToast({
        message:
          status === "completed"
            ? `ปิดคิว ${order.queueNumber} เรียบร้อย`
            : status === "pending"
              ? `นำ ${order.queueNumber} กลับเข้าคิวแล้ว`
              : `ยกเลิก ${order.queueNumber} แล้ว`,
        onUndo: async () => {
          await setOrderStatus(order.id, previousStatus);
          restoreSettlement(order.id, previousSettlement);
        },
      });
    } catch (reason) {
      if (mountedRef.current) {
        setError(
          reason instanceof Error ? reason.message : "อัปเดตสถานะไม่สำเร็จ",
        );
      }
    } finally {
      actionLockRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleReadyClick = () => {
    if (actionLockRef.current || busy || order.status !== "pending") return;
    const cashDue = computeOrderCashDue(order);
    if (cashDue > 0) {
      setCashModalOpen(true);
      return;
    }
    void changeStatus("completed");
  };

  const handleConfirmCashComplete = async (
    cashReceived: number,
    _cashChange: number,
  ) => {
    if (actionLockRef.current || busy || !cashModalOpen) return;
    if (order.status !== "pending") {
      setCashModalOpen(false);
      setError("ออเดอร์นี้ไม่ได้อยู่ในสถานะรอจัดเตรียมแล้ว");
      return;
    }
    const due = computeOrderCashDue(order);
    if (due <= 0) {
      setCashModalOpen(false);
      setError("ยอดเงินสดของออเดอร์นี้เปลี่ยนแปลงแล้ว กรุณาตรวจสอบอีกครั้ง");
      return;
    }
    if (cashReceived < due) {
      setError("ยอดเงินสดที่รับมาน้อยกว่ายอดล่าสุด กรุณากรอกใหม่");
      return;
    }
    const liveCashChange = cashReceived - due;
    const previousStatus = order.status;
    const previousSettlement = getCashSettlement(order.id);
    actionLockRef.current = true;
    setBusy(true);
    setError("");
    try {
      await updateOrderStatusAndNavigate(
        order.id,
        "completed",
        setOrderStatus,
        navigate,
      );
      saveCashSettlement(order.id, {
        cashDue: due,
        cashReceived,
        cashChange: liveCashChange,
        settledAt: new Date().toISOString(),
      });
      if (mountedRef.current) setCashModalOpen(false);
      showStaffToast({
        message: `ปิดคิว ${order.queueNumber} แล้ว · เงินทอน ${money(liveCashChange)}`,
        onUndo: async () => {
          await setOrderStatus(order.id, previousStatus);
          restoreSettlement(order.id, previousSettlement);
        },
      });
    } catch (reason) {
      if (mountedRef.current) {
        setError(
          reason instanceof Error ? reason.message : "ปิดคิวเงินสดไม่สำเร็จ",
        );
      }
    } finally {
      actionLockRef.current = false;
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleEdit = () => {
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
    <div className="page narrow">
      <Link className="back-link" to={orderDetailBackPath(order.status)}>
        <ArrowLeft /> กลับ
      </Link>
      {params.get("created") && (
        <div className="success-banner">
          <CheckCircle2 />
          <div>
            <strong>รับออเดอร์เรียบร้อย</strong>
            <span>คิว {order.queueNumber} ถูกส่งไปหน้าจัดเตรียมแล้ว</span>
          </div>
        </div>
      )}
      <section className="order-detail">
        <header>
          <div>
            <p className="eyebrow">เลขคิว</p>
            <h1>{order.queueNumber}</h1>
            <span className={`status ${order.status}`}>
              {order.status === "pending"
                ? "รอจัดเตรียม"
                : order.status === "completed"
                  ? "เสร็จสิ้น"
                  : "ยกเลิก"}
            </span>
          </div>
          <div className="order-total">
            <span>ยอดสุทธิ</span>
            <strong>{money(order.total)}</strong>
          </div>
        </header>
        <div className="detail-meta">
          <p>
            <span>เลขออเดอร์</span>
            <b>{order.id}</b>
          </p>
          <p>
            <span>ลูกค้า</span>
            <b>{order.customerName}</b>
          </p>
          <p>
            <span>ช่องทาง</span>
            <b>{channelLabels[order.channel] ?? order.channel}</b>
          </p>
          <p>
            <span>ชำระเงิน</span>
            <b>{orderPaymentLabel(order)}</b>
          </p>
          <p>
            <span>เวลาสั่ง</span>
            <b>{formatThaiDateTime(order.createdAt)}</b>
          </p>
          <p>
            <span>เวลาเสร็จ</span>
            <b>
              {order.completedAt
                ? formatThaiDateTime(order.completedAt)
                : order.status === "pending"
                  ? "กำลังทำ"
                  : "-"}
            </b>
          </p>
        </div>

        {cashSettlement && (
          <div className="v4-detail-cash-banner">
            <Banknote size={18} />
            <span>
              รับเงินสด <strong>{money(cashSettlement.cashReceived)}</strong> •
              เงินทอน <strong>{money(cashSettlement.cashChange)}</strong>
            </span>
          </div>
        )}

        <div className="detail-items">
          <h2>รายการสินค้า</h2>
          {order.items.map((item) => {
            const product = products.find((p) => p.id === item.productId);
            const descLines = product?.description?.filter(Boolean) ?? [];
            const origUnit = item.originalUnitPrice ?? item.unitPrice;
            const lineDiscount = (item.discountAmount ?? 0) * item.quantity;
            const lineOrig = origUnit * item.quantity;
            const lineFinal = item.lineTotal ?? item.unitPrice * item.quantity;
            return (
              <article key={item.id}>
                <span className="item-qty">{item.quantity}×</span>
                <div>
                  <h3>{item.productName}</h3>
                  {descLines.length > 0 && (
                    <div className="v4-desc-chips">
                      {descLines.map((line) => (
                        <span className="v4-desc-chip" key={line}>
                          • {line}
                        </span>
                      ))}
                    </div>
                  )}
                  {(item.selectedOptions?.length ?? 0) > 0 && (
                    <p>{item.selectedOptions.join(" • ")}</p>
                  )}
                  <ToppingPackagingDetails item={item} />
                  {item.priceBreakdown && (
                    <small>
                      ราคาหลัก {money(item.priceBreakdown.basePrice)}
                      {item.priceBreakdown.premiumIncludedSurcharge > 0 &&
                        ` • พรีเมียม +${money(item.priceBreakdown.premiumIncludedSurcharge)}`}
                      {item.priceBreakdown.extraToppingCharges > 0 &&
                        ` • เพิ่มพิเศษ +${money(item.priceBreakdown.extraToppingCharges)}`}
                    </small>
                  )}
                  <small>
                    ราคาเต็ม {money(lineOrig)}
                    {lineDiscount > 0 ? ` • ส่วนลด -${money(lineDiscount)}` : ""}
                  </small>
                  {item.paymentMethod && (
                    <small>ชำระ {paymentMethodLabel(item.paymentMethod)}</small>
                  )}
                </div>
                <strong>{money(lineFinal)}</strong>
              </article>
            );
          })}
        </div>
        <div className="totals detail-totals">
          <p>
            <span>ยอดสินค้ารวม</span>
            <b>{money(originalSubtotal)}</b>
          </p>
          <p className="promo-saving-row">
            <span>ยอดส่วนลดรวม</span>
            <b>{totalDiscount > 0 ? `-${money(totalDiscount)}` : money(0)}</b>
          </p>
          <p className="grand">
            <span>ยอดสุทธิรวม</span>
            <b>{money(order.total)}</b>
          </p>
        </div>
      </section>
      <section className="detail-actions">
        <button className="secondary" disabled={busy} onClick={handleEdit}>
          <Pencil /> แก้ไขออเดอร์
        </button>
        {order.status === "pending" && (
          <>
            <button
              className="danger"
              disabled={busy}
              onClick={() => void changeStatus("cancelled")}
            >
              <Ban /> ยกเลิกออเดอร์
            </button>
            <button
              className="v4-btn v4-btn-success"
              disabled={busy}
              onClick={handleReadyClick}
            >
              <CheckCircle2 /> รายการพร้อมส่ง / เสร็จสิ้น
            </button>
          </>
        )}
        {order.status !== "pending" && (
          <button
            className="primary"
            disabled={busy}
            onClick={() => void changeStatus("pending")}
          >
            <RotateCcw /> นำกลับเข้าคิว
          </button>
        )}
      </section>
      {error && <p className="validation">{error}</p>}

      {cashModalOpen && order.status === "pending" && liveCashDue > 0 && (
        <CashChangeModal
          order={order}
          cashDue={liveCashDue}
          busy={busy}
          onClose={() => setCashModalOpen(false)}
          onConfirm={handleConfirmCashComplete}
        />
      )}
    </div>
  );
}
