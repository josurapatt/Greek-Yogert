import { Save, Tag, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { money } from "../lib";
import {
  cloneStorePromotion,
  computeDiscountedAmount,
  findStoreFixedDiscountWarnings,
  getEffectiveBasePrice,
  PROMOTION_CHANNEL_LABELS,
  PROMOTION_CHANNELS,
  PROMOTION_ROUNDING_LABELS,
  representativeOrderChannel,
  validateStorePromotion,
} from "../utils/discountPricing";
import type {
  ChannelDiscountConfig,
  DiscountType,
  Product,
  PromotionChannel,
  PromotionScheduleMode,
  StorePromotionConfig,
} from "../types";

interface Props {
  initial: StorePromotionConfig;
  products: Product[];
  onClose(): void;
  onSave(next: StorePromotionConfig): Promise<void>;
  onManageToppingPromos?(): void;
}

export default function StorePromotionModal({
  initial,
  products,
  onClose,
  onSave,
  onManageToppingPromos,
}: Props) {
  const [draft, setDraft] = useState<StorePromotionConfig>(() =>
    cloneStorePromotion(initial),
  );
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitError, setSubmitError] = useState("");

  const sampleProducts = useMemo(
    () => products.filter((product) => product.active).slice(0, 3),
    [products],
  );

  const warnings = useMemo(
    () => findStoreFixedDiscountWarnings(draft, products),
    [draft, products],
  );

  const updateChannel = (
    channel: PromotionChannel,
    patch: Partial<ChannelDiscountConfig>,
  ) => {
    setErrors([]);
    setSubmitError("");
    setDraft((current) => ({
      ...current,
      channels: {
        ...current.channels,
        [channel]: {
          enabled: current.channels[channel]?.enabled ?? false,
          type: current.channels[channel]?.type ?? "percent",
          value: current.channels[channel]?.value ?? 10,
          ...patch,
        },
      },
    }));
  };

  const setScheduleMode = (mode: PromotionScheduleMode) => {
    setErrors([]);
    setSubmitError("");
    setDraft((current) => ({
      ...current,
      schedule:
        mode === "date_range"
          ? {
              mode,
              startDate: current.schedule.startDate ?? "",
              endDate: current.schedule.endDate ?? "",
            }
          : { mode: "manual" },
    }));
  };

  const handleSave = async () => {
    if (saving || savingRef.current) return;
    const validationErrors = validateStorePromotion(draft);
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      setSubmitError("");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setErrors([]);
    setSubmitError("");
    try {
      await onSave(draft);
      onClose();
    } catch (cause) {
      setSubmitError(
        cause instanceof Error && cause.message
          ? cause.message
          : "ไม่สามารถบันทึกโปรโมชั่นทั้งร้านได้ กรุณาลองใหม่",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div
      className="v4-backdrop"
      onMouseDown={(event) =>
        !saving && event.target === event.currentTarget && onClose()
      }
    >
      <section
        className="v4-modal v4-modal-lg promo-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-promo-title"
      >
        <div className="v4-modal-head">
          <div className="promo-modal-heading">
            <Tag />
            <div>
              <p className="v4-eyebrow">Global Default Promotion</p>
              <h2 id="store-promo-title">โปรโมชั่นเริ่มต้นทั้งร้าน</h2>
            </div>
          </div>
          <button
            className="v4-btn v4-btn-ghost v4-btn-icon"
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="ปิด"
          >
            <X />
          </button>
        </div>
        <div className="v4-modal-body">

        <div className="promo-toggle-row">
          <div>
            <strong>เปิดใช้งานโปรโมชั่นทั้งร้าน</strong>
            <small>
              เมนูที่เลือก “ใช้โปรโมชั่นเริ่มต้นของร้าน” จะรับส่วนลดนี้อัตโนมัติ
            </small>
          </div>
          <label className="switch">
            <input
              aria-label="เปิดใช้งานโปรโมชั่นทั้งร้าน"
              type="checkbox"
              disabled={saving}
              checked={draft.enabled}
              onChange={(event) => {
                setErrors([]);
                setSubmitError("");
                setDraft((current) => ({
                  ...current,
                  enabled: event.target.checked,
                }));
              }}
            />
            <span />
          </label>
        </div>

        <section
          className="promo-topping-card"
          aria-labelledby="store-topping-promo-heading"
        >
          <div className="promo-topping-card-head">
            <div>
              <div className="promo-topping-card-title">
                <strong id="store-topping-promo-heading">
                  ส่วนลดท็อปปิ้ง / ตัวเลือก
                </strong>
                <span
                  className={`status ${draft.applyToToppings ? "completed" : "cancelled"}`}
                >
                  {draft.applyToToppings ? "รวมท็อปปิ้ง" : "เฉพาะเมนูหลัก"}
                </span>
              </div>
              <small>
                ใช้ส่วนลดทั้งร้านกับท็อปปิ้ง/ตัวเลือกด้วย (ค่าเริ่มต้นปิดไว้เพื่อลดเฉพาะราคาเมนูหลัก)
              </small>
            </div>
            <label className="switch">
              <input
                aria-label="ใช้ส่วนลดทั้งร้านกับท็อปปิ้ง/ตัวเลือกด้วย"
                type="checkbox"
                disabled={saving}
                checked={draft.applyToToppings}
                onChange={(event) => {
                  setErrors([]);
                  setSubmitError("");
                  setDraft((current) => ({
                    ...current,
                    applyToToppings: event.target.checked,
                  }));
                }}
              />
              <span />
            </label>
          </div>
          <div className="promo-topping-card-footer">
            <small>
              ต้องการลดเฉพาะบางท็อปปิ้ง (เช่น สตรอว์เบอร์รี่หรือบิสคอฟ)?
            </small>
            {onManageToppingPromos && (
              <button
                type="button"
                className="secondary"
                disabled={saving}
                onClick={onManageToppingPromos}
              >
                ตั้งค่าส่วนลดรายท็อปปิ้ง →
              </button>
            )}
          </div>
        </section>

        <fieldset className="promo-fieldset">
          <legend>ระยะเวลาโปรโมชั่น (เวลาไทย Asia/Bangkok, UTC+7)</legend>
          <div className="segmented promo-schedule-toggle">
            <label>
              <input
                type="radio"
                name="store-promo-schedule"
                disabled={saving}
                checked={draft.schedule.mode === "manual"}
                onChange={() => setScheduleMode("manual")}
              />
              <span>เปิด/ปิดเอง</span>
            </label>
            <label>
              <input
                type="radio"
                name="store-promo-schedule"
                disabled={saving}
                checked={draft.schedule.mode === "date_range"}
                onChange={() => setScheduleMode("date_range")}
              />
              <span>กำหนดช่วงวันที่</span>
            </label>
          </div>
          {draft.schedule.mode === "date_range" && (
            <div className="form-grid promo-date-grid">
              <label>
                วันที่เริ่มต้น (00:00 น.)
                <input
                  type="date"
                  aria-label="วันที่เริ่มต้นโปรโมชั่นทั้งร้าน"
                  disabled={saving}
                  value={draft.schedule.startDate ?? ""}
                  onChange={(event) => {
                    setErrors([]);
                    setSubmitError("");
                    setDraft((current) => ({
                      ...current,
                      schedule: {
                        ...current.schedule,
                        mode: "date_range",
                        startDate: event.target.value,
                      },
                    }));
                  }}
                />
              </label>
              <label>
                วันที่สิ้นสุด (23:59 น.)
                <input
                  type="date"
                  aria-label="วันที่สิ้นสุดโปรโมชั่นทั้งร้าน"
                  disabled={saving}
                  value={draft.schedule.endDate ?? ""}
                  onChange={(event) => {
                    setErrors([]);
                    setSubmitError("");
                    setDraft((current) => ({
                      ...current,
                      schedule: {
                        ...current.schedule,
                        mode: "date_range",
                        endDate: event.target.value,
                      },
                    }));
                  }}
                />
              </label>
            </div>
          )}
        </fieldset>

        <div className="promo-channel-list">
          {PROMOTION_CHANNELS.map((channel) => {
            const rule = draft.channels[channel] ?? {
              enabled: false,
              type: "percent" as DiscountType,
              value: 10,
            };
            const orderChannel = representativeOrderChannel(channel);
            return (
              <fieldset className="promo-channel-card" key={channel}>
                <legend>{PROMOTION_CHANNEL_LABELS[channel]}</legend>
                <div className="promo-channel-head">
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      disabled={saving}
                      aria-label={`เปิดลดราคา ${PROMOTION_CHANNEL_LABELS[channel]}`}
                      checked={rule.enabled}
                      onChange={(event) =>
                        updateChannel(channel, {
                          enabled: event.target.checked,
                        })
                      }
                    />
                    <span>เปิดใช้งานส่วนลดช่องทางนี้</span>
                  </label>
                  <small className="hint">
                    {PROMOTION_ROUNDING_LABELS[channel]}
                  </small>
                </div>
                {rule.enabled && (
                  <div className="form-grid promo-channel-fields">
                    <label>
                      ประเภทส่วนลด
                      <select
                        aria-label={`ประเภทส่วนลด ${PROMOTION_CHANNEL_LABELS[channel]}`}
                        disabled={saving}
                        value={rule.type}
                        onChange={(event) =>
                          updateChannel(channel, {
                            type: event.target.value as DiscountType,
                          })
                        }
                      >
                        <option value="percent">เปอร์เซ็นต์ (%)</option>
                        <option value="fixed_baht">จำนวนเงิน (บาท)</option>
                      </select>
                    </label>
                    <label>
                      มูลค่า ({rule.type === "percent" ? "1–99%" : "บาท"})
                      <input
                        type="number"
                        disabled={saving}
                        aria-label={`มูลค่าส่วนลด ${PROMOTION_CHANNEL_LABELS[channel]}`}
                        min={rule.type === "percent" ? 1 : 1}
                        max={rule.type === "percent" ? 99 : 5000}
                        step={rule.type === "percent" ? 1 : 1}
                        value={Number.isFinite(rule.value) ? rule.value : ""}
                        onChange={(event) => {
                          const raw = event.target.value.trim();
                          updateChannel(channel, {
                            value: raw === "" ? Number.NaN : Number(raw),
                          });
                        }}
                      />
                    </label>
                    {sampleProducts.length > 0 && (
                      <div className="promo-preview-strip wide">
                        {sampleProducts.map((product) => {
                          const base = getEffectiveBasePrice(
                            product,
                            orderChannel,
                          );
                          const calc = computeDiscountedAmount(
                            base,
                            rule,
                            channel,
                          );
                          return (
                            <span key={product.id}>
                              {product.name}:{" "}
                              {calc.applied ? (
                                <>
                                  <s>{money(calc.originalPrice)}</s>{" "}
                                  <b>{money(calc.finalPrice)}</b>
                                </>
                              ) : (
                                money(base)
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </fieldset>
            );
          })}
        </div>

        {warnings.length > 0 && (
          <div className="notice" role="status">
            <strong>ข้อควรระวัง:</strong>
            <ul className="promo-message-list">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {errors.length > 0 && (
          <div className="validation" role="alert">
            <ul className="promo-message-list">
              {errors.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </div>
        )}
        {submitError && (
          <p className="validation" role="alert">
            {submitError}
          </p>
        )}

        </div>
        <div className="v4-modal-foot">
          <button
            className="secondary v4-btn v4-btn-secondary"
            type="button"
            disabled={saving}
            onClick={onClose}
          >
            ยกเลิก
          </button>
          <button
            className="primary v4-btn v4-btn-primary"
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Save /> {saving ? "กำลังบันทึก…" : "บันทึกโปรโมชั่นทั้งร้าน"}
          </button>
        </div>
      </section>
    </div>
  );
}
