import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { doc, onSnapshot } from "firebase/firestore";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import OrderItemSummary from "../components/OrderItemSummary";
import { formatThaiDateTime, money } from "../lib";
import { db } from "../firebase";
import { useCustomer } from "../customerFirebase";
import { runtimeConfig } from "@runtime-config";
import type { CustomerOrderRequest } from "../types";
import { hydrateCustomerRequest } from "../customerRequestChunks";
import { waitingForShop } from "../customerOrder";
import {
  clearCustomerSubmissionEnvelope,
  rememberCustomerActiveRequest,
} from "../customerSubmissionRetry";

export default function CustomerStatusPage() {
  const { requestId } = useParams();
  const { uid, loading, authError = "", retryAuth } = useCustomer();
  const [request, setRequest] = useState<CustomerOrderRequest | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let seq = 0;
    setRequest(null);
    setError("");
    if (!requestId) setError("ไม่พบคำขอ");
    if (!db || !uid || !requestId) {
      return () => {
        active = false;
      };
    }
    const firestore = db;
    const stop = onSnapshot(
      doc(firestore, "customerOrderRequests", requestId),
      (snapshot) => {
        if (!active) return;
        const snapshotSeq = ++seq;
        if (!snapshot.exists()) {
          setRequest(null);
          setError("ไม่พบคำขอ");
          return;
        }
        void hydrateCustomerRequest(
          firestore,
          snapshot.data() as CustomerOrderRequest,
        )
          .then((value) => {
            if (!active || snapshotSeq !== seq) return;
            if (value.ownerUid !== uid) {
              setError("ไม่มีสิทธิ์ดูคำขอนี้");
              return;
            }
            if (value.status === waitingForShop)
              rememberCustomerActiveRequest(uid, value.id);
            else clearCustomerSubmissionEnvelope(uid, requestId);
            setError("");
            setRequest(value);
          })
          .catch(() => {
            if (active && snapshotSeq === seq)
              setError("ข้อมูลรายการสินค้าไม่ครบ");
          });
      },
      () => {
        if (!active) return;
        seq += 1;
        setError("ไม่สามารถเปิดสถานะคำขอได้");
      },
    );
    return () => {
      active = false;
      stop();
    };
  }, [uid, requestId]);

  if (loading)
    return (
      <main className="customer-page">
        <div className="customer-loading-card">
          <div className="customer-brand-mark">G&amp;M</div>
          <p>กำลังเปิดสถานะ…</p>
        </div>
      </main>
    );

  if (authError || (!uid && db))
    return (
      <main className="customer-page">
        <section className="customer-status-card">
          <p className="validation" role="alert">
            {authError || "ไม่สามารถยืนยันตัวตนเพื่อเปิดสถานะคำขอได้"}
          </p>
          <p>
            ระบบยังเก็บรหัสคำขอเดิมไว้และจะไม่สร้างคำขอใหม่
            กรุณาลองเปิดสถานะอีกครั้งด้วยเบราว์เซอร์เดิม
          </p>
          <button
            type="button"
            className="customer-btn-secondary"
            onClick={() => (retryAuth ? retryAuth() : window.location.reload())}
          >
            ลองเชื่อมต่ออีกครั้ง
          </button>
        </section>
      </main>
    );

  if (error)
    return (
      <main className="customer-page">
        <section className="customer-status-card">
          <p className="validation">{error}</p>
          <p>
            ระบบยังเก็บรหัสคำขอเดิมไว้และจะไม่สร้างคำขอใหม่
            กรุณาลองเปิดสถานะอีกครั้งด้วยเบราว์เซอร์เดิม
          </p>
          <button
            type="button"
            className="customer-btn-secondary"
            onClick={() => window.location.reload()}
          >
            ลองเปิดสถานะอีกครั้ง
          </button>
        </section>
      </main>
    );

  if (!request)
    return (
      <main className="customer-page">
        <div className="customer-loading-card">
          <div className="customer-brand-mark">G&amp;M</div>
          <p>กำลังอัปเดตสถานะ…</p>
        </div>
      </main>
    );

  const isRejected =
    request.status === "ปฏิเสธ" || request.status === "ยกเลิก";
  const isWaiting = request.status === waitingForShop;

  return (
    <main className="customer-page">
      <header className="customer-header">
        <div className="customer-header-brand">
          <div className="customer-brand-mark" aria-hidden="true">
            G&amp;M
          </div>
          <div>
            <strong>Greek &amp; More</strong>
            <p>ติดตามสถานะคำสั่งซื้อ</p>
          </div>
        </div>
        {runtimeConfig.isCustomerQrUat && (
          <span className="customer-uat-pill">โหมดทดลอง</span>
        )}
      </header>

      <section className="customer-status-card">
        <div className="customer-status-hero">
          {isRejected ? (
            <XCircle size={48} color="#b42318" aria-hidden="true" />
          ) : isWaiting ? (
            <Clock size={48} color="#7161ad" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={48} color="#1f7a44" aria-hidden="true" />
          )}
          <h1>{request.status}</h1>
          {request.queueNumber ? (
            <p className="customer-queue-pill">
              เลขคิวของคุณ: <strong>{request.queueNumber}</strong>
            </p>
          ) : (
            <p className="customer-status-sub">
              ร้านได้รับคำขอแล้ว และจะกำหนดเลขคิวหลังยืนยัน
            </p>
          )}
          <small className="customer-status-time">
            อัปเดตล่าสุด {formatThaiDateTime(request.updatedAt)}
          </small>
        </div>

        <div className="customer-cart">
          {request.items.map((item) => (
            <OrderItemSummary item={item} key={item.id} />
          ))}
          <div className="customer-cart-total-row">
            <span>ยอดรวม (ชำระที่หน้าร้าน)</span>
            <strong>{money(request.total)}</strong>
          </div>
          {request.rejectionReason && (
            <p className="customer-rejection-note">
              เหตุผล: {request.rejectionReason}
            </p>
          )}
        </div>

        {isWaiting ? (
          <p className="customer-waiting-note">
            คำขอนี้ยังรอร้านยืนยัน กรุณาเก็บหน้านี้ไว้ดูสถานะ
          </p>
        ) : (
          <Link className="customer-btn-secondary" to="/order">
            สั่งรายการใหม่
          </Link>
        )}
      </section>
    </main>
  );
}
