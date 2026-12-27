import { useEffect, useState } from "react";
import { catalogueAdminErrorMessage } from "../catalogueAdmin";
import {
  DEFAULT_PACKAGING_PRICING,
  money,
  normalizePackagingPricing,
  separatedPackagingAvailabilityId,
} from "../lib";
import { useData } from "../store";
import {
  AVAILABILITY_WRITE_TIMEOUT_MS,
  withTimeout,
} from "../utils/asyncQueue";

export default function GlobalPackagingAvailabilityToggle({
  className = "",
}: {
  className?: string;
}) {
  const {
    toppingAvailability,
    packagingPricing: storedPackagingPricing,
    setToppingAvailability,
  } = useData();
  const packagingPricing = normalizePackagingPricing(
    storedPackagingPricing ?? DEFAULT_PACKAGING_PRICING,
  );
  const [saving, setSaving] = useState(false);
  const [optimisticAvailable, setOptimisticAvailable] = useState<
    boolean | null
  >(null);
  const [error, setError] = useState("");

  const available =
    toppingAvailability[separatedPackagingAvailabilityId] !== false;
  const effectiveAvailable = optimisticAvailable ?? available;

  // Clear optimistic override only after store state reflects the committed value
  // (avoids visual snap-back when Firestore long-polling snapshot lags behind commit).
  useEffect(() => {
    if (optimisticAvailable !== null && available === optimisticAvailable) {
      setOptimisticAvailable(null);
    }
  }, [available, optimisticAvailable]);

  const handleToggle = async (nextAvailable: boolean) => {
    if (saving) return;
    setSaving(true);
    setError("");
    setOptimisticAvailable(nextAvailable);
    try {
      await withTimeout(
        setToppingAvailability(
          separatedPackagingAvailabilityId,
          nextAvailable,
        ),
        AVAILABILITY_WRITE_TIMEOUT_MS,
      );
    } catch (cause) {
      setOptimisticAvailable(null);
      setError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถเปลี่ยนสถานะแยกท็อปปิ้งได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={className.trim() || undefined}>
      <div className="global-packaging-control">
        <div>
          <strong>แยกท็อปปิ้ง</strong>
          <p>เปิดหรือปิดตัวเลือกแยกท็อปปิ้งสำหรับสินค้าทั้งหมด</p>
          <small>
            ค่าแยกท็อปปิ้ง: หน้าร้าน/QR {money(packagingPricing.walkInQr)} •
            LINE MAN {money(packagingPricing.lineman)} • Grab{" "}
            {money(packagingPricing.grab)} (แก้ไขได้ที่แท็บ “กลุ่มตัวเลือก &amp;
            ท็อปปิ้ง”)
          </small>
          <span className={effectiveAvailable ? "available" : "sold-out"}>
            {effectiveAvailable ? "เปิดใช้งาน" : "หมด"}
          </span>
        </div>
        <label className="switch">
          <input
            aria-label="แยกท็อปปิ้งพร้อมขาย"
            type="checkbox"
            checked={effectiveAvailable}
            disabled={saving}
            onChange={(event) => void handleToggle(event.target.checked)}
          />
          <span />
        </label>
      </div>
      {error && (
        <p className="validation global-packaging-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
