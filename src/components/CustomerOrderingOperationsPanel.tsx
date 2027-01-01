import { useCallback, useEffect, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth, useData } from "../store";
import {
  changeCustomerOrderingControl,
  disabledForReview,
  isValidPrivateCustomerOrderingControl,
  type PrivateCustomerOrderingControl,
} from "../customerOrderingControl";
import {
  loadOperationalIndicators,
  type OperationalIndicator,
} from "../operationalMonitoring";

export type CustomerOrderingPanelMode =
  | "full"
  | "controls-only"
  | "indicators-only";

interface Props {
  mode?: CustomerOrderingPanelMode;
}

const DISABLE_PRESETS = [
  {
    label: "คิวหน้าร้านแน่นมาก",
    reason: "คิวหน้าร้านแน่นมาก",
    message:
      "ขณะนี้คิวหน้าร้านแน่นมาก ปิดรับคำสั่งซื้อออนไลน์ชั่วคราว กรุณาสั่งที่หน้าร้านหรือรอสักครู่",
  },
  {
    label: "วัตถุดิบหมดชั่วคราว",
    reason: "วัตถุดิบหมดชั่วคราว",
    message:
      "ขณะนี้วัตถุดิบหมดชั่วคราว ร้านปิดรับคำสั่งซื้อออนไลน์ชั่วคราว ขออภัยในความไม่สะดวก",
  },
  {
    label: "ปิดรับออเดอร์วันนี้แล้ว",
    reason: "ปิดรับออเดอร์วันนี้แล้ว",
    message: "ร้านปิดรับคำสั่งซื้อสำหรับวันนี้แล้ว ขอบคุณที่อุดหนุนครับ/ค่ะ",
  },
] as const;

export default function CustomerOrderingOperationsPanel({
  mode = "full",
}: Props) {
  const { user } = useAuth();
  const {
    products,
    toppingAvailability,
    customerRequests,
    optionGroups,
    promotions,
    packagingPricing,
  } = useData();
  const showControls = mode !== "indicators-only";
  const showIndicators = mode !== "controls-only";
  const [control, setControl] = useState<PrivateCustomerOrderingControl | null>(
    null,
  );
  const [controlMalformed, setControlMalformed] = useState(false);
  const [controlMissing, setControlMissing] = useState(false);
  const [controlLoading, setControlLoading] = useState<boolean>(() =>
    Boolean(db && showControls),
  );
  const [indicators, setIndicators] = useState<OperationalIndicator[]>([]);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState(
    "ขณะนี้ร้านปิดรับคำสั่งซื้อใหม่ชั่วคราว กรุณาติดต่อพนักงาน",
  );
  const [confirmedEnable, setConfirmedEnable] = useState(false);
  const [reviewedExtendedDisable, setReviewedExtendedDisable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const mountedRef = useRef(true);
  const refreshSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshSeqRef.current += 1;
    };
  }, []);

  const applyControlValue = useCallback((raw: unknown) => {
    if (raw === null || raw === undefined) {
      setControl(null);
      setControlMissing(true);
      setControlMalformed(false);
      return;
    }
    if (isValidPrivateCustomerOrderingControl(raw)) {
      setControl(raw);
      setControlMissing(false);
      setControlMalformed(false);
      return;
    }
    setControl(null);
    setControlMissing(false);
    setControlMalformed(true);
  }, []);

  const refresh = useCallback(
    async (isActive: () => boolean = () => mountedRef.current) => {
      if (!db || !showIndicators) return;
      const seq = ++refreshSeqRef.current;
      try {
        const result = await loadOperationalIndicators(db, {
          pending: customerRequests,
          products,
          availability: toppingAvailability,
          optionGroups,
          promotions,
          packagingPricing,
        });
        if (!isActive() || seq !== refreshSeqRef.current) return;
        setIndicators(result.indicators);
        applyControlValue(result.control);
      } catch {
        if (!isActive() || seq !== refreshSeqRef.current) return;
        setIndicators((current) => [
          ...current.filter((item) => item.id !== "monitoring-load"),
          {
            id: "monitoring-load",
            label: "การโหลดตัวชี้วัด",
            severity: "critical",
            detail: "โหลดข้อมูลแบบจำกัดไม่สำเร็จ ต้องตรวจสอบด้วยตนเอง",
          },
        ]);
      }
    },
    [
      applyControlValue,
      customerRequests,
      optionGroups,
      packagingPricing,
      products,
      promotions,
      showIndicators,
      toppingAvailability,
    ],
  );

  useEffect(() => {
    if (!db || !showControls) {
      setControlLoading(false);
      return;
    }
    let active = true;
    setControlLoading(true);
    const stop = onSnapshot(
      doc(db, "settings", "customerOrdering"),
      (snapshot) => {
        if (!active) return;
        setControlLoading(false);
        if (!snapshot.exists()) {
          applyControlValue(null);
          return;
        }
        applyControlValue(snapshot.data());
      },
      () => {
        if (!active) return;
        setControlLoading(false);
        setControl(null);
        setControlMissing(false);
        setControlMalformed(true);
      },
    );
    return () => {
      active = false;
      stop();
    };
  }, [applyControlValue, showControls]);

  useEffect(() => {
    if (!showIndicators) return;
    let active = true;
    void refresh(() => active);
    return () => {
      active = false;
    };
  }, [refresh, showIndicators]);

  const change = async (enabled: boolean) => {
    if (!db || !user || busy || controlLoading) return;
    if (enabled && !confirmedEnable) {
      setNotice("ต้องยืนยันอย่างชัดเจนก่อนเปิดรับคำสั่งซื้อ");
      return;
    }
    if (enabled && disabledForReview(control) && !reviewedExtendedDisable) {
      setNotice("ปิดรับเกิน 30 นาที ต้องทบทวนตัวชี้วัดก่อนเปิด");
      return;
    }
    try {
      setBusy(true);
      setNotice("");
      await changeCustomerOrderingControl(db, {
        enabled,
        message: enabled ? "" : message,
        reason,
        actorUid: user.uid,
        canManageCustomerOrdering: user.canManageCustomerOrdering === true,
      });
      setReason("");
      setConfirmedEnable(false);
      setReviewedExtendedDisable(false);
      setNotice(
        enabled ? "เปิดรับคำสั่งซื้อของลูกค้าแล้ว" : "ปิดรับคำสั่งซื้อใหม่แล้ว",
      );
      if (showIndicators) await refresh();
    } catch (cause) {
      setNotice(
        cause instanceof Error ? cause.message : "เปลี่ยนสถานะไม่สำเร็จ",
      );
    } finally {
      setBusy(false);
    }
  };

  const enabled = control?.enabled === true;
  const extended = disabledForReview(control);
  return (
    <section className="settings-card customer-ordering-operations">
      {showControls && (
        <>
          <header className="operations-header">
            <p className="eyebrow">การควบคุม Customer QR</p>
            <h2>
              {controlLoading
                ? "กำลังตรวจสอบสถานะการรับคำสั่งซื้อ…"
                : enabled
                  ? "กำลังเปิดรับคำสั่งซื้อ"
                  : "ปิดรับคำสั่งซื้อใหม่"}
            </h2>
            <p>
              ตรวจสอบสถานะ เหตุผล ข้อความถึงลูกค้า และสิทธิ์ของบัญชีนี้ก่อนดำเนินการ
            </p>
          </header>
          <div
            className={`operations-state ${enabled ? "enabled" : "disabled"}`}
          >
            <strong>1. สถานะการรับคำสั่งซื้อของลูกค้า</strong>
            <span>
              {controlLoading
                ? "กำลังโหลดสถานะ…"
                : enabled
                  ? "เปิดรับคำสั่งซื้อใหม่"
                  : "ปิดรับคำสั่งซื้อใหม่"}
            </span>
            <p>
              <b>เหตุผลล่าสุด:</b>{" "}
              {control?.reason || "ยังไม่มีเหตุผลที่บันทึกไว้"}
            </p>
            {!enabled && control?.message && (
              <p>
                <b>ข้อความที่ลูกค้าเห็น:</b> {control.message}
              </p>
            )}
          </div>
          {!controlLoading && controlMalformed && (
            <p className="validation">
              เอกสารควบคุมไม่ถูกต้อง ระบบลูกค้าต้องปิดรับคำขอใหม่
            </p>
          )}
          {!controlLoading && controlMissing && (
            <p className="validation">
              ไม่พบเอกสารควบคุม ระบบลูกค้าปิดรับคำขอใหม่อยู่
              กดปิดรับฉุกเฉินเพื่อสร้างสถานะปิดที่ตรวจสอบได้
            </p>
          )}
          <div className="operations-capability" role="status">
            <strong>2. สิทธิ์ของบัญชี Staff นี้</strong>
            <span>
              {user?.canManageCustomerOrdering === true
                ? "มีสิทธิ์เปิดรับคำสั่งซื้อกลับ"
                : "ปิดรับคำสั่งซื้อได้ แต่ไม่มีสิทธิ์เปิดกลับ"}
            </span>
          </div>
          <div className="operations-action-form">
            <h3>3. เหตุผล ข้อความ และการดำเนินการ</h3>
            {!controlLoading && (enabled || controlMissing) && (
              <div className="preset-section">
                <span className="hint">เลือกเหตุผลด่วน (แก้ไขข้อความได้)</span>
                <div className="preset-chips">
                  {DISABLE_PRESETS.map((preset) => (
                    <button
                      type="button"
                      key={preset.label}
                      className="preset-chip"
                      onClick={() => {
                        setReason(preset.reason);
                        setMessage(preset.message);
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <label>
              เหตุผล (จำเป็น)
              <input
                value={reason}
                maxLength={200}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            {!controlLoading && (enabled || controlMissing) && (
              <label>
                ข้อความแจ้งลูกค้า
                <input
                  value={message}
                  maxLength={160}
                  onChange={(event) => setMessage(event.target.value)}
                />
              </label>
            )}
            {!controlLoading &&
              !enabled &&
              !controlMissing &&
              !controlMalformed && (
              <>
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={confirmedEnable}
                    onChange={(event) =>
                      setConfirmedEnable(event.target.checked)
                    }
                  />
                  ยืนยันว่าตรวจสอบเหตุการณ์แล้วและต้องการเปิดรับคำสั่งซื้อ
                </label>
                {extended && (
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={reviewedExtendedDisable}
                      onChange={(event) =>
                        setReviewedExtendedDisable(event.target.checked)
                      }
                    />
                    ทบทวนตัวชี้วัดหลังปิดรับเกิน 30 นาทีแล้ว
                  </label>
                )}
              </>
            )}
            <div className="button-row">
              {!controlLoading && (enabled || controlMissing) ? (
                <button
                  className="danger"
                  disabled={busy || !reason.trim()}
                  onClick={() => void change(false)}
                >
                  ปิดรับคำสั่งซื้อฉุกเฉิน
                </button>
              ) : !controlLoading && !controlMalformed ? (
                <button
                  className="primary"
                  disabled={
                    busy ||
                    !reason.trim() ||
                    !confirmedEnable ||
                    user?.canManageCustomerOrdering !== true ||
                    (extended && !reviewedExtendedDisable)
                  }
                  onClick={() => void change(true)}
                >
                  เปิดรับคำสั่งซื้ออีกครั้ง
                </button>
              ) : null}
              {showIndicators && (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => void refresh()}
                >
                  อัปเดตตัวชี้วัด
                </button>
              )}
            </div>
          </div>
          {notice && (
            <p className="notice" role="status">
              {notice}
            </p>
          )}
        </>
      )}
      {showIndicators && (
        <>
          <div className="operations-indicator-heading">
            <div>
              <h3>
                {mode === "indicators-only"
                  ? "ตัวชี้วัดการปฏิบัติงานและ Projection"
                  : "4. ตัวชี้วัดการปฏิบัติงาน"}
              </h3>
              <p>
                ตัวชี้วัดมาจากคำค้นแบบจำกัดและการตรวจสอบด้วยตนเอง
                ไม่ใช่การบล็อกอัตโนมัติ การแจ้งเตือนแบบรับประกัน หรือ secure
                rate limit
              </p>
            </div>
            {mode === "indicators-only" && (
              <button
                className="secondary"
                type="button"
                disabled={busy}
                onClick={() => void refresh()}
              >
                อัปเดตตัวชี้วัด
              </button>
            )}
          </div>
          <div className="operations-indicators">
            {indicators.map((indicator) => (
              <article
                className={`indicator ${indicator.severity}`}
                key={indicator.id}
              >
                <strong>{indicator.label}</strong>
                <span>{indicator.detail}</span>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
