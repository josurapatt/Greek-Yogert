import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import OrderItemSummary from "../components/OrderItemSummary";
import {
  confirmCustomerRequestTransaction,
  rejectCustomerRequestTransaction,
  requestIsStillPending,
} from "../customerRequestActions";
import {
  customerPaymentMethods,
  waitingForShop,
  type StaffPaymentAllocation,
} from "../customerOrder";
import {
  customerConfirmationFailureMessage,
  logCustomerConfirmationFailure,
  paymentRequiredMessage,
} from "../customerConfirmationUx";
import { db } from "../firebase";
import { formatThaiDateTime, money } from "../lib";
import { useAuth, useData } from "../store";
import type { CustomerOrderRequest, StaffPaymentMethod } from "../types";
import { customerQrStaffLabel } from "@runtime-config";
import { getCustomerRequestById } from "../staffFirestore";

export default function CustomerRequestDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { customerRequests, dismissCustomerRequest } = useData();
  const [loadedRequest, setLoadedRequest] =
    useState<CustomerOrderRequest | null>(null);
  const [loadingRequest, setLoadingRequest] = useState(Boolean(db));
  const cachedRequest = customerRequests.find((entry) => entry.id === id);
  const request = cachedRequest ?? loadedRequest;
  const [payments, setPayments] = useState<
    Record<string, StaffPaymentMethod | undefined>
  >({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paymentAttempted, setPaymentAttempted] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const complete = useMemo(
    () => Boolean(request?.items.every((item) => payments[item.id])),
    [payments, request],
  );

  useEffect(() => {
    setLoadedRequest(null);
    setError("");
    setPaymentAttempted(false);
    setPayments({});
    setRejectOpen(false);
    setRejectReason("");
  }, [id]);

  useEffect(() => {
    if (!db || !id || cachedRequest) {
      setLoadingRequest(false);
      return;
    }
    let active = true;
    const firestore = db;
    setLoadingRequest(true);
    void getCustomerRequestById(firestore, id)
      .then((value) => active && setLoadedRequest(value))
      .catch(() => active && setError("เปิดคำขอไม่สำเร็จ"))
      .finally(() => active && setLoadingRequest(false));
    return () => {
      active = false;
    };
  }, [cachedRequest, id]);

  const reconcile = async () => {
    if (db && id && !(await requestIsStillPending(db, id))) {
      dismissCustomerRequest(id);
      return true;
    }
    return false;
  };

  if (loadingRequest && !request)
    return (
      <div className="page narrow">
        <p>กำลังเปิดคำขอ…</p>
      </div>
    );
  if (!request)
    return (
      <div className="page narrow">
        <Link className="back-link" to="/customer-requests">
          <ArrowLeft /> กลับคำขอลูกค้า
        </Link>
        {error ? (
          <p className="validation">{error}</p>
        ) : (
          <div className="empty">ไม่พบคำขอที่รอยืนยัน</div>
        )}
      </div>
    );

  const confirm = async () => {
    if (!db || !id || busy) return;
    setPaymentAttempted(true);
    if (!complete) {
      setError("");
      return;
    }
    try {
      setBusy(true);
      setError("");
      await confirmCustomerRequestTransaction(
        db,
        id,
        payments as StaffPaymentAllocation,
        user?.uid,
      );
      dismissCustomerRequest(id);
      navigate("/queue");
    } catch (cause) {
      try {
        await reconcile();
      } catch {
        console.error("Customer request reconciliation failed", {
          requestId: id,
        });
      }
      logCustomerConfirmationFailure(id, cause);
      setError(customerConfirmationFailureMessage(cause));
    } finally {
      setBusy(false);
    }
  };

  const confirmReject = async () => {
    if (!db || !id || busy) return;
    const reason = rejectReason.trim() ? rejectReason.trim() : undefined;
    try {
      setBusy(true);
      setError("");
      await rejectCustomerRequestTransaction(db, id, reason, user?.uid);
      dismissCustomerRequest(id);
      navigate("/customer-requests");
    } catch (cause) {
      try {
        await reconcile();
      } catch {
        console.error("Customer request reconciliation failed", {
          requestId: id,
        });
      }
      setError(cause instanceof Error ? cause.message : "ปฏิเสธไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page narrow">
      <Link className="back-link" to="/customer-requests">
        <ArrowLeft /> กลับคำขอลูกค้า
      </Link>
      <section className="v4-request-card">
        <div className="v4-request-card-head">
          <div>
            <p className="v4-eyebrow">{customerQrStaffLabel}</p>
            <div className="v4-request-title-line">
              <h1>{request.customerName || "ลูกค้าทั่วไป"}</h1>
              <span className="v4-badge v4-badge-amber">{request.status}</span>
              <span className="v4-badge v4-badge-purple">{request.id}</span>
            </div>
            <small className="muted">
              {formatThaiDateTime(request.createdAt)} • {request.itemCount} รายการ
            </small>
          </div>
          <div className="order-total">
            <span>ยอดสุทธิ</span>
            <strong className="v4-request-total">{money(request.total)}</strong>
          </div>
        </div>

        {request.customerNote && (
          <div className="v4-request-note">หมายเหตุ: {request.customerNote}</div>
        )}

        <div className="detail-items">
          <h2>รายการและวิธีชำระเงิน</h2>
          {request.items.map((item) => (
            <article key={item.id}>
              <span className="item-qty">{item.quantity}</span>
              <div>
                <OrderItemSummary item={item} />
                <strong>
                  {money(item.lineTotal ?? item.unitPrice * item.quantity)}
                </strong>
                <label>
                  วิธีชำระเงิน
                  <select
                    aria-label={`วิธีชำระเงิน ${item.productName}`}
                    aria-invalid={
                      paymentAttempted && !payments[item.id] ? true : undefined
                    }
                    aria-describedby={
                      paymentAttempted && !payments[item.id]
                        ? "customer-request-payment-error"
                        : undefined
                    }
                    value={payments[item.id] ?? ""}
                    onChange={(event) =>
                      setPayments((rows) => ({
                        ...rows,
                        [item.id]: event.target.value as StaffPaymentMethod,
                      }))
                    }
                  >
                    <option value="">เลือกวิธีชำระเงิน</option>
                    {customerPaymentMethods.map((method) => (
                      <option value={method} key={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </article>
          ))}
        </div>

        {paymentAttempted && !complete && (
          <p
            className="validation"
            id="customer-request-payment-error"
            role="alert"
          >
            {paymentRequiredMessage}
          </p>
        )}
        {error && (
          <p className="validation" role="alert">
            {error}
          </p>
        )}

        <div className="v4-request-actions">
          <button
            type="button"
            className="v4-btn v4-btn-danger"
            disabled={busy || request.status !== waitingForShop}
            onClick={() => setRejectOpen((prev) => !prev)}
          >
            <XCircle size={17} /> ปฏิเสธ
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-success"
            disabled={busy || request.status !== waitingForShop}
            onClick={() => void confirm()}
          >
            <CheckCircle2 size={18} /> ยืนยันและสร้างคิว
          </button>
        </div>

        {rejectOpen && (
          <div className="v4-inline-reject-box">
            <input
              type="text"
              maxLength={200}
              aria-label="เหตุผลที่ปฏิเสธ (ไม่บังคับ)"
              placeholder="ระบุเหตุผลที่ปฏิเสธ (ไม่บังคับ)"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
            <button
              type="button"
              className="v4-btn v4-btn-danger"
              disabled={busy || request.status !== waitingForShop}
              onClick={() => void confirmReject()}
            >
              ยืนยันปฏิเสธ
            </button>
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              disabled={busy}
              onClick={() => setRejectOpen(false)}
            >
              ยกเลิก
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
