import {
  Archive,
  ArrowUpDown,
  Edit3,
  FolderCog,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  Unlink,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  getChoiceSurcharge,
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
import { useV4Mockup } from "../mockContext";
import {
  V4CategoryManagerModal,
  V4GroupMemberPickerModal,
  V4OptionChoiceModal,
  V4OptionGroupModal,
} from "./V4OptionCrudModals";
import V4ProductEditModal from "./V4ProductEditModal";
import { V4PromoOverrideModal, V4StorePromotionModal } from "./V4PromoModals";
import { useV4ReorderDraft } from "../useV4ReorderDraft";
import { V4ReorderBanner, V4ReorderCardControls } from "./V4ReorderKit";
import V4Thumb from "./V4Thumb";

type CatTab = "menu" | "availability" | "options" | "promotions";
type PoolFilter = "all" | "floating" | "archived";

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
    choiceLibrary,
    optionGroupConfigs,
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
    createLibraryChoice,
    updateLibraryChoice,
    toggleArchiveLibraryChoice,
    setGroupMembers,
    unlinkChoiceFromGroup,
    reorderProducts,
    reorderLibraryChoices,
    reorderOptionGroups,
    reorderGroupMembers,
    updatePromotions,
    updatePackagingPricing,
  } = useV4Mockup();

  const [tab, setTab] = useState<CatTab>("menu");
  const [editingProduct, setEditingProduct] = useState<Product | null | "new">(
    null,
  );
  const [showCategoryManager, setShowCategoryManager] = useState(false);

  // Choice pool & Option group modals
  const [poolFilter, setPoolFilter] = useState<PoolFilter>("all");
  const [editingLibraryChoice, setEditingLibraryChoice] = useState<
    OptionChoice | null | "new"
  >(null);
  const [editingGroup, setEditingGroup] = useState<OptionGroup | null | "new">(
    null,
  );
  const [memberPickerGroup, setMemberPickerGroup] =
    useState<OptionGroup | null>(null);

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

  // Independent Reorder Drafts (Part B)
  const menuReorder = useV4ReorderDraft();
  const availReorder = useV4ReorderDraft();
  const poolReorder = useV4ReorderDraft();
  const groupReorder = useV4ReorderDraft();
  const [memberReorderGroupId, setMemberReorderGroupId] = useState<
    string | null
  >(null);
  const memberReorder = useV4ReorderDraft();

  // Preserve exact `products` displayOrder (updated by POS / เมนูหลัก / เช็คของหมด reorder)
  // while keeping `disabledSource === "menu"` items strictly below the divider in เมนูหลัก.
  const primary = useMemo(
    () => products.filter((p) => p.active || p.disabledSource !== "menu"),
    [products],
  );
  const menuDisabled = useMemo(
    () => products.filter((p) => !p.active && p.disabledSource === "menu"),
    [products],
  );
  const sepGlobalAvailable =
    toppingAvailability[separatedPackagingAvailabilityId] !== false;

  const activeGroups = useMemo(
    () =>
      optionGroups
        .filter((g) => g.active)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [optionGroups],
  );
  const archivedGroups = useMemo(
    () => optionGroups.filter((g) => !g.active),
    [optionGroups],
  );

  // Lookup: canonical choiceId -> list of active group displayNames containing it
  const membershipLookup = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const cfg of optionGroupConfigs) {
      if (!cfg.active) continue;
      for (const cid of cfg.memberChoiceIds) {
        if (!map[cid]) map[cid] = [];
        if (!map[cid].includes(cfg.displayName)) {
          map[cid].push(cfg.displayName);
        }
      }
    }
    return map;
  }, [optionGroupConfigs]);

  const sortedLibrary = useMemo(
    () => [...choiceLibrary].sort((a, b) => a.displayOrder - b.displayOrder),
    [choiceLibrary],
  );

  const activeLibrary = useMemo(
    () => sortedLibrary.filter((c) => c.active),
    [sortedLibrary],
  );

  const floatingCount = useMemo(
    () =>
      activeLibrary.filter((c) => (membershipLookup[c.id] ?? []).length === 0)
        .length,
    [activeLibrary, membershipLookup],
  );

  const archivedChoiceCount = useMemo(
    () => sortedLibrary.filter((c) => !c.active).length,
    [sortedLibrary],
  );

  const filteredPoolChoices = useMemo(() => {
    if (poolFilter === "archived") return sortedLibrary.filter((c) => !c.active);
    if (poolFilter === "floating") {
      return activeLibrary.filter(
        (c) => (membershipLookup[c.id] ?? []).length === 0,
      );
    }
    return activeLibrary;
  }, [activeLibrary, membershipLookup, poolFilter, sortedLibrary]);

  // Deduplicated availability list by canonical `availabilityId` across all groups
  const dedupedAvailabilityChoices = useMemo(() => {
    const seen = new Map<
      string,
      {
        availabilityId: string;
        names: string[];
        groups: string[];
        hasPremium: boolean;
      }
    >();
    for (const choice of activeLibrary) {
      const key = choice.availabilityId ?? choice.id;
      const groupNames = membershipLookup[choice.id] ?? [];
      const existing = seen.get(key);
      if (existing) {
        if (!existing.names.includes(choice.name)) existing.names.push(choice.name);
        for (const gn of groupNames) {
          if (!existing.groups.includes(gn)) existing.groups.push(gn);
        }
        if (choice.classification === "premium") existing.hasPremium = true;
      } else {
        seen.set(key, {
          availabilityId: key,
          names: [choice.name],
          groups: [...groupNames],
          hasPremium: choice.classification === "premium",
        });
      }
    }
    return Array.from(seen.values());
  }, [activeLibrary, membershipLookup]);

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

  const renderMembershipTags = (choiceId: string) => {
    const names = membershipLookup[choiceId] ?? [];
    if (names.length === 0) {
      return (
        <span className="v4-membership-pill floating">ยังไม่ผูกกลุ่ม</span>
      );
    }
    return names.map((name) => (
      <span key={name} className="v4-membership-pill">
        {name}
      </span>
    ));
  };

  const orderedPrimaryForMenu = useMemo(() => {
    if (!menuReorder.active) return primary;
    const byId = new Map(primary.map((p) => [p.id, p]));
    return menuReorder.draftIds
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [menuReorder.active, menuReorder.draftIds, primary]);

  const orderedPrimaryForAvail = useMemo(() => {
    if (!availReorder.active) return primary;
    const byId = new Map(primary.map((p) => [p.id, p]));
    return availReorder.draftIds
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [availReorder.active, availReorder.draftIds, primary]);

  const orderedPoolChoices = useMemo(() => {
    if (!poolReorder.active) return filteredPoolChoices;
    const byId = new Map(filteredPoolChoices.map((c) => [c.id, c]));
    return poolReorder.draftIds
      .map((id) => byId.get(id))
      .filter((c): c is OptionChoice => Boolean(c));
  }, [filteredPoolChoices, poolReorder.active, poolReorder.draftIds]);

  const orderedActiveGroups = useMemo(() => {
    if (!groupReorder.active) return activeGroups;
    const byId = new Map(activeGroups.map((g) => [g.id, g]));
    return groupReorder.draftIds
      .map((id) => byId.get(id))
      .filter((g): g is OptionGroup => Boolean(g));
  }, [activeGroups, groupReorder.active, groupReorder.draftIds]);

  const renderMenuCard = (product: Product, index?: number, reorderable = false) => {
    const wPrice = product.channelPrices?.["หน้าร้าน"] ?? product.price;
    const lmPrice = product.channelPrices?.Lineman ?? 0;
    const grPrice = product.channelPrices?.Grab ?? 0;
    const isDragging = reorderable && menuReorder.draggingId === product.id;
    const isDropTarget =
      reorderable &&
      menuReorder.overId === product.id &&
      menuReorder.draggingId !== product.id;
    return (
      <article
        key={product.id}
        data-reorder-id={reorderable ? product.id : undefined}
        className={`v4-cat-card ${!product.active ? "disabled-card" : ""} ${
          reorderable ? "v4-reorder-card" : ""
        } ${isDragging ? "dragging" : ""} ${isDropTarget ? "drop-target" : ""}`}
      >
        {reorderable && index !== undefined && (
          <V4ReorderCardControls
            index={index}
            total={orderedPrimaryForMenu.length}
            label={product.name}
            axis="horizontal"
            onMovePrev={() => menuReorder.moveBy(index, -1)}
            onMoveNext={() => menuReorder.moveBy(index, 1)}
            dragHandleProps={menuReorder.handleProps(product.id, product.name)}
          />
        )}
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
        </div>
        <div className="v4-cat-actions">
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            style={{ width: "100%" }}
            disabled={menuReorder.active}
            onClick={() => setEditingProduct(product)}
          >
            <Edit3 size={16} /> แก้ไขเมนู / หมวดหมู่
          </button>
        </div>
      </article>
    );
  };

  const renderAvailProductRow = (product: Product, index: number) => {
    const isReordering = availReorder.active;
    const isDragging = isReordering && availReorder.draggingId === product.id;
    const isDropTarget =
      isReordering &&
      availReorder.overId === product.id &&
      availReorder.draggingId !== product.id;
    return (
      <div
        key={product.id}
        data-reorder-id={isReordering ? product.id : undefined}
        className={`v4-avail-row ${!product.active ? "sold-out" : ""} ${
          isReordering ? "v4-reorder-card" : ""
        } ${isDragging ? "dragging" : ""} ${isDropTarget ? "drop-target" : ""}`}
        style={isReordering ? { flexDirection: "column", alignItems: "stretch" } : undefined}
      >
        {isReordering && (
          <V4ReorderCardControls
            index={index}
            total={orderedPrimaryForAvail.length}
            label={product.name}
            axis="horizontal"
            onMovePrev={() => availReorder.moveBy(index, -1)}
            onMoveNext={() => availReorder.moveBy(index, 1)}
            dragHandleProps={availReorder.handleProps(product.id, product.name)}
          />
        )}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.65rem",
            width: "100%",
          }}
        >
          <div className="v4-avail-label">
            <strong>{product.name}</strong>
            {product.active ? (
              <small style={{ color: "#1f6b3d", fontWeight: 700 }}>
                พร้อมขาย
              </small>
            ) : (
              <span
                className="v4-badge v4-badge-red"
                style={{ width: "fit-content", marginTop: 2 }}
              >
                หมด
              </span>
            )}
          </div>
          <label className="v4-switch">
            <input
              type="checkbox"
              checked={product.active}
              disabled={isReordering}
              onChange={(e) =>
                toggleProductActive(product.id, e.target.checked, "availability")
              }
              aria-label={`เช็คของหมด ${product.name}`}
            />
            <span />
          </label>
        </div>
      </div>
    );
  };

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
    return products.filter((p) => !q || p.name.toLowerCase().includes(q));
  }, [products, promoSearch]);

  const cancelAllReorders = () => {
    menuReorder.cancel();
    availReorder.cancel();
    poolReorder.cancel();
    groupReorder.cancel();
    memberReorder.cancel();
    setMemberReorderGroupId(null);
  };

  const switchTab = (next: CatTab) => {
    cancelAllReorders();
    setTab(next);
  };

  return (
    <div className="v4-page">
      <div className="v4-page-head">
        <div>
          <p className="v4-eyebrow">4-Tab Staff Catalogue (V4)</p>
          <h1>จัดการเมนู &amp; ของหมด</h1>
          <p>
            คลังตัวเลือกแบบ Many-to-Many + โหมดจัดลำดับการ์ดที่ใช้งานง่ายบน iPad
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          {tab === "menu" && (
            <>
              {!menuReorder.active && (
                <button
                  type="button"
                  className="v4-btn v4-btn-secondary"
                  onClick={() => menuReorder.start(primary.map((p) => p.id))}
                >
                  <ArrowUpDown size={16} /> จัดลำดับ
                </button>
              )}
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                disabled={menuReorder.active}
                onClick={() => setShowCategoryManager(true)}
              >
                <FolderCog size={18} /> จัดการหมวดหมู่
              </button>
              <button
                type="button"
                className="v4-btn v4-btn-primary"
                disabled={menuReorder.active}
                onClick={() => setEditingProduct("new")}
              >
                <Plus /> เพิ่มเมนู
              </button>
            </>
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
          onClick={() => switchTab("menu")}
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
          onClick={() => switchTab("availability")}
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
          onClick={() => switchTab("options")}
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
          onClick={() => switchTab("promotions")}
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
        <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
          {menuReorder.active && (
            <V4ReorderBanner
              title="โหมดจัดลำดับเมนูหลัก"
              onSave={() => {
                reorderProducts(menuReorder.draftIds);
                menuReorder.cancel();
              }}
              onCancel={menuReorder.cancel}
            />
          )}
          <div className="v4-catalogue-grid">
            {orderedPrimaryForMenu.map((p, idx) =>
              renderMenuCard(p, idx, menuReorder.active),
            )}
          </div>
          {menuDisabled.length > 0 && (
            <>
              <div className="v4-divider">
                ปิดการขายจากเมนูหลัก ({menuDisabled.length} รายการ)
              </div>
              <div className="v4-catalogue-grid">
                {menuDisabled.map((p) => renderMenuCard(p))}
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
            <div
              className="v4-section-head"
              style={{ marginBottom: "0.65rem" }}
            >
              <div>
                <h2 style={{ fontSize: "1rem" }}>
                  สถานะเมนูหลัก ({primary.length})
                </h2>
                {menuDisabled.length > 0 && (
                  <small style={{ color: "#68627a" }}>
                    ซ่อนเมนูที่ปิดขายจากเมนูหลัก {menuDisabled.length} รายการ
                  </small>
                )}
              </div>
              {!availReorder.active && (
                <button
                  type="button"
                  className="v4-btn v4-btn-secondary v4-btn-compact"
                  onClick={() => availReorder.start(primary.map((p) => p.id))}
                >
                  <ArrowUpDown size={15} /> จัดลำดับ
                </button>
              )}
            </div>
            {availReorder.active && (
              <div style={{ marginBottom: "0.65rem" }}>
                <V4ReorderBanner
                  title="โหมดจัดลำดับเมนู"
                  onSave={() => {
                    reorderProducts(availReorder.draftIds);
                    availReorder.cancel();
                  }}
                  onCancel={availReorder.cancel}
                />
              </div>
            )}
            <div className="v4-avail-grid">
              {orderedPrimaryForAvail.map(renderAvailProductRow)}
            </div>
          </section>

          <section className="v4-card">
            <div style={{ marginBottom: "0.65rem" }}>
              <h2 style={{ fontSize: "1rem" }}>
                สถานะตัวเลือก / ท็อปปิ้ง ({dedupedAvailabilityChoices.length})
              </h2>
              <small style={{ color: "#68627a" }}>
                ปิดเพียงครั้งเดียวจะขึ้น &quot;หมด&quot; ทุกกลุ่มที่ใช้ตัวเลือกนี้ร่วมกัน
              </small>
            </div>
            <div className="v4-avail-grid">
              {dedupedAvailabilityChoices.map((entry) => {
                const avail =
                  toppingAvailability[entry.availabilityId] !== false;
                const displayName = entry.names.join(" / ");
                return (
                  <div
                    key={entry.availabilityId}
                    className={`v4-avail-row ${!avail ? "sold-out" : ""}`}
                  >
                    <div className="v4-avail-label">
                      <strong>{displayName}</strong>
                      <div className="v4-membership-tags" style={{ marginTop: 2 }}>
                        {entry.hasPremium && (
                          <span className="v4-badge v4-badge-amber">
                            พรีเมียม
                          </span>
                        )}
                        {entry.groups.length > 0 ? (
                          entry.groups.map((gn) => (
                            <span key={gn} className="v4-membership-pill">
                              {gn}
                            </span>
                          ))
                        ) : (
                          <span className="v4-membership-pill floating">
                            ยังไม่ผูกกลุ่ม
                          </span>
                        )}
                      </div>
                      <small style={{ color: avail ? "#1f6b3d" : "#a8223d" }}>
                        {avail ? "พร้อมใช้" : "หมด"}
                      </small>
                    </div>
                    <label className="v4-switch">
                      <input
                        type="checkbox"
                        checked={avail}
                        onChange={(e) =>
                          setToppingAvailability(
                            entry.availabilityId,
                            e.target.checked,
                          )
                        }
                        aria-label={`เปิดปิด ${entry.names[0]}`}
                      />
                      <span />
                    </label>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: ตัวเลือก / ท็อปปิ้ง (Standalone Choice Pool + Many-to-Many Groups) */}
      {tab === "options" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.9rem" }}>
          {/* Compact Separate Topping Pricing */}
          <section
            className="v4-card v4-option-group-card"
            style={{ display: "flex", flexDirection: "column", gap: "0.55rem" }}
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

          {/* SECTION 1: Standalone Choice Pool */}
          <section
            id="v4-choice-pool"
            className="v4-card v4-option-group-card"
            style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}
          >
            <div className="v4-section-head">
              <div>
                <p className="v4-eyebrow">Section 1 · Standalone Choice Pool</p>
                <h2 style={{ fontSize: "1.08rem", fontWeight: 900 }}>
                  คลังตัวเลือก / ท็อปปิ้งทั้งหมด ({activeLibrary.length})
                </h2>
                <small style={{ color: "#68627a" }}>
                  สร้างตัวเลือกอิสระไว้ที่นี่ แล้วนำไปผูกเข้าได้ 0, 1 หรือหลายกลุ่มพร้อมกัน
                </small>
              </div>
              <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                {!poolReorder.active && poolFilter !== "archived" && (
                  <button
                    type="button"
                    className="v4-btn v4-btn-secondary v4-btn-compact"
                    aria-label="จัดลำดับคลังตัวเลือก"
                    onClick={() =>
                      poolReorder.start(filteredPoolChoices.map((c) => c.id))
                    }
                  >
                    <ArrowUpDown size={15} /> จัดลำดับ
                  </button>
                )}
                <button
                  type="button"
                  className="v4-btn v4-btn-primary"
                  disabled={poolReorder.active}
                  onClick={() => setEditingLibraryChoice("new")}
                >
                  <Plus size={16} /> เพิ่มตัวเลือก / ท็อปปิ้งใหม่
                </button>
              </div>
            </div>

            <div style={{ display: "flex", gap: "0.35rem", flexWrap: "wrap" }}>
              <button
                type="button"
                className={`v4-pill-btn ${poolFilter === "all" ? "active" : ""}`}
                disabled={poolReorder.active}
                onClick={() => setPoolFilter("all")}
              >
                ทั้งหมด ({activeLibrary.length})
              </button>
              <button
                type="button"
                className={`v4-pill-btn ${poolFilter === "floating" ? "active" : ""}`}
                disabled={poolReorder.active}
                onClick={() => setPoolFilter("floating")}
              >
                ยังไม่ผูกกลุ่ม ({floatingCount})
              </button>
              <button
                type="button"
                className={`v4-pill-btn ${poolFilter === "archived" ? "active" : ""}`}
                disabled={poolReorder.active}
                onClick={() => setPoolFilter("archived")}
              >
                เก็บถาวร ({archivedChoiceCount})
              </button>
            </div>

            {poolReorder.active && (
              <V4ReorderBanner
                title="โหมดจัดลำดับคลังตัวเลือก"
                onSave={() => {
                  reorderLibraryChoices(poolReorder.draftIds);
                  poolReorder.cancel();
                }}
                onCancel={poolReorder.cancel}
              />
            )}

            <div className="v4-option-choice-grid">
              {orderedPoolChoices.map((choice, index) => {
                const isReordering = poolReorder.active;
                const isDragging =
                  isReordering && poolReorder.draggingId === choice.id;
                const isDropTarget =
                  isReordering &&
                  poolReorder.overId === choice.id &&
                  poolReorder.draggingId !== choice.id;
                return (
                  <div
                    key={choice.id}
                    data-reorder-id={isReordering ? choice.id : undefined}
                    className={`v4-option-choice-card ${
                      isReordering ? "v4-reorder-card" : ""
                    } ${isDragging ? "dragging" : ""} ${
                      isDropTarget ? "drop-target" : ""
                    }`}
                  >
                    {isReordering && (
                      <V4ReorderCardControls
                        index={index}
                        total={orderedPoolChoices.length}
                        label={choice.name}
                        axis="horizontal"
                        onMovePrev={() => poolReorder.moveBy(index, -1)}
                        onMoveNext={() => poolReorder.moveBy(index, 1)}
                        dragHandleProps={poolReorder.handleProps(
                          choice.id,
                          choice.name,
                        )}
                      />
                    )}
                    <div className="v4-option-choice-head">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.35rem",
                          flexWrap: "wrap",
                          minWidth: 0,
                        }}
                      >
                        <strong style={{ fontSize: "0.93rem" }}>
                          {choice.name}
                        </strong>
                        {choice.classification === "premium" && (
                          <span className="v4-badge v4-badge-amber">
                            พรีเมียม
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: "0.3rem",
                          flexShrink: 0,
                        }}
                      >
                        {choice.active ? (
                          <>
                            <button
                              type="button"
                              className="v4-btn v4-btn-secondary v4-btn-compact"
                              disabled={isReordering}
                              aria-label={`แก้ไข ${choice.name}`}
                              onClick={() => setEditingLibraryChoice(choice)}
                            >
                              <Edit3 size={14} /> แก้ไข
                            </button>
                            <button
                              type="button"
                              className="v4-btn v4-btn-danger v4-btn-icon"
                              disabled={isReordering}
                              aria-label={`เก็บถาวร ${choice.name}`}
                              onClick={() =>
                                toggleArchiveLibraryChoice(choice.id, false)
                              }
                            >
                              <Archive size={16} />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="v4-btn v4-btn-secondary v4-btn-compact"
                            aria-label={`กู้คืน ${choice.name}`}
                            onClick={() =>
                              toggleArchiveLibraryChoice(choice.id, true)
                            }
                          >
                            <RotateCcw size={14} /> กู้คืน
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="v4-membership-tags">
                      {renderMembershipTags(choice.id)}
                    </div>
                    <div
                      className="v4-readonly-prices"
                      aria-label={`ราคา ${choice.name} 5 ช่องทาง`}
                    >
                      {SURCHARGE_CHANNELS.map((c) => {
                        const fee = getChoiceSurcharge(choice, c.key);
                        return (
                          <span
                            key={c.key}
                            className="v4-readonly-price-chip"
                          >
                            {c.label} +฿{fee}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {orderedPoolChoices.length === 0 && (
                <p style={{ color: "#68627a", fontSize: "0.88rem" }}>
                  ไม่มีรายการตัวเลือกในหมวดนี้
                </p>
              )}
            </div>
          </section>

          {/* SECTION 2: Option Groups & Many-to-Many Member Assignment */}
          <section
            id="v4-option-groups-section"
            style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
          >
            <div className="v4-card v4-option-group-card">
              <div className="v4-section-head">
                <div>
                  <p className="v4-eyebrow">Section 2 · Option Groups</p>
                  <h2 style={{ fontSize: "1.08rem", fontWeight: 900 }}>
                    กลุ่มตัวเลือก ({activeGroups.length})
                  </h2>
                  <small style={{ color: "#68627a" }}>
                    จัดสมาชิกเข้ากลุ่มและจัดลำดับทั้งกลุ่ม/สมาชิกได้แยกอิสระ
                  </small>
                </div>
                <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                  {!groupReorder.active && (
                    <button
                      type="button"
                      className="v4-btn v4-btn-secondary v4-btn-compact"
                      onClick={() => {
                        setMemberReorderGroupId(null);
                        memberReorder.cancel();
                        groupReorder.start(activeGroups.map((g) => g.id));
                      }}
                    >
                      <ArrowUpDown size={15} /> จัดลำดับกลุ่ม
                    </button>
                  )}
                  <button
                    type="button"
                    className="v4-btn v4-btn-primary"
                    disabled={groupReorder.active}
                    onClick={() => setEditingGroup("new")}
                  >
                    <Plus /> เพิ่มกลุ่มตัวเลือกใหม่
                  </button>
                </div>
              </div>
              {activeGroups.length > 0 && !groupReorder.active && (
                <div
                  style={{
                    display: "flex",
                    gap: "0.35rem",
                    flexWrap: "wrap",
                    marginTop: "0.55rem",
                  }}
                >
                  {activeGroups.map((g) => (
                    <a
                      key={g.id}
                      href={`#v4-group-${g.id}`}
                      className="v4-pill-btn"
                    >
                      {g.displayName} (
                      {g.choices.filter((c) => c.active).length})
                    </a>
                  ))}
                </div>
              )}
              {groupReorder.active && (
                <div style={{ marginTop: "0.6rem" }}>
                  <V4ReorderBanner
                    title="โหมดจัดลำดับกลุ่มตัวเลือก"
                    onSave={() => {
                      reorderOptionGroups(groupReorder.draftIds);
                      groupReorder.cancel();
                    }}
                    onCancel={groupReorder.cancel}
                  />
                </div>
              )}
            </div>

            {orderedActiveGroups.map((group, groupIndex) => {
              const activeChoices = group.choices.filter((c) => c.active);
              const isReorderingThisMembers =
                memberReorder.active && memberReorderGroupId === group.id;
              const orderedMembers = isReorderingThisMembers
                ? memberReorder.draftIds
                    .map((id) => activeChoices.find((c) => c.id === id))
                    .filter((c): c is OptionChoice => Boolean(c))
                : activeChoices;
              const isGroupDragging =
                groupReorder.active && groupReorder.draggingId === group.id;
              const isGroupDropTarget =
                groupReorder.active &&
                groupReorder.overId === group.id &&
                groupReorder.draggingId !== group.id;

              return (
                <section
                  key={group.id}
                  id={`v4-group-${group.id}`}
                  data-reorder-id={groupReorder.active ? group.id : undefined}
                  className={`v4-card v4-option-group-card ${
                    groupReorder.active ? "v4-reorder-card" : ""
                  } ${isGroupDragging ? "dragging" : ""} ${
                    isGroupDropTarget ? "drop-target" : ""
                  }`}
                >
                  {groupReorder.active && (
                    <V4ReorderCardControls
                      index={groupIndex}
                      total={orderedActiveGroups.length}
                      label={group.displayName}
                      axis="vertical"
                      onMovePrev={() => groupReorder.moveBy(groupIndex, -1)}
                      onMoveNext={() => groupReorder.moveBy(groupIndex, 1)}
                      dragHandleProps={groupReorder.handleProps(
                        group.id,
                        group.displayName,
                      )}
                    />
                  )}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      flexWrap: "wrap",
                      gap: "0.5rem",
                      marginBottom: "0.55rem",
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
                        <h3 style={{ fontSize: "1.05rem", fontWeight: 900 }}>
                          {group.displayName} ({activeChoices.length})
                        </h3>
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
                        className="v4-btn v4-btn-primary v4-btn-compact"
                        disabled={
                          groupReorder.active || isReorderingThisMembers
                        }
                        onClick={() => setMemberPickerGroup(group)}
                      >
                        <Users size={15} /> เลือกสมาชิกในกลุ่ม
                      </button>
                      {!isReorderingThisMembers && (
                        <button
                          type="button"
                          className="v4-btn v4-btn-secondary v4-btn-compact"
                          disabled={groupReorder.active}
                          aria-label={`จัดลำดับสมาชิกใน ${group.displayName}`}
                          onClick={() => {
                            groupReorder.cancel();
                            setMemberReorderGroupId(group.id);
                            memberReorder.start(
                              activeChoices.map((c) => c.id),
                            );
                          }}
                        >
                          <ArrowUpDown size={15} /> จัดลำดับ
                        </button>
                      )}
                      <button
                        type="button"
                        className="v4-btn v4-btn-secondary v4-btn-compact"
                        disabled={
                          groupReorder.active || isReorderingThisMembers
                        }
                        onClick={() => setEditingGroup(group)}
                        aria-label={`แก้ไขกลุ่ม ${group.displayName}`}
                      >
                        <Edit3 size={15} /> แก้ไขกลุ่ม
                      </button>
                      <button
                        type="button"
                        className="v4-btn v4-btn-danger v4-btn-compact"
                        disabled={
                          groupReorder.active || isReorderingThisMembers
                        }
                        onClick={() => toggleOptionGroupActive(group.id, false)}
                        aria-label={`เก็บถาวรกลุ่ม ${group.displayName}`}
                      >
                        <Archive size={15} /> เก็บถาวร
                      </button>
                    </div>
                  </div>

                  {isReorderingThisMembers && (
                    <div style={{ marginBottom: "0.55rem" }}>
                      <V4ReorderBanner
                        title={`จัดลำดับสมาชิก: ${group.displayName}`}
                        onSave={() => {
                          reorderGroupMembers(group.id, memberReorder.draftIds);
                          memberReorder.cancel();
                          setMemberReorderGroupId(null);
                        }}
                        onCancel={() => {
                          memberReorder.cancel();
                          setMemberReorderGroupId(null);
                        }}
                      />
                    </div>
                  )}

                  <div className="v4-option-choice-grid">
                    {orderedMembers.map((choice, mIdx) => {
                      const isMDragging =
                        isReorderingThisMembers &&
                        memberReorder.draggingId === choice.id;
                      const isMDropTarget =
                        isReorderingThisMembers &&
                        memberReorder.overId === choice.id &&
                        memberReorder.draggingId !== choice.id;
                      return (
                        <div
                          key={`${group.id}-${choice.id}`}
                          data-reorder-id={
                            isReorderingThisMembers ? choice.id : undefined
                          }
                          className={`v4-option-choice-card ${
                            isReorderingThisMembers ? "v4-reorder-card" : ""
                          } ${isMDragging ? "dragging" : ""} ${
                            isMDropTarget ? "drop-target" : ""
                          }`}
                        >
                          {isReorderingThisMembers && (
                            <V4ReorderCardControls
                              index={mIdx}
                              total={orderedMembers.length}
                              label={choice.name}
                              axis="horizontal"
                              onMovePrev={() => memberReorder.moveBy(mIdx, -1)}
                              onMoveNext={() => memberReorder.moveBy(mIdx, 1)}
                              dragHandleProps={memberReorder.handleProps(
                                choice.id,
                                choice.name,
                              )}
                            />
                          )}
                          <div className="v4-option-choice-head">
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "0.35rem",
                                flexWrap: "wrap",
                                minWidth: 0,
                              }}
                            >
                              <strong style={{ fontSize: "0.93rem" }}>
                                {choice.name}
                              </strong>
                              {choice.classification === "premium" && (
                                <span className="v4-badge v4-badge-amber">
                                  พรีเมียม
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              className="v4-btn v4-btn-secondary v4-btn-compact"
                              disabled={
                                groupReorder.active || isReorderingThisMembers
                              }
                              aria-label={`นำ ${choice.name} ออกจาก ${group.displayName}`}
                              onClick={() =>
                                unlinkChoiceFromGroup(group.id, choice.id)
                              }
                            >
                              <Unlink size={14} /> นำออก
                            </button>
                          </div>
                          <div className="v4-readonly-prices">
                            {SURCHARGE_CHANNELS.map((c) => {
                              const fee = getChoiceSurcharge(choice, c.key);
                              return (
                                <span
                                  key={c.key}
                                  className="v4-readonly-price-chip"
                                >
                                  {c.label} +฿{fee}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {orderedMembers.length === 0 && (
                      <p style={{ color: "#68627a", fontSize: "0.88rem" }}>
                        ยังไม่มีสมาชิกในกลุ่มนี้ กด &quot;เลือกสมาชิกในกลุ่ม&quot; เพื่อดึงตัวเลือกจากคลังได้ทันที
                      </p>
                    )}
                  </div>
                </section>
              );
            })}

            {archivedGroups.length > 0 && (
              <section className="v4-card v4-option-group-card">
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
          </section>
        </div>
      )}

      {/* TAB 4: โปรโมชั่น */}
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
              <div
                className="v4-pos-search"
                style={{ flex: "1 1 200px", maxWidth: 260 }}
              >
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

          <section className="v4-card">
            <h2 style={{ fontSize: "1.02rem", marginBottom: "0.65rem" }}>
              โปรโมชั่นตัวเลือก / ท็อปปิ้งจากคลัง ({activeLibrary.length})
            </h2>
            <div className="v4-avail-grid">
              {activeLibrary.map((choice) => {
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
                      <div className="v4-membership-tags" style={{ marginTop: 2 }}>
                        <span className={`v4-badge ${badgeClass}`}>
                          {badgeLabel}
                        </span>
                        {renderMembershipTags(choice.id)}
                      </div>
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
          onDiscontinue={
            editingProduct !== "new"
              ? () => toggleProductActive(editingProduct.id, false, "menu")
              : undefined
          }
          onRestore={
            editingProduct !== "new"
              ? () => toggleProductActive(editingProduct.id, true, "menu")
              : undefined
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

      {editingLibraryChoice && (
        <V4OptionChoiceModal
          choice={
            editingLibraryChoice === "new" ? null : editingLibraryChoice
          }
          nextOrder={choiceLibrary.length}
          onClose={() => setEditingLibraryChoice(null)}
          onSave={(choice) => {
            if (editingLibraryChoice === "new") createLibraryChoice(choice);
            else updateLibraryChoice(choice);
          }}
        />
      )}

      {memberPickerGroup && (
        <V4GroupMemberPickerModal
          group={memberPickerGroup}
          choiceLibrary={choiceLibrary}
          initialMemberIds={
            optionGroupConfigs.find((g) => g.id === memberPickerGroup.id)
              ?.memberChoiceIds ?? []
          }
          membershipLookup={membershipLookup}
          onClose={() => setMemberPickerGroup(null)}
          onSave={(ids) => setGroupMembers(memberPickerGroup.id, ids)}
        />
      )}

      {showStorePromo && (
        <V4StorePromotionModal
          promotions={promotions}
          products={products}
          onClose={() => setShowStorePromo(false)}
          onSave={updatePromotions}
          onJumpToOptions={() => switchTab("promotions")}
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
