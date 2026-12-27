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
  getChannelGroup,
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
import { formatPromotionBadge } from "../utils/discountPricing";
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
  const [selected, setSelected] = useState<string[]>(
    initial?.selectedOptionIds ?? [],
  );
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const [selectionLimitError, setSelectionLimitError] = useState("");
  const [quantityLimitError, setQuantityLimitError] = useState("");
  const [packaging, setPackaging] = useState<ToppingPackaging>(
    normalizeToppingPackaging(initial?.toppingPackaging),
  );
  const rules = getChannelRules(product, channel);
  const choiceChannel =
    surchargeChannel ?? (customerLimits ? "customerQr" : channel);
  const usesCatalogue = product.optionGroupAssignments !== undefined;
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
  const isPlatform = getChannelGroup(channel) === "platform";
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
  const extraOptions = rules.allowedExtraToppingIds
    .map((id) => toppings.find((item) => item.id === id))
    .filter(Boolean) as typeof toppings;
  const includedCount = Math.min(selected.length, product.includedToppings);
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

  const addTopping = (id: string) =>
    setSelected((rows) => {
      if (rows.length >= optionMaximum) {
        setSelectionLimitError(
          `เลือกแล้ว ${rows.length} อย่าง เมนูนี้เลือกได้สูงสุด ${optionMaximum} อย่าง`,
        );
        return rows;
      }
      if (!isSelectionAvailable(product, id, availability, optionGroups))
        return rows;
      if (usesCatalogue) {
        const group = effectiveGroups.find((entry) =>
          entry.choices.some((choice) => choice.id === id),
        );
        if (!group) return rows;
        const groupChoiceIds = new Set(
          group.choices.map((choice) => choice.id),
        );
        const groupCount = rows.filter((choiceId) =>
          groupChoiceIds.has(choiceId),
        ).length;
        if (
          groupCount >= group.maxSelections ||
          (!group.allowDuplicates && rows.includes(id))
        )
          return rows;
      } else if (!rules.allowDuplicateToppings && rows.includes(id))
        return rows;
      setSelectionLimitError("");
      return [...rows, id];
    });
  const removeTopping = (id: string) =>
    setSelected((rows) => {
      const index = rows.lastIndexOf(id);
      if (index < 0) return rows;
      setSelectionLimitError("");
      return rows.filter((_, rowIndex) => rowIndex !== index);
    });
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

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section className="modal-card">
        <button
          className="icon-button modal-close"
          onClick={onClose}
          aria-label="ปิด"
        >
          <X />
        </button>
        <div className="product-hero">
          <ProductImage product={product} useUploadedImage={!customerLimits} />
          <div>
            <p className="eyebrow">{channelLabels[channel]}</p>
            <h2>{product.name}</h2>
            {priceState.baseDiscountAmount > 0 ? (
              <div className="price-promo-group">
                <s className="price-original">
                  {money(originalBreakdown.basePrice)}
                </s>
                <strong className="price-discounted">
                  {money(breakdown.basePrice)}
                </strong>
                {promoBadge && <span className="promo-badge">{promoBadge}</span>}
              </div>
            ) : (
              <strong>{money(breakdown.basePrice)}</strong>
            )}
          </div>
        </div>
        <ul className="contents-list">
          {product.description.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {usesCatalogue &&
          effectiveGroups
            .filter((group) => group.active)
            .map((group) => {
              const choiceIds = new Set(
                group.choices.map((choice) => choice.id),
              );
              const groupCount = selected.filter((id) =>
                choiceIds.has(id),
              ).length;
              return (
                <div className="catalogue-customer-group" key={group.id}>
                  <h3>
                    {group.displayName}{" "}
                    <em>
                      {group.minSelections > 0
                        ? `เลือก ${group.minSelections}–${group.maxSelections} รายการ`
                        : `เลือกได้ไม่เกิน ${group.maxSelections} รายการ`}
                    </em>
                  </h3>
                  <div className="topping-list">
                    {group.choices
                      .filter((choice) => choice.active)
                      .map((choice) => {
                        const count = selected.filter(
                          (id) => id === choice.id,
                        ).length;
                        const soldOut = !isSelectionAvailable(
                          product,
                          choice.id,
                          availability,
                          optionGroups,
                        );
                        return (
                          <div className="topping-row" key={choice.id}>
                            <span>
                              {choice.name}
                              {choice.classification === "premium" && (
                                <small> พรีเมียม</small>
                              )}
                              {getChoiceSurcharge(choice, choiceChannel) >
                                0 && (
                                <small>
                                  {" "}
                                  +
                                  {money(
                                    getChoiceSurcharge(choice, choiceChannel),
                                  )}
                                </small>
                              )}
                              {soldOut && (
                                <small className="sold-out-label"> หมด</small>
                              )}
                            </span>
                            <div>
                              <button
                                onClick={() => removeTopping(choice.id)}
                                disabled={!count}
                                aria-label={`ลด ${choice.name}`}
                              >
                                <Minus />
                              </button>
                              <b>{count}</b>
                              <button
                                onClick={() => addTopping(choice.id)}
                                disabled={
                                  soldOut ||
                                  groupCount >= group.maxSelections ||
                                  (!group.allowDuplicates && count > 0)
                                }
                                aria-label={`เพิ่ม ${choice.name}`}
                              >
                                <Plus />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              );
            })}
        {!usesCatalogue && product.optionMode === "granola" && (
          <div>
            <h3>
              เลือกรสกราโนล่า <em>จำเป็น</em>
            </h3>
            <div className="choice-grid">
              {product.granolaOptions.map((name) => (
                <button
                  className={
                    selected[0] === name ? "choice selected" : "choice"
                  }
                  key={name}
                  disabled={!isSelectionAvailable(product, name, availability)}
                  onClick={() =>
                    isSelectionAvailable(product, name, availability) &&
                    setSelected([name])
                  }
                >
                  {name}{" "}
                  {!isSelectionAvailable(product, name, availability) && (
                    <small className="sold-out-label">หมด</small>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
        {!usesCatalogue && product.optionMode === "toppings" && (
          <div>
            <h3>
              ท็อปปิ้งที่รวมในเมนู{" "}
              <em>เลือก {product.includedToppings} อย่าง</em>
            </h3>
            <p className="hint">
              {rules.allowDuplicateToppings
                ? "เลือกซ้ำได้"
                : "เลือกได้อย่างละ 1 ครั้ง"}{" "}
              • พรีเมียม +{rules.premiumIncludedSurcharge} บาท
            </p>
            <p className="hint">
              เมนูนี้เลือกได้สูงสุด {optionMaximum} อย่าง
              {optionMaximum === customerRequestLimits.maxSelectedOptionsPerLine
                ? " (ขีดจำกัดสูงสุดของคำขอ Customer QR)"
                : " (ใช้ขีดจำกัดของเมนูนี้)"}
            </p>
            <div className="topping-list">
              {options.map((option) => {
                const count = selected.filter((id) => id === option.id).length;
                const soldOut = !isSelectionAvailable(
                  product,
                  option.id,
                  availability,
                );
                const includedFull =
                  isPlatform && includedCount >= product.includedToppings;
                return (
                  <div className="topping-row" key={option.id}>
                    <span>
                      {option.name}
                      {isPremium(option.id) && <small> พรีเมียม</small>}
                      {soldOut && (
                        <small className="sold-out-label"> หมด</small>
                      )}
                    </span>
                    <div>
                      <button
                        onClick={() => removeTopping(option.id)}
                        disabled={!count}
                      >
                        <Minus />
                      </button>
                      <b>{count}</b>
                      <button
                        onClick={() => addTopping(option.id)}
                        disabled={
                          includedFull ||
                          soldOut ||
                          (!rules.allowDuplicateToppings && count > 0)
                        }
                      >
                        <Plus />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {isPlatform && (
              <>
                <h3>
                  เพิ่มพิเศษ <em>+{rules.extraNormalPrice} บาท</em>
                </h3>
                <p className="hint">
                  เพิ่มได้เฉพาะกราโนล่าและบิสคอฟ หลังเลือกท็อปปิ้งในเมนูครบแล้ว
                </p>
                <div className="choice-grid extra-grid">
                  {extraOptions.map((option) => (
                    <button
                      className={
                        selected
                          .slice(product.includedToppings)
                          .includes(option.id)
                          ? "choice selected"
                          : "choice"
                      }
                      key={option.id}
                      disabled={
                        includedCount < product.includedToppings ||
                        selected.includes(option.id) ||
                        !isSelectionAvailable(product, option.id, availability)
                      }
                      onClick={() => addTopping(option.id)}
                    >
                      <Plus /> {option.name}{" "}
                      {!isSelectionAvailable(
                        product,
                        option.id,
                        availability,
                      ) && <small className="sold-out-label">หมด</small>}
                    </button>
                  ))}
                </div>
              </>
            )}
            {!isPlatform && (
              <p className="hint extra-hint">
                เกินโควตา: ท็อปปิ้งปกติ +{rules.extraNormalPrice} บาท • พรีเมียม
                +{rules.extraPremiumPrice} บาท
              </p>
            )}
            <p className="selection-count">
              เลือกแล้ว {selected.length} อย่าง{" "}
              {selected.length > product.includedToppings &&
                `(${selected.length - product.includedToppings} เพิ่มพิเศษ)`}
            </p>
            {selectionLimitError && (
              <p className="validation" role="alert">
                {selectionLimitError}
              </p>
            )}
          </div>
        )}
        <fieldset className="packaging-choice">
          <legend>รูปแบบท็อปปิ้ง</legend>
          <label>
            <input
              type="radio"
              name={`packaging-${product.id}`}
              checked={packaging === "included"}
              onChange={() => setPackaging("included")}
            />
            <span>{toppingPackagingLabels.included}</span>
          </label>
          <label
            className={
              !globalSeparatedAvailable || !productSupportsSeparated
                ? "disabled"
                : ""
            }
          >
            <input
              type="radio"
              name={`packaging-${product.id}`}
              checked={packaging === "separated"}
              disabled={!globalSeparatedAvailable || !productSupportsSeparated}
              onChange={() => setPackaging("separated")}
            />
            <span>
              {toppingPackagingLabels.separated}
              {!globalSeparatedAvailable && (
                <small className="sold-out-label"> หมด</small>
              )}
              {globalSeparatedAvailable && !productSupportsSeparated && (
                <small className="sold-out-label"> ไม่รองรับ</small>
              )}
              {separatedOptionSurcharge > 0 &&
                ` +${money(separatedOptionSurcharge)}/ถ้วย`}
            </span>
          </label>
        </fieldset>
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
        <div className="modal-footer">
          <div className="quantity">
            <button
              onClick={() => {
                setQuantityLimitError("");
                setQuantity(Math.max(1, quantity - 1));
              }}
            >
              <Minus />
            </button>
            <b>{quantity}</b>
            <button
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
              <Plus />
            </button>
          </div>
          <button
            className="primary grow"
            disabled={Boolean(error)}
            onClick={save}
          >
            {initial ? "บันทึกการแก้ไข" : "เพิ่มลงตะกร้า"} •{" "}
            {money(unitPrice * quantity)}
          </button>
        </div>
        {quantityLimitError && (
          <p className="validation" role="alert">
            {quantityLimitError}
          </p>
        )}
        {error && <p className="validation">{error}</p>}
      </section>
    </div>
  );
}
