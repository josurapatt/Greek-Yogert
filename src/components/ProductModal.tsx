import { Minus, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import ProductImage from "./ProductImage";
import { customerOptionLabels } from "../customerOrder";
import {
  customerRequestLimits,
  productSelectedOptionLimits,
} from "../customerRequestPolicy";
import { toppings } from "../data";
import {
  effectiveProductOptionGroups,
  toppingsOptionGroupId,
} from "../optionCatalogue";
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
const extraKeyOf = (groupKey: string) => `${groupKey}::extra`;
const LEGACY_EXTRA_KEY = extraKeyOf(LEGACY_GROUP_KEY);

function buildInitialSelectionsByGroup(
  product: Product,
  optionGroups: OptionGroup[] | undefined,
  effectiveGroups: OptionGroup[],
  usesCatalogue: boolean,
  initial?: CartItem,
): Record<string, string[]> {
  const initialIds = initial?.selectedOptionIds ?? [];
  if (!usesCatalogue || !optionGroups) {
    if (product.optionMode === "toppings" && product.includedToppings > 0) {
      return {
        [LEGACY_GROUP_KEY]: initialIds.slice(0, product.includedToppings),
        [LEGACY_EXTRA_KEY]: initialIds.slice(product.includedToppings),
      };
    }
    return { [LEGACY_GROUP_KEY]: initialIds };
  }
  const remaining = new Map<string, number>();
  for (const id of initialIds) {
    remaining.set(id, (remaining.get(id) ?? 0) + 1);
  }
  const grouped: Record<string, string[]> = {};
  for (const group of effectiveGroups.filter((entry) => entry.active)) {
    const choiceIds = new Set(group.choices.map((choice) => choice.id));
    const matched: string[] = [];
    for (const id of initialIds) {
      if (matched.length >= group.maxSelections) break;
      if (!choiceIds.has(id)) continue;
      const left = remaining.get(id) ?? 0;
      if (left <= 0) continue;
      matched.push(id);
      remaining.set(id, left - 1);
    }
    if (group.pricingMode === "legacy-topping" && group.minSelections > 0) {
      grouped[group.id] = matched.slice(0, group.minSelections);
      grouped[extraKeyOf(group.id)] = matched.slice(group.minSelections);
    } else {
      grouped[group.id] = matched;
    }
  }
  return grouped;
}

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
  const activeGroupKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!usesCatalogue || !optionGroups) {
      keys.add(LEGACY_GROUP_KEY);
      keys.add(LEGACY_EXTRA_KEY);
      return keys;
    }
    for (const group of effectiveGroups) {
      if (!group.active) continue;
      keys.add(group.id);
      if (group.pricingMode === "legacy-topping" && group.minSelections > 0) {
        keys.add(extraKeyOf(group.id));
      }
    }
    return keys;
  }, [effectiveGroups, optionGroups, usesCatalogue]);

  // Per-group state split into included quota vs extra add-on blocks so
  // Many-to-Many bound groups never mix and extras are visually distinct.
  const [selectionsByGroup, setSelectionsByGroup] = useState<
    Record<string, string[]>
  >(() =>
    buildInitialSelectionsByGroup(
      product,
      optionGroups,
      effectiveGroups,
      usesCatalogue,
      initial,
    ),
  );

  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const [selectionLimitError, setSelectionLimitError] = useState("");
  const [quantityLimitError, setQuantityLimitError] = useState("");
  const [packaging, setPackaging] = useState<ToppingPackaging>(
    normalizeToppingPackaging(initial?.toppingPackaging),
  );

  const prevIdentityRef = useRef({
    productId: product.id,
    initialId: initial?.id,
  });
  useEffect(() => {
    const previous = prevIdentityRef.current;
    if (
      previous.productId === product.id &&
      previous.initialId === initial?.id
    )
      return;
    prevIdentityRef.current = {
      productId: product.id,
      initialId: initial?.id,
    };
    setSelectionsByGroup(
      buildInitialSelectionsByGroup(
        product,
        optionGroups,
        effectiveGroups,
        usesCatalogue,
        initial,
      ),
    );
    setQuantity(initial?.quantity ?? 1);
    setPackaging(normalizeToppingPackaging(initial?.toppingPackaging));
    setSelectionLimitError("");
    setQuantityLimitError("");
  }, [product, optionGroups, effectiveGroups, usesCatalogue, initial]);

  const prevChannelRef = useRef(channel);
  useEffect(() => {
    if (prevChannelRef.current === channel) return;
    prevChannelRef.current = channel;
    setSelectionLimitError("");
    setQuantityLimitError("");
  }, [channel]);

  const selected = useMemo(() => {
    if (!usesCatalogue || !optionGroups) {
      if (product.optionMode === "toppings" && product.includedToppings > 0) {
        return [
          ...(selectionsByGroup[LEGACY_GROUP_KEY] ?? []),
          ...(selectionsByGroup[LEGACY_EXTRA_KEY] ?? []),
        ];
      }
      return selectionsByGroup[LEGACY_GROUP_KEY] ?? [];
    }
    return effectiveGroups
      .filter((group) => group.active)
      .flatMap((group) =>
        group.pricingMode === "legacy-topping" && group.minSelections > 0
          ? [
              ...(selectionsByGroup[group.id] ?? []),
              ...(selectionsByGroup[extraKeyOf(group.id)] ?? []),
            ]
          : (selectionsByGroup[group.id] ?? []),
      );
  }, [
    effectiveGroups,
    optionGroups,
    product.includedToppings,
    product.optionMode,
    selectionsByGroup,
    usesCatalogue,
  ]);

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
  const availabilityError = usesCatalogue
    ? null
    : product.optionMode === "granola" &&
        product.granolaOptions.every(
          (name) => !isSelectionAvailable(product, name, availability),
        )
      ? "รสชาติที่จำเป็นหมดชั่วคราว"
      : product.optionMode === "toppings" &&
          !rules.allowDuplicateToppings &&
          availableIncludedCount < product.includedToppings
        ? "ท็อปปิ้งที่เปิดขายไม่พอสำหรับเมนูนี้"
        : null;

  const productActiveError =
    product.active === false ? "สินค้านี้หมดชั่วคราว" : null;
  const catalogueAvailabilityError = (() => {
    if (!usesCatalogue || !optionGroups) return null;
    for (const group of effectiveGroups) {
      if (!group.active || group.minSelections <= 0) continue;
      const allowDup =
        group.id === toppingsOptionGroupId
          ? rules.allowDuplicateToppings
          : group.allowDuplicates;
      const availableCount = group.choices.filter(
        (choice) =>
          choice.active &&
          isSelectionAvailable(product, choice.id, availability, optionGroups),
      ).length;
      if (
        allowDup ? availableCount === 0 : availableCount < group.minSelections
      ) {
        return `ตัวเลือกในกลุ่ม ${group.displayName} ที่เปิดขายไม่พอสำหรับเมนูนี้`;
      }
    }
    return null;
  })();
  const quantityError =
    !Number.isInteger(quantity) || quantity < 1
      ? "กรุณาระบุจำนวนอย่างน้อย 1 ถ้วย"
      : customerLimits &&
          quantity > customerRequestLimits.maxQuantityPerLine
        ? `สั่งได้สูงสุด ${customerRequestLimits.maxQuantityPerLine} ถ้วยต่อรายการ`
        : null;

  const error =
    productActiveError ||
    catalogueState.error ||
    priceState.error ||
    availabilityError ||
    catalogueAvailabilityError ||
    quantityError ||
    validateSelection(product, selected, channel, availability, optionGroups) ||
    packagingError;

  const countActiveSelections = (
    map: Record<string, string[]>,
    excludeKey?: string,
  ) =>
    Object.entries(map).reduce(
      (sum, [key, rows]) =>
        key === excludeKey || !activeGroupKeys.has(key)
          ? sum
          : sum + rows.length,
      0,
    );

  const resolveDisplayedChoiceCharge = (
    choice: { id: string; availabilityId?: string },
    charge: number,
  ) => {
    if (charge <= 0) return null;
    const promoKey =
      choice.availabilityId &&
      promotions?.choicePromotions?.[choice.availabilityId]
        ? choice.availabilityId
        : choice.id;
    return resolveChoicePromotion(promoKey, charge, channel, promotions);
  };

  const renderChoiceCharge = (
    choice: { id: string; availabilityId?: string },
    charge: number,
  ) => {
    const promo = resolveDisplayedChoiceCharge(choice, charge);
    if (promo && promo.discountAmount > 0) {
      return (
        <small>
          <s>+{money(charge)}</s> <b>+{money(promo.finalPrice)}</b>
        </small>
      );
    }
    return <small>+{money(charge)}</small>;
  };

  const selectSingleInGroup = (
    groupKey: string,
    choiceId: string,
    minSelections: number,
  ) => {
    const current = selectionsByGroup[groupKey] ?? [];
    if (current[0] === choiceId && minSelections === 0) {
      setSelectionLimitError("");
      setSelectionsByGroup((prev) => ({ ...prev, [groupKey]: [] }));
      return;
    }
    if (!isSelectionAvailable(product, choiceId, availability, optionGroups))
      return;
    if (current[0] === choiceId) return;
    const otherCount = countActiveSelections(selectionsByGroup, groupKey);
    if (otherCount + 1 > optionMaximum) {
      setSelectionLimitError(
        `เลือกแล้ว ${otherCount} อย่าง เมนูนี้เลือกได้สูงสุด ${optionMaximum} อย่าง`,
      );
      return;
    }
    setSelectionLimitError("");
    setSelectionsByGroup((prev) => ({ ...prev, [groupKey]: [choiceId] }));
  };

  const addInGroup = (
    groupKey: string,
    choiceId: string,
    maxSelections: number,
    allowDuplicates: boolean,
    combinedCheckKey?: string,
    limitMessage?: string,
  ) => {
    if (!isSelectionAvailable(product, choiceId, availability, optionGroups))
      return;
    const current = selectionsByGroup[groupKey] ?? [];
    const total = countActiveSelections(selectionsByGroup);
    if (total >= optionMaximum) {
      setSelectionLimitError(
        `เลือกแล้ว ${total} อย่าง เมนูนี้เลือกได้สูงสุด ${optionMaximum} อย่าง`,
      );
      return;
    }
    if (current.length >= maxSelections) {
      setSelectionLimitError(
        limitMessage ?? `เลือกได้สูงสุด ${maxSelections} อย่างในกลุ่มนี้`,
      );
      return;
    }
    const dupPool = combinedCheckKey
      ? [...current, ...(selectionsByGroup[combinedCheckKey] ?? [])]
      : current;
    if (!allowDuplicates && dupPool.includes(choiceId)) return;
    setSelectionLimitError("");
    setSelectionsByGroup((prev) => ({
      ...prev,
      [groupKey]: [...(prev[groupKey] ?? []), choiceId],
    }));
  };

  const removeInGroup = (
    groupKey: string,
    choiceId: string,
    promoteFromKey?: string,
  ) => {
    const current = selectionsByGroup[groupKey] ?? [];
    if (current.lastIndexOf(choiceId) < 0) return;
    setSelectionLimitError("");
    setSelectionsByGroup((prev) => {
      const prevCurrent = prev[groupKey] ?? [];
      const index = prevCurrent.lastIndexOf(choiceId);
      if (index < 0) return prev;
      const nextCurrent = prevCurrent.filter(
        (_, rowIndex) => rowIndex !== index,
      );
      if (promoteFromKey) {
        const extras = prev[promoteFromKey] ?? [];
        if (extras.length > 0) {
          return {
            ...prev,
            [groupKey]: [...nextCurrent, extras[0]],
            [promoteFromKey]: extras.slice(1),
          };
        }
      }
      return {
        ...prev,
        [groupKey]: nextCurrent,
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

  const legacyIncluded = selectionsByGroup[LEGACY_GROUP_KEY] ?? [];
  const legacyExtras = selectionsByGroup[LEGACY_EXTRA_KEY] ?? [];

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
                const isLegacyQuotaTopping =
                  group.pricingMode === "legacy-topping" &&
                  group.minSelections > 0;
                const allowDup =
                  group.id === toppingsOptionGroupId
                    ? rules.allowDuplicateToppings
                    : group.allowDuplicates;

                if (isLegacyQuotaTopping) {
                  const incKey = group.id;
                  const extKey = extraKeyOf(group.id);
                  const includedIds = selectionsByGroup[incKey] ?? [];
                  const extraIds = selectionsByGroup[extKey] ?? [];
                  const quota = group.minSelections;
                  const quotaFull = includedIds.length >= quota;
                  const extraCap = Math.max(0, group.maxSelections - quota);
                  const activeChoices = group.choices.filter(
                    (choice) => choice.active,
                  );

                  return (
                    <div
                      key={group.id}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.75rem",
                      }}
                    >
                      {/* Block 1: Included Quota Toppings */}
                      <section
                        className="v4-option-group-box catalogue-customer-group"
                        data-block="included"
                        aria-label={`${group.displayName} ในเมนู`}
                      >
                        <div className="v4-option-group-box-head">
                          <div className="v4-option-group-head-row">
                            <div className="v4-option-group-title-line">
                              <h3>
                                {group.displayName}ในเมนู (รวมในชุด {quota} อย่าง)
                              </h3>
                              <span
                                className={`v4-badge ${
                                  quotaFull ? "v4-badge-green" : "v4-badge-red"
                                }`}
                              >
                                {quotaFull ? "ครบโควตา" : "จำเป็น"}
                              </span>
                            </div>
                            <span className="v4-badge v4-badge-blue">
                              เลือกแล้ว {includedIds.length}/{quota}
                            </span>
                          </div>
                          <small className="v4-option-group-helper">
                            เลือกฟรีตามโควตา {quota} อย่าง · พรีเมียมในโควตา +
                            {rules.premiumIncludedSurcharge}฿ ·{" "}
                            {allowDup
                              ? "เลือกซ้ำได้"
                              : "เลือกได้อย่างละ 1 ครั้ง"}
                          </small>
                        </div>

                        {quotaFull && (
                          <div className="v4-quota-done-banner">
                            เลือกท็อปปิ้งในเมนูครบแล้ว — หากต้องการเพิ่ม
                            เลือกได้ที่กล่อง &quot;เพิ่มท็อปปิ้งพิเศษ&quot; ด้านล่าง
                          </div>
                        )}

                        <div className="v4-topping-list">
                          {activeChoices.map((choice) => {
                            const count = includedIds.filter(
                              (id) => id === choice.id,
                            ).length;
                            const dupBlocked =
                              !allowDup &&
                              (count > 0 || extraIds.includes(choice.id));
                            const soldOut = !isSelectionAvailable(
                              product,
                              choice.id,
                              availability,
                              optionGroups,
                            );
                            return (
                              <div className="v4-topping-row" key={choice.id}>
                                <div className="v4-topping-info">
                                  <strong>{choice.name}</strong>
                                  <div className="v4-topping-meta">
                                    {choice.classification === "premium" && (
                                      <>
                                        <span className="v4-badge v4-badge-amber">
                                          พรีเมียม
                                        </span>
                                        {renderChoiceCharge(
                                          choice,
                                          rules.premiumIncludedSurcharge,
                                        )}
                                      </>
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
                                      removeInGroup(incKey, choice.id, extKey)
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
                                        incKey,
                                        choice.id,
                                        quota,
                                        allowDup,
                                        extKey,
                                      )
                                    }
                                    disabled={soldOut || quotaFull || dupBlocked}
                                    aria-label={`เพิ่ม ${choice.name}`}
                                  >
                                    <Plus size={16} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>

                      {/* Block 2: Extra Add-On Toppings */}
                      {extraCap > 0 && (
                        <section
                          className="v4-option-group-box is-extra-box"
                          data-block="extra"
                          aria-label="เพิ่มท็อปปิ้งพิเศษ"
                        >
                          <div className="v4-option-group-box-head">
                            <div className="v4-option-group-head-row">
                              <div className="v4-option-group-title-line">
                                <h3>เพิ่มท็อปปิ้งพิเศษ</h3>
                                <span className="v4-badge v4-badge-purple">
                                  เลือกเพิ่มได้
                                </span>
                              </div>
                              <span className="v4-badge v4-badge-blue">
                                เพิ่มพิเศษ {extraIds.length}/{extraCap} · รวม{" "}
                                {includedIds.length + extraIds.length}/
                                {optionMaximum}
                              </span>
                            </div>
                            <small className="v4-option-group-helper">
                              ปกติ +{rules.extraNormalPrice}฿ / พรีเมียม +
                              {rules.extraPremiumPrice}฿ ต่ออย่าง
                            </small>
                          </div>

                          {!quotaFull && (
                            <div className="v4-quota-pending-banner">
                              เลือกท็อปปิ้งในเมนูให้ครบ {quota} อย่างก่อน
                              เพื่อเพิ่มท็อปปิ้งพิเศษ
                            </div>
                          )}

                          <div className="v4-topping-list">
                            {activeChoices.map((choice) => {
                              const count = extraIds.filter(
                                (id) => id === choice.id,
                              ).length;
                              const dupBlocked =
                                !allowDup &&
                                (count > 0 || includedIds.includes(choice.id));
                              const soldOut = !isSelectionAvailable(
                                product,
                                choice.id,
                                availability,
                                optionGroups,
                              );
                              const extraCharge =
                                choice.classification === "premium"
                                  ? rules.extraPremiumPrice
                                  : rules.extraNormalPrice;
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
                                      {renderChoiceCharge(choice, extraCharge)}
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
                                        removeInGroup(extKey, choice.id)
                                      }
                                      disabled={!count}
                                      aria-label={`ลดพิเศษ ${choice.name}`}
                                    >
                                      <Minus size={16} />
                                    </button>
                                    <b className="v4-qty-val">{count}</b>
                                    <button
                                      type="button"
                                      className="v4-qty-btn"
                                      onClick={() =>
                                        addInGroup(
                                          extKey,
                                          choice.id,
                                          extraCap,
                                          allowDup,
                                          incKey,
                                        )
                                      }
                                      disabled={
                                        soldOut || !quotaFull || dupBlocked
                                      }
                                      aria-label={`เพิ่มพิเศษ ${choice.name}`}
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
                    </div>
                  );
                }

                // Non-quota option group (e.g., รสกราโนล่า or custom surcharge group)
                const groupSelected = selectionsByGroup[group.id] ?? [];
                const isSingleSelect = group.maxSelections === 1 && !allowDup;
                const countLabel =
                  isSingleSelect && group.minSelections === 1
                    ? `เลือก 1 รายการ (${groupSelected.length}/1)`
                    : `เลือกแล้ว ${groupSelected.length}/${group.maxSelections} รายการ`;
                const helperText =
                  group.pricingMode === "legacy-topping"
                    ? `${allowDup ? "เลือกซ้ำได้" : "เลือกได้อย่างละ 1 ครั้ง"} · เพิ่มพิเศษ ปกติ +${rules.extraNormalPrice}฿ / พรีเมียม +${rules.extraPremiumPrice}฿`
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
                            return (
                              <button
                                key={choice.id}
                                type="button"
                                className={`v4-choice-btn ${count ? "selected" : ""}`}
                                aria-pressed={count}
                                disabled={
                                  soldOut &&
                                  !(count && group.minSelections === 0)
                                }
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
                                  renderChoiceCharge(choice, surcharge)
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
                            const extraCharge =
                              group.pricingMode === "legacy-topping"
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
                                    {extraCharge > 0 &&
                                      renderChoiceCharge(choice, extraCharge)}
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
                                      (!allowDup && count > 0) ||
                                      groupSelected.length >=
                                        group.maxSelections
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
                    เลือก 1 รายการ ({legacyIncluded.length}/1)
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
                  const active = legacyIncluded[0] === name;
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

          {!usesCatalogue &&
            product.optionMode === "toppings" &&
            (() => {
              const quota = product.includedToppings;
              const quotaFull = legacyIncluded.length >= quota;
              const extraCap = Math.max(0, optionMaximum - quota);
              return (
                <>
                  {/* Block 1: Included Quota Toppings (legacy product) */}
                  <section
                    className="v4-option-group-box"
                    data-block="included"
                    aria-label="ท็อปปิ้งในเมนู"
                  >
                    <div className="v4-option-group-box-head">
                      <div className="v4-option-group-head-row">
                        <div className="v4-option-group-title-line">
                          <h3>ท็อปปิ้งในเมนู (รวมในชุด {quota} อย่าง)</h3>
                          <span
                            className={`v4-badge ${
                              quotaFull ? "v4-badge-green" : "v4-badge-red"
                            }`}
                          >
                            {quotaFull ? "ครบโควตา" : "จำเป็น"}
                          </span>
                        </div>
                        <span className="v4-badge v4-badge-blue">
                          เลือกแล้ว {legacyIncluded.length}/{quota}
                        </span>
                      </div>
                      <small className="v4-option-group-helper">
                        เลือกฟรีตามโควตา {quota} อย่าง · พรีเมียมในโควตา +
                        {rules.premiumIncludedSurcharge}฿ ·{" "}
                        {rules.allowDuplicateToppings
                          ? "เลือกซ้ำได้"
                          : "เลือกได้อย่างละ 1 ครั้ง"}
                      </small>
                    </div>

                    {quotaFull && (
                      <div className="v4-quota-done-banner">
                        เลือกท็อปปิ้งในเมนูครบแล้ว — หากต้องการเพิ่ม
                        เลือกได้ที่กล่อง &quot;เพิ่มท็อปปิ้งพิเศษ&quot; ด้านล่าง
                      </div>
                    )}

                    <div className="v4-topping-list">
                      {options.map((option) => {
                        const count = legacyIncluded.filter(
                          (id) => id === option.id,
                        ).length;
                        const dupBlocked =
                          !rules.allowDuplicateToppings &&
                          (count > 0 || legacyExtras.includes(option.id));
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
                                  <>
                                    <span className="v4-badge v4-badge-amber">
                                      พรีเมียม
                                    </span>
                                    {renderChoiceCharge(
                                      option,
                                      rules.premiumIncludedSurcharge,
                                    )}
                                  </>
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
                                  removeInGroup(
                                    LEGACY_GROUP_KEY,
                                    option.id,
                                    LEGACY_EXTRA_KEY,
                                  )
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
                                    quota,
                                    rules.allowDuplicateToppings,
                                    LEGACY_EXTRA_KEY,
                                  )
                                }
                                disabled={soldOut || quotaFull || dupBlocked}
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

                  {/* Block 2: Extra Add-On Toppings (legacy product) */}
                  {extraCap > 0 && (
                    <section
                      className="v4-option-group-box is-extra-box"
                      data-block="extra"
                      aria-label="เพิ่มท็อปปิ้งพิเศษ"
                    >
                      <div className="v4-option-group-box-head">
                        <div className="v4-option-group-head-row">
                          <div className="v4-option-group-title-line">
                            <h3>เพิ่มท็อปปิ้งพิเศษ</h3>
                            <span className="v4-badge v4-badge-purple">
                              เลือกเพิ่มได้
                            </span>
                          </div>
                          <span className="v4-badge v4-badge-blue">
                            เพิ่มพิเศษ {legacyExtras.length}/{extraCap} · รวม{" "}
                            {legacyIncluded.length + legacyExtras.length}/
                            {optionMaximum}
                          </span>
                        </div>
                        <small className="v4-option-group-helper">
                          ปกติ +{rules.extraNormalPrice}฿ / พรีเมียม +
                          {rules.extraPremiumPrice}฿ ต่ออย่าง
                        </small>
                      </div>

                      {!quotaFull && (
                        <div className="v4-quota-pending-banner">
                          เลือกท็อปปิ้งในเมนูให้ครบ {quota} อย่างก่อน
                          เพื่อเพิ่มท็อปปิ้งพิเศษ
                        </div>
                      )}

                      <div className="v4-topping-list">
                        {options.map((option) => {
                          const count = legacyExtras.filter(
                            (id) => id === option.id,
                          ).length;
                          const dupBlocked =
                            !rules.allowDuplicateToppings &&
                            (count > 0 || legacyIncluded.includes(option.id));
                          const soldOut = !isSelectionAvailable(
                            product,
                            option.id,
                            availability,
                          );
                          const extraCharge = isPremium(option.id)
                            ? rules.extraPremiumPrice
                            : rules.extraNormalPrice;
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
                                  {renderChoiceCharge(option, extraCharge)}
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
                                    removeInGroup(LEGACY_EXTRA_KEY, option.id)
                                  }
                                  disabled={!count}
                                  aria-label={`ลดพิเศษ ${option.name}`}
                                >
                                  <Minus size={16} />
                                </button>
                                <b className="v4-qty-val">{count}</b>
                                <button
                                  type="button"
                                  className="v4-qty-btn"
                                  onClick={() =>
                                    addInGroup(
                                      LEGACY_EXTRA_KEY,
                                      option.id,
                                      extraCap,
                                      rules.allowDuplicateToppings,
                                      LEGACY_GROUP_KEY,
                                    )
                                  }
                                  disabled={soldOut || !quotaFull || dupBlocked}
                                  aria-label={`เพิ่มพิเศษ ${option.name}`}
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
                </>
              );
            })()}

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
          {error && (
            <p className="validation" role="alert">
              {error}
            </p>
          )}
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
