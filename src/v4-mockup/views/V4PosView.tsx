import {
  ArrowUpDown,
  Copy,
  Edit3,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  money,
  orderChannels,
  orderTotals,
  packagingSurchargePerUnit,
  paymentMethodsForChannel,
} from "../../lib";
import type { CartItem, OrderChannel, Product, PromotionsSettings } from "../../types";
import { resolveProductPromotion } from "../../utils/discountPricing";
import { V4_CHANNEL_META, useV4Mockup } from "../mockContext";
import { resolveV4ProductOptionGroups } from "../v4OptionHelpers";
import V4OptionModal from "./V4OptionModal";
import { useV4ReorderDraft } from "../useV4ReorderDraft";
import { V4ReorderBanner, V4ReorderCardControls } from "./V4ReorderKit";
import V4Thumb from "./V4Thumb";

function cartItemIsZeroPlatform(
  products: Product[],
  productId: string,
  channel: OrderChannel,
  promotions: PromotionsSettings,
): boolean {
  if (channel !== "Lineman" && channel !== "Grab") return false;
  const prod = products.find((p) => p.id === productId);
  if (!prod) return false;
  return resolveProductPromotion(prod, channel, promotions).originalPrice === 0;
}

export default function V4PosView() {
  const {
    products,
    categories,
    productCategoryMap,
    optionGroups,
    toppings,
    toppingAvailability,
    promotions,
    packagingPricing,
    productImages,
    channel,
    setChannel,
    autoResetChannel,
    setAutoResetChannel,
    cart,
    customerName,
    setCustomerName,
    paymentMethod,
    setPaymentMethod,
    manualDiscount,
    setManualDiscount,
    addToCart,
    updateCartItem,
    duplicateCartItem,
    toggleCartItemPackaging,
    setCartItemQty,
    removeCartItem,
    clearCart,
    submitPosOrder,
    editingOrderId,
    editingOrderQueueNumber,
    cancelEditingOrder,
    reorderProducts,
    showNotice,
  } = useV4Mockup();

  const [categoryId, setCategoryId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [showDiscountInput, setShowDiscountInput] = useState(false);
  const reorder = useV4ReorderDraft();

  const meta = V4_CHANNEL_META[channel];
  const allowedPayments = paymentMethodsForChannel(channel);
  const totals = orderTotals(cart, manualDiscount);
  const totalCups = cart.reduce((sum, i) => sum + i.quantity, 0);
  const promoSavings = cart.reduce(
    (sum, i) => sum + (i.discountAmount ?? 0) * i.quantity,
    0,
  );

  const visibleProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (p.disabledSource === "menu") return false;
      if (categoryId !== "all" && productCategoryMap[p.id] !== categoryId)
        return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [categoryId, productCategoryMap, products, query]);

  const orderedVisibleProducts = useMemo(() => {
    if (!reorder.active) return visibleProducts;
    const byId = new Map(visibleProducts.map((p) => [p.id, p]));
    return reorder.draftIds
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [reorder.active, reorder.draftIds, visibleProducts]);

  const handleStartReorder = () => {
    if (query.trim()) {
      setQuery("");
      showNotice("ล้างคำค้นหาชั่วคราวก่อนจัดลำดับเมนู");
    }
    const baseIds = products
      .filter((p) => {
        if (p.disabledSource === "menu") return false;
        if (categoryId !== "all" && productCategoryMap[p.id] !== categoryId)
          return false;
        return true;
      })
      .map((p) => p.id);
    reorder.start(baseIds);
  };

  const handleSaveReorder = () => {
    reorderProducts(reorder.draftIds);
    reorder.cancel();
  };

  const handleProductTap = (product: Product) => {
    if (reorder.active || !product.active) return;
    const effectiveGroups = resolveV4ProductOptionGroups(product, optionGroups);
    // 1-Tap Quick Add only when NO active option group is bound
    if (effectiveGroups.length === 0) {
      const promo = resolveProductPromotion(product, channel, promotions);
      if (
        promo.originalPrice === 0 &&
        (channel === "Lineman" || channel === "Grab")
      ) {
        return;
      }
      addToCart({
        id: `cup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: product.id,
        productName: product.name,
        basePrice: promo.finalPrice,
        selectedOptions: [],
        selectedOptionIds: [],
        quantity: 1,
        unitPrice: promo.finalPrice,
        selectedChannel: channel,
        toppingPackaging: "included",
        toppingPackagingLabel: "ใส่ท็อปปิ้งเลย",
        packagingSurchargePerUnit: 0,
        packagingSurchargeTotal: 0,
        lineTotal: promo.finalPrice,
      });
      return;
    }
    setEditingItem(null);
    setEditingProduct(product);
  };

  const handleEditCartItem = (item: CartItem) => {
    const product = products.find((p) => p.id === item.productId);
    if (!product) return;
    setEditingItem(item);
    setEditingProduct(product);
  };

  const hasZeroPricePlatformItem = cart.some((item) =>
    cartItemIsZeroPlatform(products, item.productId, channel, promotions),
  );

  const handleSubmit = () => {
    if (hasZeroPricePlatformItem) return;
    const created = submitPosOrder();
    if (created) {
      setShowDiscountInput(false);
      setMobileCartOpen(false);
    }
  };

  const sepFeePreview = packagingSurchargePerUnit(
    channel,
    "separated",
    packagingPricing,
  );

  return (
    <div className="v4-pos-layout">
      {/* Left: Clean Channel Switcher + Dynamic Categories + Menu Grid */}
      <div className="v4-pos-left">
        <div className="v4-pos-toolbar">
          <div
            className="v4-channel-row"
            role="tablist"
            aria-label="ช่องทางการขาย"
          >
            {orderChannels.map((ch) => {
              const cMeta = V4_CHANNEL_META[ch];
              const active = ch === channel;
              return (
                <button
                  key={ch}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`v4-channel-btn ${active ? "active" : ""}`}
                  style={
                    active
                      ? {
                          background: cMeta.bg,
                          borderColor: cMeta.border,
                          color: cMeta.color,
                        }
                      : undefined
                  }
                  onClick={() => setChannel(ch)}
                >
                  <span>{cMeta.label}</span>
                </button>
              );
            })}
          </div>

          <div className="v4-filter-row">
            <div
              className="v4-pill-group"
              role="tablist"
              aria-label="หมวดหมู่เมนู"
            >
              <button
                type="button"
                role="tab"
                aria-selected={categoryId === "all"}
                disabled={reorder.active}
                className={`v4-pill-btn ${categoryId === "all" ? "active" : ""}`}
                onClick={() => setCategoryId("all")}
              >
                ทั้งหมด
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={categoryId === cat.id}
                  disabled={reorder.active}
                  className={`v4-pill-btn ${categoryId === cat.id ? "active" : ""}`}
                  onClick={() => setCategoryId(cat.id)}
                >
                  {cat.name}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: "0.4rem", alignItems: "center", flexWrap: "wrap" }}>
              <div className="v4-pos-search">
                <Search aria-hidden="true" />
                <input
                  type="text"
                  placeholder="ค้นหาเมนู…"
                  value={query}
                  disabled={reorder.active}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="ค้นหาเมนู"
                />
              </div>
              {!reorder.active && (
                <button
                  type="button"
                  className="v4-btn v4-btn-secondary v4-btn-compact"
                  onClick={handleStartReorder}
                  aria-label="จัดลำดับการ์ดเมนู POS"
                >
                  <ArrowUpDown size={15} /> จัดลำดับ
                </button>
              )}
            </div>
          </div>
        </div>

        {reorder.active && (
          <V4ReorderBanner
            title="โหมดจัดลำดับการ์ดเมนู"
            onSave={handleSaveReorder}
            onCancel={reorder.cancel}
          />
        )}

        <div className={`v4-menu-grid ${reorder.active ? "is-reordering" : ""}`}>
          {orderedVisibleProducts.map((product, index) => {
            const promo = resolveProductPromotion(product, channel, promotions);
            const hasDiscount = promo.discountAmount > 0;
            const channelMissingPrice =
              promo.originalPrice === 0 &&
              (channel === "Lineman" || channel === "Grab");
            const effectiveGroups = resolveV4ProductOptionGroups(
              product,
              optionGroups,
            );
            const isQuickAdd = effectiveGroups.length === 0;
            const isDragging = reorder.draggingId === product.id;
            const isDropTarget =
              reorder.overId === product.id &&
              reorder.draggingId !== product.id;
            return (
              <div
                key={product.id}
                data-reorder-id={product.id}
                className={`v4-menu-card ${!product.active ? "sold-out" : ""} ${
                  reorder.active ? "v4-reorder-card" : ""
                } ${isDragging ? "dragging" : ""} ${
                  isDropTarget ? "drop-target" : ""
                }`}
                style={{ display: "flex", flexDirection: "column" }}
              >
                {reorder.active && (
                  <V4ReorderCardControls
                    index={index}
                    total={orderedVisibleProducts.length}
                    label={product.name}
                    axis="horizontal"
                    onMovePrev={() => reorder.moveBy(index, -1)}
                    onMoveNext={() => reorder.moveBy(index, 1)}
                    dragHandleProps={reorder.handleProps(
                      product.id,
                      product.name,
                    )}
                  />
                )}
                <button
                  type="button"
                  style={{
                    border: 0,
                    background: "transparent",
                    padding: 0,
                    margin: 0,
                    width: "100%",
                    height: "100%",
                    textAlign: "left",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.35rem",
                    flex: 1,
                    color: "inherit",
                  }}
                  disabled={
                    reorder.active || !product.active || channelMissingPrice
                  }
                  onClick={() => handleProductTap(product)}
                >
                  <div className="v4-menu-card-media">
                    <V4Thumb
                      product={product}
                      uploadedUrl={productImages[product.id]}
                    />
                    {product.active && hasDiscount && (
                      <span
                        className={`v4-badge v4-menu-card-flag ${
                          promo.appliedPromotion.source === "item_override"
                            ? "v4-badge-override"
                            : "v4-badge-promo"
                        }`}
                      >
                        ลด{" "}
                        {promo.appliedPromotion.type === "percent"
                          ? `${promo.appliedPromotion.value}%`
                          : `${promo.discountAmount}฿`}
                      </span>
                    )}
                    {!product.active && (
                      <div className="v4-menu-card-soldout">
                        {product.disabledSource === "menu"
                          ? "ปิดการขาย"
                          : "หมด"}
                      </div>
                    )}
                    {product.active && channelMissingPrice && (
                      <div className="v4-menu-card-soldout">
                        ไม่ขายบน {channel}
                      </div>
                    )}
                  </div>
                  <div className="v4-menu-card-body">
                    <span className="v4-menu-card-title">{product.name}</span>
                    <span className="v4-menu-card-meta">
                      {effectiveGroups.length > 1
                        ? `ตัวเลือก ${effectiveGroups.length} กลุ่ม`
                        : effectiveGroups.length === 1 &&
                            product.optionMode === "none"
                          ? `เลือก ${effectiveGroups[0].displayName}`
                          : product.optionMode === "toppings"
                            ? `D.I.Y. รวม ${product.includedToppings} ท็อปปิ้ง`
                            : product.optionMode === "granola"
                              ? "เลือกรสกราโนล่า 1 รส"
                              : product.supportsSeparatedToppingPackaging !==
                                  false
                                ? `แยกท็อปปิ้งได้ ${sepFeePreview > 0 ? `+${sepFeePreview}฿` : "ฟรี"}`
                                : "พร้อมเสิร์ฟ"}
                    </span>
                  </div>
                  <div className="v4-menu-card-foot">
                    <div className="v4-price-group">
                      {hasDiscount && (
                        <span className="v4-price-orig">
                          {money(promo.originalPrice)}
                        </span>
                      )}
                      <span
                        className={`v4-price-final ${hasDiscount ? "discounted" : ""}`}
                      >
                        {channelMissingPrice ? "-" : money(promo.finalPrice)}
                      </span>
                    </div>
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 9,
                        background: isQuickAdd ? "#7161ad" : "#ebe6f6",
                        color: isQuickAdd ? "#ffffff" : "#57468f",
                        display: "grid",
                        placeItems: "center",
                        fontWeight: 900,
                        fontSize: "1.1rem",
                        flexShrink: 0,
                      }}
                      title={
                        isQuickAdd
                          ? "แตะ 1 ครั้งเพิ่มลงตะกร้าทันที"
                          : "แตะเพื่อเลือกตัวเลือก"
                      }
                      aria-hidden="true"
                    >
                      {isQuickAdd ? (
                        "+"
                      ) : (
                        <SlidersHorizontal size={14} strokeWidth={2.5} />
                      )}
                    </span>
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Lean Channel-Color-Coded Live Cart Panel (Cash Change moved to Queue completion!) */}
      <aside
        className={`v4-cart-panel ${mobileCartOpen ? "mobile-open" : ""}`}
        aria-label="ตะกร้าออเดอร์"
      >
        <div
          className="v4-cart-header"
          style={{
            background: meta.bg,
            borderBottomColor: meta.border,
          }}
        >
          <div className="v4-cart-header-top">
            <div
              className="v4-cart-channel-title"
              style={{ color: meta.color }}
            >
              <ShoppingBag size={18} />
              <span>ตะกร้า · {meta.label}</span>
              <span
                className="v4-badge"
                style={{ background: "#fff", color: meta.color }}
              >
                {totalCups} แก้ว
              </span>
            </div>
            <div
              style={{ display: "flex", alignItems: "center", gap: "0.25rem" }}
            >
              {cart.length > 0 && (
                <button
                  type="button"
                  className="v4-btn v4-btn-ghost v4-btn-icon"
                  aria-label="ล้างตะกร้า"
                  onClick={clearCart}
                >
                  <Trash2 size={17} />
                </button>
              )}
              {mobileCartOpen && (
                <button
                  type="button"
                  className="v4-btn v4-btn-ghost v4-btn-icon"
                  aria-label="ปิดตะกร้า"
                  onClick={() => setMobileCartOpen(false)}
                >
                  <X size={18} />
                </button>
              )}
            </div>
          </div>
          <label className="v4-auto-reset-row">
            <span>รีเซ็ตกลับ &quot;หน้าร้าน&quot; หลังส่งออเดอร์</span>
            <span className="v4-switch">
              <input
                type="checkbox"
                checked={autoResetChannel}
                onChange={(e) => setAutoResetChannel(e.target.checked)}
                aria-label="รีเซ็ตกลับหน้าร้านหลังส่งออเดอร์"
              />
              <span />
            </span>
          </label>
          {editingOrderId && editingOrderQueueNumber && (
            <div
              className="v4-notice"
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.45rem 0.65rem",
                marginTop: "0.2rem",
              }}
            >
              <span>
                กำลังแก้ไขออเดอร์ <strong>{editingOrderQueueNumber}</strong>
              </span>
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                style={{ padding: "0 0.65rem", fontSize: "0.78rem" }}
                onClick={cancelEditingOrder}
              >
                ยกเลิกการแก้ไข
              </button>
            </div>
          )}
        </div>

        <div className="v4-cart-scroll">
          {cart.length === 0 ? (
            <div className="v4-cart-empty">
              <ShoppingBag size={36} color="#b7aec9" />
              <strong>ยังไม่มีรายการในตะกร้า</strong>
              <small>แตะเมนูทางซ้ายเพื่อเพิ่มออเดอร์ได้ทันที</small>
            </div>
          ) : (
            cart.map((item) => {
              const isZeroPlatform = cartItemIsZeroPlatform(
                products,
                item.productId,
                channel,
                promotions,
              );
              const prod = products.find((p) => p.id === item.productId);
              return (
                <div
                  key={item.id}
                  className={`v4-cart-item ${item.validationError || isZeroPlatform ? "invalid" : ""}`}
                >
                  <div className="v4-cart-item-top">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="v4-cart-item-name">
                        {item.productName}
                      </div>
                      {item.selectedOptions.length > 0 && (
                        <div className="v4-cart-item-opts">
                          {item.selectedOptions.join(", ")}
                        </div>
                      )}
                      <div
                        style={{
                          display: "flex",
                          gap: "0.3rem",
                          flexWrap: "wrap",
                          alignItems: "center",
                          marginTop: "0.2rem",
                        }}
                      >
                        {prod?.supportsSeparatedToppingPackaging !== false ? (
                          <button
                            type="button"
                            className={`v4-pack-toggle-chip ${
                              item.toppingPackaging === "separated"
                                ? "sep"
                                : "inc"
                            }`}
                            onClick={() => toggleCartItemPackaging(item.id)}
                            aria-label={`สลับรูปแบบท็อปปิ้ง ${item.productName}`}
                            title="แตะเพื่อสลับ ราดเลย / แยกท็อปปิ้ง"
                          >
                            {item.toppingPackaging === "separated"
                              ? `📦 แยก${
                                  (item.packagingSurchargePerUnit ?? 0) > 0
                                    ? ` +${item.packagingSurchargePerUnit}฿`
                                    : ""
                                }`
                              : "🥣 ราดเลย"}
                          </button>
                        ) : (
                          <span className="v4-pack-badge inc">พร้อมเสิร์ฟ</span>
                        )}
                        {(item.discountAmount ?? 0) > 0 && (
                          <span className="v4-badge v4-badge-promo">
                            ลด {item.discountAmount}฿/แก้ว
                          </span>
                        )}
                      </div>
                      {isZeroPlatform && (
                        <small
                          style={{
                            color: "#a8223d",
                            fontWeight: 800,
                            display: "block",
                            marginTop: "0.2rem",
                          }}
                        >
                          ยังไม่ตั้งราคาขายบน {meta.label} (0฿) กรุณาลบหรือเปลี่ยนช่องทาง
                        </small>
                      )}
                      {item.validationError && (
                        <small
                          style={{
                            color: "#a8223d",
                            fontWeight: 700,
                            display: "block",
                            marginTop: "0.2rem",
                          }}
                        >
                          {item.validationError}
                        </small>
                      )}
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      {(item.discountAmount ?? 0) > 0 && (
                        <div className="v4-price-orig">
                          {money(
                            (item.originalUnitPrice ?? item.unitPrice) *
                              item.quantity,
                          )}
                        </div>
                      )}
                      <strong className="v4-price-final">
                        {money(item.unitPrice * item.quantity)}
                      </strong>
                    </div>
                  </div>
                  <div className="v4-cart-item-actions">
                    <div className="v4-qty-group">
                      <button
                        type="button"
                        className="v4-qty-btn"
                        aria-label={`ลดจำนวน ${item.productName}`}
                        onClick={() =>
                          setCartItemQty(item.id, item.quantity - 1)
                        }
                      >
                        <Minus size={15} />
                      </button>
                      <span className="v4-qty-val">{item.quantity}</span>
                      <button
                        type="button"
                        className="v4-qty-btn"
                        aria-label={`เพิ่มจำนวน ${item.productName}`}
                        onClick={() =>
                          setCartItemQty(item.id, item.quantity + 1)
                        }
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                    <div style={{ display: "flex", gap: "0.25rem" }}>
                      <button
                        type="button"
                        className="v4-btn v4-btn-secondary v4-btn-icon"
                        title="ทำซ้ำแก้วนี้"
                        aria-label={`ทำซ้ำแก้ว ${item.productName}`}
                        onClick={() => duplicateCartItem(item.id)}
                      >
                        <Copy size={16} />
                      </button>
                      <button
                        type="button"
                        className="v4-btn v4-btn-secondary v4-btn-icon"
                        title="แก้ไขตัวเลือก"
                        aria-label={`แก้ไข ${item.productName}`}
                        onClick={() => handleEditCartItem(item)}
                      >
                        <Edit3 size={16} />
                      </button>
                      <button
                        type="button"
                        className="v4-btn v4-btn-danger v4-btn-icon"
                        title="ลบรายการ"
                        aria-label={`ลบ ${item.productName}`}
                        onClick={() => removeCartItem(item.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="v4-cart-footer">
          <div
            style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}
          >
            <input
              type="text"
              placeholder={
                channel === "Lineman"
                  ? "เลข LM-xxxx"
                  : channel === "Grab"
                    ? "เลข GR-xxxx"
                    : "ชื่อลูกค้า / โต๊ะ"
              }
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              aria-label="ชื่อลูกค้าหรือเลขออเดอร์"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className={`v4-btn ${showDiscountInput || manualDiscount > 0 ? "v4-btn-primary" : "v4-btn-secondary"}`}
              style={{ padding: "0 0.65rem", fontSize: "0.8rem" }}
              onClick={() => setShowDiscountInput((v) => !v)}
              aria-expanded={showDiscountInput}
            >
              {manualDiscount > 0 ? `ลด ${manualDiscount}฿` : "+ ลดบิล"}
            </button>
          </div>
          {(showDiscountInput || manualDiscount > 0) && (
            <input
              type="number"
              min={0}
              placeholder="กรอกส่วนลดท้ายบิล (บาท)"
              value={manualDiscount || ""}
              onChange={(e) =>
                setManualDiscount(Math.max(0, Number(e.target.value) || 0))
              }
              aria-label="ส่วนลดท้ายบิล"
            />
          )}

          <div
            className="v4-pay-row"
            role="radiogroup"
            aria-label="วิธีชำระเงิน"
          >
            {allowedPayments.map((method) => (
              <button
                key={method}
                type="button"
                role="radio"
                aria-checked={paymentMethod === method}
                className={`v4-pay-pill ${paymentMethod === method ? "active" : ""}`}
                onClick={() => setPaymentMethod(method)}
              >
                {method === "สด"
                  ? "เงินสด"
                  : method === "โอน"
                    ? "โอนเงิน"
                    : method}
              </button>
            ))}
          </div>

          {paymentMethod === "สด" && cart.length > 0 && (
            <small style={{ color: "#1f6b3d", fontWeight: 700 }}>
              คำนวณเงินทอนจะแสดงตอนกด &quot;เสร็จสิ้น&quot; ในหน้าคิวทำออเดอร์
            </small>
          )}

          <div>
            {promoSavings > 0 && (
              <div
                className="v4-total-row"
                style={{ color: "#b02655", fontSize: "0.82rem" }}
              >
                <span>ส่วนลดโปรโมชั่นรวม</span>
                <strong>-{money(promoSavings)}</strong>
              </div>
            )}
            <div className="v4-total-row grand">
              <span>ยอดสุทธิ</span>
              <span>{money(totals.total)}</span>
            </div>
          </div>

          <button
            type="button"
            className="v4-btn v4-btn-primary v4-btn-block"
            style={{ minHeight: 48, fontSize: "0.96rem" }}
            disabled={
              !cart.length ||
              hasZeroPricePlatformItem ||
              cart.some((i) => i.validationError)
            }
            onClick={handleSubmit}
          >
            {hasZeroPricePlatformItem
              ? `มีรายการราคา 0฿ บน ${meta.label}`
              : editingOrderId && editingOrderQueueNumber
                ? `บันทึกการแก้ไขออเดอร์ ${editingOrderQueueNumber}`
                : `ยืนยัน & ส่งคิว (${totalCups} แก้ว)`}
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Cart Trigger (hidden when cart empty) */}
      {totalCups > 0 && (
        <button
          type="button"
          className="v4-mobile-cart-bar"
          onClick={() => setMobileCartOpen(true)}
        >
          <span>
            {meta.label} · {totalCups} แก้ว
          </span>
          <strong>{money(totals.total)} · ดูตะกร้า</strong>
        </button>
      )}

      {/* Mobile Backdrop */}
      {mobileCartOpen && (
        <div
          className="v4-backdrop"
          style={{ zIndex: 125 }}
          onClick={() => setMobileCartOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Option Modal */}
      {editingProduct && (
        <V4OptionModal
          product={editingProduct}
          channel={channel}
          optionGroups={optionGroups}
          toppings={toppings}
          availability={toppingAvailability}
          promotions={promotions}
          packagingPricing={packagingPricing}
          uploadedUrl={productImages[editingProduct.id]}
          initialItem={editingItem ?? undefined}
          onClose={() => {
            setEditingProduct(null);
            setEditingItem(null);
          }}
          onConfirm={(item) => {
            if (editingItem) updateCartItem(item);
            else addToCart(item);
            setEditingProduct(null);
            setEditingItem(null);
          }}
        />
      )}
    </div>
  );
}
