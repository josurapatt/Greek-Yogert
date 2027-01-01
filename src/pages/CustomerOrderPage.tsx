import { Minus, Pencil, Plus, ShoppingBasket, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ProductImage from "../components/ProductImage";
import ProductModal from "../components/ProductModal";
import ToppingPackagingDetails from "../components/ToppingPackagingDetails";
import {
  applyCartItemUpdate,
  money,
  orderTotals,
  repriceCartItems,
} from "../lib";
import { toppings } from "../data";
import { customerStorefrontChannel } from "../customerOrder";
import { useCustomer } from "../customerFirebase";
import { runtimeConfig } from "@runtime-config";
import { customerRequestLimits } from "../customerRequestPolicy";
import {
  formatPromotionBadge,
  resolveProductPromotion,
} from "../utils/discountPricing";
import type { CartItem, Product } from "../types";

function customerCategoryLabel(product: Product): string {
  const idLower = product.id.toLowerCase();
  const nameLower = product.name.toLowerCase();
  if (
    idLower.includes("plain-granola") ||
    nameLower.includes("กราโนล่าเปล่า") ||
    nameLower.includes("น้ำผึ้ง") ||
    nameLower.includes("ท็อปปิ้ง") ||
    (product.price <= 25 && product.optionMode !== "toppings")
  ) {
    return "ท็อปปิ้ง / อื่นๆ";
  }
  if (/ขวด|ดื่ม|bottle|drink/i.test(product.name)) {
    return "โยเกิร์ตขวด";
  }
  if (
    product.optionMode === "toppings" ||
    /plain-greek|size-s|size-m|d\.?i\.?y|กรีกเปล่า/i.test(
      `${product.id} ${product.name}`,
    )
  ) {
    return "กรีกเปล่า / D.I.Y.";
  }
  return "เมนูแนะนำ";
}

export default function CustomerOrderPage() {
  const {
    products,
    optionGroups,
    availability,
    promotions,
    packagingPricing,
    loading,
    authError = "",
    retryAuth,
    orderingControl = { status: "enabled", enabled: true, message: "" },
    pendingSubmission = null,
    activeRequestId = null,
    submit,
    retryPending = async () => {
      throw new Error("ไม่พบคำขอที่รอตรวจสอบ");
    },
    discardPending: discardPendingFn,
  } = useCustomer();
  // Partial test mocks may omit discardPending even though the real context provides it.
  const discardPending = discardPendingFn as typeof discardPendingFn | undefined;
  const navigate = useNavigate();
  const [items, setItems] = useState<CartItem[]>([]);
  const [selected, setSelected] = useState<Product | null>(null);
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [quantityError, setQuantityError] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const [sending, setSending] = useState(false);

  const activeProducts = useMemo(
    () => products.filter((p) => p.disabledSource !== "menu"),
    [products],
  );
  const categories = useMemo(() => {
    const order = [
      "เมนูแนะนำ",
      "กรีกเปล่า / D.I.Y.",
      "โยเกิร์ตขวด",
      "ท็อปปิ้ง / อื่นๆ",
    ];
    const present = new Set(activeProducts.map(customerCategoryLabel));
    return order.filter((cat) => present.has(cat));
  }, [activeProducts]);

  const visibleProducts = useMemo(() => {
    if (selectedCategory === "all") return activeProducts;
    return activeProducts.filter(
      (p) => customerCategoryLabel(p) === selectedCategory,
    );
  }, [activeProducts, selectedCategory]);

  let catalogueRenderError = "";
  let priced: CartItem[] = [];
  try {
    priced = repriceCartItems(
      items,
      products,
      customerStorefrontChannel,
      toppings,
      availability,
      optionGroups,
      "customerQr",
      promotions,
      undefined,
      packagingPricing,
    );
  } catch (cause) {
    console.error("Customer basket catalogue state is temporarily invalid", {
      cause,
    });
    catalogueRenderError = "ข้อมูลเมนูกำลังอัปเดต กรุณารอสักครู่แล้วลองใหม่";
  }
  const invalid = priced.find((item) => item.validationError);
  const totals = orderTotals(priced);
  const promoSavings = priced.reduce(
    (sum, item) => sum + (item.discountAmount ?? 0) * item.quantity,
    0,
  );
  const totalUnits = priced.reduce((sum, item) => sum + item.quantity, 0);
  const nameError =
    name.length > customerRequestLimits.maxCustomerNameLength
      ? `ชื่อเล่นยาวเกิน ${customerRequestLimits.maxCustomerNameLength} ตัวอักษร`
      : "";
  const noteError =
    note.length > customerRequestLimits.maxCustomerNoteLength
      ? `หมายเหตุยาวเกิน ${customerRequestLimits.maxCustomerNoteLength} ตัวอักษร`
      : "";
  const capError =
    priced.length > customerRequestLimits.maxProductLines
      ? `สั่งได้ไม่เกิน ${customerRequestLimits.maxProductLines} รายการสินค้า`
      : totalUnits > customerRequestLimits.maxTotalUnits
        ? `สั่งได้ไม่เกิน ${customerRequestLimits.maxTotalUnits} ถ้วยต่อคำขอ หากต้องการจำนวนมากกรุณาติดต่อร้าน`
        : totals.total > customerRequestLimits.maxRequestTotal
          ? `ยอดคำขอต้องไม่เกิน ${customerRequestLimits.maxRequestTotal.toLocaleString("th-TH")} บาท`
          : "";

  const updateQuantity = (id: string, quantity: number) => {
    const current = items.find((item) => item.id === id);
    if (!current || quantity < 1) return;
    const currentTotal = items.reduce((sum, item) => sum + item.quantity, 0);
    const nextTotal = items.reduce(
      (sum, item) => sum + (item.id === id ? quantity : item.quantity),
      0,
    );
    if (quantity > customerRequestLimits.maxQuantityPerLine) {
      setQuantityError({
        id,
        message: `รายการนี้มี ${current.quantity} ถ้วย สั่งได้สูงสุด ${customerRequestLimits.maxQuantityPerLine} ถ้วยต่อรายการ`,
      });
      return;
    }
    if (nextTotal > customerRequestLimits.maxTotalUnits) {
      setQuantityError({
        id,
        message: `คำขอนี้มี ${currentTotal} ถ้วย สั่งได้สูงสุด ${customerRequestLimits.maxTotalUnits} ถ้วย หากต้องการมากกว่านี้กรุณาติดต่อร้านเพื่อสั่งแบบจำนวนมาก`,
      });
      return;
    }
    setQuantityError(null);
    setItems((rows) => {
      const stored = rows.find((item) => item.id === id);
      if (!stored || quantity < 1) return rows;
      if (quantity > customerRequestLimits.maxQuantityPerLine) return rows;
      const defensiveTotal = rows.reduce(
        (sum, item) => sum + (item.id === id ? quantity : item.quantity),
        0,
      );
      if (defensiveTotal > customerRequestLimits.maxTotalUnits) return rows;
      return rows.map((item) =>
        item.id === id ? applyCartItemUpdate(item, { quantity }) : item,
      );
    });
  };
  const remove = (id: string) =>
    setItems((rows) => rows.filter((item) => item.id !== id));
  const edit = (item: CartItem) => {
    const product = products.find((entry) => entry.id === item.productId);
    if (!product) return;
    setEditingItem(item);
    setSelected(product);
  };
  const closeEditor = () => {
    setEditingItem(null);
    setSelected(null);
  };
  const send = async () => {
    try {
      setSending(true);
      setError("");
      const request = await submit(priced, {
        customerName: name,
        customerNote: note,
      });
      setItems([]);
      navigate(`/order/status/${request.id}`, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ส่งคำขอไม่สำเร็จ");
    } finally {
      setSending(false);
    }
  };
  const retry = async () => {
    try {
      setSending(true);
      setError("");
      const request = await retryPending();
      setItems([]);
      navigate(`/order/status/${request.id}`, { replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "ตรวจสอบคำขอเดิมไม่สำเร็จ",
      );
    } finally {
      setSending(false);
    }
  };
  const discard = async () => {
    if (!discardPending) return;
    try {
      setSending(true);
      setError("");
      const recovered = await discardPending();
      if (recovered) {
        setItems([]);
        navigate(`/order/status/${recovered.id}`, { replace: true });
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "ล้างคำขอเดิมไม่สำเร็จ",
      );
    } finally {
      setSending(false);
    }
  };

  if (loading)
    return (
      <main className="customer-page">
        <div className="customer-loading-card">
          <div className="customer-brand-mark">G&amp;M</div>
          <p>กำลังเปิดเมนู…</p>
        </div>
      </main>
    );

  if (authError)
    return (
      <main className="customer-page">
        <section className="customer-status-card">
          <p className="validation" role="alert">
            {authError}
          </p>
          <button
            type="button"
            className="customer-btn-secondary"
            onClick={() => (retryAuth ? retryAuth() : window.location.reload())}
          >
            ลองเชื่อมต่ออีกครั้ง
          </button>
        </section>
      </main>
    );

  const orderingDisabled =
    !orderingControl.enabled ||
    Boolean(pendingSubmission) ||
    Boolean(activeRequestId);

  return (
    <main className="customer-page">
      {catalogueRenderError && (
        <p className="validation" role="alert">
          {catalogueRenderError}
        </p>
      )}

      <header className="customer-header">
        <div className="customer-header-brand">
          <div className="customer-brand-mark" aria-hidden="true">
            G&amp;M
          </div>
          <div>
            <h1>สั่ง Greek &amp; More</h1>
            <p>คำสั่งซื้อจะรอร้านยืนยันก่อนรับเลขคิว</p>
          </div>
        </div>
        {runtimeConfig.isCustomerQrUat && (
          <span className="customer-uat-pill">โหมดทดลอง</span>
        )}
      </header>

      <div className="customer-price-banner" role="note">
        ราคาหน้าร้านเท่านั้น · ชำระเงินเมื่อรับออเดอร์ที่เคาน์เตอร์ (ไม่มีค่าธรรมเนียมแอป)
      </div>

      {!orderingControl.enabled && (
        <section className="notice customer-notice-card" role="status">
          <strong>ปิดรับคำสั่งซื้อใหม่ชั่วคราว</strong>
          <p>{orderingControl.message}</p>
        </section>
      )}
      {pendingSubmission && (
        <section className="notice customer-notice-card" role="status">
          <strong>มีคำขอเดิมที่ยังต้องตรวจสอบ</strong>
          <p>ระบบจะใช้รหัสเดิมเพื่อป้องกันคำขอซ้ำ กรุณาอย่าสร้างรายการใหม่</p>
          <button
            type="button"
            className="customer-btn-secondary"
            disabled={sending}
            onClick={() => void retry()}
          >
            ตรวจสอบและส่งคำขอเดิมอีกครั้ง
          </button>
          {discardPending && (
            <button
              type="button"
              className="customer-btn-secondary"
              disabled={sending}
              onClick={() => void discard()}
            >
              ล้างคำขอที่ค้างและเริ่มใหม่
            </button>
          )}
        </section>
      )}
      {activeRequestId && (
        <section className="notice customer-notice-card" role="status">
          <strong>มีคำขอที่รอร้านยืนยันอยู่</strong>
          <p>กรุณากลับไปดูคำขอเดิม ระบบจะไม่สร้างคำขอใหม่จากแท็บนี้</p>
          <Link
            className="customer-btn-secondary"
            to={`/order/status/${activeRequestId}`}
          >
            กลับไปดูสถานะคำขอเดิม
          </Link>
        </section>
      )}

      {categories.length > 1 && (
        <nav
          className="customer-category-pills"
          aria-label="หมวดหมู่เมนู"
        >
          <button
            type="button"
            className={`customer-cat-pill ${selectedCategory === "all" ? "customer-cat-pill-active" : ""}`}
            aria-pressed={selectedCategory === "all"}
            onClick={() => setSelectedCategory("all")}
          >
            ทั้งหมด
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`customer-cat-pill ${selectedCategory === cat ? "customer-cat-pill-active" : ""}`}
              aria-pressed={selectedCategory === cat}
              onClick={() => setSelectedCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </nav>
      )}

      <section className="customer-menu-grid">
        {visibleProducts.map((product) => {
          const promo = resolveProductPromotion(
            product,
            customerStorefrontChannel,
            promotions,
          );
          const badge = formatPromotionBadge(promo.appliedPromotion);
          return (
            <button
              type="button"
              className={`customer-product-card ${!product.active ? "customer-product-soldout" : ""}`}
              key={product.id}
              disabled={orderingDisabled || !product.active}
              onClick={() => setSelected(product)}
            >
              <div className="customer-product-thumb">
                <ProductImage
                  product={product}
                  emojiClassName="customer-product-emoji"
                  useUploadedImage={false}
                />
                {product.active && badge && (
                  <span className="customer-promo-badge customer-thumb-badge">
                    {badge}
                  </span>
                )}
                {!product.active && (
                  <span className="customer-soldout-badge">หมด</span>
                )}
              </div>
              <div className="customer-product-body">
                <h2>{product.name}</h2>
                <p className="customer-product-desc">
                  {product.description.slice(0, 2).join(" • ")}
                </p>
                <div className="customer-product-foot">
                  {promo.discountAmount > 0 ? (
                    <div className="customer-price-group">
                      <s className="customer-price-original">
                        {money(promo.originalPrice)}
                      </s>
                      <strong className="customer-price-discounted">
                        {money(promo.finalPrice)}
                      </strong>
                    </div>
                  ) : (
                    <strong className="customer-price-regular">
                      {money(
                        product.channelPrices?.["หน้าร้าน"] ?? product.price,
                      )}
                    </strong>
                  )}
                  <span className="customer-add-chip" aria-hidden="true">
                    <Plus size={18} />
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </section>

      <section className="customer-cart" id="customer-cart-section">
        <h2>
          <ShoppingBasket size={20} aria-hidden="true" /> ตะกร้า (
          {totals.subtotal ? totalUnits : 0})
        </h2>
        {priced.map((item) => (
          <div className="customer-cart-line" key={item.id}>
            <div className="customer-cart-line-heading">
              <p>
                <strong>{item.productName}</strong> —{" "}
                {money(item.lineTotal ?? item.unitPrice * item.quantity)}{" "}
                {item.validationError && <em>{item.validationError}</em>}
              </p>
              <div className="customer-cart-actions">
                <button
                  type="button"
                  onClick={() => edit(item)}
                  aria-label={`แก้ไข ${item.productName}`}
                >
                  <Pencil size={17} />
                </button>
                <button
                  type="button"
                  onClick={() => remove(item.id)}
                  aria-label={`ลบ ${item.productName}`}
                >
                  <Trash2 size={17} />
                </button>
              </div>
            </div>
            {item.selectedOptions.length > 0 && (
              <p className="customer-cart-options">
                {item.selectedOptions.join(" • ")}
              </p>
            )}
            <ToppingPackagingDetails item={item} />
            <div className="customer-cart-quantity" aria-label="จำนวนสินค้า">
              <button
                type="button"
                disabled={item.quantity <= 1}
                onClick={() => updateQuantity(item.id, item.quantity - 1)}
                aria-label={`ลดจำนวน ${item.productName}`}
              >
                <Minus size={17} />
              </button>
              <b>{item.quantity}</b>
              <button
                type="button"
                onClick={() => updateQuantity(item.id, item.quantity + 1)}
                aria-label={`เพิ่มจำนวน ${item.productName}`}
              >
                <Plus size={17} />
              </button>
            </div>
            {quantityError?.id === item.id && (
              <p className="validation" role="alert">
                {quantityError.message}
              </p>
            )}
          </div>
        ))}
        {!priced.length && (
          <p className="customer-cart-empty">ยังไม่มีสินค้าในตะกร้า</p>
        )}

        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="ชื่อเล่น (ไม่บังคับ)"
          aria-describedby="customer-name-limit"
        />
        <small id="customer-name-limit" className="customer-field-helper">
          ชื่อเล่น {name.length}/{customerRequestLimits.maxCustomerNameLength}{" "}
          ตัวอักษร
        </small>
        {nameError && (
          <p className="validation" role="alert">
            {nameError}
          </p>
        )}

        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="หมายเหตุถึงร้าน (ไม่บังคับ)"
          aria-describedby="customer-note-limit"
        />
        <small id="customer-note-limit" className="customer-field-helper">
          หมายเหตุ {note.length}/{customerRequestLimits.maxCustomerNoteLength}{" "}
          ตัวอักษร
        </small>
        {noteError && (
          <p className="validation" role="alert">
            {noteError}
          </p>
        )}

        <div className="customer-cart-total-row">
          <span>ยอดรวม (ชำระที่หน้าร้าน)</span>
          <strong>{money(totals.total)}</strong>
        </div>
        {promoSavings > 0 && (
          <small className="customer-promo-saving">
            ประหยัดจากโปรโมชั่น {money(promoSavings)}
          </small>
        )}
        {capError && <p className="validation">{capError}</p>}
        {error && <p className="validation">{error}</p>}
        <button
          type="button"
          className="customer-submit-btn"
          disabled={
            !priced.length ||
            Boolean(invalid) ||
            Boolean(capError) ||
            Boolean(nameError) ||
            Boolean(noteError) ||
            sending ||
            !orderingControl.enabled ||
            Boolean(pendingSubmission) ||
            Boolean(activeRequestId)
          }
          onClick={() => void send()}
        >
          {sending ? "กำลังส่งคำขอ…" : "ส่งคำขอให้ร้านยืนยัน"}
        </button>
      </section>

      {totalUnits > 0 && (
        <button
          type="button"
          className="customer-qr-cart-fab"
          aria-label={`เปิดตะกร้าของฉัน ${totalUnits} แก้ว`}
          onClick={() => setCartSheetOpen(true)}
        >
          <span className="customer-fab-label">
            <ShoppingBasket size={20} aria-hidden="true" /> ตะกร้าของฉัน ({totalUnits} แก้ว)
          </span>
          <strong>{money(totals.total)}</strong>
        </button>
      )}

      {cartSheetOpen && (
        <div
          className="customer-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="สรุปคำสั่งซื้อ"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartSheetOpen(false);
          }}
        >
          <section className="customer-cart-sheet">
            <div className="customer-sheet-head">
              <h2>ตะกร้าของฉัน ({totalUnits} แก้ว)</h2>
              <button
                type="button"
                className="customer-sheet-close"
                aria-label="ปิดตะกร้า"
                onClick={() => setCartSheetOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="customer-sheet-body">
              {priced.map((item) => (
                <div className="customer-cart-line" key={item.id}>
                  <div className="customer-cart-line-heading">
                    <p>
                      <strong>{item.productName} × {item.quantity}</strong> —{" "}
                      {money(item.lineTotal ?? item.unitPrice * item.quantity)}
                    </p>
                    <button
                      type="button"
                      className="customer-sheet-remove"
                      onClick={() => remove(item.id)}
                      aria-label={`ลบ ${item.productName}`}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                  {item.selectedOptions.length > 0 && (
                    <p className="customer-cart-options">
                      {item.selectedOptions.join(" • ")}
                    </p>
                  )}
                </div>
              ))}
              <div className="customer-cart-total-row">
                <span>ยอดรวม (ชำระที่หน้าร้าน)</span>
                <strong>{money(totals.total)}</strong>
              </div>
              <button
                type="button"
                className="customer-submit-btn"
                onClick={() => {
                  setCartSheetOpen(false);
                  document
                    .getElementById("customer-cart-section")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                กรอกชื่อเล่น &amp; ส่งคำขอ
              </button>
            </div>
          </section>
        </div>
      )}

      {selected && (
        <ProductModal
          product={selected}
          optionGroups={optionGroups}
          promotions={promotions}
          packagingPricing={packagingPricing}
          channel={customerStorefrontChannel}
          initial={editingItem ?? undefined}
          availability={availability}
          customerLimits
          onClose={closeEditor}
          onSave={(item) => {
            const next = editingItem
              ? items.map((row) => (row.id === editingItem.id ? item : row))
              : [...items, item];
            const nextUnits = next.reduce((sum, row) => sum + row.quantity, 0);
            if (
              next.length > customerRequestLimits.maxProductLines ||
              nextUnits > customerRequestLimits.maxTotalUnits ||
              item.quantity > customerRequestLimits.maxQuantityPerLine
            ) {
              setError(
                `สั่งได้ไม่เกิน ${customerRequestLimits.maxProductLines} รายการ, ${customerRequestLimits.maxQuantityPerLine} ถ้วยต่อรายการ และ ${customerRequestLimits.maxTotalUnits} ถ้วยต่อคำขอ`,
              );
              return;
            }
            setItems(next);
            setError("");
            closeEditor();
          }}
        />
      )}
    </main>
  );
}
