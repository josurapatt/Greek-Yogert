import { CheckCircle2, Search, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { db } from "../firebase";
import { customerPaymentMethods } from "../customerOrder";
import { formatThaiDateTime, money } from "../lib";
import { useAuth, useData } from "../store";
import {
  confirmCustomerRequestTransaction,
  rejectCustomerRequestTransaction,
  requestIsStillPending,
} from "../customerRequestActions";
import type { CustomerOrderRequest, StaffPaymentMethod } from "../types";
import { pendingCustomerRequests } from "../customerRequests";
import OrderItemSummary from "../components/OrderItemSummary";
import { customerQrStaffLabel } from "@runtime-config";
import {
  customerConfirmationFailureMessage,
  logCustomerConfirmationFailure,
} from "../customerConfirmationUx";

export default function CustomerRequestsPage() {
  const { user } = useAuth();
  const {
    customerRequests: requests,
    customerRequestsIncomplete,
    dismissCustomerRequest,
  } = useData();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "named" | "with-note">("all");
  const [page, setPage] = useState(1);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>(
    {},
  );

  const confirm = async (
    request: CustomerOrderRequest,
    paymentMethod: StaffPaymentMethod,
  ) => {
    if (!db || busy) return;
    try {
      setBusy(request.id);
      await confirmCustomerRequestTransaction(
        db,
        request.id,
        paymentMethod,
        user?.uid,
      );
      dismissCustomerRequest(request.id);
      setMessage("ยืนยันคำขอและสร้างคิวแล้ว");
    } catch (cause) {
      try {
        if (db && !(await requestIsStillPending(db, request.id)))
          dismissCustomerRequest(request.id);
      } catch {
        console.error("Customer request reconciliation failed", {
          requestId: request.id,
        });
      }
      logCustomerConfirmationFailure(request.id, cause);
      setMessage(customerConfirmationFailureMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  const confirmReject = async (request: CustomerOrderRequest) => {
    if (!db || busy) return;
    const rawReason = rejectReasons[request.id]?.trim();
    const reason = rawReason ? rawReason : undefined;
    try {
      setBusy(request.id);
      await rejectCustomerRequestTransaction(db, request.id, reason, user?.uid);
      dismissCustomerRequest(request.id);
      setRejectingId(null);
      setMessage("ปฏิเสธคำขอแล้ว");
    } catch (cause) {
      try {
        if (db && !(await requestIsStillPending(db, request.id)))
          dismissCustomerRequest(request.id);
      } catch {
        console.error("Customer request reconciliation failed", {
          requestId: request.id,
        });
      }
      setMessage(cause instanceof Error ? cause.message : "ปฏิเสธไม่สำเร็จ");
    } finally {
      setBusy(null);
    }
  };

  const pending = useMemo(() => pendingCustomerRequests(requests), [requests]);
  const filteredPending = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("th");
    return pending.filter((request) => {
      if (filter === "named" && !request.customerName?.trim()) return false;
      if (filter === "with-note" && !request.customerNote?.trim()) return false;
      if (!needle) return true;
      return [request.id, request.customerName, request.customerNote]
        .filter(Boolean)
        .some((value) =>
          String(value).toLocaleLowerCase("th").includes(needle),
        );
    });
  }, [filter, pending, query]);
  const pageSize = 12;
  const pageCount = Math.max(1, Math.ceil(filteredPending.length / pageSize));
  const visiblePending = filteredPending.slice(
    (page - 1) * pageSize,
    page * pageSize,
  );

  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  return (
    <div className="page">
      <div className="page-heading v4-page-heading">
        <div>
          <p className="eyebrow">{customerQrStaffLabel}</p>
          <h1>
            คำขอจากลูกค้า{" "}
            <span className="count-bubble">{pending.length}</span>
          </h1>
          <p>คำขอจะได้รับเลขคิวเมื่อร้านยืนยันเท่านั้น</p>
        </div>
      </div>

      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {customerRequestsIncomplete && (
        <p className="validation">
          แสดงคำขอที่รอล่าสุดแบบจำกัด อาจมีคำขอเก่ากว่านี้ กรุณาตรวจสอบตัวชี้วัด
        </p>
      )}
      {pending.length > 0 && (
        <div className="filters customer-request-filters">
          <label className="search">
            <Search aria-hidden="true" />
            <input
              aria-label="ค้นหาคำขอ"
              placeholder="ค้นหาชื่อลูกค้า หมายเหตุ หรือรหัสคำขอ"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label>
            <select
              aria-label="กรองคำขอ"
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value as typeof filter);
                setPage(1);
              }}
            >
              <option value="all">คำขอทั้งหมด</option>
              <option value="named">มีชื่อลูกค้า</option>
              <option value="with-note">มีหมายเหตุ</option>
            </select>
          </label>
        </div>
      )}
      {!pending.length ? (
        <div className="empty">ไม่มีคำขอที่รอยืนยัน</div>
      ) : !filteredPending.length ? (
        <div className="empty">ไม่พบคำขอที่ตรงกับการค้นหาและตัวกรอง</div>
      ) : (
        <>
          <section className="v4-request-list">
            {visiblePending.map((request) => {
              const isRejectOpen = rejectingId === request.id;
              return (
                <article className="v4-request-card" key={request.id}>
                  <div className="v4-request-card-head">
                    <div>
                      <div className="v4-request-title-line">
                        <h2>
                          <Link to={`/customer-requests/${request.id}`}>
                            {request.customerName || "ลูกค้าทั่วไป"}
                          </Link>
                        </h2>
                        <span className="v4-badge v4-badge-amber">
                          รอร้านยืนยัน
                        </span>
                        <span className="v4-badge v4-badge-purple">
                          {request.id}
                        </span>
                      </div>
                      <small className="muted">
                        {formatThaiDateTime(request.createdAt)} •{" "}
                        {request.itemCount} รายการ
                      </small>
                    </div>
                    <strong className="v4-request-total">
                      {money(request.total)}
                    </strong>
                  </div>

                  {request.customerNote && (
                    <div className="v4-request-note">
                      หมายเหตุ: {request.customerNote}
                    </div>
                  )}

                  <div className="v4-request-items">
                    {request.items.map((item) => (
                      <OrderItemSummary item={item} key={item.id} />
                    ))}
                  </div>

                  <div className="v4-request-actions">
                    <Link
                      className="v4-btn v4-btn-secondary"
                      to={`/customer-requests/${request.id}`}
                    >
                      ดูรายละเอียด
                    </Link>
                    {customerPaymentMethods.map((method) => (
                      <button
                        type="button"
                        className="v4-btn v4-btn-success"
                        disabled={busy === request.id}
                        key={method}
                        onClick={() => void confirm(request, method)}
                      >
                        <CheckCircle2 size={16} /> ยืนยัน • {method}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="v4-btn v4-btn-danger"
                      disabled={busy === request.id}
                      onClick={() =>
                        setRejectingId((prev) =>
                          prev === request.id ? null : request.id,
                        )
                      }
                    >
                      <XCircle size={16} /> ปฏิเสธ
                    </button>
                  </div>

                  {isRejectOpen && (
                    <div className="v4-inline-reject-box">
                      <input
                        type="text"
                        maxLength={200}
                        aria-label="เหตุผลที่ปฏิเสธ (ไม่บังคับ)"
                        placeholder="ระบุเหตุผลที่ปฏิเสธ (ไม่บังคับ)"
                        value={rejectReasons[request.id] ?? ""}
                        onChange={(e) =>
                          setRejectReasons((prev) => ({
                            ...prev,
                            [request.id]: e.target.value,
                          }))
                        }
                      />
                      <button
                        type="button"
                        className="v4-btn v4-btn-danger"
                        disabled={busy === request.id}
                        onClick={() => void confirmReject(request)}
                      >
                        ยืนยันปฏิเสธ
                      </button>
                      <button
                        type="button"
                        className="v4-btn v4-btn-secondary"
                        disabled={busy === request.id}
                        onClick={() => setRejectingId(null)}
                      >
                        ยกเลิก
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
          {pageCount > 1 && (
            <nav className="customer-request-pagination" aria-label="หน้าคำขอ">
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                disabled={page === 1}
                onClick={() => setPage((current) => current - 1)}
              >
                ก่อนหน้า
              </button>
              <span aria-live="polite">
                หน้า {page} จาก {pageCount}
              </span>
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                disabled={page === pageCount}
                onClick={() => setPage((current) => current + 1)}
              >
                ถัดไป
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
