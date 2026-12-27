import { Minus, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  calculateDiscountedPriceBreakdown,
  getChannelRules,
  getChoiceSurcharge,
  money,
  packagingSurchargePerUnit,
  productSupportsSeparatedPackaging,
  separatedPackagingAvailabilityError,
  toppingPackagingLabels,
  validateSelection,
} from "../../lib";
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
  const [selectedIds, setSelectedIds] = useState<string[]>(
    () => initialItem?.selectedOptionIds ?? [],
  );
  const [extraSelections, setExtraSelections] = useState<
    Record<string, string[]>
  >({});
  const [packaging, setPackaging] = useState<ToppingPackaging>(
    () => initialItem?.toppingPackaging ?? "included",
  );
  const [quantity, setQuantity] = useState<number>(
    () => initialItem?.quantity ?? 1,
  );

  const rules = getChannelRules(product, channel);
  const maxOptions =
    product.optionMode === "granola"
      ? 1
      : (product.maxSelectedOptions ??
        (product.optionMode === "toppings" ? 10 : 0));

  const granolaGroup = optionGroups.find(
    (g) => g.id === "granola-flavour" && g.active,
  );
  const toppingGroup = optionGroups.find(
    (g) => g.id === "toppings" && g.active,
  );

  const extraAssignedGroups = useMemo(() => {
    const ids = new Set(
      (product.optionGroupAssignments ?? []).map((a) => a.groupId),
    );
    return optionGroups.filter(
      (g) =>
        g.active &&
        ids.has(g.id) &&
        g.id !== "granola-flavour" &&
        g.id !== "toppings",
    );
  }, [optionGroups, product.optionGroupAssignments]);

  const granolaChoices = useMemo(() => {
    const allowedSet = new Set(product.granolaOptions);
    if (granolaGroup) {
      return granolaGroup.choices
        .filter(
          (c) =>
            c.active &&
            (!allowedSet.size ||
              allowedSet.has(c.name) ||
              allowedSet.has(c.id) ||
              !c.everUsed),
        )
        .sort((a, b) => a.displayOrder - b.displayOrder);
    }
    return product.granolaOptions.map((name, i) => ({
      id: name,
      name,
      active: true,
      displayOrder: i,
      classification: "normal" as const,
      surcharge: 0,
      availabilityId: name,
      everUsed: true,
    }));
  }, [granolaGroup, product.granolaOptions]);

  const toppingChoices = useMemo(() => {
    if (toppingGroup) {
      return toppingGroup.choices
        .filter(
          (c) =>
            c.active &&
            (product.availableToppingIds.includes(c.id) || !c.everUsed),
        )
        .sort((a, b) => a.displayOrder - b.displayOrder);
    }
    return toppings
      .filter((t) => product.availableToppingIds.includes(t.id))
      .map((t, i) => ({
        id: t.id,
        name: t.name,
        active: true,
        displayOrder: i,
        classification: t.premium ? ("premium" as const) : ("normal" as const),
        surcharge: 0,
        availabilityId: t.id,
        everUsed: true,
      }));
  }, [product.availableToppingIds, toppingGroup, toppings]);

  const labelForId = (id: string) =>
    granolaChoices.find((c) => c.id === id)?.name ??
    toppingChoices.find((c) => c.id === id)?.name ??
    toppings.find((t) => t.id === id)?.name ??
    id;

  const isChoiceAvailable = (availId?: string, id?: string) =>
    availability[availId ?? id ?? ""] !== false;

  const addTopping = (id: string) => {
    if (selectedIds.length >= maxOptions) return;
    if (!rules.allowDuplicateToppings && selectedIds.includes(id)) return;
    setSelectedIds((prev) => [...prev, id]);
  };

  const removeOneTopping = (id: string) => {
    const idx = selectedIds.lastIndexOf(id);
    if (idx < 0) return;
    setSelectedIds((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleExtraChoice = (group: OptionGroup, choiceId: string) => {
    setExtraSelections((prev) => {
      const curr = prev[group.id] ?? [];
      if (curr.includes(choiceId)) {
        return { ...prev, [group.id]: curr.filter((id) => id !== choiceId) };
      }
      if (group.maxSelections === 1) {
        return { ...prev, [group.id]: [choiceId] };
      }
      if (curr.length >= group.maxSelections) return prev;
      return { ...prev, [group.id]: [...curr, choiceId] };
    });
  };

  const sepError = separatedPackagingAvailabilityError(product, availability);
  const sepFee = packagingSurchargePerUnit(
    channel,
    "separated",
    packagingPricing,
  );
  const activeSepFee = packaging === "separated" ? sepFee : 0;

  const extraGroupSurcharge = useMemo(() => {
    let sum = 0;
    const ch = customerQrMode ? "customerQr" : channel;
    for (const group of extraAssignedGroups) {
      for (const cid of extraSelections[group.id] ?? []) {
        const choice = group.choices.find((c) => c.id === cid);
        if (choice) sum += getChoiceSurcharge(choice, ch);
      }
    }
    return sum;
  }, [channel, customerQrMode, extraAssignedGroups, extraSelections]);

  const priceCalc = useMemo(() => {
    try {
      return calculateDiscountedPriceBreakdown(
        product,
        selectedIds,
        toppings,
        channel,
        optionGroups,
        customerQrMode ? "customerQr" : channel,
        promotions,
      );
    } catch {
      return null;
    }
  }, [
    channel,
    customerQrMode,
    optionGroups,
    product,
    promotions,
    selectedIds,
    toppings,
  ]);

  const selectionError = useMemo(() => {
    const baseErr = validateSelection(
      product,
      selectedIds,
      channel,
      availability,
      optionGroups,
    );
    if (baseErr) return baseErr;
    for (const group of extraAssignedGroups) {
      const count = (extraSelections[group.id] ?? []).length;
      if (group.required && count < Math.max(1, group.minSelections)) {
        return `กรุณาเลือก "${group.displayName}" อย่างน้อย ${Math.max(1, group.minSelections)} รายการ`;
      }
    }
    return null;
  }, [
    availability,
    channel,
    extraAssignedGroups,
    extraSelections,
    optionGroups,
    product,
    selectedIds,
  ]);

  const origUnit = priceCalc
    ? priceCalc.originalBreakdown.unitPrice + activeSepFee + extraGroupSurcharge
    : product.price + activeSepFee + extraGroupSurcharge;
  const finalUnit = priceCalc
    ? priceCalc.breakdown.unitPrice + activeSepFee + extraGroupSurcharge
    : product.price + activeSepFee + extraGroupSurcharge;
  const lineTotal = finalUnit * quantity;

  const handleConfirm = () => {
    if (selectionError) return;
    if (packaging === "separated" && sepError) return;
    const extraLabels = extraAssignedGroups.flatMap((group) =>
      (extraSelections[group.id] ?? []).map(
        (cid) => group.choices.find((c) => c.id === cid)?.name ?? cid,
      ),
    );
    const item: CartItem = {
      id:
        initialItem?.id ??
        `cup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      productName: product.name,
      basePrice: priceCalc?.breakdown.basePrice ?? product.price,
      selectedOptions: [...selectedIds.map(labelForId), ...extraLabels],
      selectedOptionIds: selectedIds,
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
          {product.optionMode === "granola" && (
            <section>
              <h3 style={{ fontSize: "0.95rem", marginBottom: "0.45rem" }}>
                เลือกรสกราโนล่า{" "}
                <span className="v4-badge v4-badge-red">เลือก 1 รส</span>
              </h3>
              <div className="v4-choice-grid">
                {granolaChoices.map((choice) => {
                  const avail = isChoiceAvailable(
                    choice.availabilityId,
                    choice.id,
                  );
                  const selected = selectedIds.includes(choice.id);
                  return (
                    <button
                      key={choice.id}
                      type="button"
                      className={`v4-choice-btn ${selected ? "selected" : ""}`}
                      disabled={!avail}
                      onClick={() => setSelectedIds([choice.id])}
                    >
                      <span>{choice.name}</span>
                      {!avail && (
                        <span className="v4-badge v4-badge-red">หมด</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {product.optionMode === "toppings" && (
            <section>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "0.45rem",
                  flexWrap: "wrap",
                  gap: "0.35rem",
                }}
              >
                <h3 style={{ fontSize: "0.95rem" }}>
                  เลือกท็อปปิ้ง{" "}
                  <span className="v4-badge v4-badge-purple">
                    รวมในชุด {product.includedToppings} · เลือกแล้ว{" "}
                    {selectedIds.length}/{maxOptions}
                  </span>
                </h3>
                <span style={{ fontSize: "0.76rem", color: "#68627a" }}>
                  {rules.allowDuplicateToppings
                    ? "เลือกซ้ำได้"
                    : "ช่องทางนี้ห้ามซ้ำ"}{" "}
                  · พรีเมียม +{rules.premiumIncludedSurcharge}฿
                </span>
              </div>
              <div
                style={{
                  border: "1.5px solid #e5e0ee",
                  borderRadius: "14px",
                  overflow: "hidden",
                }}
              >
                {toppingChoices.map((choice) => {
                  const avail = isChoiceAvailable(
                    choice.availabilityId,
                    choice.id,
                  );
                  const count = selectedIds.filter(
                    (id) => id === choice.id,
                  ).length;
                  const extraBase =
                    choice.classification === "premium"
                      ? rules.extraPremiumPrice
                      : rules.extraNormalPrice;
                  const promo = resolveChoicePromotion(
                    choice.id,
                    extraBase,
                    channel,
                    promotions,
                  );
                  const extraBlocked =
                    selectedIds.length >= product.includedToppings &&
                    choice.everUsed &&
                    !rules.allowedExtraToppingIds.includes(choice.id);
                  const canAdd =
                    avail &&
                    selectedIds.length < maxOptions &&
                    (rules.allowDuplicateToppings || count === 0) &&
                    !extraBlocked;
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
                              พรีเมียม +{rules.premiumIncludedSurcharge}฿
                            </span>
                          )}
                          {promo.discountAmount > 0 && (
                            <span className="v4-badge v4-badge-promo">
                              เพิ่มพิเศษลด {promo.discountAmount}฿
                            </span>
                          )}
                          {!avail && (
                            <span className="v4-badge v4-badge-red">หมด</span>
                          )}
                        </div>
                        {extraBlocked && avail && (
                          <small style={{ color: "#a8223d" }}>
                            ช่องทางนี้เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ
                          </small>
                        )}
                      </div>
                      <div className="v4-qty-group">
                        <button
                          type="button"
                          className="v4-qty-btn"
                          aria-label={`ลด ${choice.name}`}
                          disabled={count === 0}
                          onClick={() => removeOneTopping(choice.id)}
                        >
                          <Minus size={16} />
                        </button>
                        <span className="v4-qty-val">{count}</span>
                        <button
                          type="button"
                          className="v4-qty-btn"
                          aria-label={`เพิ่ม ${choice.name}`}
                          disabled={!canAdd}
                          onClick={() => addTopping(choice.id)}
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

          {extraAssignedGroups.map((group) => {
            const activeChoices = group.choices
              .filter((c) => c.active)
              .sort((a, b) => a.displayOrder - b.displayOrder);
            const selected = extraSelections[group.id] ?? [];
            const ch = customerQrMode ? "customerQr" : channel;
            return (
              <section key={group.id}>
                <h3 style={{ fontSize: "0.95rem", marginBottom: "0.45rem" }}>
                  {group.displayName}{" "}
                  <span className="v4-badge v4-badge-purple">
                    {group.required ? "บังคับเลือก · " : ""}สูงสุด{" "}
                    {group.maxSelections}
                  </span>
                </h3>
                <div className="v4-choice-grid">
                  {activeChoices.map((choice) => {
                    const avail = isChoiceAvailable(
                      choice.availabilityId,
                      choice.id,
                    );
                    const fee = getChoiceSurcharge(choice, ch);
                    const isSel = selected.includes(choice.id);
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        className={`v4-choice-btn ${isSel ? "selected" : ""}`}
                        disabled={!avail}
                        onClick={() => toggleExtraChoice(group, choice.id)}
                      >
                        <span>{choice.name}</span>
                        <small>{!avail ? "หมด" : fee > 0 ? `+${fee}฿` : "ฟรี"}</small>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {productSupportsSeparatedPackaging(product) && (
            <section>
              <h3 style={{ fontSize: "0.95rem", marginBottom: "0.45rem" }}>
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
                <p
                  style={{
                    fontSize: "0.76rem",
                    color: "#a63400",
                    marginTop: "0.3rem",
                  }}
                >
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
