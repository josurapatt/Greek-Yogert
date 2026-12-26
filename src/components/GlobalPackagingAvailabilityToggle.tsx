import { useState } from "react";
import { catalogueAdminErrorMessage } from "../catalogueAdmin";
import { separatedPackagingAvailabilityId } from "../lib";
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
  const { toppingAvailability, setToppingAvailability } = useData();
  const [saving, setSaving] = useState(false);
  const [optimisticAvailable, setOptimisticAvailable] = useState<
    boolean | null
  >(null);
  const [error, setError] = useState("");

  const available =
    toppingAvailability[separatedPackagingAvailabilityId] !== false;
  const effectiveAvailable = optimisticAvailable ?? available;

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
      setOptimisticAvailable(null);
    }
  };

  return (
    <div className={className.trim() || undefined}>
      <div className="global-packaging-control">
        <div>
          <strong>แยกท็อปปิ้ง</strong>
          <p>เปิดหรือปิดตัวเลือกแยกท็อปปิ้งสำหรับสินค้าทั้งหมด</p>
          <small>ใส่ท็อปปิ้งเลยยังเลือกได้เสมอ</small>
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
