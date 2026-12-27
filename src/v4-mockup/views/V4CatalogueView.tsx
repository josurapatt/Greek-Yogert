import { Plus, SlidersHorizontal, Tag } from "lucide-react";
import { useState } from "react";
import {
  money,
  separatedPackagingAvailabilityId,
  validatePackagingPricing,
} from "../../lib";
import type {
  ChoicePromotionConfig,
  ChoiceSurchargeChannel,
  OptionChoice,
  Product,
  ProductPromotionConfig,
} from "../../types";
import { resolveProductPromotion } from "../../utils/discountPricing";
import { partitionProductsForManagement } from "../../utils/productSorting";
import { useV4Mockup } from "../mockContext";
import V4ProductEditModal from "./V4ProductEditModal";
import { V4PromoOverrideModal, V4StorePromotionModal } from "./V4PromoModals";
import V4Thumb from "./V4Thumb";

type CatTab = "menu" | "availability" | "options";

const SURCHARGE_CHANNELS: Array<{ key: ChoiceSurchargeChannel; label: string }> = [
  { key: "หน้าร้าน", label: "หน้าร้าน" },
  { key: "customerQr", label: "QR" },
  { key: "Openchat", label: "OpenChat" },
  { key: "Lineman", label: "LINE MAN" },
  { key: "Grab", label: "Grab" },
];

export default function V4CatalogueView() {
  const {
    products,
    optionGroups,
    toppingAvailability,
    promotions,
    packagingPricing,
    productImages,
    showLegacyFields,
    saveProduct,
    toggleProductActive,
    setToppingAvailability,
    updateOptionChoice,
    updatePromotions,
    updatePackagingPricing,
  } = useV4Mockup();

  const [tab, setTab] = useState<CatTab>("menu");
  const [editingProduct, setEditingProduct] = useState<Product | null | "new">(null);
  const [showStorePromo, setShowStorePromo] = useState(false);
  const [promoTargetProduct, setPromoTargetProduct] = useState<Product | null>(null);
  const [promoTargetChoice, setPromoTargetChoice] = useState<OptionChoice | null>(null);
  const [packDraft, setPackDraft] = useState(packagingPricing);
  const [packError, setPackError] = useState<string | null>(null);

  const { primary, menuDisabled } = partitionProductsForManagement(products);
  const sepGlobalAvailable =
    toppingAvailability[separatedPackagingAvailabilityId] !== false;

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
    return null;
  };

  const renderMenuCard = (product: Product) => {
    const wPromo = resolveProductPromotion(product, "หน้าร้าน", promotions);
    const lmPromo = resolveProductPromotion(product, "Lineman", promotions);
    const grPromo = resolveProductPromotion(product, "Grab", promotions);
    return (
      <article
        key={product.id}
        className={`v4-cat-card ${!product.active ? "disabled-card" : ""}`}
      >
        <div className="v4-cat-card-top">
          <V4Thumb product={product} uploadedUrl={productImages[product.id]} />
          <div className="v4-cat-info">
            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
              <h3>{product.name}</h3>
              {renderPromoBadge(product)}
              {!product.active && (
                <span className="v4-badge v4-badge-red">
                  {product.disabledSource === "menu" ? "ปิดจากเมนูหลัก" : "ของหมดชั่วคราว"}
                </span>
              )}
            </div>
            <div className="v4-cat-prices">
              <span>
                หน้าร้าน:{" "}
                <strong>{money(wPromo.finalPrice)}</strong>
              </span>
              <span>
                LM: <strong>{lmPromo.originalPrice > 0 ? money(lmPromo.finalPrice) : "-"}</strong>
              </span>
              <span>
                Grab: <strong>{grPromo.originalPrice > 0 ? money(grPromo.finalPrice) : "-"}</strong>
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
            onClick={() => setEditingProduct(product)}
          >
            แก้ไขเมนู
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            onClick={() => setPromoTargetProduct(product)}
          >
            <Tag size={16} /> โปรโมชั่น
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

  return (
    <div className="v4-page">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">3-Tab Staff Catalogue (V3 Parity)</p>
          <h1>จัดการเมนู &amp; ของหมด</h1>
          <p>
            ปิดจาก &quot;เมนูหลัก&quot; จะย้ายลงใต้เส้นแบ่งทั้ง 2 แท็บ · ปิดจาก &quot;เช็คของหมด&quot; จะคงตำแหน่งเดิม
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            onClick={() => setShowStorePromo(true)}
          >
            <Tag /> โปรโมชั่นทั้งร้าน
          </button>
          <button
            type="button"
            className="v4-btn v4-btn-primary"
            onClick={() => setEditingProduct("new")}
          >
            <Plus /> เพิ่มเมนู
          </button>
        </div>
      </div>

      <div className="v4-tabs" role="tablist" aria-label="แท็บจัดการสินค้า">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "menu"}
          className={`v4-tab ${tab === "menu" ? "active" : ""}`}
          onClick={() => setTab("menu")}
        >
          <span className="v4-desktop-label">เมนูหลัก ({products.length})</span>
          <span className="v4-mobile-label" aria-hidden="true">เมนู ({products.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "availability"}
          className={`v4-tab ${tab === "availability" ? "active" : ""}`}
          onClick={() => setTab("availability")}
        >
          <span className="v4-desktop-label">เช็คของหมด</span>
          <span className="v4-mobile-label" aria-hidden="true">ของหมด</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "options"}
          className={`v4-tab ${tab === "options" ? "active" : ""}`}
          onClick={() => setTab("options")}
        >
          <SlidersHorizontal size={16} />
          <span className="v4-desktop-label">
            ตัวเลือก / ท็อปปิ้ง ({optionGroups.length})
          </span>
          <span className="v4-mobile-label" aria-hidden="true">
            ตัวเลือก ({optionGroups.length})
          </span>
        </button>
      </div>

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
                ค่าแยกปัจจุบัน: หน้าร้าน/QR {money(packagingPricing.walkInQr)} · LINE MAN{" "}
                {money(packagingPricing.lineman)} · Grab {money(packagingPricing.grab)}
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

          {optionGroups.map((group) => (
            <section className="v4-card" key={group.id}>
              <h2 style={{ fontSize: "1rem", marginBottom: "0.65rem" }}>
                {group.displayName} ({group.choices.length})
              </h2>
              <div className="v4-avail-grid">
                {group.choices.map((choice) => {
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
                          {choice.classification === "premium" ? "พรีเมียม · " : ""}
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
          ))}
        </div>
      )}

      {tab === "options" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", alignItems: "center" }}>
            {optionGroups.map((g) => (
              <a
                key={g.id}
                href={`#v4-group-${g.id}`}
                className="v4-pill-btn"
                style={{ display: "inline-flex", alignItems: "center" }}
              >
                {g.displayName} ({g.choices.length})
              </a>
            ))}
            <span className="v4-badge v4-badge-promo" style={{ marginLeft: "auto" }}>
              ตัวเลือกมีโปรเฉพาะ: {Object.keys(promotions.choicePromotions).length} รายการ
            </span>
          </div>

          <section className="v4-card" style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
            <div>
              <h2 style={{ fontSize: "1.02rem", fontWeight: 900 }}>
                ราคา &quot;แยกท็อปปิ้ง&quot; ต่อช่องทาง (ไม่ถูกหัก %)
              </h2>
              <small style={{ color: "#68627a" }}>
                Public Projection จะส่งออกเฉพาะค่า หน้าร้าน/QR เท่านั้น
              </small>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: "0.6rem", alignItems: "end" }}>
              <label className="v4-field">
                <span>หน้าร้าน / QR / OpenChat (฿)</span>
                <input
                  type="number"
                  min={0}
                  value={packDraft.walkInQr}
                  onChange={(e) =>
                    setPackDraft((p) => ({
                      ...p,
                      walkInQr: Math.max(0, Math.round(Number(e.target.value) || 0)),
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
                      lineman: Math.max(0, Math.round(Number(e.target.value) || 0)),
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
                      grab: Math.max(0, Math.round(Number(e.target.value) || 0)),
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

          {optionGroups.map((group) => (
            <section className="v4-card" key={group.id} id={`v4-group-${group.id}`}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.45rem", marginBottom: "0.75rem" }}>
                <div>
                  <h2 style={{ fontSize: "1.05rem", fontWeight: 900 }}>
                    {group.displayName} ({group.choices.length} ตัวเลือก)
                  </h2>
                  <small style={{ color: "#68627a" }}>
                    {showLegacyFields ? `ID: ${group.id} · mode: ${group.pricingMode}` : "แก้ราคาเพิ่ม 5 ช่องทาง & โปรโมชั่นรายตัวเลือก"}
                  </small>
                </div>
                <span className="v4-badge v4-badge-purple">
                  {group.allowDuplicates ? "เลือกซ้ำได้" : "เลือก 1 รส"}
                </span>
              </div>

              <div className="v4-table-wrap">
                <table className="v4-table">
                  <thead>
                    <tr>
                      <th>ตัวเลือก</th>
                      {SURCHARGE_CHANNELS.map((c) => (
                        <th key={c.key}>{c.label}</th>
                      ))}
                      <th>โปรโมชั่น</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.choices.map((choice) => {
                      const promoCfg = promotions.choicePromotions[choice.id];
                      const badge =
                        promoCfg?.inheritStoreDiscount === false
                          ? promoCfg.overrideMode === "custom"
                            ? "กำหนดเอง"
                            : "ไม่ร่วมโปร"
                          : "ตามโปรร้าน";
                      return (
                        <tr key={choice.id}>
                          <td>
                            <strong>{choice.name}</strong>
                            {choice.classification === "premium" && (
                              <span className="v4-badge v4-badge-amber" style={{ marginLeft: "0.35rem" }}>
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
                                style={{ width: 76, minHeight: 44 }}
                                value={
                                  choice.channelSurcharges?.[c.key] ?? choice.surcharge
                                }
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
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
                            <button
                              type="button"
                              className="v4-btn v4-btn-secondary"
                              onClick={() => setPromoTargetChoice(choice)}
                            >
                              <Tag size={15} /> {badge}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      {editingProduct && (
        <V4ProductEditModal
          product={editingProduct === "new" ? null : editingProduct}
          uploadedUrl={
            editingProduct === "new" ? undefined : productImages[editingProduct.id]
          }
          showLegacyFields={showLegacyFields}
          onClose={() => setEditingProduct(null)}
          onSave={(prod, imgUrl) =>
            saveProduct(prod, { uploadedImageDataUrl: imgUrl })
          }
        />
      )}

      {showStorePromo && (
        <V4StorePromotionModal
          promotions={promotions}
          products={products}
          onClose={() => setShowStorePromo(false)}
          onSave={updatePromotions}
          onJumpToOptions={() => setTab("options")}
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
