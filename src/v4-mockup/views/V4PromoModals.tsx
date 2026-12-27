import { X } from "lucide-react";
import { useState } from "react";
import type {
  ChoicePromotionConfig,
  ChannelDiscountConfig,
  DiscountType,
  OptionChoice,
  Product,
  ProductPromotionConfig,
  PromotionChannel,
  PromotionsSettings,
  StorePromotionConfig,
} from "../../types";
import {
  DEFAULT_CHANNEL_DISCOUNT,
  PROMOTION_CHANNEL_LABELS,
  PROMOTION_CHANNELS,
  PROMOTION_ROUNDING_LABELS,
  findStoreFixedDiscountWarnings,
  getBangkokDateString,
  validateChoicePromotion,
  validateProductPromotion,
  validateStorePromotion,
} from "../../utils/discountPricing";
import { getChoiceSurcharge } from "../../lib";

interface StoreModalProps {
  promotions: PromotionsSettings;
  products: Product[];
  onClose: () => void;
  onSave: (next: PromotionsSettings) => void;
  onJumpToOptions: () => void;
}

export function V4StorePromotionModal({
  promotions,
  products,
  onClose,
  onSave,
  onJumpToOptions,
}: StoreModalProps) {
  const [draft, setDraft] = useState<StorePromotionConfig>(() =>
    structuredClone(promotions.storePromotion),
  );
  const [errors, setErrors] = useState<string[]>([]);

  const warnings = findStoreFixedDiscountWarnings(draft, products);

  const updateChannel = (
    ch: PromotionChannel,
    patch: Partial<ChannelDiscountConfig>,
  ) => {
    setDraft((prev) => ({
      ...prev,
      channels: {
        ...prev.channels,
        [ch]: { ...(prev.channels[ch] ?? DEFAULT_CHANNEL_DISCOUNT), ...patch },
      },
    }));
  };

  const handleSave = () => {
    const found = validateStorePromotion(draft);
    if (found.length) {
      setErrors(found);
      return;
    }
    onSave({ ...promotions, storePromotion: draft });
    onClose();
  };

  return (
    <div className="v4-backdrop" role="dialog" aria-modal="true" aria-label="โปรโมชั่นทั้งร้าน">
      <div className="v4-modal">
        <div className="v4-modal-head">
          <div>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>โปรโมชั่นทั้งร้าน (Store-Wide)</h2>
            <small style={{ color: "#68627a" }}>เขตเวลา Asia/Bangkok (UTC+7)</small>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <div className="v4-modal-body">
          <div className="v4-card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
            <div>
              <strong>เปิดใช้งานโปรโมชั่นทั้งร้าน</strong>
              <p style={{ fontSize: "0.8rem", color: "#68627a" }}>
                ใช้เป็นค่าเริ่มต้นกับทุกเมนูที่ตั้งให้สืบทอดโปรร้าน
              </p>
            </div>
            <label className="v4-switch">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft((p) => ({ ...p, enabled: e.target.checked }))}
                aria-label="เปิดใช้งานโปรโมชั่นทั้งร้าน"
              />
              <span />
            </label>
          </div>

          <div className="v4-card" style={{ background: "#faf8fe", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
              <div>
                <strong>ส่วนลดท็อปปิ้ง / ตัวเลือกเพิ่มพิเศษ</strong>
                <p style={{ fontSize: "0.78rem", color: "#68627a" }}>
                  ค่าเริ่มต้นปิดไว้เพื่อลดเฉพาะราคาเมนูหลัก (ค่าแยกท็อปปิ้งไม่ถูกหัก % เสมอ)
                </p>
              </div>
              <label className="v4-switch">
                <input
                  type="checkbox"
                  checked={draft.applyToToppings}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, applyToToppings: e.target.checked }))
                  }
                  aria-label="ลดราคาท็อปปิ้งและตัวเลือกเพิ่มพิเศษด้วย"
                />
                <span />
              </label>
            </div>
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              style={{ alignSelf: "flex-start" }}
              onClick={() => {
                onClose();
                onJumpToOptions();
              }}
            >
              ตั้งค่าส่วนลดรายท็อปปิ้ง →
            </button>
          </div>

          <div className="v4-form-grid">
            <label className="v4-field wide">
              <span>ระยะเวลาโปรโมชั่น (Asia/Bangkok)</span>
              <select
                value={draft.schedule.mode}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    schedule:
                      e.target.value === "date_range"
                        ? {
                            mode: "date_range",
                            startDate: p.schedule.startDate || getBangkokDateString(),
                            endDate: p.schedule.endDate || getBangkokDateString(),
                          }
                        : { mode: "manual" },
                  }))
                }
              >
                <option value="manual">เปิด/ปิดด้วยตนเอง (Manual)</option>
                <option value="date_range">กำหนดช่วงวันที่ (Date Range)</option>
              </select>
            </label>
            {draft.schedule.mode === "date_range" && (
              <>
                <label className="v4-field">
                  <span>วันที่เริ่ม</span>
                  <input
                    type="date"
                    value={draft.schedule.startDate ?? ""}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        schedule: { ...p.schedule, mode: "date_range", startDate: e.target.value },
                      }))
                    }
                  />
                </label>
                <label className="v4-field">
                  <span>วันที่สิ้นสุด</span>
                  <input
                    type="date"
                    value={draft.schedule.endDate ?? ""}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        schedule: { ...p.schedule, mode: "date_range", endDate: e.target.value },
                      }))
                    }
                  />
                </label>
              </>
            )}
          </div>

          {PROMOTION_CHANNELS.map((ch) => {
            const rule = draft.channels[ch] ?? DEFAULT_CHANNEL_DISCOUNT;
            return (
              <div key={ch} className="v4-card" style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <strong>{PROMOTION_CHANNEL_LABELS[ch]}</strong>
                    <small style={{ display: "block", color: "#68627a" }}>
                      {PROMOTION_ROUNDING_LABELS[ch]}
                    </small>
                  </div>
                  <label className="v4-switch">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => updateChannel(ch, { enabled: e.target.checked })}
                      aria-label={`เปิดลดราคา ${PROMOTION_CHANNEL_LABELS[ch]}`}
                    />
                    <span />
                  </label>
                </div>
                {rule.enabled && (
                  <div className="v4-form-grid">
                    <label className="v4-field">
                      <span>ประเภทส่วนลด</span>
                      <select
                        value={rule.type}
                        onChange={(e) =>
                          updateChannel(ch, { type: e.target.value as DiscountType })
                        }
                      >
                        <option value="percent">เปอร์เซ็นต์ (%)</option>
                        <option value="fixed_baht">ลดเป็นบาท (฿)</option>
                      </select>
                    </label>
                    <label className="v4-field">
                      <span>มูลค่า</span>
                      <input
                        type="number"
                        min={1}
                        max={rule.type === "percent" ? 99 : 5000}
                        value={rule.value || ""}
                        onChange={(e) =>
                          updateChannel(ch, { value: Number(e.target.value) || 0 })
                        }
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}

          {warnings.map((w) => (
            <div key={w} className="v4-notice">{w}</div>
          ))}
          {errors.map((err) => (
            <div key={err} className="v4-notice error">{err}</div>
          ))}
        </div>
        <div className="v4-modal-foot">
          <button type="button" className="v4-btn v4-btn-secondary" onClick={onClose}>
            ยกเลิก
          </button>
          <button type="button" className="v4-btn v4-btn-primary" onClick={handleSave}>
            บันทึกโปรโมชั่นทั้งร้าน
          </button>
        </div>
      </div>
    </div>
  );
}

interface OverrideModalProps {
  title: string;
  product?: Product;
  choice?: OptionChoice;
  initialConfig?: ProductPromotionConfig | ChoicePromotionConfig;
  onClose: () => void;
  onSave: (next: ProductPromotionConfig | ChoicePromotionConfig) => void;
}

export function V4PromoOverrideModal({
  title,
  product,
  choice,
  initialConfig,
  onClose,
  onSave,
}: OverrideModalProps) {
  const [mode, setMode] = useState<"inherit" | "none" | "custom">(() => {
    if (!initialConfig || initialConfig.inheritStoreDiscount !== false) return "inherit";
    return initialConfig.overrideMode === "custom" ? "custom" : "none";
  });
  const [channels, setChannels] = useState(() => ({
    walkInQr: initialConfig?.channels?.walkInQr ?? { ...DEFAULT_CHANNEL_DISCOUNT },
    lineman: initialConfig?.channels?.lineman ?? { ...DEFAULT_CHANNEL_DISCOUNT },
    grab: initialConfig?.channels?.grab ?? { ...DEFAULT_CHANNEL_DISCOUNT },
  }));
  const [errors, setErrors] = useState<string[]>([]);

  const handleSave = () => {
    const next: ProductPromotionConfig =
      mode === "inherit"
        ? { inheritStoreDiscount: true }
        : mode === "none"
          ? { inheritStoreDiscount: false, overrideMode: "none" }
          : {
              inheritStoreDiscount: false,
              overrideMode: "custom",
              schedule: { mode: "manual" },
              channels,
            };
    const found = product
      ? validateProductPromotion(next, product)
      : choice
        ? validateChoicePromotion(next, choice, getChoiceSurcharge)
        : [];
    if (found.length) {
      setErrors(found);
      return;
    }
    onSave(next);
    onClose();
  };

  return (
    <div className="v4-backdrop" role="dialog" aria-modal="true" aria-label={`โปรโมชั่น ${title}`}>
      <div className="v4-modal">
        <div className="v4-modal-head">
          <h2 style={{ fontSize: "1.08rem", fontWeight: 900 }}>โปรโมชั่น: {title}</h2>
          <button
            type="button"
            className="v4-btn v4-btn-ghost v4-btn-icon"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <div className="v4-modal-body">
          <div className="v4-choice-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
            {(
              [
                ["inherit", "ตามโปรร้าน"],
                ["none", "ไม่ร่วมโปร"],
                ["custom", "กำหนดเอง"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`v4-choice-btn ${mode === key ? "selected" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() => setMode(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {mode === "custom" &&
            PROMOTION_CHANNELS.map((ch) => {
              const rule = channels[ch];
              return (
                <div key={ch} className="v4-card" style={{ display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{PROMOTION_CHANNEL_LABELS[ch]}</strong>
                    <label className="v4-switch">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) =>
                          setChannels((prev) => ({
                            ...prev,
                            [ch]: { ...prev[ch], enabled: e.target.checked },
                          }))
                        }
                        aria-label={`เปิดส่วนลดเฉพาะเมนู ${PROMOTION_CHANNEL_LABELS[ch]}`}
                      />
                      <span />
                    </label>
                  </div>
                  {rule.enabled && (
                    <div className="v4-form-grid">
                      <label className="v4-field">
                        <span>ประเภท</span>
                        <select
                          value={rule.type}
                          onChange={(e) =>
                            setChannels((prev) => ({
                              ...prev,
                              [ch]: { ...prev[ch], type: e.target.value as DiscountType },
                            }))
                          }
                        >
                          <option value="percent">%</option>
                          <option value="fixed_baht">บาท (฿)</option>
                        </select>
                      </label>
                      <label className="v4-field">
                        <span>มูลค่า</span>
                        <input
                          type="number"
                          min={1}
                          value={rule.value || ""}
                          onChange={(e) =>
                            setChannels((prev) => ({
                              ...prev,
                              [ch]: { ...prev[ch], value: Number(e.target.value) || 0 },
                            }))
                          }
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          {errors.map((err) => (
            <div key={err} className="v4-notice error">{err}</div>
          ))}
        </div>
        <div className="v4-modal-foot">
          <button type="button" className="v4-btn v4-btn-secondary" onClick={onClose}>
            ยกเลิก
          </button>
          <button type="button" className="v4-btn v4-btn-primary" onClick={handleSave}>
            บันทึก
          </button>
        </div>
      </div>
    </div>
  );
}
