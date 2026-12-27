import { Minus, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  getChannelRules,
  getChoiceSurcharge,
  money,
  packagingSurchargePerUnit,
  productSupportsSeparatedPackaging,
  separatedPackagingAvailabilityError,
  toppingPackagingLabels,
} from "../../lib";
import { maxCustomerSelectionsPerProduct } from "../../optionCatalogue";
import type {
  CartItem,
  OptionGroup,
  OrderChannel,
  Product,
  PromotionsSettings,
  SeparatedPackagingPricing,
  Topping,
  ToppingAvailability,
  ToppingPackaging,
} from "../../types";
import { resolveChoicePromotion } from "../../utils/discountPricing";
import {
  decodeCanonicalChoiceId,
  decodeScopedChoiceId,
  getSharedChoiceIds,
  resolveV4ProductOptionGroups,
  toEngineChoiceId,
  v4CalculateDiscountedPriceBreakdown,
  v4FormatOptionLabels,
  v4ValidateSelection,
} from "../v4OptionHelpers";
import V4Thumb from "./V4Thumb";

interface Props {
  product: Product;
  channel: OrderChannel;
  optionGroups: OptionGroup[];
  toppings: Topping[];
  availability: ToppingAvailability;
  promotions: PromotionsSettings;
  packagingPricing: SeparatedPackagingPricing;
  uploadedUrl?: string;
  initialItem?: CartItem;
  customerQrMode?: boolean;
  onClose: () => void;
  onConfirm: (item: CartItem) => void;
}

export default function V4OptionModal({
  product,
  channel,
  optionGroups,
  toppings,
  availability,
  promotions,
  packagingPricing,
  uploadedUrl,
  initialItem,
  customerQrMode = false,
  onClose,
  onConfirm,
}: Props) {
  const effectiveGroups = useMemo(
    () => resolveV4ProductOptionGroups(product, optionGroups),
    [product, optionGroups],
  );

  const sharedIds = useMemo(
    () => getSharedChoiceIds(optionGroups),
    [optionGroups],
  );

  // Track selections strictly per Option Group so bound groups (even with shared choices) never mix
  const [selectionsByGroup, setSelectionsByGroup] = useState<
    Record<string, string[]>
  >(() => {
    const initial: Record<string, string[]> = {};
    const initialIds = initialItem?.selectedOptionIds ?? [];
    for (const group of effectiveGroups) {
      const choiceIds = new Set(group.choices.map((c) => c.id));
      initial[group.id] = initialIds.flatMap((rawId) => {
        const decoded = decodeScopedChoiceId(rawId);
        if (decoded.groupId) {
          return decoded.groupId === group.id && choiceIds.has(decoded.choiceId)
            ? [decoded.choiceId]
            : [];
        }
        return choiceIds.has(decoded.choiceId) ? [decoded.choiceId] : [];
      });
    }
    return initial;
  });

  const [packaging, setPackaging] = useState<ToppingPackaging>(
    () => initialItem?.toppingPackaging ?? "included",
  );
  const [quantity, setQuantity] = useState<number>(
    () => initialItem?.quantity ?? 1,
  );

  const rules = getChannelRules(product, channel);
  const choiceChannel = customerQrMode ? "customerQr" : channel;

  const flatSelectedIds = useMemo(
    () =>
      effectiveGroups.flatMap((g) =>
        (selectionsByGroup[g.id] ?? []).map((cid) =>
          toEngineChoiceId(g.id, decodeCanonicalChoiceId(cid), sharedIds),
        ),
      ),
    [effectiveGroups, selectionsByGroup, sharedIds],
  );
  const totalSelected = flatSelectedIds.length;

  const isChoiceAvailable = (availId?: string, id?: string) =>
    availability[availId ?? id ?? ""] !== false;

  const selectSingleChoice = (
    groupId: string,
    choiceId: string,
    minSelections: number,
  ) => {
    setSelectionsByGroup((prev) => {
      const current = prev[groupId] ?? [];
      if (current[0] === choiceId && minSelections === 0) {
        return { ...prev, [groupId]: [] };
      }
      if (current[0] === choiceId) return prev;
      const otherCount = effectiveGroups
        .filter((g) => g.id !== groupId)
        .reduce((sum, g) => sum + (prev[g.id]?.length ?? 0), 0);
      if (otherCount + 1 > maxCustomerSelectionsPerProduct) return prev;
      return { ...prev, [groupId]: [choiceId] };
    });
  };

  const addGroupChoice = (
    groupId: string,
    choiceId: string,
    maxSelections: number,
    allowDuplicates: boolean,
  ) => {
    setSelectionsByGroup((prev) => {
      const current = prev[groupId] ?? [];
      if (current.length >= maxSelections) return prev;
      const total = effectiveGroups.reduce(
        (sum, g) => sum + (prev[g.id]?.length ?? 0),
        0,
      );
      if (total >= maxCustomerSelectionsPerProduct) return prev;
      if (!allowDuplicates && current.includes(choiceId)) return prev;
      return { ...prev, [groupId]: [...current, choiceId] };
    });
  };

  const removeGroupChoice = (groupId: string, choiceId: string) => {
    setSelectionsByGroup((prev) => {
      const current = prev[groupId] ?? [];
      const idx = current.lastIndexOf(choiceId);
      if (idx < 0) return prev;
      return {
        ...prev,
        [groupId]: current.filter((_, i) => i !== idx),
      };
    });
  };

  const sepError = separatedPackagingAvailabilityError(product, availability);
  const sepFee = packagingSurchargePerUnit(
    channel,
    "separated",
    packagingPricing,
  );
  const activeSepFee = packaging === "separated" ? sepFee : 0;

  const priceCalc = useMemo(() => {
    try {
      return v4CalculateDiscountedPriceBreakdown(
        product,
        flatSelectedIds,
        toppings,
        channel,
        optionGroups,
        choiceChannel,
        promotions,
      );
    } catch {
      return null;
    }
  }, [
    channel,
    choiceChannel,
    flatSelectedIds,
    optionGroups,
    product,
    promotions,
    toppings,
  ]);

  const selectionError = useMemo(
    () =>
      v4ValidateSelection(
        product,
        flatSelectedIds,
        channel,
        availability,
        optionGroups,
      ),
    [availability, channel, flatSelectedIds, optionGroups, product],
  );

  const origUnit = priceCalc
    ? priceCalc.originalBreakdown.unitPrice + activeSepFee
    : product.price + activeSepFee;
  const finalUnit = priceCalc
    ? priceCalc.breakdown.unitPrice + activeSepFee
    : product.price + activeSepFee;
  const lineTotal = finalUnit * quantity;

  const handleConfirm = () => {
    if (selectionError) return;
    if (packaging === "separated" && sepError) return;
    const item: CartItem = {
      id:
        initialItem?.id ??
        `cup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      productName: product.name,
      basePrice: priceCalc?.breakdown.basePrice ?? product.price,
      selectedOptions: v4FormatOptionLabels(
        product,
        flatSelectedIds,
        optionGroups,
      ),
      selectedOptionIds: flatSelectedIds,
      quantity,
      unitPrice: finalUnit,
      selectedChannel: channel,
      toppingPackaging: packaging,
      toppingPackagingLabel: toppingPackagingLabels[packaging],
      packagingSurchargePerUnit: activeSepFee,
      packagingSurchargeTotal: activeSepFee * quantity,
      lineTotal,
    };
    onConfirm(item);
  };

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`ปรับแต่ง ${product.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="v4-modal">
        <div className="v4-modal-head">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.7rem",
              minWidth: 0,
            }}
          >
            <V4Thumb product={product} uploadedUrl={uploadedUrl} />
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
                {product.name}
              </h2>
              <div className="v4-price-group">
                {finalUnit < origUnit && (
                  <span className="v4-price-orig">{money(origUnit)}</span>
                )}
                <span
                  className={`v4-price-final ${finalUnit < origUnit ? "discounted" : ""}`}
                >
                  {money(finalUnit)} / ถ้วย
                </span>
              </div>
              {product.description.length > 0 && (
                <p style={{ fontSize: "0.78rem", color: "#68627a" }}>
                  {product.description.join(" · ")}
                </p>
              )}
            </div>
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
          {effectiveGroups.map((group) => {
            const groupSelected = selectionsByGroup[group.id] ?? [];
            const isLegacyTopping = group.pricingMode === "legacy-topping";
            const allowDup = isLegacyTopping
              ? rules.allowDuplicateToppings
              : group.allowDuplicates;
            const isSingleSelect =
              group.maxSelections === 1 && !allowDup;

            const countLabel =
              isLegacyTopping && group.minSelections > 0
                ? `รวมในชุด ${group.minSelections} · เลือกแล้ว ${groupSelected.length}/${group.maxSelections}`
                : isSingleSelect && group.minSelections === 1
                  ? `เลือก 1 รายการ (${groupSelected.length}/1)`
                  : `เลือกแล้ว ${groupSelected.length}/${group.maxSelections} รายการ`;

            const helperText = isLegacyTopping
              ? group.minSelections > 0
                ? `${allowDup ? "เลือกซ้ำได้" : "เลือกได้อย่างละ 1 ครั้ง"} · พรีเมียมในโควตา +${rules.premiumIncludedSurcharge}฿ · เกินโควตา ปกติ +${rules.extraNormalPrice}฿ / พรีเมียม +${rules.extraPremiumPrice}฿`
                : `${allowDup ? "เลือกซ้ำได้" : "เลือกได้อย่างละ 1 ครั้ง"} · เพิ่มพิเศษ ปกติ +${rules.extraNormalPrice}฿ / พรีเมียม +${rules.extraPremiumPrice}฿`
              : `${allowDup ? "เลือกซ้ำได้" : "เลือกได้อย่างละ 1 ครั้ง"}${
                  group.minSelections > 0
                    ? ` · ขั้นต่ำ ${group.minSelections} รายการ`
                    : ""
                }`;

            return (
              <section
                key={group.id}
                className="v4-option-group-box"
                aria-label={group.displayName}
              >
                <div className="v4-option-group-box-head">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.4rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.4rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <h3 style={{ fontSize: "0.96rem", fontWeight: 900 }}>
                        {group.displayName}
                      </h3>
                      <span
                        className={`v4-badge ${
                          group.minSelections > 0
                            ? "v4-badge-red"
                            : "v4-badge-purple"
                        }`}
                      >
                        {group.minSelections > 0 ? "จำเป็น" : "เลือกเพิ่มได้"}
                      </span>
                    </div>
                    <span className="v4-badge v4-badge-blue">{countLabel}</span>
                  </div>
                  <small style={{ color: "#68627a", fontSize: "0.76rem" }}>
                    {helperText}
                  </small>
                </div>

                {isSingleSelect ? (
                  <div className="v4-choice-grid">
                    {group.choices.map((choice) => {
                      const avail = isChoiceAvailable(
                        choice.availabilityId,
                        choice.id,
                      );
                      const isSel = groupSelected.includes(choice.id);
                      const surcharge = getChoiceSurcharge(
                        choice,
                        choiceChannel,
                      );
                      const promo =
                        surcharge > 0
                          ? resolveChoicePromotion(
                              choice.id,
                              surcharge,
                              channel,
                              promotions,
                            )
                          : null;
                      return (
                        <button
                          key={choice.id}
                          type="button"
                          className={`v4-choice-btn ${isSel ? "selected" : ""}`}
                          disabled={!avail}
                          onClick={() =>
                            selectSingleChoice(
                              group.id,
                              choice.id,
                              group.minSelections,
                            )
                          }
                        >
                          <span>{choice.name}</span>
                          {!avail ? (
                            <span className="v4-badge v4-badge-red">หมด</span>
                          ) : surcharge > 0 ? (
                            <small>
                              +{promo ? promo.finalPrice : surcharge}฿
                            </small>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="v4-topping-list">
                    {group.choices.map((choice) => {
                      const avail = isChoiceAvailable(
                        choice.availabilityId,
                        choice.id,
                      );
                      const count = groupSelected.filter(
                        (id) => id === choice.id,
                      ).length;
                      const customSurcharge = getChoiceSurcharge(
                        choice,
                        choiceChannel,
                      );
                      const extraBase = isLegacyTopping
                        ? choice.classification === "premium"
                          ? rules.extraPremiumPrice
                          : rules.extraNormalPrice
                        : customSurcharge;
                      const promo =
                        extraBase > 0
                          ? resolveChoicePromotion(
                              choice.id,
                              extraBase,
                              channel,
                              promotions,
                            )
                          : null;
                      const canAdd =
                        avail &&
                        groupSelected.length < group.maxSelections &&
                        totalSelected < maxCustomerSelectionsPerProduct &&
                        (allowDup || count === 0);

                      return (
                        <div className="v4-topping-row" key={choice.id}>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "0.35rem",
                                flexWrap: "wrap",
                              }}
                            >
                              <strong style={{ fontSize: "0.9rem" }}>
                                {choice.name}
                              </strong>
                              {choice.classification === "premium" && (
                                <span className="v4-badge v4-badge-amber">
                                  พรีเมียม
                                  {isLegacyTopping
                                    ? ` +${rules.premiumIncludedSurcharge}฿`
                                    : ""}
                                </span>
                              )}
                              {customSurcharge > 0 && (
                                <span className="v4-badge v4-badge-purple">
                                  +{customSurcharge}฿
                                </span>
                              )}
                              {promo && promo.discountAmount > 0 && (
                                <span className="v4-badge v4-badge-promo">
                                  ลด {promo.discountAmount}฿
                                </span>
                              )}
                              {!avail && (
                                <span className="v4-badge v4-badge-red">
                                  หมด
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="v4-qty-group">
                            <button
                              type="button"
                              className="v4-qty-btn"
                              aria-label={`ลด ${choice.name}`}
                              disabled={count === 0}
                              onClick={() =>
                                removeGroupChoice(group.id, choice.id)
                              }
                            >
                              <Minus size={16} />
                            </button>
                            <span className="v4-qty-val">{count}</span>
                            <button
                              type="button"
                              className="v4-qty-btn"
                              aria-label={`เพิ่ม ${choice.name}`}
                              disabled={!canAdd}
                              onClick={() =>
                                addGroupChoice(
                                  group.id,
                                  choice.id,
                                  group.maxSelections,
                                  allowDup,
                                )
                              }
                            >
                              <Plus size={16} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}

          {productSupportsSeparatedPackaging(product) && (
            <section className="v4-option-group-box" aria-label="รูปแบบท็อปปิ้ง">
              <h3 style={{ fontSize: "0.95rem", fontWeight: 900 }}>
                รูปแบบท็อปปิ้ง
              </h3>
              <div className="v4-choice-grid">
                <button
                  type="button"
                  className={`v4-choice-btn ${packaging === "included" ? "selected" : ""}`}
                  onClick={() => setPackaging("included")}
                >
                  <span>ใส่ท็อปปิ้งเลย</span>
                  <small>ฟรี</small>
                </button>
                <button
                  type="button"
                  className={`v4-choice-btn ${packaging === "separated" ? "selected" : ""}`}
                  disabled={Boolean(sepError)}
                  onClick={() => setPackaging("separated")}
                >
                  <span>แยกท็อปปิ้ง</span>
                  <small>
                    {sepError
                      ? "หมด"
                      : sepFee > 0
                        ? `+${sepFee}฿ (ไม่หัก %)`
                        : "ฟรี"}
                  </small>
                </button>
              </div>
              {sepFee > 0 && packaging === "separated" && (
                <p style={{ fontSize: "0.76rem", color: "#a63400" }}>
                  ค่าแยกท็อปปิ้ง +{sepFee}฿/ถ้วย ไม่นำไปคำนวณส่วนลด % โปรโมชั่น
                </p>
              )}
            </section>
          )}

          {selectionError && (
            <div className="v4-notice error">{selectionError}</div>
          )}
        </div>

        <div className="v4-modal-foot">
          <div className="v4-qty-group">
            <button
              type="button"
              className="v4-qty-btn"
              aria-label="ลดจำนวนแก้ว"
              disabled={quantity <= 1}
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            >
              <Minus size={16} />
            </button>
            <span className="v4-qty-val">{quantity}</span>
            <button
              type="button"
              className="v4-qty-btn"
              aria-label="เพิ่มจำนวนแก้ว"
              onClick={() => setQuantity((q) => q + 1)}
            >
              <Plus size={16} />
            </button>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-primary"
            style={{ flex: 1, minWidth: 190 }}
            disabled={
              Boolean(selectionError) ||
              (packaging === "separated" && Boolean(sepError))
            }
            onClick={handleConfirm}
          >
            {initialItem ? "บันทึกการแก้ไข" : "เพิ่มลงตะกร้า"} ·{" "}
            {money(lineTotal)}
          </button>
        </div>
      </div>
    </div>
  );
}
