import {
  Archive,
  Edit3,
  FolderCog,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  money,
  separatedPackagingAvailabilityId,
  validatePackagingPricing,
} from "../../lib";
import type {
  ChoicePromotionConfig,
  ChoiceSurchargeChannel,
  OptionChoice,
  OptionGroup,
  Product,
  ProductPromotionConfig,
} from "../../types";
import { resolveProductPromotion } from "../../utils/discountPricing";
import { partitionProductsForManagement } from "../../utils/productSorting";
import { useV4Mockup } from "../mockContext";
import {
  V4CategoryManagerModal,
  V4OptionChoiceModal,
  V4OptionGroupModal,
} from "./V4OptionCrudModals";
import V4ProductEditModal from "./V4ProductEditModal";
import { V4PromoOverrideModal, V4StorePromotionModal } from "./V4PromoModals";
import V4Thumb from "./V4Thumb";

type CatTab = "menu" | "availability" | "options" | "promotions";

const SURCHARGE_CHANNELS: Array<{ key: ChoiceSurchargeChannel; label: string }> = [
  { key: "หน้าร้าน", label: "หน้าร้าน" },
  { key: "customerQr", label: "QR" },
  { key: "Openchat", label: "Openchat" },
  { key: "Lineman", label: "LINE MAN" },
  { key: "Grab", label: "Grab" },
];

export default function V4CatalogueView() {
  const {
    products,
    categories,
    productCategoryMap,
    optionGroups,
    toppingAvailability,
    promotions,
    packagingPricing,
    productImages,
    showLegacyFields,
    addCategory,
    renameCategory,
    reorderCategory,
    deleteCategory,
    saveProduct,
    toggleProductActive,
    setToppingAvailability,
    addOptionGroup,
    updateOptionGroup,
    toggleOptionGroupActive,
    addOptionChoice,
    updateOptionChoice,
    toggleOptionChoiceActive,
    updatePromotions,
    updatePackagingPricing,
  } = useV4Mockup();

  const [tab, setTab] = useState<CatTab>("menu");
  const [editingProduct, setEditingProduct] = useState<Product | null | "new">(
    null,
  );
  const [showCategoryManager, setShowCategoryManager] = useState(false);

  // Option group & choice CRUD modals
  const [editingGroup, setEditingGroup] = useState<OptionGroup | null | "new">(
    null,
  );
  const [choiceModalTarget, setChoiceModalTarget] = useState<{
    group: OptionGroup;
    choice: OptionChoice | null;
  } | null>(null);

  // Promotions tab state
  const [showStorePromo, setShowStorePromo] = useState(false);
  const [promoTargetProduct, setPromoTargetProduct] = useState<Product | null>(
    null,
  );
  const [promoTargetChoice, setPromoTargetChoice] =
    useState<OptionChoice | null>(null);
  const [promoSearch, setPromoSearch] = useState("");

  // Packaging pricing draft
  const [packDraft, setPackDraft] = useState(packagingPricing);
  const [packError, setPackError] = useState<string | null>(null);

  const { primary, menuDisabled } = partitionProductsForManagement(products);
  const sepGlobalAvailable =
    toppingAvailability[separatedPackagingAvailabilityId] !== false;

  const activeGroups = optionGroups
    .filter((g) => g.active)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const archivedGroups = optionGroups.filter((g) => !g.active);

  const categoryUsageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of products) {
      const cid = productCategoryMap[p.id];
      if (cid) counts[cid] = (counts[cid] ?? 0) + 1;
    }
    return counts;
  }, [productCategoryMap, products]);

  const categoryName = (productId: string) =>
    categories.find((c) => c.id === productCategoryMap[productId])?.name ??
    "ยังไม่จัดหมวด";

  const renderPromoBadge = (product: Product) => {
    const p = product.promotion;
    if (p?.inheritStoreDiscount === false) {
      if (p.overrideMode === "custom") {
        return <span className="v4-badge v4-badge-override">โปรเฉพาะเมนู</span>;
      }
      return <span className="v4-badge v4-badge-optout">ไม่ร่วมโปร</span>;
    }
    if (promotions.storePromotion.enabled) {
      return <span className="v4-badge v4-badge-promo">ตามโปรร้าน</span>;
    }
    return <span className="v4-badge v4-badge-optout">ไม่มีโปร</span>;
  };

  const renderMenuCard = (product: Product) => {
    const wPrice = product.channelPrices?.["หน้าร้าน"] ?? product.price;
    const lmPrice = product.channelPrices?.Lineman ?? 0;
    const grPrice = product.channelPrices?.Grab ?? 0;
    return (
      <article
        key={product.id}
        className={`v4-cat-card ${!product.active ? "disabled-card" : ""}`}
      >
        <div className="v4-cat-card-top">
          <V4Thumb product={product} uploadedUrl={productImages[product.id]} />
          <div className="v4-cat-info">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.35rem",
                flexWrap: "wrap",
              }}
            >
              <h3>{product.name}</h3>
              <span className="v4-badge v4-badge-purple">
                {categoryName(product.id)}
              </span>
              {!product.active && (
                <span className="v4-badge v4-badge-red">
                  {product.disabledSource === "menu"
                    ? "ปิดจากเมนูหลัก"
                    : "ของหมดชั่วคราว"}
                </span>
              )}
            </div>
            <div className="v4-cat-prices">
              <span>
                หน้าร้าน: <strong>{money(wPrice)}</strong>
              </span>
              <span>
                LM: <strong>{lmPrice > 0 ? money(lmPrice) : "-"}</strong>
              </span>
              <span>
                Grab: <strong>{grPrice > 0 ? money(grPrice) : "-"}</strong>
              </span>
            </div>
            {showLegacyFields && (
              <small style={{ color: "#68627a" }}>
                ID: <code>{product.id}</code> · {product.optionMode}
              </small>
            )}
          </div>
          <label className="v4-switch" title="เปิด/ปิดการขายจากเมนูหลัก">
            <input
              type="checkbox"
              checked={product.active}
              onChange={(e) =>
                toggleProductActive(product.id, e.target.checked, "menu")
              }
              aria-label={`เปิดปิดการขาย ${product.name} จากเมนูหลัก`}
            />
            <span />
          </label>
        </div>
        <div className="v4-cat-actions">
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            style={{ width: "100%" }}
            onClick={() => setEditingProduct(product)}
          >
            <Edit3 size={16} /> แก้ไขเมนู / หมวดหมู่
          </button>
        </div>
      </article>
    );
  };

  const renderAvailProductRow = (product: Product) => (
    <div
      key={product.id}
      className={`v4-avail-row ${!product.active ? "sold-out" : ""}`}
    >
      <div className="v4-avail-label">
        <strong>{product.name}</strong>
        <small style={{ color: "#68627a" }}>
          {product.active
            ? "พร้อมขาย"
            : product.disabledSource === "menu"
              ? "ปิดการขายจากเมนูหลัก"
              : "หมดชั่วคราว (คงตำแหน่งเดิม)"}
        </small>
      </div>
      <label className="v4-switch">
        <input
          type="checkbox"
          checked={product.active}
          onChange={(e) =>
            toggleProductActive(product.id, e.target.checked, "availability")
          }
          aria-label={`เช็คของหมด ${product.name}`}
        />
        <span />
      </label>
    </div>
  );

  const handleSavePack = () => {
    const errs = validatePackagingPricing(packDraft);
    if (errs.length) {
      setPackError(errs.join(" · "));
      return;
    }
    setPackError(null);
    updatePackagingPricing(packDraft);
  };

  const filteredPromoProducts = useMemo(() => {
    const q = promoSearch.trim().toLowerCase();
    return [...products]
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, promoSearch]);

  return (
    <div className="v4-page">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">4-Tab Staff Catalogue (V4)</p>
          <h1>จัดการเมนู &amp; ของหมด</h1>
          <p>
            แยกแท็บ &quot;ตัวเลือก / ท็อปปิ้ง&quot; และ &quot;โปรโมชั่น&quot; ออกจากกันเพื่อความชัดเจนหน้าเคาน์เตอร์
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          {tab === "menu" && (
            <>
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => setShowCategoryManager(true)}
              >
                <FolderCog size={18} /> จัดการหมวดหมู่
              </button>
              <button
                type="button"
                className="v4-btn v4-btn-primary"
                onClick={() => setEditingProduct("new")}
              >
                <Plus /> เพิ่มเมนู
              </button>
            </>
          )}
          {tab === "options" && (
            <button
              type="button"
              className="v4-btn v4-btn-primary"
              onClick={() => setEditingGroup("new")}
            >
              <Plus /> เพิ่มกลุ่มตัวเลือกใหม่
            </button>
          )}
          {tab === "promotions" && (
            <button
              type="button"
              className="v4-btn v4-btn-primary"
              onClick={() => setShowStorePromo(true)}
            >
              <Tag size={17} /> แก้ไขโปรโมชั่นทั้งร้าน
            </button>
          )}
        </div>
      </div>

      {/* 4 Clean Tabs */}
      <div className="v4-tabs v4-tabs-4" role="tablist" aria-label="แท็บจัดการสินค้า">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "menu"}
          className={`v4-tab ${tab === "menu" ? "active" : ""}`}
          onClick={() => setTab("menu")}
        >
          <span className="v4-desktop-label">เมนูหลัก ({products.length})</span>
          <span className="v4-mobile-label" aria-hidden="true">
            เมนู ({products.length})
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "availability"}
          className={`v4-tab ${tab === "availability" ? "active" : ""}`}
          onClick={() => setTab("availability")}
        >
          <span className="v4-desktop-label">เช็คของหมด</span>
          <span className="v4-mobile-label" aria-hidden="true">
            ของหมด
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "options"}
          className={`v4-tab ${tab === "options" ? "active" : ""}`}
          onClick={() => setTab("options")}
        >
          <SlidersHorizontal size={15} />
          <span className="v4-desktop-label">
            ตัวเลือก / ท็อปปิ้ง ({activeGroups.length})
          </span>
          <span className="v4-mobile-label" aria-hidden="true">
            ตัวเลือก
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "promotions"}
          className={`v4-tab ${tab === "promotions" ? "active" : ""}`}
          onClick={() => setTab("promotions")}
        >
          <Tag size={15} />
          <span className="v4-desktop-label">โปรโมชั่น</span>
          <span className="v4-mobile-label" aria-hidden="true">
            โปรฯ
          </span>
        </button>
      </div>

      {/* TAB 1: เมนูหลัก */}
      {tab === "menu" && (
        <div>
          <div className="v4-catalogue-grid">{primary.map(renderMenuCard)}</div>
          {menuDisabled.length > 0 && (
            <>
              <div className="v4-divider">
                ปิดการขายจากเมนูหลัก ({menuDisabled.length} รายการ)
              </div>
              <div className="v4-catalogue-grid">
                {menuDisabled.map(renderMenuCard)}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: เช็คของหมด */}
      {tab === "availability" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <section
            className="v4-card"
            style={{
              background: sepGlobalAvailable ? "#ebe6f6" : "#fde4e8",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "0.75rem",
            }}
          >
            <div>
              <h2 style={{ fontSize: "1.02rem", fontWeight: 900 }}>
                แยกท็อปปิ้งทั้งร้าน (Global Toggle)
              </h2>
              <small style={{ color: "#4f4961" }}>
                ค่าแยกปัจจุบัน: หน้าร้าน/QR {money(packagingPricing.walkInQr)}{" "}
                · LINE MAN {money(packagingPricing.lineman)} · Grab{" "}
                {money(packagingPricing.grab)}
              </small>
            </div>
            <label className="v4-switch">
              <input
                type="checkbox"
                checked={sepGlobalAvailable}
                onChange={(e) =>
                  setToppingAvailability(
                    separatedPackagingAvailabilityId,
                    e.target.checked,
                  )
                }
                aria-label="เปิดปิดแยกท็อปปิ้งทั้งร้าน"
              />
              <span />
            </label>
          </section>

          <section className="v4-card">
            <h2 style={{ fontSize: "1rem", marginBottom: "0.65rem" }}>
              สถานะเมนูหลัก ({products.length})
            </h2>
            <div className="v4-avail-grid">
              {primary.map(renderAvailProductRow)}
            </div>
            {menuDisabled.length > 0 && (
              <>
                <div className="v4-divider">
                  ปิดการขายจากเมนูหลัก ({menuDisabled.length} รายการ)
                </div>
                <div className="v4-avail-grid">
                  {menuDisabled.map(renderAvailProductRow)}
                </div>
              </>
            )}
          </section>

          {activeGroups.map((group) => {
            const activeChoices = group.choices.filter((c) => c.active);
            return (
              <section className="v4-card" key={group.id}>
                <h2 style={{ fontSize: "1rem", marginBottom: "0.65rem" }}>
                  {group.displayName} ({activeChoices.length})
                </h2>
                <div className="v4-avail-grid">
                  {activeChoices.map((choice) => {
                    const key = choice.availabilityId ?? choice.id;
                    const avail = toppingAvailability[key] !== false;
                    return (
                      <div
                        key={`${group.id}-${choice.id}`}
                        className={`v4-avail-row ${!avail ? "sold-out" : ""}`}
                      >
                        <div className="v4-avail-label">
                          <strong>{choice.name}</strong>
                          <small style={{ color: "#68627a" }}>
                            {choice.classification === "premium"
                              ? "พรีเมียม · "
                              : ""}
                            {avail ? "พร้อมใช้" : "หมด"}
                          </small>
                        </div>
                        <label className="v4-switch">
                          <input
                            type="checkbox"
                            checked={avail}
                            onChange={(e) =>
                              setToppingAvailability(key, e.target.checked)
                            }
                            aria-label={`เปิดปิด ${choice.name}`}
                          />
                          <span />
                        </label>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* TAB 3: ตัวเลือก / ท็อปปิ้ง (Pure CRUD — ZERO promotion controls) */}
      {tab === "options" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <div
            style={{
              display: "flex",
              gap: "0.4rem",
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            {activeGroups.map((g) => (
              <a
                key={g.id}
                href={`#v4-group-${g.id}`}
                className="v4-pill-btn"
                style={{ display: "inline-flex", alignItems: "center" }}
              >
                {g.displayName} ({g.choices.filter((c) => c.active).length})
              </a>
            ))}
          </div>

          <section
            className="v4-card"
            style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}
          >
            <div>
              <h2 style={{ fontSize: "1.02rem", fontWeight: 900 }}>
                ราคา &quot;แยกท็อปปิ้ง&quot; ต่อช่องทาง
              </h2>
              <small style={{ color: "#68627a" }}>
                Public Projection จะส่งออกเฉพาะค่า หน้าร้าน/QR เท่านั้น
              </small>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
                gap: "0.6rem",
                alignItems: "end",
              }}
            >
              <label className="v4-field">
                <span>หน้าร้าน / QR / Openchat (฿)</span>
                <input
                  type="number"
                  min={0}
                  value={packDraft.walkInQr}
                  onChange={(e) =>
                    setPackDraft((p) => ({
                      ...p,
                      walkInQr: Math.max(
                        0,
                        Math.round(Number(e.target.value) || 0),
                      ),
                    }))
                  }
                />
              </label>
              <label className="v4-field">
                <span>LINE MAN (฿)</span>
                <input
                  type="number"
                  min={0}
                  value={packDraft.lineman}
                  onChange={(e) =>
                    setPackDraft((p) => ({
                      ...p,
                      lineman: Math.max(
                        0,
                        Math.round(Number(e.target.value) || 0),
                      ),
                    }))
                  }
                />
              </label>
              <label className="v4-field">
                <span>Grab (฿)</span>
                <input
                  type="number"
                  min={0}
                  value={packDraft.grab}
                  onChange={(e) =>
                    setPackDraft((p) => ({
                      ...p,
                      grab: Math.max(
                        0,
                        Math.round(Number(e.target.value) || 0),
                      ),
                    }))
                  }
                />
              </label>
              <button
                type="button"
                className="v4-btn v4-btn-primary"
                style={{ width: "100%" }}
                onClick={handleSavePack}
              >
                บันทึกราคาแยกท็อปปิ้ง
              </button>
            </div>
            {packError && <div className="v4-notice error">{packError}</div>}
          </section>

          {activeGroups.map((group) => {
            const activeChoices = group.choices
              .filter((c) => c.active)
              .sort((a, b) => a.displayOrder - b.displayOrder);
            const archivedChoices = group.choices.filter((c) => !c.active);
            return (
              <section
                className="v4-card"
                key={group.id}
                id={`v4-group-${group.id}`}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                    marginBottom: "0.75rem",
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.45rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <h2 style={{ fontSize: "1.05rem", fontWeight: 900 }}>
                        {group.displayName} ({activeChoices.length})
                      </h2>
                      <span className="v4-badge v4-badge-purple">
                        {group.allowDuplicates ? "เลือกซ้ำได้" : "ไม่ซ้ำ"}
                      </span>
                      <span className="v4-badge v4-badge-blue">
                        {group.minSelections}–{group.maxSelections} รายการ
                      </span>
                    </div>
                    {showLegacyFields && (
                      <small style={{ color: "#68627a" }}>
                        ID: {group.id} · mode: {group.pricingMode}
                      </small>
                    )}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: "0.35rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      type="button"
                      className="v4-btn v4-btn-primary"
                      onClick={() =>
                        setChoiceModalTarget({ group, choice: null })
                      }
                    >
                      <Plus size={16} /> เพิ่มรายการย่อย
                    </button>
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary"
                      onClick={() => setEditingGroup(group)}
                      aria-label={`แก้ไขกลุ่ม ${group.displayName}`}
                    >
                      <Edit3 size={16} /> แก้ไขกลุ่ม
                    </button>
                    <button
                      type="button"
                      className="v4-btn v4-btn-danger"
                      onClick={() => toggleOptionGroupActive(group.id, false)}
                      aria-label={`เก็บถาวรกลุ่ม ${group.displayName}`}
                    >
                      <Archive size={16} /> เก็บถาวร
                    </button>
                  </div>
                </div>

                <div className="v4-table-wrap">
                  <table className="v4-table">
                    <thead>
                      <tr>
                        <th>รายการย่อย / ท็อปปิ้ง</th>
                        {SURCHARGE_CHANNELS.map((c) => (
                          <th key={c.key}>{c.label}</th>
                        ))}
                        <th>จัดการ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeChoices.map((choice) => (
                        <tr key={choice.id}>
                          <td>
                            <strong>{choice.name}</strong>
                            {choice.classification === "premium" && (
                              <span
                                className="v4-badge v4-badge-amber"
                                style={{ marginLeft: "0.35rem" }}
                              >
                                พรีเมียม
                              </span>
                            )}
                          </td>
                          {SURCHARGE_CHANNELS.map((c) => (
                            <td key={c.key}>
                              <input
                                type="number"
                                min={0}
                                aria-label={`ราคา ${choice.name} ช่องทาง ${c.label}`}
                                style={{ width: 72, minHeight: 44 }}
                                value={
                                  choice.channelSurcharges?.[c.key] ??
                                  choice.surcharge
                                }
                                onChange={(e) => {
                                  const val = Math.max(
                                    0,
                                    Number(e.target.value) || 0,
                                  );
                                  updateOptionChoice(group.id, {
                                    ...choice,
                                    channelSurcharges: {
                                      ...choice.channelSurcharges,
                                      [c.key]: val,
                                    },
                                  });
                                }}
                              />
                            </td>
                          ))}
                          <td>
                            <div style={{ display: "flex", gap: "0.25rem" }}>
                              <button
                                type="button"
                                className="v4-btn v4-btn-secondary v4-btn-icon"
                                aria-label={`แก้ไข ${choice.name}`}
                                onClick={() =>
                                  setChoiceModalTarget({ group, choice })
                                }
                              >
                                <Edit3 size={16} />
                              </button>
                              <button
                                type="button"
                                className="v4-btn v4-btn-danger v4-btn-icon"
                                aria-label={`เก็บถาวร ${choice.name}`}
                                onClick={() =>
                                  toggleOptionChoiceActive(
                                    group.id,
                                    choice.id,
                                    false,
                                  )
                                }
                              >
                                <Archive size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {activeChoices.length === 0 && (
                        <tr>
                          <td colSpan={7} style={{ color: "#68627a" }}>
                            ยังไม่มีรายการย่อยที่เปิดใช้งาน กด &quot;+ เพิ่มรายการย่อย&quot; เพื่อเพิ่มได้ทันที
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {archivedChoices.length > 0 && (
                  <div style={{ marginTop: "0.75rem" }}>
                    <div className="v4-divider">
                      รายการย่อยที่เก็บถาวร ({archivedChoices.length})
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "0.45rem",
                      }}
                    >
                      {archivedChoices.map((choice) => (
                        <div
                          key={choice.id}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.45rem",
                            padding: "0.25rem 0.35rem 0.25rem 0.75rem",
                            borderRadius: 12,
                            background: "#f4f2f7",
                            border: "1px solid #ded8ea",
                          }}
                        >
                          <span
                            style={{
                              color: "#68627a",
                              textDecoration: "line-through",
                              fontWeight: 700,
                            }}
                          >
                            {choice.name}
                          </span>
                          <button
                            type="button"
                            className="v4-btn v4-btn-secondary"
                            style={{ padding: "0 0.65rem", fontSize: "0.8rem" }}
                            aria-label={`กู้คืน ${choice.name}`}
                            onClick={() =>
                              toggleOptionChoiceActive(
                                group.id,
                                choice.id,
                                true,
                              )
                            }
                          >
                            <RotateCcw size={14} /> กู้คืน
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          })}

          {archivedGroups.length > 0 && (
            <section className="v4-card">
              <div className="v4-divider">
                กลุ่มตัวเลือกที่เก็บถาวร ({archivedGroups.length})
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                }}
              >
                {archivedGroups.map((group) => (
                  <div
                    key={group.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.5rem",
                      padding: "0.55rem 0.75rem",
                      borderRadius: 12,
                      background: "#f4f2f7",
                      flexWrap: "wrap",
                    }}
                  >
                    <strong>{group.displayName}</strong>
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary"
                      aria-label={`กู้คืนกลุ่ม ${group.displayName}`}
                      onClick={() => toggleOptionGroupActive(group.id, true)}
                    >
                      <RotateCcw size={15} /> กู้คืนกลุ่ม
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 4: โปรโมชั่น (Dedicated consolidated workspace) */}
      {tab === "promotions" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <section
            className="v4-card"
            style={{
              background: promotions.storePromotion.enabled
                ? "linear-gradient(135deg, #fff1f5 0%, #f1ecfb 100%)"
                : "#faf9fd",
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.75rem",
                flexWrap: "wrap",
              }}
            >
              <div>
                <p className="v4-eyebrow">Store-Wide Promotion</p>
                <h2 style={{ fontSize: "1.12rem", fontWeight: 900 }}>
                  โปรโมชั่นทั้งร้าน
                </h2>
                <small style={{ color: "#4f4961" }}>
                  เขตเวลา Asia/Bangkok (UTC+7) · ค่าแยกท็อปปิ้งไม่ถูกนำไปหัก % เสมอ
                </small>
              </div>
              <label className="v4-switch">
                <input
                  type="checkbox"
                  checked={promotions.storePromotion.enabled}
                  onChange={(e) =>
                    updatePromotions({
                      ...promotions,
                      storePromotion: {
                        ...promotions.storePromotion,
                        enabled: e.target.checked,
                      },
                    })
                  }
                  aria-label="เปิดปิดโปรโมชั่นทั้งร้าน"
                />
                <span />
              </label>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.75rem",
                paddingTop: "0.5rem",
                borderTop: "1px solid rgba(113, 97, 173, 0.16)",
                flexWrap: "wrap",
              }}
            >
              <div>
                <strong>ส่วนลดท็อปปิ้ง / ตัวเลือกเพิ่มพิเศษ</strong>
                <small style={{ display: "block", color: "#68627a" }}>
                  {promotions.storePromotion.applyToToppings
                    ? "กำลังลดราคาท็อปปิ้งตามโปรร้านด้วย"
                    : "ปิดอยู่ (ลดเฉพาะราคาเมนูหลัก)"}
                </small>
              </div>
              <label className="v4-switch">
                <input
                  type="checkbox"
                  checked={promotions.storePromotion.applyToToppings}
                  onChange={(e) =>
                    updatePromotions({
                      ...promotions,
                      storePromotion: {
                        ...promotions.storePromotion,
                        applyToToppings: e.target.checked,
                      },
                    })
                  }
                  aria-label="ลดราคาท็อปปิ้งตามโปรร้าน"
                />
                <span />
              </label>
            </div>
          </section>

          {/* Per-Product Promo Overrides */}
          <section
            className="v4-card"
            style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.6rem",
                flexWrap: "wrap",
              }}
            >
              <h2 style={{ fontSize: "1.05rem", fontWeight: 900 }}>
                โปรโมชั่นรายเมนู ({filteredPromoProducts.length})
              </h2>
              <div className="v4-pos-search" style={{ flex: "1 1 200px", maxWidth: 260 }}>
                <Search aria-hidden="true" />
                <input
                  type="text"
                  placeholder="ค้นหาเมนู…"
                  value={promoSearch}
                  onChange={(e) => setPromoSearch(e.target.value)}
                  aria-label="ค้นหาเมนูในหน้าโปรโมชั่น"
                />
              </div>
            </div>
            <div className="v4-avail-grid">
              {filteredPromoProducts.map((product) => {
                const wPromo = resolveProductPromotion(
                  product,
                  "หน้าร้าน",
                  promotions,
                );
                const lmPromo = resolveProductPromotion(
                  product,
                  "Lineman",
                  promotions,
                );
                const grPromo = resolveProductPromotion(
                  product,
                  "Grab",
                  promotions,
                );
                return (
                  <div
                    key={product.id}
                    className="v4-avail-row"
                    style={{ alignItems: "center" }}
                  >
                    <div className="v4-avail-label">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.35rem",
                          flexWrap: "wrap",
                        }}
                      >
                        <strong>{product.name}</strong>
                        {renderPromoBadge(product)}
                      </div>
                      <small style={{ color: "#68627a" }}>
                        หน้าร้าน {money(wPromo.finalPrice)} · LM{" "}
                        {lmPromo.originalPrice > 0
                          ? money(lmPromo.finalPrice)
                          : "-"}{" "}
                        · Grab{" "}
                        {grPromo.originalPrice > 0
                          ? money(grPromo.finalPrice)
                          : "-"}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary"
                      onClick={() => setPromoTargetProduct(product)}
                    >
                      <Tag size={15} /> ตั้งค่า
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Per-Choice Promo Overrides (grouped cleanly by option group) */}
          {activeGroups.map((group) => {
            const activeChoices = group.choices
              .filter((c) => c.active)
              .sort((a, b) => a.displayOrder - b.displayOrder);
            if (!activeChoices.length) return null;
            return (
              <section className="v4-card" key={group.id}>
                <h2 style={{ fontSize: "1.02rem", marginBottom: "0.65rem" }}>
                  โปรโมชั่นตัวเลือก · {group.displayName} ({activeChoices.length})
                </h2>
                <div className="v4-avail-grid">
                  {activeChoices.map((choice) => {
                    const cfg = promotions.choicePromotions[choice.id];
                    const badgeLabel =
                      cfg?.inheritStoreDiscount === false
                        ? cfg.overrideMode === "custom"
                          ? "กำหนดเอง"
                          : "ไม่ร่วมโปร"
                        : "ตามโปรร้าน";
                    const badgeClass =
                      cfg?.inheritStoreDiscount === false
                        ? cfg.overrideMode === "custom"
                          ? "v4-badge-override"
                          : "v4-badge-optout"
                        : "v4-badge-promo";
                    return (
                      <div key={choice.id} className="v4-avail-row">
                        <div className="v4-avail-label">
                          <strong>{choice.name}</strong>
                          <span
                            className={`v4-badge ${badgeClass}`}
                            style={{ width: "fit-content" }}
                          >
                            {badgeLabel}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="v4-btn v4-btn-secondary"
                          onClick={() => setPromoTargetChoice(choice)}
                        >
                          <Tag size={15} /> ตั้งค่า
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Modals */}
      {editingProduct && (
        <V4ProductEditModal
          product={editingProduct === "new" ? null : editingProduct}
          categories={categories}
          initialCategoryId={
            editingProduct === "new"
              ? categories[0]?.id || "recommended"
              : (productCategoryMap[editingProduct.id] ??
                categories[0]?.id ??
                "recommended")
          }
          optionGroups={optionGroups}
          uploadedUrl={
            editingProduct === "new"
              ? undefined
              : productImages[editingProduct.id]
          }
          showLegacyFields={showLegacyFields}
          onClose={() => setEditingProduct(null)}
          onSave={(prod, imgUrl, catId) =>
            saveProduct(prod, {
              uploadedImageDataUrl: imgUrl,
              categoryId: catId,
            })
          }
        />
      )}

      {showCategoryManager && (
        <V4CategoryManagerModal
          categories={categories}
          usageCounts={categoryUsageCounts}
          onClose={() => setShowCategoryManager(false)}
          onAdd={addCategory}
          onRename={renameCategory}
          onReorder={reorderCategory}
          onDelete={deleteCategory}
        />
      )}

      {editingGroup && (
        <V4OptionGroupModal
          group={editingGroup === "new" ? null : editingGroup}
          nextOrder={(optionGroups.length + 1) * 10}
          onClose={() => setEditingGroup(null)}
          onSave={(group) => {
            if (editingGroup === "new") addOptionGroup(group);
            else updateOptionGroup(group);
          }}
        />
      )}

      {choiceModalTarget && (
        <V4OptionChoiceModal
          groupName={choiceModalTarget.group.displayName}
          choice={choiceModalTarget.choice}
          nextOrder={choiceModalTarget.group.choices.length}
          onClose={() => setChoiceModalTarget(null)}
          onSave={(choice) => {
            if (choiceModalTarget.choice) {
              updateOptionChoice(choiceModalTarget.group.id, choice);
            } else {
              addOptionChoice(choiceModalTarget.group.id, choice);
            }
          }}
        />
      )}

      {showStorePromo && (
        <V4StorePromotionModal
          promotions={promotions}
          products={products}
          onClose={() => setShowStorePromo(false)}
          onSave={updatePromotions}
          onJumpToOptions={() => setTab("promotions")}
        />
      )}

      {promoTargetProduct && (
        <V4PromoOverrideModal
          title={promoTargetProduct.name}
          product={promoTargetProduct}
          initialConfig={promoTargetProduct.promotion}
          onClose={() => setPromoTargetProduct(null)}
          onSave={(cfg: ProductPromotionConfig) =>
            saveProduct({ ...promoTargetProduct, promotion: cfg })
          }
        />
      )}

      {promoTargetChoice && (
        <V4PromoOverrideModal
          title={promoTargetChoice.name}
          choice={promoTargetChoice}
          initialConfig={promotions.choicePromotions[promoTargetChoice.id]}
          onClose={() => setPromoTargetChoice(null)}
          onSave={(cfg: ChoicePromotionConfig) =>
            updatePromotions({
              ...promotions,
              choicePromotions: {
                ...promotions.choicePromotions,
                [promoTargetChoice.id]: cfg,
              },
            })
          }
        />
      )}
    </div>
  );
}
