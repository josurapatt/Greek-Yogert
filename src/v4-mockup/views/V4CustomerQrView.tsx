import { CheckCircle2, Clock, ShoppingBag, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { money, orderTotals } from "../../lib";
import type { CartItem, Product } from "../../types";
import { resolveProductPromotion } from "../../utils/discountPricing";
import { useV4Mockup } from "../mockContext";
import { v4RepriceCartItems } from "../v4OptionHelpers";
import V4OptionModal from "./V4OptionModal";
import V4Thumb from "./V4Thumb";

/**
 * Isolated Customer QR preview mirroring live Production invariants:
 * - walkInQr pricing & promotions ONLY
 * - ZERO Staff/Dev controls, ZERO channel selector, ZERO payment selector
 * - Sold-out items remain visible, show "หมด", and are disabled
 * - Optional nickname and note only
 */
export default function V4CustomerQrView() {
  const { requestId } = useParams();
  const navigate = useNavigate();
  const {
    products,
    optionGroups,
    toppings,
    toppingAvailability,
    promotions,
    packagingPricing,
    productImages,
    qrIntakeEnabled,
    qrDisabledMessage,
    customerRequests,
    submitCustomerQrOrder,
  } = useV4Mockup();

  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [nickname, setNickname] = useState("");
  const [note, setNote] = useState("");

  // Customer Status Route: /v4-mockup/customer-qr/status/:requestId
  if (requestId) {
    const req = customerRequests.find((r) => r.id === requestId);
    return (
      <div className="v4-qr-shell">
        <header className="v4-qr-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
            <div className="v4-brand-mark" style={{ width: 38, height: 38, fontSize: "0.82rem" }}>
              G&amp;M
            </div>
            <div>
              <strong style={{ display: "block", fontSize: "0.95rem" }}>Greek &amp; More</strong>
              <small style={{ color: "#68627a" }}>ติดตามสถานะคำสั่งซื้อ</small>
            </div>
          </div>
          <span className="v4-badge v4-badge-amber">โหมดทดลอง</span>
        </header>
        <main className="v4-qr-body">
          {!req ? (
            <div className="v4-card" style={{ textAlign: "center", padding: "2rem" }}>
              <h2>ไม่พบคำสั่งซื้อนี้</h2>
              <button
                type="button"
                className="v4-btn v4-btn-primary"
                style={{ marginTop: "1rem" }}
                onClick={() => navigate("/v4-mockup/customer-qr")}
              >
                กลับหน้าสั่งซื้อ
              </button>
            </div>
          ) : (
            <div className="v4-card" style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              <div style={{ textAlign: "center", padding: "0.5rem 0" }}>
                {req.status === "ร้านรับออเดอร์แล้ว" ? (
                  <CheckCircle2 size={46} color="#1f7a44" />
                ) : (
                  <Clock size={46} color="#7161ad" />
                )}
                <h1 style={{ fontSize: "1.4rem", marginTop: "0.45rem" }}>{req.status}</h1>
                {req.queueNumber && (
                  <div style={{ marginTop: "0.4rem" }}>
                    <span className="v4-badge v4-badge-purple" style={{ fontSize: "1.05rem", padding: "0.35rem 0.9rem" }}>
                      คิวของคุณ: {req.queueNumber}
                    </span>
                  </div>
                )}
                <small style={{ display: "block", color: "#68627a", marginTop: "0.35rem" }}>
                  รหัสคำขอ: {req.id}
                </small>
              </div>
              <div style={{ borderTop: "1px solid #e5e0ee", paddingTop: "0.7rem", display: "flex", flexDirection: "column", gap: "0.45rem" }}>
                {req.items.map((item) => (
                  <div key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem" }}>
                    <div>
                      <strong>{item.productName} × {item.quantity}</strong>
                      {item.selectedOptions.length > 0 && (
                        <small style={{ display: "block", color: "#68627a" }}>
                          {item.selectedOptions.join(", ")}
                        </small>
                      )}
                    </div>
                    <strong>{money(item.unitPrice * item.quantity)}</strong>
                  </div>
                ))}
              </div>
              <div className="v4-total-row grand">
                <span>ยอดรวม (ชำระที่หน้าร้าน)</span>
                <span>{money(req.total)}</span>
              </div>
              <button
                type="button"
                className="v4-btn v4-btn-secondary v4-btn-block"
                onClick={() => navigate("/v4-mockup/customer-qr")}
              >
                สั่งเมนูเพิ่มเติม
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  // Emergency kill-switch active state
  if (!qrIntakeEnabled) {
    return (
      <div className="v4-qr-shell">
        <header className="v4-qr-header">
          <strong style={{ fontSize: "1rem" }}>Greek &amp; More</strong>
          <span className="v4-badge v4-badge-amber">โหมดทดลอง</span>
        </header>
        <main className="v4-qr-body">
          <div className="v4-card" style={{ textAlign: "center", padding: "2.5rem 1.25rem", display: "flex", flexDirection: "column", gap: "0.6rem" }}>
            <h1 style={{ fontSize: "1.35rem" }}>ปิดรับคำสั่งซื้อออนไลน์ชั่วคราว</h1>
            <p style={{ color: "#68627a" }}>{qrDisabledMessage}</p>
          </div>
        </main>
      </div>
    );
  }

  const liveCart = v4RepriceCartItems(
    cart,
    products,
    "หน้าร้าน",
    toppings,
    toppingAvailability,
    optionGroups,
    "customerQr",
    promotions,
    undefined,
    packagingPricing,
  );
  const totals = orderTotals(liveCart);
  const totalCups = liveCart.reduce((sum, i) => sum + i.quantity, 0);

  const handleSubmitOrder = () => {
    if (!liveCart.length) return;
    const req = submitCustomerQrOrder({
      items: liveCart,
      customerName: nickname,
      customerNote: note,
    });
    setCart([]);
    setNickname("");
    setNote("");
    setSheetOpen(false);
    navigate(`/v4-mockup/customer-qr/status/${req.id}`);
  };

  return (
    <div className="v4-qr-shell">
      <header className="v4-qr-header">
        <div style={{ display: "flex", alignItems: "center", gap: "0.55rem" }}>
          <div className="v4-brand-mark" style={{ width: 40, height: 40, fontSize: "0.85rem" }}>
            G&amp;M
          </div>
          <div>
            <strong style={{ display: "block", fontSize: "1rem" }}>Greek &amp; More</strong>
            <small style={{ color: "#68627a" }}>สั่งล่วงหน้า · รับหน้าร้าน</small>
          </div>
        </div>
        <span className="v4-badge v4-badge-amber">โหมดทดลอง</span>
      </header>

      <main className="v4-qr-body">
        <div className="v4-notice info">
          ราคาหน้าร้านเท่านั้น · ชำระเงินเมื่อรับออเดอร์ที่เคาน์เตอร์ (ไม่มีค่าธรรมเนียมแอป)
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
          {products
            .filter((p) => p.disabledSource !== "menu")
            .map((product) => {
            const promo = resolveProductPromotion(product, "หน้าร้าน", promotions);
            const hasDiscount = promo.discountAmount > 0;
            return (
              <button
                key={product.id}
                type="button"
                className={`v4-qr-menu-card ${!product.active ? "sold-out" : ""}`}
                disabled={!product.active}
                onClick={() => setSelectedProduct(product)}
              >
                <V4Thumb product={product} uploadedUrl={productImages[product.id]} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", flexWrap: "wrap" }}>
                    <strong style={{ fontSize: "0.98rem" }}>{product.name}</strong>
                    {product.active && hasDiscount && (
                      <span className="v4-badge v4-badge-promo">
                        ลด{" "}
                        {promo.appliedPromotion.type === "percent"
                          ? `${promo.appliedPromotion.value}%`
                          : `${promo.discountAmount}฿`}
                      </span>
                    )}
                    {!product.active && (
                      <span className="v4-badge v4-badge-red">หมด</span>
                    )}
                  </div>
                  {product.description.length > 0 && (
                    <small style={{ display: "block", color: "#68627a", marginTop: "0.15rem" }}>
                      {product.description.join(" · ")}
                    </small>
                  )}
                  <div className="v4-price-group" style={{ marginTop: "0.25rem" }}>
                    {hasDiscount && (
                      <span className="v4-price-orig">{money(promo.originalPrice)}</span>
                    )}
                    <span className={`v4-price-final ${hasDiscount ? "discounted" : ""}`}>
                      {money(promo.finalPrice)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </main>

      {totalCups > 0 && (
        <button
          type="button"
          className="v4-qr-cart-fab"
          onClick={() => setSheetOpen(true)}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
            <ShoppingBag size={20} /> ตะกร้าของฉัน ({totalCups} แก้ว)
          </span>
          <strong>{money(totals.total)}</strong>
        </button>
      )}

      {selectedProduct && (
        <V4OptionModal
          product={selectedProduct}
          channel="หน้าร้าน"
          optionGroups={optionGroups}
          toppings={toppings}
          availability={toppingAvailability}
          promotions={promotions}
          packagingPricing={packagingPricing}
          uploadedUrl={productImages[selectedProduct.id]}
          customerQrMode
          onClose={() => setSelectedProduct(null)}
          onConfirm={(item) => {
            setCart((prev) => [...prev, item]);
            setSelectedProduct(null);
          }}
        />
      )}

      {sheetOpen && (
        <div
          className="v4-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="สรุปคำสั่งซื้อ Customer QR"
        >
          <div className="v4-modal">
            <div className="v4-modal-head">
              <h2 style={{ fontSize: "1.1rem", fontWeight: 900 }}>
                ยืนยันคำสั่งซื้อ ({totalCups} แก้ว)
              </h2>
              <button
                type="button"
                className="v4-btn v4-btn-ghost v4-btn-icon"
                aria-label="ปิดตะกร้า"
                onClick={() => setSheetOpen(false)}
              >
                <X />
              </button>
            </div>
            <div className="v4-modal-body">
              {liveCart.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "0.5rem",
                    borderBottom: "1px solid #e5e0ee",
                    paddingBottom: "0.5rem",
                  }}
                >
                  <div>
                    <strong>{item.productName} × {item.quantity}</strong>
                    {item.selectedOptions.length > 0 && (
                      <small style={{ display: "block", color: "#68627a" }}>
                        {item.selectedOptions.join(", ")}
                      </small>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                    <strong>{money(item.unitPrice * item.quantity)}</strong>
                    <button
                      type="button"
                      className="v4-btn v4-btn-danger v4-btn-icon"
                      aria-label={`ลบ ${item.productName}`}
                      onClick={() =>
                        setCart((prev) => prev.filter((r) => r.id !== item.id))
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              ))}
              <label className="v4-field">
                <span>ชื่อเล่น (ไม่บังคับ)</span>
                <input
                  type="text"
                  placeholder="เช่น น้องมายด์"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                />
              </label>
              <label className="v4-field">
                <span>หมายเหตุเพิ่มเติม (ไม่บังคับ)</span>
                <textarea
                  rows={2}
                  placeholder="เช่น ขอน้ำผึ้งแยกน้อยๆ"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="v4-total-row grand">
                <span>ยอดชำระหน้าร้าน</span>
                <span>{money(totals.total)}</span>
              </div>
            </div>
            <div className="v4-modal-foot">
              <button
                type="button"
                className="v4-btn v4-btn-primary v4-btn-block"
                disabled={!liveCart.length}
                onClick={handleSubmitOrder}
              >
                ส่งคำสั่งซื้อให้ร้านยืนยัน
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
