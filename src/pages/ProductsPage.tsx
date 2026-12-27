import { Copy, Plus, Save, Tag } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import "../catalogue.css";
import GlobalPackagingAvailabilityToggle from "../components/GlobalPackagingAvailabilityToggle";
import OptionGroupManager from "../components/OptionGroupManager";
import ProductImage from "../components/ProductImage";
import ProductImageUploadField from "../components/ProductImageUploadField";
import ProductOptionAssignmentsField from "../components/ProductOptionAssignmentsField";
import PromotionOverrideModal from "../components/PromotionOverrideModal";
import StorePromotionModal from "../components/StorePromotionModal";
import { catalogueAdminErrorMessage } from "../catalogueAdmin";
import { normalizeProduct, toppings } from "../data";
import { useShowLegacyFields } from "../devMode";
import { getChannelRules, getProductPrice, money } from "../lib";
import { productSelectedOptionLimits } from "../customerRequestPolicy";
import {
  fallbackOptionGroups,
  toppingsOptionGroupId,
} from "../optionCatalogue";
import { useData } from "../store";
import {
  AVAILABILITY_WRITE_TIMEOUT_MS,
  withTimeout,
} from "../utils/asyncQueue";
import {
  createDefaultCustomOverride,
  DEFAULT_PROMOTIONS_SETTINGS,
  formatChannelRuleSummary,
  formatPromotionBadge,
  formatScheduleSummary,
  isScheduleActive,
  resolveProductPromotion,
  validateProductPromotion,
} from "../utils/discountPricing";
import {
  partitionProductsForManagement,
  type OptimisticProductState,
} from "../utils/productSorting";
import { createToggleCoalescer } from "../utils/toggleCoalescer";
import type {
  ChannelGroup,
  ChannelToppingRules,
  OptionChoice,
  OptionGroup,
  OrderChannel,
  Product,
  ProductDisabledSource,
} from "../types";

type ProductsTab = "availability" | "products" | "groups";

const blankProduct = (catalogueToppings: OptionChoice[]) =>
  normalizeProduct({
    id: `product-${Date.now()}`,
    name: "สินค้าใหม่",
    price: 0,
    emoji: "🥣",
    description: ["กรีกโยเกิร์ต"],
    optionMode: "none",
    includedToppings: 0,
    maxSelectedOptions: 0,
    granolaOptions: ["กล้วย", "เบอร์รี่รวม", "ช็อกโกแลต", "น้ำผึ้ง"],
    availableToppingIds: catalogueToppings
      .filter((item) => item.active)
      .map((item) => item.id),
    premiumToppingIds: catalogueToppings
      .filter((item) => item.active && item.classification === "premium")
      .map((item) => item.id),
    premiumIncludedSurcharge: 5,
    extraNormalPrice: 10,
    extraPremiumPrice: 15,
    supportsSeparatedToppingPackaging: true,
    optionGroupAssignments: [],
    active: true,
  });

function productOptionSummary(
  product: Product,
  optionGroups: OptionGroup[],
): string {
  if (product.optionGroupAssignments !== undefined) {
    if (product.optionGroupAssignments.length === 0)
      return "ไม่มีตัวเลือกเพิ่มเติม";
    const names = product.optionGroupAssignments
      .map(
        (assignment) =>
          optionGroups.find((group) => group.id === assignment.groupId)
            ?.displayName,
      )
      .filter(Boolean);
    return names.length > 0
      ? `กลุ่ม: ${names.join(", ")}`
      : `${product.optionGroupAssignments.length} กลุ่มตัวเลือก`;
  }
  if (product.optionMode === "toppings")
    return `รวม ${product.includedToppings} ท็อปปิ้ง`;
  if (product.optionMode === "granola") return "เลือกรสกราโนล่า";
  return "ไม่มีตัวเลือกบังคับ";
}

export default function ProductsPage() {
  const {
    products: storedProducts,
    optionGroups: storedOptionGroups,
    promotions: storedPromotions,
    toppingAvailability,
    syncError = "",
    saveProduct,
    savePromotions,
    setToppingAvailability,
  } = useData();
  const promotions = storedPromotions ?? DEFAULT_PROMOTIONS_SETTINGS;
  const showLegacyFields = useShowLegacyFields();
  const optionGroups = storedOptionGroups ?? fallbackOptionGroups;
  const catalogueToppings =
    optionGroups.find((group) => group.id === toppingsOptionGroupId)?.choices ??
    toppings.map((topping, displayOrder) => ({
      id: topping.id,
      name: topping.name,
      active: true,
      displayOrder,
      classification: topping.premium
        ? ("premium" as const)
        : ("normal" as const),
      surcharge: 0,
      availabilityId: topping.id,
      everUsed: true,
    }));

  const [activeTab, setActiveTab] = useState<ProductsTab>("availability");
  const [editing, setEditing] = useState<Product | null>(null);
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [pendingProductIds, setPendingProductIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [optimisticProductState, setOptimisticProductState] = useState<
    Record<string, OptimisticProductState>
  >({});
  const coalescerRef = useRef(
    createToggleCoalescer<{
      active: boolean;
      disabledSource: ProductDisabledSource | null;
      product: Product;
    }>(),
  );
  const { primary: primaryProducts, menuDisabled: menuDisabledProducts } =
    partitionProductsForManagement(storedProducts, optimisticProductState);
  const [productStatusError, setProductStatusError] = useState("");
  const [pendingChoiceIds, setPendingChoiceIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [optimisticChoiceAvailable, setOptimisticChoiceAvailable] = useState<
    Record<string, boolean>
  >({});
  const [choiceError, setChoiceError] = useState("");
  const [storePromoOpen, setStorePromoOpen] = useState(false);
  const [itemPromoModalOpen, setItemPromoModalOpen] = useState(false);

  // Clear optimistic overrides ONLY when no write is in flight for that ID,
  // the committed revision matches, and stored state equals expected state.
  // This prevents delayed snapshots or earlier completions from bouncing toggles.
  useEffect(() => {
    setOptimisticProductState((current) => {
      const entries = Object.entries(current);
      if (entries.length === 0) return current;
      let changed = false;
      const next = { ...current };
      for (const [id, expected] of entries) {
        if (!coalescerRef.current.canReconcile(id, expected.rev ?? 0)) continue;
        const stored = storedProducts.find((entry) => entry.id === id);
        if (!stored) continue;
        const storedSource =
          stored.active === false ? (stored.disabledSource ?? null) : null;
        const expectedSource =
          expected.active === false ? (expected.disabledSource ?? null) : null;
        if (stored.active === expected.active && storedSource === expectedSource) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [storedProducts]);

  useEffect(() => {
    setOptimisticChoiceAvailable((current) => {
      const entries = Object.entries(current);
      if (entries.length === 0) return current;
      let changed = false;
      const next = { ...current };
      for (const [id, expected] of entries) {
        const stored = toppingAvailability[id] !== false;
        if (stored === expected) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [toppingAvailability]);

  const change = <K extends keyof Product>(key: K, value: Product[K]) =>
    setEditing((product) => (product ? { ...product, [key]: value } : product));

  const setPrice = (channel: OrderChannel, value: number) =>
    setEditing((product) =>
      product
        ? {
            ...product,
            price: channel === "หน้าร้าน" ? value : product.price,
            channelPrices: { ...product.channelPrices, [channel]: value },
          }
        : product,
    );

  const setRule = <K extends keyof ChannelToppingRules>(
    group: ChannelGroup,
    key: K,
    value: ChannelToppingRules[K],
  ) =>
    setEditing((product) => {
      if (!product) return product;
      const current = getChannelRules(
        product,
        group === "platform" ? "Lineman" : "หน้าร้าน",
      );
      return {
        ...product,
        channelRules: {
          ...product.channelRules,
          [group]: { ...current, [key]: value },
        },
      };
    });

  const save = async () => {
    if (!editing?.name.trim() || editing.price < 0) return;
    const promoErrors = validateProductPromotion(editing.promotion, editing);
    if (promoErrors.length > 0) {
      setSaveError(promoErrors.join(" • "));
      return;
    }
    try {
      setSaving(true);
      setSaveError("");
      productSelectedOptionLimits(editing, optionGroups);
      const productToSave: Product = editing.active
        ? { ...editing, disabledSource: undefined }
        : editing;
      await saveProduct(productToSave);
      setSaved(editing.id);
      setEditing(null);
      setItemPromoModalOpen(false);
      setTimeout(() => setSaved(""), 1800);
    } catch (cause) {
      setSaveError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกสินค้าได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  const openEditor = (product: Product) => {
    setSaveError("");
    setEditing(normalizeProduct(product));
  };

  const toggleProductActive = async (
    product: Product,
    source: ProductDisabledSource,
  ) => {
    const currentState = optimisticProductState[product.id];
    const currentActive = currentState ? currentState.active : product.active;
    const nextActive = !currentActive;
    const nextDisabledSource: ProductDisabledSource | null = nextActive
      ? null
      : source;
    const { rev, shouldStartFlush } = coalescerRef.current.schedule(
      product.id,
      {
        active: nextActive,
        disabledSource: nextDisabledSource,
        product,
      },
    );

    setOptimisticProductState((current) => ({
      ...current,
      [product.id]: {
        active: nextActive,
        disabledSource: nextDisabledSource,
        rev,
      },
    }));
    setPendingProductIds((current) => {
      const next = new Set(current);
      next.add(product.id);
      return next;
    });
    setProductStatusError("");

    // If a flush loop is already active for this product, it will pick up the
    // latest coalesced intent right after the current write completes.
    if (!shouldStartFlush) return;

    while (true) {
      const intent = coalescerRef.current.getLatest(product.id);
      if (!intent) break;
      try {
        const payload: Product = intent.value.active
          ? {
              ...intent.value.product,
              active: true,
              disabledSource: undefined,
            }
          : {
              ...intent.value.product,
              active: false,
              disabledSource: intent.value.disabledSource ?? source,
            };
        await withTimeout(saveProduct(payload), AVAILABILITY_WRITE_TIMEOUT_MS);
        const done = coalescerRef.current.markCommitted(product.id, intent.rev);
        if (done) {
          setPendingProductIds((current) => {
            const next = new Set(current);
            next.delete(product.id);
            return next;
          });
          break;
        }
      } catch (cause) {
        const { isLatest } = coalescerRef.current.markFailed(
          product.id,
          intent.rev,
        );
        if (isLatest) {
          setOptimisticProductState((current) => {
            const next = { ...current };
            delete next[product.id];
            return next;
          });
          setPendingProductIds((current) => {
            const next = new Set(current);
            next.delete(product.id);
            return next;
          });
          setProductStatusError(
            catalogueAdminErrorMessage(
              cause,
              "ไม่สามารถเปลี่ยนสถานะเมนูได้ กรุณาลองใหม่",
            ),
          );
          break;
        }
      }
    }
  };

  const changeChoiceAvailability = async (
    availabilityId: string,
    available: boolean,
  ) => {
    if (pendingChoiceIds.has(availabilityId)) return;
    setPendingChoiceIds((current) => {
      const next = new Set(current);
      next.add(availabilityId);
      return next;
    });
    setOptimisticChoiceAvailable((current) => ({
      ...current,
      [availabilityId]: available,
    }));
    setChoiceError("");
    try {
      await withTimeout(
        setToppingAvailability(availabilityId, available),
        AVAILABILITY_WRITE_TIMEOUT_MS,
      );
    } catch (cause) {
      setOptimisticChoiceAvailable((current) => {
        const next = { ...current };
        delete next[availabilityId];
        return next;
      });
      setChoiceError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถเปลี่ยนสถานะเปิดขายได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      setPendingChoiceIds((current) => {
        const next = new Set(current);
        next.delete(availabilityId);
        return next;
      });
    }
  };

  const activeChoices = optionGroups
    .filter((group) => group.active)
    .flatMap((group) =>
      group.choices
        .filter((choice) => choice.active)
        .map((choice) => ({ group, choice })),
    )
    .sort(
      (left, right) =>
        left.group.displayOrder - right.group.displayOrder ||
        left.choice.displayOrder - right.choice.displayOrder ||
        left.choice.id.localeCompare(right.choice.id),
    );

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">เมนู ราคา และสถานะขาย</p>
          <h1>จัดการสินค้า</h1>
          <p>เช็กของหมด แก้ไขเมนูหลัก และจัดการกลุ่มตัวเลือกได้ในหน้าเดียว</p>
        </div>
        {activeTab === "products" && (
          <button
            className="primary"
            type="button"
            onClick={() => {
              setSaveError("");
              setEditing(blankProduct(catalogueToppings));
            }}
          >
            <Plus /> เพิ่มสินค้า
          </button>
        )}
      </div>

      {showLegacyFields && (
        <div className="notice" role="status">
          <strong>โหมด Dev เปิดอยู่:</strong> กำลังแสดงฟิลด์ Legacy
          และข้อมูลเทคนิคชั่วคราวในเซสชันนี้
        </div>
      )}

      <div className="page-tabs" role="tablist" aria-label="หมวดจัดการสินค้า">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "availability"}
          className={activeTab === "availability" ? "tab active" : "tab"}
          onClick={() => setActiveTab("availability")}
        >
          เช็กของหมด
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "products"}
          className={activeTab === "products" ? "tab active" : "tab"}
          onClick={() => setActiveTab("products")}
        >
          เมนูหลัก
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "groups"}
          className={activeTab === "groups" ? "tab active" : "tab"}
          onClick={() => setActiveTab("groups")}
        >
          กลุ่มตัวเลือก &amp; ท็อปปิ้ง
        </button>
      </div>

      {(syncError || productStatusError || choiceError) && (
        <div className="validation availability-error-toast">
          <span role="alert">
            {productStatusError || choiceError || syncError}
          </span>
          {(productStatusError || choiceError) && (
            <button
              type="button"
              className="inline-helper-btn"
              onClick={() => {
                setProductStatusError("");
                setChoiceError("");
              }}
            >
              ปิด
            </button>
          )}
        </div>
      )}

      {activeTab === "availability" && (() => {
        const renderAvailabilityCard = (product: Product) => {
          const optState = optimisticProductState[product.id];
          const isActive = optState ? optState.active : product.active;
          const disabledSource = optState
            ? optState.disabledSource
            : product.disabledSource;
          const isPending = pendingProductIds.has(product.id);
          return (
            <article
              className={`availability-card availability-product-card ${isActive ? "available" : "sold-out"}`}
              key={product.id}
            >
              <div className="availability-product-info">
                <ProductImage
                  product={product}
                  emojiClassName="availability-emoji"
                />
                <div>
                  <strong>{product.name}</strong>
                  <small>{money(getProductPrice(product, "หน้าร้าน"))}</small>
                  {!isActive && disabledSource === "menu" && (
                    <span className="source-status-pill from-menu">
                      ปิดจากเมนูหลัก
                    </span>
                  )}
                  {!isActive && disabledSource === "availability" && (
                    <span className="source-status-pill from-availability">
                      ของหมดชั่วคราว
                    </span>
                  )}
                </div>
              </div>
              <div className="availability-product-action">
                <span
                  className={`status ${isActive ? "completed" : "cancelled"}`}
                >
                  {isActive ? "เปิดขาย" : "ปิดขาย"}
                </span>
                <label className="switch" data-pending={isPending || undefined}>
                  <input
                    aria-label={`เปิดขาย ${product.name}`}
                    aria-busy={isPending || undefined}
                    type="checkbox"
                    checked={isActive}
                    onChange={() =>
                      void toggleProductActive(product, "availability")
                    }
                  />
                  <span />
                </label>
              </div>
            </article>
          );
        };
        return (
          <section className="availability-panel" role="tabpanel">
            <GlobalPackagingAvailabilityToggle className="global-packaging-summary" />

            <div className="section-heading">
              <h2>สถานะเมนูหลัก</h2>
              <p>เปิดหรือปิดขายเมนูหลักได้อย่างรวดเร็ว มีผลทั้งหน้าร้านและ QR</p>
            </div>
            <div className="availability-grid availability-products-grid">
              {primaryProducts.map(renderAvailabilityCard)}
            </div>
            {menuDisabledProducts.length > 0 && (
              <>
                <div
                  className="disabled-section-divider"
                  role="separator"
                  aria-label={`ปิดการขายจากเมนูหลัก (${menuDisabledProducts.length} รายการ)`}
                >
                  <span>
                    ปิดการขายจากเมนูหลัก ({menuDisabledProducts.length} รายการ)
                  </span>
                </div>
                <div className="availability-grid availability-products-grid">
                  {menuDisabledProducts.map(renderAvailabilityCard)}
                </div>
              </>
            )}

            <div className="section-heading">
              <h2>สถานะตัวเลือก ท็อปปิ้ง และรสชาติ</h2>
              <p>
                ใช้ร่วมกันทุกช่องทาง หากต้องการแก้ประเภทหรือราคาเพิ่มไปที่แท็บ
                “กลุ่มตัวเลือก &amp; ท็อปปิ้ง”
              </p>
            </div>
            <div className="availability-grid">
              {activeChoices.map(({ group, choice }) => {
                const availabilityId = choice.availabilityId ?? choice.id;
                const available =
                  optimisticChoiceAvailable[availabilityId] ??
                  toppingAvailability[availabilityId] !== false;
                const isPending = pendingChoiceIds.has(availabilityId);
                return (
                  <article
                    className={`availability-card ${available ? "available" : "sold-out"}`}
                    key={`${group.id}/${choice.id}`}
                  >
                    <div className="availability-choice-info">
                      <strong>{choice.name}</strong>
                      <small>
                        {group.displayName} ·{" "}
                        {choice.classification === "premium"
                          ? "พรีเมียม"
                          : "ปกติ"}
                        {choice.surcharge > 0
                          ? ` · +${choice.surcharge} บาท`
                          : ""}
                      </small>
                    </div>
                    <div className="availability-product-action">
                      <b className={available ? "state-available" : "state-out"}>
                        {available ? "เปิดขาย" : "หมด"}
                      </b>
                      <button
                        type="button"
                        className="secondary availability-card-toggle"
                        disabled={isPending}
                        onClick={() =>
                          void changeChoiceAvailability(
                            availabilityId,
                            !available,
                          )
                        }
                      >
                        {isPending
                          ? "กำลังบันทึก…"
                          : available
                            ? "ปิดขาย"
                            : "เปิดขาย"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        );
      })()}

      {activeTab === "products" && (
        <section role="tabpanel">
          {(() => {
            const storePromo = promotions.storePromotion;
            const storeScheduleActive = isScheduleActive(storePromo.schedule);
            const isStoreLive = storePromo.enabled && storeScheduleActive;
            return (
              <article
                className={`store-promo-banner ${isStoreLive ? "active" : ""}`}
              >
                <div className="store-promo-banner-info">
                  <div className="store-promo-banner-title">
                    <Tag />
                    <h2>โปรโมชั่นเริ่มต้นทั้งร้าน</h2>
                    <span
                      className={`status ${isStoreLive ? "completed" : "cancelled"}`}
                    >
                      {isStoreLive
                        ? "กำลังลดราคา"
                        : storePromo.enabled
                          ? "นอกช่วงวันที่"
                          : "ปิดอยู่"}
                    </span>
                  </div>
                  <p>
                    {storePromo.enabled ? (
                      <>
                        หน้าร้าน/QR:{" "}
                        {formatChannelRuleSummary(storePromo.channels.walkInQr)}{" "}
                        • LINE MAN:{" "}
                        {formatChannelRuleSummary(storePromo.channels.lineman)} •
                        Grab:{" "}
                        {formatChannelRuleSummary(storePromo.channels.grab)} •{" "}
                        {formatScheduleSummary(storePromo.schedule)}
                        {storePromo.applyToToppings
                          ? " • รวมท็อปปิ้ง"
                          : " • เฉพาะเมนูหลัก"}
                      </>
                    ) : (
                      "ยังไม่ได้เปิดใช้โปรโมชั่นทั้งร้าน กดตั้งค่าเพื่อกำหนดส่วนลดรายช่องทางหรือช่วงวันที่"
                    )}
                  </p>
                </div>
                <div className="store-promo-banner-actions">
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => setActiveTab("groups")}
                  >
                    ส่วนลดท็อปปิ้ง
                  </button>
                  <button
                    className="primary"
                    type="button"
                    onClick={() => setStorePromoOpen(true)}
                  >
                    ตั้งค่าโปรโมชั่นทั้งร้าน
                  </button>
                </div>
              </article>
            );
          })()}
          {(() => {
            const renderManageCard = (product: Product) => {
              const optState = optimisticProductState[product.id];
              const isActive = optState ? optState.active : product.active;
              const disabledSource = optState
                ? optState.disabledSource
                : product.disabledSource;
              const isPending = pendingProductIds.has(product.id);
              const walkInPromo = resolveProductPromotion(
                product,
                "หน้าร้าน",
                promotions,
              );
              const linemanPromo = resolveProductPromotion(
                product,
                "Lineman",
                promotions,
              );
              const grabPromo = resolveProductPromotion(
                product,
                "Grab",
                promotions,
              );
              const walkInBadge = formatPromotionBadge(
                walkInPromo.appliedPromotion,
              );
              const optedOut =
                product.promotion?.inheritStoreDiscount === false &&
                product.promotion?.overrideMode !== "custom";
              const hasCustomOverride =
                product.promotion?.inheritStoreDiscount === false &&
                product.promotion?.overrideMode === "custom";
              const renderPrice = (
                label: string,
                promo: ReturnType<typeof resolveProductPromotion>,
              ) =>
                promo.discountAmount > 0 ? (
                  <span>
                    {label} <s>{money(promo.originalPrice)}</s>{" "}
                    <b>{money(promo.finalPrice)}</b>
                  </span>
                ) : (
                  <span>
                    {label} {money(promo.originalPrice)}
                  </span>
                );
              return (
                <article
                  className={`manage-card ${!isActive ? "disabled" : ""}`}
                  key={product.id}
                >
                  <ProductImage
                    product={product}
                    emojiClassName="manage-emoji"
                  />
                  <div>
                    <h2>{product.name}</h2>
                    <div className="manage-card-prices">
                      {renderPrice("หน้าร้าน/QR", walkInPromo)}
                      {renderPrice("LINE MAN", linemanPromo)}
                      {renderPrice("Grab", grabPromo)}
                    </div>
                    <div className="manage-card-meta">
                      <strong>
                        {productOptionSummary(product, optionGroups)}
                      </strong>
                      {walkInBadge && (
                        <span className="promo-pill">
                          {walkInPromo.appliedPromotion.source ===
                          "item_override"
                            ? `ลดเฉพาะเมนู ${walkInBadge}`
                            : `ลดทั้งร้าน ${walkInBadge}`}
                        </span>
                      )}
                      {optedOut && (
                        <span className="promo-pill muted-pill">
                          ไม่ร่วมโปรฯ
                        </span>
                      )}
                      {!walkInBadge && hasCustomOverride && (
                        <span className="promo-pill muted-pill">
                          ตั้งค่าโปรเฉพาะเมนู
                        </span>
                      )}
                      {!isActive && disabledSource === "menu" && (
                        <span className="source-status-pill from-menu">
                          ปิดจากเมนูหลัก
                        </span>
                      )}
                      {!isActive && disabledSource === "availability" && (
                        <span className="source-status-pill from-availability">
                          ของหมดชั่วคราว
                        </span>
                      )}
                    </div>
                    {saved === product.id && (
                      <small className="saved">บันทึกแล้ว</small>
                    )}
                  </div>
                  <label className="switch" data-pending={isPending || undefined}>
                    <input
                      aria-label={`สถานะเปิดขาย ${product.name}`}
                      aria-busy={isPending || undefined}
                      type="checkbox"
                      checked={isActive}
                      onChange={() => void toggleProductActive(product, "menu")}
                    />
                    <span />
                  </label>
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => openEditor(product)}
                  >
                    แก้ไข
                  </button>
                </article>
              );
            };
            return (
              <>
                <div className="manage-grid">
                  {primaryProducts.map(renderManageCard)}
                </div>
                {menuDisabledProducts.length > 0 && (
                  <>
                    <div
                      className="disabled-section-divider"
                      role="separator"
                      aria-label={`ปิดการขายจากเมนูหลัก (${menuDisabledProducts.length} รายการ)`}
                    >
                      <span>
                        ปิดการขายจากเมนูหลัก ({menuDisabledProducts.length}{" "}
                        รายการ)
                      </span>
                    </div>
                    <div className="manage-grid">
                      {menuDisabledProducts.map(renderManageCard)}
                    </div>
                  </>
                )}
              </>
            );
          })()}
        </section>
      )}

      {activeTab === "groups" && (
        <section role="tabpanel">
          <OptionGroupManager
            showLegacyFields={showLegacyFields}
            onOpenStorePromo={() => setStorePromoOpen(true)}
          />
        </section>
      )}

      {editing &&
        (() => {
          const storefrontRules = getChannelRules(editing, "หน้าร้าน");
          const platformRules = getChannelRules(editing, "Lineman");
          return (
            <div className="modal-backdrop">
              <section className="modal-card product-editor">
                <h2>
                  {editing.name === "สินค้าใหม่"
                    ? "เพิ่มสินค้า"
                    : `แก้ไข ${editing.name}`}
                </h2>
                <div className="form-grid">
                  <ProductImageUploadField
                    product={editing}
                    disabled={saving}
                  />
                  <label>
                    ชื่อสินค้า
                    <input
                      value={editing.name}
                      onChange={(event) => change("name", event.target.value)}
                    />
                  </label>
                  <label>
                    อีโมจิ
                    <input
                      value={editing.emoji}
                      onChange={(event) => change("emoji", event.target.value)}
                    />
                    <small className="hint">ใช้แสดงแทนเมื่อยังไม่มีรูปภาพ</small>
                  </label>
                  <label>
                    ราคาหน้าร้าน
                    <input
                      type="number"
                      min="0"
                      value={getProductPrice(editing, "หน้าร้าน")}
                      onChange={(event) =>
                        setPrice("หน้าร้าน", Number(event.target.value))
                      }
                    />
                  </label>
                  <label>
                    ราคา Openchat
                    <input
                      type="number"
                      min="0"
                      value={getProductPrice(editing, "Openchat")}
                      onChange={(event) =>
                        setPrice("Openchat", Number(event.target.value))
                      }
                    />
                  </label>
                  <label>
                    ราคา LINE MAN
                    <input
                      type="number"
                      min="0"
                      value={getProductPrice(editing, "Lineman")}
                      onChange={(event) =>
                        setPrice("Lineman", Number(event.target.value))
                      }
                    />
                  </label>
                  <label>
                    ราคา Grab
                    <input
                      type="number"
                      min="0"
                      value={getProductPrice(editing, "Grab")}
                      onChange={(event) =>
                        setPrice("Grab", Number(event.target.value))
                      }
                    />
                    <button
                      type="button"
                      className="inline-helper-btn"
                      onClick={() =>
                        setPrice("Grab", getProductPrice(editing, "Lineman"))
                      }
                    >
                      <Copy /> คัดลอก LINE MAN → Grab
                    </button>
                  </label>
                  <label className="inline-check wide">
                    <input
                      type="checkbox"
                      checked={
                        editing.supportsSeparatedToppingPackaging !== false
                      }
                      onChange={(event) =>
                        change(
                          "supportsSeparatedToppingPackaging",
                          event.target.checked,
                        )
                      }
                    />{" "}
                    รองรับแยกท็อปปิ้ง
                  </label>
                  <ProductOptionAssignmentsField
                    onChange={(assignments) =>
                      change("optionGroupAssignments", assignments)
                    }
                    optionGroups={optionGroups}
                    product={editing}
                    showLegacyFields={showLegacyFields}
                  />
                  {showLegacyFields &&
                    editing.optionGroupAssignments === undefined && (
                      <details className="wide legacy-product-settings">
                        <summary>การตั้งค่าตัวเลือกแบบเดิม</summary>
                        <p className="hint">
                          ใช้สำหรับสินค้าเก่าที่ยังไม่ได้เปลี่ยนมาใช้กลุ่มตัวเลือก
                        </p>
                        <div className="form-grid">
                          <label>
                            รูปแบบตัวเลือกเดิม
                            <select
                              value={editing.optionMode}
                              onChange={(event) =>
                                setEditing((product) => {
                                  if (!product) return product;
                                  const optionMode = event.target
                                    .value as Product["optionMode"];
                                  return {
                                    ...product,
                                    optionMode,
                                    maxSelectedOptions:
                                      optionMode === "none"
                                        ? 0
                                        : optionMode === "granola"
                                          ? 1
                                          : Math.max(
                                              product.includedToppings,
                                              10,
                                            ),
                                  };
                                })
                              }
                            >
                              <option value="none">ไม่มี</option>
                              <option value="granola">เลือกรสกราโนล่า</option>
                              <option value="toppings">เลือกท็อปปิ้ง</option>
                            </select>
                          </label>
                          {editing.optionMode === "toppings" && (
                            <label>
                              จำนวนท็อปปิ้งที่รวม
                              <input
                                type="number"
                                min="0"
                                max="10"
                                value={editing.includedToppings}
                                onChange={(event) =>
                                  change(
                                    "includedToppings",
                                    Number(event.target.value),
                                  )
                                }
                              />
                            </label>
                          )}
                          {editing.optionMode === "toppings" && (
                            <label>
                              จำนวนท็อปปิ้งสูงสุด
                              <input
                                type="number"
                                min={editing.includedToppings}
                                max="10"
                                value={editing.maxSelectedOptions ?? 10}
                                onChange={(event) =>
                                  change(
                                    "maxSelectedOptions",
                                    Number(event.target.value),
                                  )
                                }
                              />
                            </label>
                          )}
                          {editing.optionMode === "granola" && (
                            <label className="wide">
                              รสกราโนล่า (คั่นด้วยจุลภาค)
                              <input
                                value={editing.granolaOptions.join(", ")}
                                onChange={(event) =>
                                  change(
                                    "granolaOptions",
                                    event.target.value
                                      .split(",")
                                      .map((item) => item.trim())
                                      .filter(Boolean),
                                  )
                                }
                              />
                            </label>
                          )}
                        </div>
                      </details>
                    )}
                  <label className="wide">
                    รายละเอียด (หนึ่งบรรทัดต่อรายการ)
                    <textarea
                      rows={3}
                      value={editing.description.join("\n")}
                      onChange={(event) =>
                        change(
                          "description",
                          event.target.value.split("\n").filter(Boolean),
                        )
                      }
                    />
                  </label>
                  <fieldset className="wide promo-fieldset">
                    <legend>ส่วนลด / โปรโมชั่น</legend>
                    <label className="inline-check">
                      <input
                        type="checkbox"
                        aria-label="ใช้โปรโมชั่นเริ่มต้นของร้าน"
                        checked={
                          editing.promotion?.inheritStoreDiscount !== false
                        }
                        onChange={(event) =>
                          change(
                            "promotion",
                            event.target.checked
                              ? { inheritStoreDiscount: true }
                              : {
                                  inheritStoreDiscount: false,
                                  overrideMode: "none",
                                },
                          )
                        }
                      />
                      <span>ใช้โปรโมชั่นเริ่มต้นของร้าน</span>
                    </label>
                    {editing.promotion?.inheritStoreDiscount === false ? (
                      <div className="promo-override-options">
                        <div className="segmented promo-schedule-toggle">
                          <label>
                            <input
                              type="radio"
                              name="product-promo-override"
                              checked={
                                editing.promotion.overrideMode !== "custom"
                              }
                              onChange={() =>
                                change("promotion", {
                                  inheritStoreDiscount: false,
                                  overrideMode: "none",
                                })
                              }
                            />
                            <span>ไม่ลดราคา (ไม่ร่วมโปร)</span>
                          </label>
                          <label>
                            <input
                              type="radio"
                              name="product-promo-override"
                              checked={
                                editing.promotion.overrideMode === "custom"
                              }
                              onChange={() =>
                                change(
                                  "promotion",
                                  editing.promotion?.overrideMode === "custom"
                                    ? editing.promotion
                                    : createDefaultCustomOverride(),
                                )
                              }
                            />
                            <span>กำหนดส่วนลดเฉพาะเมนู</span>
                          </label>
                        </div>
                        {editing.promotion.overrideMode === "custom" && (
                          <div className="promo-override-summary">
                            <small>
                              หน้าร้าน/QR:{" "}
                              {formatChannelRuleSummary(
                                editing.promotion.channels?.walkInQr,
                              )}{" "}
                              • LINE MAN:{" "}
                              {formatChannelRuleSummary(
                                editing.promotion.channels?.lineman,
                              )}{" "}
                              • Grab:{" "}
                              {formatChannelRuleSummary(
                                editing.promotion.channels?.grab,
                              )}{" "}
                              •{" "}
                              {formatScheduleSummary(
                                editing.promotion.schedule,
                              )}
                            </small>
                            <button
                              type="button"
                              className="secondary"
                              onClick={() => setItemPromoModalOpen(true)}
                            >
                              ตั้งค่าส่วนลดเฉพาะเมนู
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="hint">
                        {promotions.storePromotion.enabled
                          ? `กำลังใช้โปรทั้งร้าน: หน้าร้าน/QR ${formatChannelRuleSummary(promotions.storePromotion.channels.walkInQr)} • LINE MAN ${formatChannelRuleSummary(promotions.storePromotion.channels.lineman)} • Grab ${formatChannelRuleSummary(promotions.storePromotion.channels.grab)}`
                          : "ขณะนี้ยังไม่ได้เปิดใช้โปรโมชั่นทั้งร้าน"}
                      </p>
                    )}
                  </fieldset>
                </div>
                {showLegacyFields &&
                  editing.optionGroupAssignments === undefined &&
                  editing.optionMode === "toppings" && (
                    <details className="legacy-product-settings">
                      <summary>ราคาและกฎท็อปปิ้งแบบเดิม</summary>
                      <fieldset className="rule-fieldset">
                        <legend>กฎหน้าร้าน / Openchat</legend>
                        <div className="form-grid">
                          <label>
                            ค่าพรีเมียมในโควตา
                            <input
                              type="number"
                              min="0"
                              value={storefrontRules.premiumIncludedSurcharge}
                              onChange={(event) =>
                                setRule(
                                  "storefront",
                                  "premiumIncludedSurcharge",
                                  Number(event.target.value),
                                )
                              }
                            />
                          </label>
                          <label>
                            ท็อปปิ้งปกติเพิ่ม
                            <input
                              type="number"
                              min="0"
                              value={storefrontRules.extraNormalPrice}
                              onChange={(event) =>
                                setRule(
                                  "storefront",
                                  "extraNormalPrice",
                                  Number(event.target.value),
                                )
                              }
                            />
                          </label>
                          <label>
                            ท็อปปิ้งพรีเมียมเพิ่ม
                            <input
                              type="number"
                              min="0"
                              value={storefrontRules.extraPremiumPrice}
                              onChange={(event) =>
                                setRule(
                                  "storefront",
                                  "extraPremiumPrice",
                                  Number(event.target.value),
                                )
                              }
                            />
                          </label>
                          <label className="inline-check">
                            <input
                              type="checkbox"
                              checked={storefrontRules.allowDuplicateToppings}
                              onChange={(event) =>
                                setRule(
                                  "storefront",
                                  "allowDuplicateToppings",
                                  event.target.checked,
                                )
                              }
                            />{" "}
                            อนุญาตเลือกซ้ำ
                          </label>
                        </div>
                      </fieldset>
                      <fieldset className="rule-fieldset">
                        <legend>กฎ LINE MAN / Grab</legend>
                        <div className="form-grid">
                          <label>
                            ค่าพรีเมียมในโควตา
                            <input
                              type="number"
                              min="0"
                              value={platformRules.premiumIncludedSurcharge}
                              onChange={(event) =>
                                setRule(
                                  "platform",
                                  "premiumIncludedSurcharge",
                                  Number(event.target.value),
                                )
                              }
                            />
                          </label>
                          <label>
                            ราคาเพิ่มพิเศษ
                            <input
                              type="number"
                              min="0"
                              value={platformRules.extraNormalPrice}
                              onChange={(event) => {
                                const value = Number(event.target.value);
                                setRule("platform", "extraNormalPrice", value);
                                setRule("platform", "extraPremiumPrice", value);
                              }}
                            />
                          </label>
                          <label className="inline-check">
                            <input
                              type="checkbox"
                              checked={platformRules.allowDuplicateToppings}
                              onChange={(event) =>
                                setRule(
                                  "platform",
                                  "allowDuplicateToppings",
                                  event.target.checked,
                                )
                              }
                            />{" "}
                            อนุญาตเลือกซ้ำ
                          </label>
                        </div>
                        <p className="hint">ท็อปปิ้งที่อนุญาตให้เพิ่มพิเศษ</p>
                        <div className="check-grid">
                          {catalogueToppings.map((topping) => {
                            const selected =
                              platformRules.allowedExtraToppingIds.includes(
                                topping.id,
                              );
                            return (
                              <label
                                className={topping.active ? "" : "disabled"}
                                key={topping.id}
                              >
                                <input
                                  disabled={!topping.active && !selected}
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() =>
                                    setRule(
                                      "platform",
                                      "allowedExtraToppingIds",
                                      platformRules.allowedExtraToppingIds.includes(
                                        topping.id,
                                      )
                                        ? platformRules.allowedExtraToppingIds.filter(
                                            (id) => id !== topping.id,
                                          )
                                        : [
                                            ...platformRules.allowedExtraToppingIds,
                                            topping.id,
                                          ],
                                    )
                                  }
                                />
                                <span>{topping.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                      <fieldset>
                        <legend>
                          ท็อปปิ้งที่ขายกับสินค้านี้ (ขาย / พรีเมียม)
                        </legend>
                        <div className="check-grid">
                          {catalogueToppings.map((topping) => {
                            const selected =
                              editing.availableToppingIds.includes(topping.id);
                            return (
                              <label
                                className={topping.active ? "" : "disabled"}
                                key={topping.id}
                              >
                                <input
                                  disabled={!topping.active && !selected}
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() =>
                                    change(
                                      "availableToppingIds",
                                      editing.availableToppingIds.includes(
                                        topping.id,
                                      )
                                        ? editing.availableToppingIds.filter(
                                            (id) => id !== topping.id,
                                          )
                                        : [
                                            ...editing.availableToppingIds,
                                            topping.id,
                                          ],
                                    )
                                  }
                                />
                                <span>{topping.name}</span>
                                <input
                                  title="พรีเมียม"
                                  type="checkbox"
                                  checked={editing.premiumToppingIds?.includes(
                                    topping.id,
                                  )}
                                  onChange={() =>
                                    change(
                                      "premiumToppingIds",
                                      editing.premiumToppingIds?.includes(
                                        topping.id,
                                      )
                                        ? editing.premiumToppingIds.filter(
                                            (id) => id !== topping.id,
                                          )
                                        : [
                                            ...(editing.premiumToppingIds ??
                                              []),
                                            topping.id,
                                          ],
                                    )
                                  }
                                />
                                <small>พรีเมียม</small>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    </details>
                  )}
                {saveError && <p className="validation">{saveError}</p>}
                <div className="modal-footer">
                  <button
                    className="secondary"
                    type="button"
                    disabled={saving}
                    onClick={() => setEditing(null)}
                  >
                    ยกเลิก
                  </button>
                  <button
                    className="primary"
                    type="button"
                    disabled={saving}
                    onClick={() => void save()}
                  >
                    <Save /> {saving ? "กำลังบันทึก…" : "บันทึกสินค้า"}
                  </button>
                </div>
              </section>
            </div>
          );
        })()}
      {storePromoOpen && (
        <StorePromotionModal
          initial={promotions.storePromotion}
          products={[...primaryProducts, ...menuDisabledProducts]}
          onClose={() => setStorePromoOpen(false)}
          onManageToppingPromos={() => {
            setStorePromoOpen(false);
            setActiveTab("groups");
          }}
          onSave={async (nextStorePromotion) => {
            await savePromotions({
              ...promotions,
              storePromotion: nextStorePromotion,
            });
          }}
        />
      )}
      {itemPromoModalOpen && editing && (
        <PromotionOverrideModal
          title={`ส่วนลดเฉพาะเมนู ${editing.name}`}
          subtitle="กำหนดส่วนลดแยกตามช่องทาง และระยะเวลาเป็นเวลาไทย (UTC+7)"
          initial={editing.promotion}
          basePrices={{
            walkInQr: getProductPrice(editing, "หน้าร้าน"),
            lineman: getProductPrice(editing, "Lineman"),
            grab: getProductPrice(editing, "Grab"),
          }}
          onClose={() => setItemPromoModalOpen(false)}
          onSave={(nextConfig) => {
            change("promotion", nextConfig);
            setSaveError("");
            setItemPromoModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
