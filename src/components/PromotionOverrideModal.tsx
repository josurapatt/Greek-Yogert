import { Save, Tag, X } from "lucide-react";
import { useRef, useState } from "react";
import { money } from "../lib";
import {
  computeDiscountedAmount,
  createDefaultCustomOverride,
  PROMOTION_CHANNEL_LABELS,
  PROMOTION_CHANNELS,
  PROMOTION_ROUNDING_LABELS,
  validateChannelDiscount,
  validatePromotionSchedule,
} from "../utils/discountPricing";
import type {
  ChannelDiscountConfig,
  DiscountType,
  ProductPromotionConfig,
  PromotionChannel,
  PromotionScheduleMode,
} from "../types";

type OverrideMode = "inherit" | "none" | "custom";

interface Props {
  title: string;
  subtitle?: string;
  initial?: ProductPromotionConfig;
  basePrices: Record<PromotionChannel, number>;
  allowZero?: boolean;
  ignoreZeroBasePrice?: boolean;
  saving?: boolean;
  saveError?: string;
  onClose(): void;
  onSave(config: ProductPromotionConfig): void | Promise<void>;
}

export default function PromotionOverrideModal({
  title,
  subtitle,
  initial,
  basePrices,
  allowZero = false,
  ignoreZeroBasePrice = false,
  saving = false,
  saveError = "",
  onClose,
  onSave,
}: Props) {
  const [mode, setMode] = useState<OverrideMode>(() => {
    if (initial?.inheritStoreDiscount === false)
      return initial.overrideMode === "custom" ? "custom" : "none";
    return "inherit";
  });
  const [draft, setDraft] = useState<ProductPromotionConfig>(() => {
    if (
      initial?.inheritStoreDiscount === false &&
      initial.overrideMode === "custom"
    ) {
      const defaults = createDefaultCustomOverride();
      return {
        inheritStoreDiscount: false,
        overrideMode: "custom",
        schedule: initial.schedule
          ? { ...initial.schedule }
          : { mode: "manual" },
        channels: {
          walkInQr: {
            ...defaults.channels!.walkInQr!,
            ...(initial.channels?.walkInQr ?? {}),
          },
          lineman: {
            ...defaults.channels!.lineman!,
            ...(initial.channels?.lineman ?? {}),
          },
          grab: {
            ...defaults.channels!.grab!,
            ...(initial.channels?.grab ?? {}),
          },
        },
      };
    }
    if (initial?.inheritStoreDiscount === false) {
      const defaults = createDefaultCustomOverride();
      return {
        ...defaults,
        inheritStoreDiscount: false,
        overrideMode: "none",
      };
    }
    return createDefaultCustomOverride();
  });
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const busy = saving || submitting;

  const changeMode = (next: OverrideMode) => {
    setErrors([]);
    setMode(next);
  };

  const updateChannel = (
    channel: PromotionChannel,
    patch: Partial<ChannelDiscountConfig>,
  ) => {
    setErrors([]);
    setDraft((current) => ({
      ...current,
      channels: {
        ...current.channels,
        [channel]: {
          enabled: current.channels?.[channel]?.enabled ?? false,
          type: current.channels?.[channel]?.type ?? "percent",
          value: current.channels?.[channel]?.value ?? 10,
          ...patch,
        },
      },
    }));
  };

  const setScheduleMode = (scheduleMode: PromotionScheduleMode) => {
    setErrors([]);
    setDraft((current) => ({
      ...current,
      schedule:
        scheduleMode === "date_range"
          ? {
              mode: scheduleMode,
              startDate: current.schedule?.startDate ?? "",
              endDate: current.schedule?.endDate ?? "",
            }
          : { mode: "manual" },
    }));
  };

  const submitConfig = async (config: ProductPromotionConfig) => {
    if (busy || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSave(config);
    } catch (cause) {
      setErrors([
        cause instanceof Error && cause.message
          ? cause.message
          : "ไม่สามารถบันทึกการตั้งค่าโปรโมชั่นได้ กรุณาลองใหม่",
      ]);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleApply = () => {
    if (busy || submittingRef.current) return;
    setErrors([]);
    if (mode === "inherit") {
      void submitConfig({ inheritStoreDiscount: true });
      return;
    }
    if (mode === "none") {
      void submitConfig({
        inheritStoreDiscount: false,
        overrideMode: "none",
      });
      return;
    }
    const nextErrors: string[] = [];
    const scheduleError = validatePromotionSchedule(draft.schedule);
    if (scheduleError) nextErrors.push(scheduleError);
    let anyChannelEnabled = false;
    for (const channel of PROMOTION_CHANNELS) {
      const rule = draft.channels?.[channel];
      if (!rule?.enabled) continue;
      anyChannelEnabled = true;
      const err = validateChannelDiscount(rule, basePrices[channel], {
        allowZero,
        ignoreZeroBasePrice,
      });
      if (err) nextErrors.push(`${PROMOTION_CHANNEL_LABELS[channel]}: ${err}`);
    }
    if (!anyChannelEnabled) {
      nextErrors.push("กรุณาเปิดใช้งานส่วนลดอย่างน้อย 1 ช่องทาง");
    }
    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      return;
    }
    void submitConfig({
      inheritStoreDiscount: false,
      overrideMode: "custom",
      schedule: draft.schedule ?? { mode: "manual" },
      channels: draft.channels,
    });
  };

  const visibleErrors = [
    ...(saveError ? [saveError] : []),
    ...errors.filter((message) => message !== saveError),
  ];

  return (
    <div
      className="v4-backdrop"
      onMouseDown={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="v4-modal v4-modal-lg promo-modal promo-override-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="override-promo-title"
      >
        <div className="v4-modal-head">
          <div className="promo-modal-heading">
            <Tag />
            <div>
              <p className="v4-eyebrow">Custom Item Promotion</p>
              <h2 id="override-promo-title">{title}</h2>
              {subtitle && <p className="hint">{subtitle}</p>}
            </div>
          </div>
          <button
            className="v4-btn v4-btn-ghost v4-btn-icon"
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="ปิด"
          >
            <X />
          </button>
        </div>
        <div className="v4-modal-body">
          <fieldset className="promo-fieldset">
            <legend>รูปแบบโปรโมชั่นเฉพาะรายการ</legend>
            <div className="segmented promo-mode-toggle">
              <label>
                <input
                  type="radio"
                  name="override-promo-mode"
                  checked={mode === "inherit"}
                  disabled={busy}
                  onChange={() => changeMode("inherit")}
                />
                <span>ตามโปรโมชั่นทั้งร้าน</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="override-promo-mode"
                  checked={mode === "none"}
                  disabled={busy}
                  onChange={() => changeMode("none")}
                />
                <span>ไม่ร่วมโปรโมชั่น</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="override-promo-mode"
                  checked={mode === "custom"}
                  disabled={busy}
                  onChange={() => changeMode("custom")}
                />
                <span>กำหนดเอง</span>
              </label>
            </div>
          </fieldset>

          {mode === "custom" && (
            <>
              <fieldset className="promo-fieldset">
                <legend>ระยะเวลาโปรโมชั่น (เวลาไทย Asia/Bangkok, UTC+7)</legend>
                <div className="segmented promo-schedule-toggle">
                  <label>
                    <input
                      type="radio"
                      name="override-promo-schedule"
                      checked={(draft.schedule?.mode ?? "manual") === "manual"}
                      disabled={busy}
                      onChange={() => setScheduleMode("manual")}
                    />
                    <span>เปิด/ปิดเอง</span>
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="override-promo-schedule"
                      checked={draft.schedule?.mode === "date_range"}
                      disabled={busy}
                      onChange={() => setScheduleMode("date_range")}
                    />
                    <span>กำหนดช่วงวันที่</span>
                  </label>
                </div>
                {draft.schedule?.mode === "date_range" && (
                  <div className="form-grid promo-date-grid">
                    <label>
                      วันที่เริ่มต้น (00:00 น.)
                      <input
                        type="date"
                        aria-label="วันที่เริ่มต้นเฉพาะรายการ"
                        disabled={busy}
                        value={draft.schedule.startDate ?? ""}
                        onChange={(event) => {
                          setErrors([]);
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
                        aria-label="วันที่สิ้นสุดเฉพาะรายการ"
                        disabled={busy}
                        value={draft.schedule.endDate ?? ""}
                        onChange={(event) => {
                          setErrors([]);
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
                  const rule = draft.channels?.[channel] ?? {
                    enabled: false,
                    type: "percent" as DiscountType,
                    value: 10,
                  };
                  const basePrice = basePrices[channel];
                  const calc = computeDiscountedAmount(
                    basePrice,
                    rule,
                    channel,
                    { allowZero },
                  );
                  return (
                    <fieldset className="promo-channel-card" key={channel}>
                      <legend>
                        {PROMOTION_CHANNEL_LABELS[channel]} (ราคาปกติ{" "}
                        {money(basePrice)})
                      </legend>
                      <div className="promo-channel-head">
                        <label className="inline-check">
                          <input
                            type="checkbox"
                            disabled={busy}
                            aria-label={`เปิดลดราคาเฉพาะรายการ ${PROMOTION_CHANNEL_LABELS[channel]}`}
                            checked={rule.enabled}
                            onChange={(event) =>
                              updateChannel(channel, {
                                enabled: event.target.checked,
                              })
                            }
                          />
                          <span>ลดราคาช่องทางนี้</span>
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
                              disabled={busy}
                              aria-label={`ประเภทส่วนลดเฉพาะรายการ ${PROMOTION_CHANNEL_LABELS[channel]}`}
                              value={rule.type}
                              onChange={(event) =>
                                updateChannel(channel, {
                                  type: event.target.value as DiscountType,
                                })
                              }
                            >
                              <option value="percent">เปอร์เซ็นต์ (%)</option>
                              <option value="fixed_baht">
                                จำนวนเงิน (บาท)
                              </option>
                            </select>
                          </label>
                          <label>
                            มูลค่า (
                            {rule.type === "percent" ? "1–99%" : "บาท"})
                            <input
                              type="number"
                              disabled={busy}
                              aria-label={`มูลค่าส่วนลดเฉพาะรายการ ${PROMOTION_CHANNEL_LABELS[channel]}`}
                              min={1}
                              max={
                                rule.type === "percent"
                                  ? 99
                                  : ignoreZeroBasePrice
                                    ? 5000
                                    : Math.max(1, basePrice)
                              }
                              step={1}
                              value={Number.isFinite(rule.value) ? rule.value : ""}
                              onChange={(event) => {
                                const raw = event.target.value.trim();
                                updateChannel(channel, {
                                  value: raw === "" ? Number.NaN : Number(raw),
                                });
                              }}
                            />
                          </label>
                          <div className="promo-preview-strip wide">
                            <span>
                              ราคาหลังลด:{" "}
                              {calc.applied ? (
                                <>
                                  <s>{money(calc.originalPrice)}</s>{" "}
                                  <b>{money(calc.finalPrice)}</b> (ประหยัด{" "}
                                  {money(calc.discountAmount)})
                                </>
                              ) : (
                                money(basePrice)
                              )}
                            </span>
                          </div>
                        </div>
                      )}
                    </fieldset>
                  );
                })}
              </div>
            </>
          )}

          {visibleErrors.length > 0 && (
            <div className="validation" role="alert">
              <ul className="promo-message-list">
                {visibleErrors.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="v4-modal-foot">
          <button
            className="secondary v4-btn v4-btn-secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            ยกเลิก
          </button>
          <button
            className="primary v4-btn v4-btn-primary"
            type="button"
            disabled={busy}
            onClick={handleApply}
          >
            <Save />{" "}
            {busy ? "กำลังบันทึก…" : "ใช้การตั้งค่านี้"}
          </button>
        </div>
      </section>
    </div>
  );
}
