import { RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  dismissStaffToast,
  subscribeStaffToast,
  type StaffToastPayload,
} from "../utils/staffToastBus";

export default function StaffToastHost() {
  const [toast, setToast] = useState<StaffToastPayload | null>(null);

  useEffect(() => subscribeStaffToast(setToast), []);

  if (!toast) return null;

  const handleUndo = () => {
    const fn = toast.onUndo;
    dismissStaffToast();
    if (!fn) return;
    try {
      void Promise.resolve(fn()).catch(() => undefined);
    } catch {
      // Ignore synchronous undo failures; the toast is already dismissed.
    }
  };

  return (
    <div className="v4-toast-host" role="status" aria-live="polite">
      <div className="v4-toast">
        <span className="v4-toast-message">{toast.message}</span>
        {toast.onUndo && (
          <button
            type="button"
            className="v4-toast-undo"
            onClick={handleUndo}
          >
            <RotateCcw size={15} /> {toast.undoLabel ?? "เลิกทำ"}
          </button>
        )}
        <button
          type="button"
          className="v4-toast-close"
          aria-label="ปิดการแจ้งเตือน"
          onClick={dismissStaffToast}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
