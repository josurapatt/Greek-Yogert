import { Minus, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import ProductImage from "./ProductImage";
import { customerOptionLabels } from "../customerOrder";
import {
  customerRequestLimits,
  productSelectedOptionLimits,
} from "../customerRequestPolicy";
import { toppings } from "../data";
import { effectiveProductOptionGroups } from "../optionCatalogue";
import {
  calculateDiscountedPriceBreakdown,
  channelLabels,
  getChoiceSurcharge,
  getChannelRules,
  getProductPrice,
  isSelectionAvailable,
  money,
  normalizeToppingPackaging,
  packagingSurchargePerUnit,
  productSupportsSeparatedPackaging,
  separatedPackagingAvailabilityError,
  separatedPackagingAvailabilityId,
  toppingPackagingLabels,
  validateSelection,
} from "../lib";
import {
  formatPromotionBadge,
  resolveChoicePromotion,
} from "../utils/discountPricing";
import type {
  CartItem,
  ChoiceSurchargeChannel,
  OptionGroup,
  OrderChannel,
  Product,
  PromotionsSettings,
  SeparatedPackagingPricing,
  ToppingAvailability,
  ToppingPackaging,
} from "../types";

interface Props {
  product: Product;
  channel: OrderChannel;
  initial?: CartItem;
  availability?: ToppingAvailability;
  optionGroups?: OptionGroup[];
  promotions?: PromotionsSettings;
  packagingPricing?: SeparatedPackagingPricing;
  customerLimits?: boolean;
  surchargeChannel?: ChoiceSurchargeChannel;
  onClose(): void;
  onSave(item: CartItem): void;
}

const LEGACY_GROUP_KEY = "__legacy__";

export default function ProductModal({
  product,
  channel,
  initial,
  availability = {},
  optionGroups,
  promotions,
  packagingPricing,
  customerLimits = false,
  surchargeChannel,
  onClose,
  onSave,
}: Props) {
  const usesCatalogue = product.optionGroupAssignments !== undefined;
  const rules = getChannelRules(product, channel);
  const choiceChannel =
    surchargeChannel ?? (customerLimits ? "customerQr" : channel);

  const catalogueState = useMemo(() => {
    try {
      return {
        groups:
          usesCatalogue && optionGroups
            ? effectiveProductOptionGroups(product, optionGroups)
            : [],
        maximum: productSelectedOptionLimits(product, optionGroups).maximum,
        error: "",
      };
    } catch (cause) {
      console.error("Product option configuration is temporarily invalid", {
        productId: product.id,
        cause,
      });
      return {
        groups: [],
        maximum: 0,
        error:
          "ข้อมูลกลุ่มตัวเลือกกำลังอัปเดต กรุณารอสักครู่แล้วลองเปิดสินค้าอีกครั้ง",
      };
    }
  }, [product, optionGroups, usesCatalogue]);
  const effectiveGroups = catalogueState.groups;
  const optionMaximum = catalogueState.maximum;

  // Per-group selection state so Many-to-Many bound groups never mix or collide
  const [selectionsByGroup, setSelectionsByGroup] = useState<
    Record<string, string[]>
  >(() => {
    const initialIds = initial?.selectedOptionIds ?? [];
    if (!usesCatalogue || !optionGroups) {
      return { [LEGACY_GROUP_KEY]: initialIds };
    }
    const grouped: Record<string, string[]> = {};
    for (const group of effectiveGroups) {
      const choiceIds = new Set(group.choices.map((choice) => choice.id));
      grouped[group.id] = initialIds.filter((id) => choiceIds.has(id));
    }
    return grouped;
  });

  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const [selectionLimitError, setSelectionLimitError] = useState("");
  const [quantityLimitError, setQuantityLimitError] = useState("");
  const [packaging, setPackaging] = useState<ToppingPackaging>(
    normalizeToppingPackaging(initial?.toppingPackaging),
  );

  const selected = useMemo(() => {
    if (!usesCatalogue || !optionGroups) {
      return selectionsByGroup[LEGACY_GROUP_KEY] ?? [];
    }
    return effectiveGroups
      .filter((group) => group.active)
      .flatMap((group) => selectionsByGroup[group.id] ?? []);
  }, [effectiveGroups, optionGroups, selectionsByGroup, usesCatalogue]);

  const priceState = useMemo(() => {
    try {
      const result = calculateDiscountedPriceBreakdown(
        product,
        selected,
        toppings,
        channel,
        optionGroups,
        choiceChannel,
        promotions,
      );
      return {
        breakdown: result.breakdown,
        originalBreakdown: result.originalBreakdown,
        baseDiscountAmount: result.baseDiscountAmount,
        toppingDiscountAmount: result.toppingDiscountAmount,
        discountAmount: result.discountAmount,
        appliedPromotion: result.appliedPromotion,
        error: "",
      };
    } catch (cause) {
      console.error("Product pricing could not be rendered", {
        productId: product.id,
        cause,
      });
      const fallbackBasePrice = getProductPrice(product, channel);
      const fallback = {
        basePrice: fallbackBasePrice,
        premiumIncludedSurcharge: 0,
        extraToppingCharges: 0,
        unitPrice: fallbackBasePrice,
      };
      return {
        breakdown: fallback,
        originalBreakdown: fallback,
        baseDiscountAmount: 0,
        toppingDiscountAmount: 0,
        discountAmount: 0,
        appliedPromotion: undefined,
        error: "ข้อมูลราคากำลังอัปเดต กรุณารอสักครู่แล้วลองเปิดสินค้าอีกครั้ง",
      };
    }
  }, [product, selected, channel, optionGroups, choiceChannel, promotions]);

  const breakdown = priceState.breakdown;
  const originalBreakdown = priceState.originalBreakdown;
  const packagingSurcharge = packagingSurchargePerUnit(
    channel,
    packaging,
    packagingPricing,
  );
  const separatedOptionSurcharge = packagingSurchargePerUnit(
    channel,
    "separated",
    packagingPricing,
  );
  const originalUnitPrice = originalBreakdown.unitPrice + packagingSurcharge;
  const unitPrice = breakdown.unitPrice + packagingSurcharge;
  const promoBadge = formatPromotionBadge(priceState.appliedPromotion);
  const globalSeparatedAvailable =
    availability[separatedPackagingAvailabilityId] !== false;
  const productSupportsSeparated = productSupportsSeparatedPackaging(product);
  const packagingError =
    packaging === "separated"
      ? separatedPackagingAvailabilityError(product, availability)
      : null;

  const options = product.availableToppingIds
    .map((id) => toppings.find((item) => item.id === id))
    .filter(Boolean) as typeof toppings;
  const availableIncludedCount = options.filter((option) =>
    isSelectionAvailable(product, option.id, availability),
  ).length;
  const availabilityError =
    product.optionMode === "granola" &&
    product.granolaOptions.every(
      (name) => !isSelectionAvailable(product, name, availability),
    )
      ? "รสชาติที่จำเป็นหมดชั่วคราว"
      : product.optionMode === "toppings" &&
          !rules.allowDuplicateToppings &&
          availableIncludedCount < product.includedToppings
        ? "ท็อปปิ้งที่เปิดขายไม่พอสำหรับเมนูนี้"
        : null;

  const error =
    catalogueState.error ||
    priceState.error ||
    availabilityError ||
    validateSelection(product, selected, channel, availability, optionGroups) ||
    packagingError;

  const selectSingleInGroup = (
    groupKey: string,
    choiceId: string,
    minSelections: number,
  ) => {
    if (!isSelectionAvailable(product, choiceId, availability, optionGroups))
      return;
    setSelectionsByGroup((prev) => {
      const current = prev[groupKey] ?? [];
      if (current[0] === choiceId && minSelections === 0) {
        setSelectionLimitError("");
        return { ...prev, [groupKey]: [] };
      }
      if (current[0] === choiceId) return prev;
      const otherCount = Object.entries(prev).reduce(
        (sum, [key, rows]) => (key === groupKey ? sum : sum + rows.length),
        0,
      );
      if (otherCount + 1 > optionMaximum) {
        setSelectionLimitError(
          `เลือกแล้ว ${otherCount} อย่าง เมนูนี้เลือกได้สูงสุด ${optionMaximum} อย่าง`,
        );
        return prev;
      }
      setSelectionLimitError("");
      return { ...prev, [groupKey]: [choiceId] };
    });
  };

  const addInGroup = (
    groupKey: string,
    choiceId: string,
    maxSelections: number,
    allowDuplicates: boolean,
  ) => {
    if (!isSelectionAvailable(product, choiceId, availability, optionGroups))
      return;
    setSelectionsByGroup((prev) => {
      const current = prev[groupKey] ?? [];
      const total = Object.values(prev).reduce(
        (sum, rows) => sum + rows.length,
        0,
      );
      if (total >= optionMaximum) {
        setSelectionLimitError(
          `เลือกแล้ว ${total} อย่าง เมนูนี้เลือกได้สูงสุด ${optionMaximum} อย่าง`,
        );
        return prev;
      }
      if (current.length >= maxSelections) return prev;
      if (!allowDuplicates && current.includes(choiceId)) return prev;
      setSelectionLimitError("");
      return { ...prev, [groupKey]: [...current, choiceId] };
    });
  };

  const removeInGroup = (groupKey: string, choiceId: string) => {
    setSelectionsByGroup((prev) => {
      const current = prev[groupKey] ?? [];
      const index = current.lastIndexOf(choiceId);
      if (index < 0) return prev;
      setSelectionLimitError("");
      return {
        ...prev,
        [groupKey]: current.filter((_, rowIndex) => rowIndex !== index),
      };
    });
  };

  const save = () => {
    if (error) return;
    const names = customerOptionLabels(product, selected, optionGroups);
    onSave({
      id: initial?.id ?? crypto.randomUUID(),
      productId: product.id,
      productName: product.name,
      basePrice: breakdown.basePrice,
      selectedOptions: names,
      selectedOptionIds: selected,
      selectedChannel: channel,
      quantity,
      unitPrice,
      lineTotal: unitPrice * quantity,
      priceBreakdown: breakdown,
      toppingPackaging: packaging,
      toppingPackagingLabel: toppingPackagingLabels[packaging],
      packagingSurchargePerUnit: packagingSurcharge,
      packagingSurchargeTotal: packagingSurcharge * quantity,
      originalUnitPrice,
      discountAmount: originalUnitPrice - unitPrice,
      finalUnitPrice: unitPrice,
      ...(priceState.appliedPromotion
        ? { appliedPromotion: priceState.appliedPromotion }
        : {}),
      baseOriginalPrice: originalBreakdown.basePrice,
      baseDiscountAmount: priceState.baseDiscountAmount,
      toppingDiscountAmount: priceState.toppingDiscountAmount,
    });
  };

  const isPremium = (id: string) =>
    product.premiumToppingIds
      ? product.premiumToppingIds.includes(id)
      : Boolean(toppings.find((item) => item.id === id)?.premium);

  const legacySelected = selectionsByGroup[LEGACY_GROUP_KEY] ?? [];

  return (
    <div
      className="v4-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`ปรับแต่ง ${product.name}`}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section className="v4-modal v4-option-modal">
        <div className="v4-modal-head">
          <div className="v4-option-modal-hero">
            <div className="v4-option-modal-thumb">
              <ProductImage
                product={product}
                useUploadedImage={!customerLimits}
              />
            </div>
            <div className="v4-option-modal-title">
              <p className="v4-eyebrow">{channelLabels[channel]}</p>
              <h2>{product.name}</h2>
              <div className="price-promo-group">
                {priceState.discountAmount > 0 ? (
                  <>
                    <s className="price-original">{money(originalUnitPrice)}</s>
                    <strong className="price-discounted">
                      {money(unitPrice)}
                    </strong>
                    {promoBadge && (
                      <span className="promo-badge">{promoBadge}</span>
                    )}
                  </>
                ) : (
                  <strong>{money(unitPrice)}</strong>
                )}
              </div>
              {product.description.length > 0 && (
                <p className="v4-option-modal-desc">
                  {product.description.join(" • ")}
                </p>
              )}
            </div>
          </div>
          <button
            className="v4-btn v4-btn-ghost v4-btn-icon"
            type="button"
            onClick={onClose}
            aria-label="ปิด"
          >
            <X size={20} />
          </button>
        </div>

        <div className="v4-modal-body">
          {usesCatalogue &&
            effectiveGroups
              .filter((group) => group.active)
              .map((group) => {
                const groupSelected = selectionsByGroup[group.id] ?? [];
                const isLegacyTopping = group.pricingMode === "legacy-topping";
                const allowDup = isLegacyTopping
                  ? rules.allowDuplicateToppings
                  : group.allowDuplicates;
                const isSingleSelect = group.maxSelections === 1 && !allowDup;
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
                    className="v4-option-group-box catalogue-customer-group"
                    key={group.id}
                    aria-label={group.displayName}
                  >
                    <div className="v4-option-group-box-head">
                      <div className="v4-option-group-head-row">
                        <div className="v4-option-group-title-line">
                          <h3>{group.displayName}</h3>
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
                        <span className="v4-badge v4-badge-blue">
                          {countLabel}
                        </span>
                      </div>
                      <small className="v4-option-group-helper">
                        {helperText}
                      </small>
                    </div>

                    {isSingleSelect ? (
                      <div className="v4-choice-grid">
                        {group.choices
                          .filter((choice) => choice.active)
                          .map((choice) => {
                            const count = groupSelected.includes(choice.id);
                            const soldOut = !isSelectionAvailable(
                              product,
                              choice.id,
                              availability,
                              optionGroups,
                            );
                            const surcharge = getChoiceSurcharge(
                              choice,
                              choiceChannel,
                            );
                            const promoKey = promotions?.choicePromotions?.[
                              choice.id
                            ]
                              ? choice.id
                              : choice.availabilityId &&
                                  promotions?.choicePromotions?.[
                                    choice.availabilityId
                                  ]
                                ? choice.availabilityId
                                : choice.id;
                            const promo =
                              surcharge > 0
                                ? resolveChoicePromotion(
                                    promoKey,
                                    surcharge,
                                    channel,
                                    promotions,
                                  )
                                : null;
                            return (
                              <button
                                key={choice.id}
                                type="button"
                                className={`v4-choice-btn ${count ? "selected" : ""}`}
                                aria-pressed={count}
                                disabled={soldOut}
                                onClick={() =>
                                  selectSingleInGroup(
                                    group.id,
                                    choice.id,
                                    group.minSelections,
                                  )
                                }
                              >
                                <span>{choice.name}</span>
                                {soldOut ? (
                                  <small className="sold-out-label">หมด</small>
                                ) : surcharge > 0 ? (
                                  <small>
                                    +{money(promo ? promo.finalPrice : surcharge)}
                                  </small>
                                ) : null}
                              </button>
                            );
                          })}
                      </div>
                    ) : (
                      <div className="v4-topping-list">
                        {group.choices
                          .filter((choice) => choice.active)
                          .map((choice) => {
                            const count = groupSelected.filter(
                              (id) => id === choice.id,
                            ).length;
                            const soldOut = !isSelectionAvailable(
                              product,
                              choice.id,
                              availability,
                              optionGroups,
                            );
                            const extraCharge = isLegacyTopping
                              ? choice.classification === "premium"
                                ? rules.extraPremiumPrice
                                : rules.extraNormalPrice
                              : getChoiceSurcharge(choice, choiceChannel);
                            return (
                              <div className="v4-topping-row" key={choice.id}>
                                <div className="v4-topping-info">
                                  <strong>{choice.name}</strong>
                                  <div className="v4-topping-meta">
                                    {choice.classification === "premium" && (
                                      <span className="v4-badge v4-badge-amber">
                                        พรีเมียม
                                      </span>
                                    )}
                                    {extraCharge > 0 && (
                                      <small>
                                        {isLegacyTopping
                                          ? `เกินโควตา +${money(extraCharge)}`
                                          : `+${money(extraCharge)}`}
                                      </small>
                                    )}
                                    {soldOut && (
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
                                    onClick={() =>
                                      removeInGroup(group.id, choice.id)
                                    }
                                    disabled={!count}
                                    aria-label={`ลด ${choice.name}`}
                                  >
                                    <Minus size={16} />
                                  </button>
                                  <b className="v4-qty-val">{count}</b>
                                  <button
                                    type="button"
                                    className="v4-qty-btn"
                                    onClick={() =>
                                      addInGroup(
                                        group.id,
                                        choice.id,
                                        group.maxSelections,
                                        allowDup,
                                      )
                                    }
                                    disabled={
                                      soldOut ||
                                      groupSelected.length >=
                                        group.maxSelections ||
                                      (!allowDup && count > 0)
                                    }
                                    aria-label={`เพิ่ม ${choice.name}`}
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

          {!usesCatalogue && product.optionMode === "granola" && (
            <section className="v4-option-group-box" aria-label="เลือกรสกราโนล่า">
              <div className="v4-option-group-box-head">
                <div className="v4-option-group-head-row">
                  <div className="v4-option-group-title-line">
                    <h3>เลือกรสกราโนล่า</h3>
                    <span className="v4-badge v4-badge-red">จำเป็น</span>
                  </div>
                  <span className="v4-badge v4-badge-blue">
                    เลือก 1 รายการ ({legacySelected.length}/1)
                  </span>
                </div>
              </div>
              <div className="v4-choice-grid">
                {product.granolaOptions.map((name) => {
                  const soldOut = !isSelectionAvailable(
                    product,
                    name,
                    availability,
                  );
                  const active = legacySelected[0] === name;
                  return (
                    <button
                      type="button"
                      className={`v4-choice-btn ${active ? "selected" : ""}`}
                      key={name}
                      aria-pressed={active}
                      disabled={soldOut}
                      onClick={() =>
                        selectSingleInGroup(LEGACY_GROUP_KEY, name, 1)
                      }
                    >
                      <span>{name}</span>
                      {soldOut && <small className="sold-out-label">หมด</small>}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {!usesCatalogue && product.optionMode === "toppings" && (
            <section className="v4-option-group-box" aria-label="ท็อปปิ้ง">
              <div className="v4-option-group-box-head">
                <div className="v4-option-group-head-row">
                  <div className="v4-option-group-title-line">
                    <h3>ท็อปปิ้ง</h3>
                    <span className="v4-badge v4-badge-red">
                      รวม {product.includedToppings} อย่าง
                    </span>
                  </div>
                  <span className="v4-badge v4-badge-blue">
                    เลือกแล้ว {legacySelected.length}/{optionMaximum}
                  </span>
                </div>
                <small className="v4-option-group-helper">
                  {rules.allowDuplicateToppings
                    ? "เลือกซ้ำได้"
                    : "เลือกได้อย่างละ 1 ครั้ง"}{" "}
                  · พรีเมียมในโควตา +{rules.premiumIncludedSurcharge}฿ · เกินโควตา ปกติ +
                  {rules.extraNormalPrice}฿ / พรีเมียม +{rules.extraPremiumPrice}฿
                </small>
              </div>
              <div className="v4-topping-list">
                {options.map((option) => {
                  const count = legacySelected.filter(
                    (id) => id === option.id,
                  ).length;
                  const soldOut = !isSelectionAvailable(
                    product,
                    option.id,
                    availability,
                  );
                  return (
                    <div className="v4-topping-row" key={option.id}>
                      <div className="v4-topping-info">
                        <strong>{option.name}</strong>
                        <div className="v4-topping-meta">
                          {isPremium(option.id) && (
                            <span className="v4-badge v4-badge-amber">
                              พรีเมียม
                            </span>
                          )}
                          {soldOut && (
                            <span className="v4-badge v4-badge-red">หมด</span>
                          )}
                        </div>
                      </div>
                      <div className="v4-qty-group">
                        <button
                          type="button"
                          className="v4-qty-btn"
                          onClick={() =>
                            removeInGroup(LEGACY_GROUP_KEY, option.id)
                          }
                          disabled={!count}
                          aria-label={`ลด ${option.name}`}
                        >
                          <Minus size={16} />
                        </button>
                        <b className="v4-qty-val">{count}</b>
                        <button
                          type="button"
                          className="v4-qty-btn"
                          onClick={() =>
                            addInGroup(
                              LEGACY_GROUP_KEY,
                              option.id,
                              optionMaximum,
                              rules.allowDuplicateToppings,
                            )
                          }
                          disabled={
                            soldOut ||
                            (!rules.allowDuplicateToppings && count > 0)
                          }
                          aria-label={`เพิ่ม ${option.name}`}
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Side-by-side V4 Packaging Selection Cards */}
          <section className="v4-option-group-box" aria-label="รูปแบบท็อปปิ้ง">
            <div className="v4-option-group-box-head">
              <h3>รูปแบบท็อปปิ้ง</h3>
            </div>
            <div className="v4-choice-grid">
              <button
                type="button"
                className={`v4-choice-btn ${packaging === "included" ? "selected" : ""}`}
                aria-pressed={packaging === "included"}
                onClick={() => setPackaging("included")}
              >
                <span>{toppingPackagingLabels.included}</span>
                <small>ฟรี</small>
              </button>
              <button
                type="button"
                className={`v4-choice-btn ${packaging === "separated" ? "selected" : ""}`}
                aria-pressed={packaging === "separated"}
                disabled={!globalSeparatedAvailable || !productSupportsSeparated}
                onClick={() => setPackaging("separated")}
              >
                <span>{toppingPackagingLabels.separated}</span>
                <small>
                  {!globalSeparatedAvailable
                    ? "หมด"
                    : !productSupportsSeparated
                      ? "ไม่รองรับ"
                      : separatedOptionSurcharge > 0
                        ? `+${money(separatedOptionSurcharge)} (ไม่หัก %)`
                        : "ฟรี"}
                </small>
              </button>
            </div>
            {separatedOptionSurcharge > 0 && packaging === "separated" && (
              <p className="v4-option-group-note">
                ค่าแยกท็อปปิ้ง +{money(separatedOptionSurcharge)}/ถ้วย
                ไม่นำไปคำนวณส่วนลด % โปรโมชั่น
              </p>
            )}
          </section>

          <div className="price-breakdown">
            <span>
              ราคาหลัก{" "}
              {priceState.baseDiscountAmount > 0 ? (
                <>
                  <s>{money(originalBreakdown.basePrice)}</s>{" "}
                  <b>{money(breakdown.basePrice)}</b>
                </>
              ) : (
                money(breakdown.basePrice)
              )}
            </span>
            {breakdown.premiumIncludedSurcharge > 0 && (
              <span>พรีเมียม +{money(breakdown.premiumIncludedSurcharge)}</span>
            )}
            {breakdown.extraToppingCharges > 0 && (
              <span>เพิ่มพิเศษ +{money(breakdown.extraToppingCharges)}</span>
            )}
            {priceState.discountAmount > 0 && (
              <span className="promo-saving-text">
                ส่วนลดโปรโมชั่น -{money(priceState.discountAmount)}/ถ้วย
              </span>
            )}
            {packagingSurcharge > 0 && (
              <span>ค่าบรรจุภัณฑ์ +{money(packagingSurcharge)}/ถ้วย</span>
            )}
          </div>

          {selectionLimitError && (
            <p className="validation" role="alert">
              {selectionLimitError}
            </p>
          )}
          {quantityLimitError && (
            <p className="validation" role="alert">
              {quantityLimitError}
            </p>
          )}
          {error && <p className="validation">{error}</p>}
        </div>

        <div className="v4-modal-foot">
          <div className="v4-qty-group">
            <button
              type="button"
              className="v4-qty-btn"
              aria-label="ลดจำนวนแก้ว"
              disabled={quantity <= 1}
              onClick={() => {
                setQuantityLimitError("");
                setQuantity(Math.max(1, quantity - 1));
              }}
            >
              <Minus size={16} />
            </button>
            <b className="v4-qty-val">{quantity}</b>
            <button
              type="button"
              className="v4-qty-btn"
              aria-label="เพิ่มจำนวนแก้ว"
              onClick={() => {
                if (
                  customerLimits &&
                  quantity >= customerRequestLimits.maxQuantityPerLine
                ) {
                  setQuantityLimitError(
                    `รายการนี้มี ${quantity} ถ้วย สั่งได้สูงสุด ${customerRequestLimits.maxQuantityPerLine} ถ้วยต่อรายการ`,
                  );
                  return;
                }
                setQuantityLimitError("");
                setQuantity(quantity + 1);
              }}
            >
              <Plus size={16} />
            </button>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-primary v4-option-submit"
            disabled={Boolean(error)}
            onClick={save}
          >
            {initial ? "บันทึกการแก้ไข" : "เพิ่มลงตะกร้า"} •{" "}
            {money(unitPrice * quantity)}
          </button>
        </div>
      </section>
    </div>
  );
}
