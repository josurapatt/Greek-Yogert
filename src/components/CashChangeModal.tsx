import { Banknote, CheckCircle2, X } from "lucide-react";
import { useState } from "react";
import { money } from "../lib";
import type { ShopOrder } from "../types";

interface CashChangeModalProps {
  order: ShopOrder;
  cashDue: number;
  busy?: boolean;
  onClose: () => void;
  onConfirm: (cashReceived: number, cashChange: number) => void | Promise<void>;
}

const PRESET_AMOUNTS = [100, 500, 1000] as const;

export default function CashChangeModal({
  order,
  cashDue,
  busy = false,
  onClose,
  onConfirm,
}: CashChangeModalProps) {
  const [cashInput, setCashInput] = useState(() => String(Math.round(cashDue)));
  const parsed = Number(cashInput);
  const valid =
    cashInput.trim() !== "" && Number.isFinite(parsed) && parsed >= 0;
  const cashChange = valid ? parsed - cashDue : null;
  const insufficient = valid && parsed < cashDue;

  const handleConfirm = () => {
    if (busy || !valid || insufficient) return;
    void onConfirm(parsed, parsed - cashDue);
  };

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`รับเงินสดและคำนวณเงินทอน ${order.queueNumber}`}
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal v4-modal-sm">
        <div className="v4-modal-head">
          <div className="v4-modal-head-title">
            <div className="v4-cash-icon">
              <Banknote size={22} />
            </div>
            <div>
              <p className="v4-eyebrow">ปิดคิวเงินสด • {order.queueNumber}</p>
              <h2>รับเงินสด &amp; คำนวณเงินทอน</h2>
            </div>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่างคำนวณเงินทอน"
            disabled={busy}
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>

        <div className="v4-modal-body">
          <div className="v4-cash-due-card">
            <span>ยอดเงินสดที่ต้องรับ ({order.customerName})</span>
            <strong>{money(cashDue)}</strong>
          </div>

          <div className="v4-cash-presets" role="group" aria-label="ปุ่มลัดรับเงินสด">
            <button
              type="button"
              className={`v4-btn ${valid && parsed === cashDue ? "v4-btn-primary" : "v4-btn-secondary"}`}
              disabled={busy}
              onClick={() => setCashInput(String(Math.round(cashDue)))}
            >
              รับพอดี
            </button>
            {PRESET_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                className={`v4-btn ${valid && parsed === amt ? "v4-btn-primary" : "v4-btn-secondary"}`}
                disabled={busy}
                onClick={() => setCashInput(String(amt))}
              >
                {amt.toLocaleString("th-TH")}
              </button>
            ))}
          </div>

          <label className="v4-field">
            <span>จำนวนเงินสดที่รับมา (บาท)</span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              className="v4-cash-input"
              aria-label="จำนวนเงินสดที่รับมา"
              disabled={busy}
              value={cashInput}
              onChange={(e) => setCashInput(e.target.value)}
            />
          </label>

          <div
            className={`v4-cash-change-box ${insufficient ? "is-error" : "is-ready"}`}
            role="status"
          >
            {insufficient ? (
              <>
                <span>รับเงินไม่ครบ</span>
                <strong>ขาดอีก {money(cashDue - parsed)}</strong>
              </>
            ) : (
              <>
                <span>เงินทอน</span>
                <strong>{money(Math.max(0, cashChange ?? 0))}</strong>
              </>
            )}
          </div>
        </div>

        <div className="v4-modal-foot">
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            disabled={busy}
            onClick={onClose}
          >
            ยกเลิก
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-success"
            disabled={busy || !valid || insufficient}
            onClick={handleConfirm}
          >
            <CheckCircle2 size={18} /> ยืนยันรับเงิน &amp; ปิดคิว
          </button>
        </div>
      </div>
    </div>
  );
}
