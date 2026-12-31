import {
  AlertTriangle,
  ArrowUpDown,
  Copy,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingBasket,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import CartItemOptions from "../components/CartItemOptions";
import { ReorderBanner, ReorderCardControls } from "../components/PosReorderKit";
import ProductImage from "../components/ProductImage";
import ProductModal from "../components/ProductModal";
import { catalogueAdminErrorMessage } from "../catalogueAdmin";
import { toppings } from "../data";
import {
  cataloguePricingUnavailableError,
  channelLabels,
  getChannelGroup,
  getProductPrice,
  money,
  normalizePaymentMethod,
  orderChannels,
  orderSurchargeChannel,
  orderTotals,
  packagingSurchargePerUnit,
  paymentMethodsForChannel,
  priceCartItem,
  productSupportsSeparatedPackaging,
  repriceCartItems,
  separatedPackagingAvailabilityId,
  validatePaymentMethod,
} from "../lib";
import { useCart, useData } from "../store";
import type { CartItem, OrderChannel, PaymentMethod, Product } from "../types";
import {
  formatPromotionBadge,
  resolveProductPromotion,
} from "../utils/discountPricing";
import {
  applyProductOrder,
  getProductCategoryName,
  loadAutoResetChannel,
  loadManagedCategories,
  loadProductCategoryOverrides,
  loadProductOrder,
  POS_PREFS_CHANGED_EVENT,
  saveAutoResetChannel,
  saveProductOrder,
  swapSubsetOrder,
} from "../utils/posPreferences";
import { showStaffToast } from "../utils/staffToastBus";
import { useReorderDraft } from "../utils/useReorderDraft";

const CHANNEL_COLORS: Record<
  OrderChannel,
  { bg: string; accent: string; headerBg: string; headerFg: string }
> = {
  หน้าร้าน: {
    bg: "#ebe6f6",
    accent: "#57468f",
    headerBg: "#57468f",
    headerFg: "#ffffff",
  },
  Openchat: {
    bg: "#e2f1fa",
    accent: "#226085",
    headerBg: "#226085",
    headerFg: "#ffffff",
  },
  Lineman: {
    bg: "#e0f3e6",
    accent: "#1a6e39",
    headerBg: "#1a6e39",
    headerFg: "#ffffff",
  },
  Grab: {
    bg: "#e0f5ec",
    accent: "#156e4d",
    headerBg: "#156e4d",
    headerFg: "#ffffff",
  },
};

export default function OrderPage() {
  const navigate = useNavigate();
  const {
    products,
    optionGroups,
    promotions,
    packagingPricing,
    catalogueError,
    toppingAvailability,
    submitOrder,
    replaceOrder,
  } = useData();
  const {
    items,
    add,
    update,
    remove,
    duplicate,
    clear,
    cancelEdit,
    channel,
    changeChannel,
    editingOrder,
    revalidate,
  } = useCart();

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const [productOrderIds, setProductOrderIds] = useState<string[]>(() =>
    loadProductOrder(),
  );
  const [managedCategories, setManagedCategories] = useState(() =>
    loadManagedCategories(),
  );
  const [categoryOverrides, setCategoryOverrides] = useState(() =>
    loadProductCategoryOverrides(),
  );
  const [autoResetChannel, setAutoResetChannel] = useState<boolean>(() =>
    loadAutoResetChannel(),
  );
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState(
    editingOrder?.customerName === "ลูกค้าทั่วไป"
      ? ""
      : (editingOrder?.customerName ?? ""),
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    editingOrder?.paymentMethod ?? "สด",
  );
  const [billDiscountOpen, setBillDiscountOpen] = useState<boolean>(
    Boolean(editingOrder && editingOrder.discount > 0),
  );
  const [discount, setDiscount] = useState<number>(editingOrder?.discount ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitLockRef = useRef(false);

  const reorder = useReorderDraft();
  const activeChannel: OrderChannel = channel ?? "หน้าร้าน";
  const isPlatform = getChannelGroup(activeChannel) === "platform";

  const latestCartEnvRef = useRef({
    activeChannel,
    products,
    toppingAvailability,
    optionGroups,
    promotions,
    packagingPricing,
    editingOrder,
  });
  useEffect(() => {
    latestCartEnvRef.current = {
      activeChannel,
      products,
      toppingAvailability,
      optionGroups,
      promotions,
      packagingPricing,
      editingOrder,
    };
  }, [
    activeChannel,
    products,
    toppingAvailability,
    optionGroups,
    promotions,
    packagingPricing,
    editingOrder,
  ]);

  // Ensure Split-Pane POS always lands on an active channel without a blocker screen.
  useEffect(() => {
    if (!channel) {
      changeChannel(
        "หน้าร้าน",
        products,
        toppingAvailability,
        optionGroups,
        promotions,
        packagingPricing,
      );
    }
  }, [
    channel,
    changeChannel,
    products,
    toppingAvailability,
    optionGroups,
    promotions,
    packagingPricing,
  ]);

  useEffect(() => {
    if (editingOrder) {
      setCustomerName(
        editingOrder.customerName === "ลูกค้าทั่วไป"
          ? ""
          : editingOrder.customerName,
      );
      setPaymentMethod(editingOrder.paymentMethod);
      setDiscount(editingOrder.discount ?? 0);
      setBillDiscountOpen((editingOrder.discount ?? 0) > 0);
    }
  }, [editingOrder]);

  useEffect(() => {
    if (!channel) return;
    setPaymentMethod((current) => normalizePaymentMethod(channel, current));
    if (getChannelGroup(channel) === "platform") {
      setDiscount(0);
    }
    revalidate(
      products,
      toppingAvailability,
      optionGroups,
      promotions,
      packagingPricing,
    );
  }, [
    channel,
    products,
    optionGroups,
    promotions,
    packagingPricing,
    toppingAvailability,
    revalidate,
  ]);

  // Sync preferences when changed in Settings or Catalogue
  useEffect(() => {
    const onPrefs = () => {
      setAutoResetChannel(loadAutoResetChannel());
      setManagedCategories(loadManagedCategories());
      setCategoryOverrides(loadProductCategoryOverrides());
      setProductOrderIds(loadProductOrder());
    };
    window.addEventListener(POS_PREFS_CHANGED_EVENT, onPrefs);
    return () => window.removeEventListener(POS_PREFS_CHANGED_EVENT, onPrefs);
  }, []);

  const activeProducts = useMemo(
    () =>
      applyProductOrder(
        products.filter((product) => product.disabledSource !== "menu"),
        productOrderIds,
      ),
    [products, productOrderIds],
  );

  const filteredProducts = useMemo(() => {
    const needle = searchQuery.trim().toLocaleLowerCase("th");
    return activeProducts.filter((product) => {
      if (
        selectedCategory !== "all" &&
        getProductCategoryName(product, categoryOverrides, managedCategories) !==
          selectedCategory
      ) {
        return false;
      }
      if (!needle) return true;
      return (
        product.name.toLocaleLowerCase("th").includes(needle) ||
        product.description.some((line) =>
          line.toLocaleLowerCase("th").includes(needle),
        )
      );
    });
  }, [activeProducts, searchQuery, selectedCategory, categoryOverrides, managedCategories]);

  const displayedProducts = useMemo(() => {
    if (!reorder.active) return filteredProducts;
    const byId = new Map(filteredProducts.map((p) => [p.id, p]));
    return reorder.draftIds
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [reorder.active, reorder.draftIds, filteredProducts]);

  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [items],
  );
  const effectiveDiscount = isPlatform
    ? 0
    : Math.max(0, Math.min(discount || 0, subtotal));
  useEffect(() => {
    if (discount > subtotal) {
      setDiscount(subtotal);
    }
  }, [discount, subtotal]);
  const totals = useMemo(
    () => orderTotals(items, effectiveDiscount),
    [items, effectiveDiscount],
  );
  const cupCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const promoSavings = items.reduce(
    (sum, item) => sum + (item.discountAmount ?? 0) * item.quantity,
    0,
  );
  const hasZeroPricePlatformItem =
    isPlatform &&
    items.some((item) => {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod) return false;
      return (
        resolveProductPromotion(prod, activeChannel, promotions)
          .originalPrice === 0
      );
    });
  const invalidItems = items.filter((item) => item.validationError);
  const cTheme = CHANNEL_COLORS[activeChannel];

  const handleToggleAutoReset = () => {
    const next = !autoResetChannel;
    setAutoResetChannel(next);
    saveAutoResetChannel(next);
  };

  const handleSelectChannel = (next: OrderChannel) => {
    if (next === activeChannel) return;
    changeChannel(
      next,
      products,
      toppingAvailability,
      optionGroups,
      promotions,
      packagingPricing,
    );
    setPaymentMethod((current) => normalizePaymentMethod(next, current));
    if (getChannelGroup(next) === "platform") {
      setDiscount(0);
    }
    if (items.length > 0) {
      showStaffToast({
        message: `เปลี่ยนช่องทางเป็น ${channelLabels[next]} และคำนวณราคาใหม่แล้ว`,
        durationMs: 3000,
      });
    }
  };

  const handleProductClick = (product: Product) => {
    if (reorder.active || !product.active) return;
    const promoCheck = resolveProductPromotion(
      product,
      activeChannel,
      promotions,
    );
    if (isPlatform && promoCheck.originalPrice === 0) return;
    const hasOptions =
      product.optionMode !== "none" ||
      Boolean(product.optionGroupAssignments?.length);
    if (!hasOptions) {
      const quickItem = priceCartItem(
        {
          id: crypto.randomUUID(),
          productId: product.id,
          productName: product.name,
          basePrice: getProductPrice(product, activeChannel),
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 1,
          unitPrice: getProductPrice(product, activeChannel),
          toppingPackaging: "included",
        },
        product,
        activeChannel,
        toppings,
        toppingAvailability,
        optionGroups,
        orderSurchargeChannel(editingOrder, activeChannel),
        promotions,
        undefined,
        packagingPricing,
      );
      add(quickItem);
      showStaffToast({
        message: `เพิ่ม ${product.name} ลงตะกร้าแล้ว`,
        durationMs: 2200,
      });
      return;
    }
    setSelectedProduct(product);
  };

  const handleTogglePackaging = (item: CartItem) => {
    const product = products.find((p) => p.id === item.productId);
    if (!product) return;
    const nextPkg =
      item.toppingPackaging === "separated" ? "included" : "separated";
    if (
      nextPkg === "separated" &&
      (!productSupportsSeparatedPackaging(product) ||
        toppingAvailability[separatedPackagingAvailabilityId] === false)
    ) {
      return;
    }
    const repriced = priceCartItem(
      { ...item, toppingPackaging: nextPkg },
      product,
      activeChannel,
      toppings,
      toppingAvailability,
      optionGroups,
      orderSurchargeChannel(editingOrder, activeChannel),
      promotions,
      undefined,
      packagingPricing,
    );
    update(item.id, {
      ...repriced,
      validationError: repriced.validationError,
    });
  };

  const handleStartReorder = () => {
    setSearchQuery("");
    const visibleIds = activeProducts
      .filter(
        (p) =>
          selectedCategory === "all" ||
          getProductCategoryName(p, categoryOverrides, managedCategories) ===
            selectedCategory,
      )
      .map((p) => p.id);
    reorder.start(visibleIds);
  };

  const handleSaveReorder = () => {
    const prevOrder = [...productOrderIds];
    const allIds = activeProducts.map((p) => p.id);
    const visibleIds = activeProducts
      .filter(
        (p) =>
          selectedCategory === "all" ||
          getProductCategoryName(p, categoryOverrides, managedCategories) ===
            selectedCategory,
      )
      .map((p) => p.id);
    const nextActiveIds =
      selectedCategory === "all"
        ? reorder.draftIds
        : swapSubsetOrder(allIds, visibleIds, reorder.draftIds);
    const activeSet = new Set(nextActiveIds);
    const hiddenIds = products
      .filter((p) => !activeSet.has(p.id))
      .map((p) => p.id);
    const finalIds = [...nextActiveIds, ...hiddenIds];
    setProductOrderIds(finalIds);
    saveProductOrder(finalIds);
    reorder.cancel();
    showStaffToast({
      message: "บันทึกลำดับการ์ดเมนูแล้ว",
      onUndo: () => {
        setProductOrderIds(prevOrder);
        saveProductOrder(prevOrder);
      },
    });
  };

  const handleCancelEditingOrder = () => {
    const targetStatus = editingOrder?.status ?? "pending";
    cancelEdit();
    setCustomerName("");
    setDiscount(0);
    setBillDiscountOpen(false);
    setError("");
    navigate(targetStatus === "pending" ? "/queue" : "/history");
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!items.length || submitLockRef.current || busy) return;
    if (invalidItems.length > 0) {
      setError("มีรายการในตะกร้าที่ต้องแก้ไขก่อนส่งออเดอร์");
      return;
    }
    if (hasZeroPricePlatformItem) {
      setError(`มีรายการราคา 0฿ บน ${channelLabels[activeChannel]} กรุณาลบหรือเปลี่ยนช่องทาง`);
      return;
    }
    const paymentError = validatePaymentMethod(activeChannel, paymentMethod);
    if (paymentError) {
      setError(paymentError);
      return;
    }
    submitLockRef.current = true;
    setBusy(true);
    setError("");
    try {
      const draft = {
        customerName,
        channel: activeChannel,
        paymentMethod,
        items,
        discount: effectiveDiscount,
      };
      if (editingOrder) {
        const editedQueue = editingOrder.queueNumber;
        const editedStatus = editingOrder.status;
        await replaceOrder(editingOrder.id, draft, editingOrder);
        clear();
        setCustomerName("");
        setDiscount(0);
        setBillDiscountOpen(false);
        changeChannel(
          "หน้าร้าน",
          products,
          toppingAvailability,
          optionGroups,
          promotions,
          packagingPricing,
        );
        showStaffToast({
          message: `บันทึกการแก้ไข ${editedQueue} แล้ว`,
          durationMs: 4000,
        });
        navigate(editedStatus === "pending" ? "/queue" : "/history");
      } else {
        const previousChannel = activeChannel;
        const order = await submitOrder(draft);
        clear();
        setCustomerName("");
        setDiscount(0);
        setBillDiscountOpen(false);
        setMobileCartOpen(false);
        const nextChannel = autoResetChannel ? "หน้าร้าน" : previousChannel;
        changeChannel(
          nextChannel,
          products,
          toppingAvailability,
          optionGroups,
          promotions,
          packagingPricing,
        );
        setPaymentMethod(normalizePaymentMethod(nextChannel, "สด"));
        showStaffToast({
          message: `สร้างคิว ${order.queueNumber} เรียบร้อย (${money(order.total)})`,
          durationMs: 4500,
        });
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "บันทึกออเดอร์ไม่สำเร็จ",
      );
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="page v4-pos-page">
      {editingOrder && (
        <div className="v4-editing-banner" role="status">
          <div>
            <strong>กำลังแก้ไขออเดอร์ {editingOrder.queueNumber}</strong>
            <small>
              เลขออเดอร์ {editingOrder.id} · แก้ไขรายการแล้วกด &quot;บันทึกการแก้ไข&quot;
            </small>
          </div>
          <button
            type="button"
            className="v4-btn v4-btn-secondary"
            disabled={busy}
            onClick={handleCancelEditingOrder}
          >
            <X size={16} /> ยกเลิกการแก้ไข
          </button>
        </div>
      )}

      {catalogueError && (
        <p className="validation" role="alert">
          {catalogueAdminErrorMessage(
            catalogueError,
            cataloguePricingUnavailableError,
          )}
        </p>
      )}

      <div className="v4-pos-layout">
        {/* Left: Channel switcher + Filters + Menu Grid */}
        <section className="v4-pos-menu-pane" aria-label="เมนูสินค้า">
          <div className="v4-channel-bar" role="group" aria-label="เลือกช่องทางการขาย">
            {orderChannels.map((value) => {
              const isActive = value === activeChannel;
              const palette = CHANNEL_COLORS[value];
              return (
                <button
                  key={value}
                  type="button"
                  className={`v4-channel-pill ${isActive ? "is-active" : ""}`}
                  style={
                    isActive
                      ? {
                          background: palette.headerBg,
                          color: palette.headerFg,
                          borderColor: palette.headerBg,
                        }
                      : undefined
                  }
                  aria-pressed={isActive}
                  disabled={busy}
                  onClick={() => handleSelectChannel(value)}
                >
                  {channelLabels[value]}
                </button>
              );
            })}
          </div>

          <div className="v4-pos-toolbar">
            <div
              className="v4-category-pills"
              role="group"
              aria-label="หมวดหมู่เมนู"
            >
              <button
                type="button"
                className={`v4-cat-pill ${selectedCategory === "all" ? "is-active" : ""}`}
                aria-pressed={selectedCategory === "all"}
                disabled={reorder.active}
                onClick={() => setSelectedCategory("all")}
              >
                ทั้งหมด
              </button>
              {managedCategories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={`v4-cat-pill ${selectedCategory === category.name ? "is-active" : ""}`}
                  aria-pressed={selectedCategory === category.name}
                  disabled={reorder.active}
                  onClick={() => setSelectedCategory(category.name)}
                >
                  {category.name}
                </button>
              ))}
            </div>

            <div className="v4-pos-search-row">
              <label className="v4-search-box">
                <Search size={18} aria-hidden="true" />
                <input
                  type="text"
                  aria-label="ค้นหาเมนู"
                  placeholder="ค้นหาเมนู..."
                  value={searchQuery}
                  disabled={reorder.active}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </label>
              {!reorder.active && (
                <button
                  type="button"
                  className="v4-btn v4-btn-secondary v4-reorder-trigger"
                  onClick={handleStartReorder}
                >
                  <ArrowUpDown size={16} /> จัดลำดับ
                </button>
              )}
            </div>
          </div>

          {reorder.active && (
            <ReorderBanner
              label={
                selectedCategory === "all"
                  ? "เมนู POS ทั้งหมด"
                  : `หมวด ${selectedCategory}`
              }
              onSave={handleSaveReorder}
              onCancel={reorder.cancel}
            />
          )}

          {displayedProducts.length === 0 ? (
            <div className="empty v4-pos-empty">
              <h2>ไม่พบเมนูที่เปิดขาย</h2>
              <p>ลองเปลี่ยนหมวดหมู่หรือคำค้นหา</p>
            </div>
          ) : (
            <div
              className={`v4-menu-grid ${reorder.active ? "is-reordering" : ""}`}
            >
              {displayedProducts.map((product, index) => {
                const promo = resolveProductPromotion(
                  product,
                  activeChannel,
                  promotions,
                );
                const badge = formatPromotionBadge(promo.appliedPromotion);
                const hasOptions =
                  product.optionMode !== "none" ||
                  Boolean(product.optionGroupAssignments?.length);
                const channelMissingPrice =
                  isPlatform && promo.originalPrice === 0;
                const sepFeePreview = packagingSurchargePerUnit(
                  activeChannel,
                  "separated",
                  packagingPricing,
                );
                const hintText =
                  product.optionMode === "toppings"
                    ? `D.I.Y. รวม ${product.includedToppings} ท็อปปิ้ง`
                    : product.optionMode === "granola"
                      ? "เลือกรสกราโนล่า 1 รส"
                      : hasOptions
                        ? "มีตัวเลือกเพิ่มเติม"
                        : productSupportsSeparatedPackaging(product)
                          ? `แยกท็อปปิ้งได้ ${sepFeePreview > 0 ? `+${money(sepFeePreview)}` : "ฟรี"}`
                          : "พร้อมเสิร์ฟ";
                const isDragging = reorder.draggingId === product.id;
                const isOver =
                  reorder.overId === product.id &&
                  reorder.draggingId !== product.id;

                return (
                  <div
                    key={product.id}
                    data-reorder-id={reorder.active ? product.id : undefined}
                    className={`v4-menu-card-wrap ${reorder.active ? "is-reordering" : ""} ${isDragging ? "is-dragging" : ""} ${isOver ? "is-over" : ""}`}
                  >
                    {reorder.active && (
                      <ReorderCardControls
                        index={index}
                        total={displayedProducts.length}
                        label={product.name}
                        axis="horizontal"
                        handleProps={reorder.handleProps(
                          product.id,
                          product.name,
                        )}
                        onMovePrev={() => reorder.moveBy(index, -1)}
                        onMoveNext={() => reorder.moveBy(index, 1)}
                      />
                    )}
                    <button
                      type="button"
                      className={`v4-menu-card ${!product.active || channelMissingPrice ? "is-sold-out" : ""}`}
                      disabled={
                        reorder.active || !product.active || channelMissingPrice
                      }
                      onClick={() => handleProductClick(product)}
                    >
                      <div className="v4-menu-thumb">
                        <ProductImage
                          product={product}
                          emojiClassName="product-emoji"
                        />
                        {product.active && !channelMissingPrice && badge && (
                          <span className="promo-badge v4-menu-promo-badge">
                            {badge}
                          </span>
                        )}
                        {!product.active && (
                          <div className="v4-menu-card-soldout">หมด</div>
                        )}
                        {product.active && channelMissingPrice && (
                          <div className="v4-menu-card-soldout">
                            ไม่ขายบน {channelLabels[activeChannel]}
                          </div>
                        )}
                      </div>
                      <div className="v4-menu-card-body">
                        <h3>{product.name}</h3>
                        <p className="v4-menu-desc">{hintText}</p>
                        <div className="v4-menu-card-foot">
                          <div className="v4-menu-price">
                            {promo.discountAmount > 0 ? (
                              <>
                                <s className="price-original">
                                  {money(promo.originalPrice)}
                                </s>
                                <strong className="price-discounted">
                                  {money(promo.finalPrice)}
                                </strong>
                              </>
                            ) : (
                              <strong>
                                {money(getProductPrice(product, activeChannel))}
                              </strong>
                            )}
                          </div>
                          <span
                            className={`v4-add-chip ${hasOptions ? "is-opt" : "is-quick"}`}
                            aria-hidden="true"
                          >
                            {hasOptions ? (
                              <SlidersHorizontal size={17} />
                            ) : (
                              <Plus size={18} />
                            )}
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Channel-color guarded Cart Panel (Slide-up drawer on mobile) */}
        <aside
          className={`v4-pos-cart-pane ${mobileCartOpen ? "is-mobile-open" : ""}`}
          aria-label="ตะกร้าออเดอร์"
        >
          <div
            className="v4-cart-header"
            style={{
              background: cTheme.headerBg,
              color: cTheme.headerFg,
            }}
          >
            <div className="v4-cart-header-main">
              <div className="v4-cart-header-title">
                <ShoppingBasket size={20} aria-hidden="true" />
                <strong>{channelLabels[activeChannel]}</strong>
                <span className="v4-cart-count-pill">{cupCount} ถ้วย</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                <label className="v4-autoreset-toggle">
                  <input
                    type="checkbox"
                    checked={autoResetChannel}
                    onChange={handleToggleAutoReset}
                  />
                  <span>รีเซ็ตหน้าร้านหลังสั่ง</span>
                </label>
                <button
                  type="button"
                  className="v4-btn v4-btn-ghost v4-btn-icon v4-mobile-cart-close"
                  aria-label="ปิดตะกร้า"
                  onClick={() => setMobileCartOpen(false)}
                >
                  <X size={20} />
                </button>
              </div>
            </div>
          </div>

          <form className="v4-cart-form" onSubmit={handleSubmit}>
            <div className="v4-cart-items-scroll">
              {items.length === 0 ? (
                <div className="v4-cart-empty">
                  <ShoppingBasket size={32} aria-hidden="true" />
                  <p>ยังไม่มีรายการในตะกร้า</p>
                  <small>แตะเมนูด้านซ้ายเพื่อเพิ่มออเดอร์</small>
                </div>
              ) : (
                items.map((item) => {
                  const product = products.find((p) => p.id === item.productId);
                  const isSep = item.toppingPackaging === "separated";
                  const canSep =
                    product &&
                    productSupportsSeparatedPackaging(product) &&
                    toppingAvailability[separatedPackagingAvailabilityId] !==
                      false;
                  const sepFee = packagingSurchargePerUnit(
                    activeChannel,
                    "separated",
                    packagingPricing,
                  );

                  return (
                    <article
                      key={item.id}
                      className={`v4-cart-item ${item.validationError ? "is-invalid" : ""}`}
                    >
                      <div className="v4-cart-item-top">
                        <div className="v4-cart-item-title">
                          <strong>{item.productName}</strong>
                          <CartItemOptions options={item.selectedOptions ?? []} />
                        </div>
                        <strong className="v4-cart-item-line-total">
                          {money(item.lineTotal ?? item.unitPrice * item.quantity)}
                        </strong>
                      </div>

                      {(item.discountAmount ?? 0) > 0 && (
                        <small className="promo-saving-text">
                          ปกติ {money(item.originalUnitPrice ?? item.unitPrice)} · ลดโปร -
                          {money(item.discountAmount ?? 0)}/ชิ้น
                        </small>
                      )}

                      {item.validationError && (
                        <p className="item-error v4-cart-error">
                          <AlertTriangle size={14} /> {item.validationError}
                        </p>
                      )}

                      <div className="v4-cart-item-controls">
                        <div className="v4-qty-stepper">
                          <button
                            type="button"
                            aria-label={`ลดจำนวน ${item.productName}`}
                            disabled={busy}
                            onClick={() =>
                              item.quantity <= 1
                                ? remove(item.id)
                                : update(item.id, { quantity: item.quantity - 1 })
                            }
                          >
                            <Minus size={15} />
                          </button>
                          <b>{item.quantity}</b>
                          <button
                            type="button"
                            aria-label={`เพิ่มจำนวน ${item.productName}`}
                            disabled={busy}
                            onClick={() =>
                              update(item.id, { quantity: item.quantity + 1 })
                            }
                          >
                            <Plus size={15} />
                          </button>
                        </div>

                        <button
                          type="button"
                          className={`v4-pkg-toggle ${isSep ? "is-sep" : "is-inc"}`}
                          disabled={busy || (!isSep && !canSep)}
                          title={
                            !isSep && !canSep
                              ? "สินค้านี้ไม่รองรับหรือแยกท็อปปิ้งหมด"
                              : "แตะเพื่อสลับรูปแบบท็อปปิ้ง"
                          }
                          onClick={() => handleTogglePackaging(item)}
                        >
                          {isSep
                            ? `📦 แยกท็อปปิ้ง${sepFee > 0 ? ` +${money(sepFee)}` : ""}`
                            : "🥣 ราดเลย"}
                        </button>
                      </div>

                      <div className="v4-cart-item-actions">
                        <button
                          type="button"
                          aria-label={`ทำสำเนา ${item.productName}`}
                          title="ทำสำเนาถ้วยนี้"
                          disabled={busy}
                          onClick={() => duplicate(item.id)}
                        >
                          <Copy size={15} /> สำเนา
                        </button>
                        <button
                          type="button"
                          aria-label={`แก้ไข ${item.productName}`}
                          title="แก้ไขรายการ"
                          disabled={busy}
                          onClick={() => setEditingItem(item)}
                        >
                          <Pencil size={15} /> แก้ไข
                        </button>
                        <button
                          type="button"
                          className="is-danger"
                          aria-label={`ลบ ${item.productName}`}
                          title="ลบรายการ"
                          disabled={busy}
                          onClick={() => remove(item.id)}
                        >
                          <Trash2 size={15} /> ลบ
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>

            <div className="v4-cart-checkout">
              <div className="v4-checkout-name-row">
                <label className="v4-field-compact">
                  <span>ชื่อลูกค้า</span>
                  <input
                    type="text"
                    placeholder="ลูกค้าทั่วไป"
                    disabled={busy}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className={`v4-btn v4-inline-discount-btn ${billDiscountOpen || effectiveDiscount > 0 ? "v4-btn-primary" : "v4-btn-secondary"}`}
                  aria-expanded={billDiscountOpen}
                  disabled={busy}
                  onClick={() => setBillDiscountOpen((open) => !open)}
                >
                  {effectiveDiscount > 0
                    ? `ลด ${effectiveDiscount}฿`
                    : "+ ลดบิล"}
                </button>
              </div>

              {billDiscountOpen && (
                <div className="v4-bill-discount-body">
                  {isPlatform ? (
                    <p className="v4-platform-guard">
                      ช่องทางแพลตฟอร์ม ({channelLabels[activeChannel]}) ล็อคส่วนลดท้ายบิลไว้ที่ ฿0
                    </p>
                  ) : (
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max={totals.subtotal}
                      aria-label="ส่วนลดท้ายบิล (บาท)"
                      placeholder="จำนวนเงินลด (บาท)"
                      disabled={busy}
                      value={discount || ""}
                      onChange={(e) => {
                        const next = Math.max(0, Number(e.target.value) || 0);
                        setDiscount(Math.min(next, totals.subtotal));
                      }}
                    />
                  )}
                </div>
              )}

              <div className="v4-field-compact">
                <span>วิธีชำระเงิน</span>
                <div className="v4-pay-pills" role="group" aria-label="วิธีชำระเงิน">
                  {paymentMethodsForChannel(activeChannel).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={`v4-pay-pill ${paymentMethod === value ? "is-active" : ""}`}
                      aria-pressed={paymentMethod === value}
                      aria-label={value}
                      disabled={busy}
                      onClick={() => setPaymentMethod(value)}
                    >
                      {value === "สด"
                        ? "เงินสด"
                        : value === "โอน"
                          ? "โอนเงิน"
                          : value}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod === "สด" && items.length > 0 && (
                <small className="v4-cash-queue-note">
                  คำนวณเงินทอนจะแสดงตอนกด &quot;เสร็จสิ้น&quot; ในหน้าคิวทำออเดอร์
                </small>
              )}

              <div className="v4-cart-totals">
                {promoSavings > 0 && (
                  <div className="v4-promo-saving-row">
                    <span>ส่วนลดโปรโมชั่นรวม</span>
                    <b>-{money(promoSavings)}</b>
                  </div>
                )}
                <div>
                  <span>ยอดสินค้า</span>
                  <b>{money(totals.subtotal)}</b>
                </div>
                {totals.discount > 0 && (
                  <div className="is-discount">
                    <span>ส่วนลดท้ายบิล</span>
                    <b>-{money(totals.discount)}</b>
                  </div>
                )}
                <div className="is-grand">
                  <span>ยอดสุทธิ</span>
                  <strong>{money(totals.total)}</strong>
                </div>
              </div>

              {error && (
                <p className="validation" role="alert">
                  {error}
                </p>
              )}

              <div className="v4-cart-submit-row">
                {items.length > 0 && !editingOrder && (
                  <button
                    type="button"
                    className="v4-btn v4-btn-secondary v4-clear-cart-btn"
                    aria-label="ล้างตะกร้า"
                    title="ล้างตะกร้า"
                    disabled={busy}
                    onClick={() => {
                      const prevItems = [...items];
                      const prevCustomerName = customerName;
                      const prevDiscount = discount;
                      const prevBillDiscountOpen = billDiscountOpen;
                      clear();
                      setCustomerName("");
                      setDiscount(0);
                      setBillDiscountOpen(false);
                      setError("");
                      setMobileCartOpen(false);
                      changeChannel(
                        activeChannel,
                        products,
                        toppingAvailability,
                        optionGroups,
                        promotions,
                        packagingPricing,
                      );
                      showStaffToast({
                        message: "ล้างตะกร้าแล้ว",
                        onUndo: () => {
                          const env = latestCartEnvRef.current;
                          const repriced = repriceCartItems(
                            prevItems,
                            env.products,
                            env.activeChannel,
                            toppings,
                            env.toppingAvailability,
                            env.optionGroups,
                            orderSurchargeChannel(
                              env.editingOrder,
                              env.activeChannel,
                            ),
                            env.promotions,
                            undefined,
                            env.packagingPricing,
                          );
                          repriced.forEach((item) => add(item));
                          setCustomerName(prevCustomerName);
                          if (getChannelGroup(env.activeChannel) === "platform") {
                            setDiscount(0);
                            setBillDiscountOpen(false);
                          } else {
                            const restoredSubtotal = repriced.reduce(
                              (sum, item) => sum + item.unitPrice * item.quantity,
                              0,
                            );
                            const clamped = Math.min(
                              prevDiscount,
                              restoredSubtotal,
                            );
                            setDiscount(clamped);
                            setBillDiscountOpen(prevBillDiscountOpen);
                          }
                        },
                      });
                    }}
                  >
                    <RotateCcw size={16} />
                  </button>
                )}
                <button
                  type="submit"
                  className="v4-btn v4-btn-primary v4-submit-btn"
                  disabled={
                    busy ||
                    items.length === 0 ||
                    invalidItems.length > 0 ||
                    hasZeroPricePlatformItem
                  }
                >
                  {busy
                    ? "กำลังบันทึก…"
                    : hasZeroPricePlatformItem
                      ? `มีรายการราคา 0฿ บน ${channelLabels[activeChannel]}`
                      : editingOrder
                        ? `บันทึกการแก้ไข ${editingOrder.queueNumber}`
                        : `ส่งออเดอร์เข้าคิว · ${money(totals.total)}`}
                </button>
              </div>
            </div>
          </form>
        </aside>
      </div>

      {/* Mobile Sticky Cart Trigger */}
      {cupCount > 0 && (
        <button
          type="button"
          className="v4-mobile-cart-bar"
          onClick={() => setMobileCartOpen(true)}
        >
          <span>
            {channelLabels[activeChannel]} · {cupCount} ถ้วย
          </span>
          <strong>{money(totals.total)} · ดูตะกร้า</strong>
        </button>
      )}

      {mobileCartOpen && (
        <div
          className="v4-backdrop v4-cart-backdrop"
          onClick={() => setMobileCartOpen(false)}
          aria-hidden="true"
        />
      )}

      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          optionGroups={optionGroups}
          promotions={promotions}
          packagingPricing={packagingPricing}
          channel={activeChannel}
          surchargeChannel={orderSurchargeChannel(editingOrder, activeChannel)}
          availability={toppingAvailability}
          onClose={() => setSelectedProduct(null)}
          onSave={(item) => {
            add(item);
            setSelectedProduct(null);
          }}
        />
      )}

      {editingItem &&
        (() => {
          const product = products.find(
            (entry) => entry.id === editingItem.productId,
          );
          return product ? (
            <ProductModal
              product={product}
              optionGroups={optionGroups}
              promotions={promotions}
              packagingPricing={packagingPricing}
              channel={activeChannel}
              surchargeChannel={orderSurchargeChannel(
                editingOrder,
                activeChannel,
              )}
              availability={toppingAvailability}
              initial={editingItem}
              onClose={() => setEditingItem(null)}
              onSave={(item) => {
                const repriced = priceCartItem(
                  item,
                  product,
                  activeChannel,
                  toppings,
                  toppingAvailability,
                  optionGroups,
                  orderSurchargeChannel(editingOrder, activeChannel),
                  promotions,
                  undefined,
                  packagingPricing,
                );
                update(item.id, {
                  ...repriced,
                  validationError: repriced.validationError,
                });
                setEditingItem(null);
              }}
            />
          ) : null;
        })()}
    </div>
  );
}
