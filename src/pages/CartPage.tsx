import {
  AlertTriangle,
  ArrowLeft,
  Copy,
  Minus,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import CartItemOptions from "../components/CartItemOptions";
import ProductModal from "../components/ProductModal";
import ToppingPackagingDetails from "../components/ToppingPackagingDetails";
import { catalogueAdminErrorMessage } from "../catalogueAdmin";
import { toppings } from "../data";
import {
  cataloguePricingUnavailableError,
  channelLabels,
  getChannelGroup,
  money,
  normalizePaymentMethod,
  orderChannels,
  orderSurchargeChannel,
  orderTotals,
  paymentMethodsForChannel,
  priceCartItem,
  validatePaymentMethod,
} from "../lib";
import { useCart, useData } from "../store";
import { resolveProductPromotion } from "../utils/discountPricing";
import type { CartItem, OrderChannel, PaymentMethod } from "../types";

export default function CartPage() {
  const {
    items,
    editingOrder,
    channel,
    update,
    remove,
    duplicate,
    clear,
    changeChannel,
    revalidate,
  } = useCart();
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
  const navigate = useNavigate();
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const [customerName, setCustomerName] = useState(
    editingOrder?.customerName === "ลูกค้าทั่วไป"
      ? ""
      : (editingOrder?.customerName ?? ""),
  );
  const [paymentMethod, setPayment] = useState<PaymentMethod>(
    editingOrder?.paymentMethod ?? "สด",
  );
  const [discount, setDiscount] = useState(editingOrder?.discount ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (editingOrder) {
      setCustomerName(
        editingOrder.customerName === "ลูกค้าทั่วไป"
          ? ""
          : editingOrder.customerName,
      );
      setPayment(editingOrder.paymentMethod);
      setDiscount(editingOrder.discount);
    }
  }, [editingOrder]);

  useEffect(() => {
    if (!channel) return;
    setPayment((current) => normalizePaymentMethod(channel, current));
    if (getChannelGroup(channel) === "platform") setDiscount(0);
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

  const activeChannel = channel ?? "หน้าร้าน";
  const isPlatform = getChannelGroup(activeChannel) === "platform";
  const effectiveDiscount = isPlatform ? 0 : Math.max(0, discount || 0);
  const totals = useMemo(
    () => orderTotals(items, effectiveDiscount),
    [items, effectiveDiscount],
  );
  const invalidItems = items.filter((item) => item.validationError);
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

  const chooseChannel = (next: OrderChannel) => {
    if (next === channel) return;
    changeChannel(
      next,
      products,
      toppingAvailability,
      optionGroups,
      promotions,
      packagingPricing,
    );
    setPayment((current) => normalizePaymentMethod(next, current));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!items.length || !channel) return;
    if (hasZeroPricePlatformItem) {
      setError(
        `มีรายการราคา 0฿ บน ${channelLabels[channel]} กรุณาลบหรือเปลี่ยนช่องทาง`,
      );
      return;
    }
    if (invalidItems.length) {
      setError("มีสินค้าที่ต้องแก้ไขก่อนส่งออเดอร์");
      return;
    }
    const paymentError = validatePaymentMethod(channel, paymentMethod);
    if (paymentError) {
      setError(paymentError);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const draft = {
        customerName,
        channel,
        paymentMethod,
        items,
        discount: effectiveDiscount,
      };
      if (editingOrder) {
        await replaceOrder(editingOrder.id, draft, editingOrder);
        clear();
        navigate(editingOrder.status === "pending" ? "/queue" : "/history");
      } else {
        const order = await submitOrder(draft);
        clear();
        navigate(`/orders/${order.id}?created=1`);
      }
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "บันทึกออเดอร์ไม่สำเร็จ",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!channel)
    return (
      <div className="page">
        <div className="empty">
          <ShoppingBag />
          <h2>ตะกร้าว่าง</h2>
          <p>เปิดหน้ารับออเดอร์เพื่อเพิ่มสินค้าลงตะกร้า</p>
          <Link className="primary" to="/order">
            ไปหน้ารับออเดอร์
          </Link>
        </div>
      </div>
    );

  return (
    <div className="page">
      <div className="v4-channel-bar" role="group" aria-label="ช่องทางการขาย">
        {orderChannels.map((value) => (
          <button
            type="button"
            key={value}
            className={`v4-channel-pill ${value === channel ? "is-active" : ""}`}
            onClick={() => chooseChannel(value)}
          >
            {channelLabels[value]}
          </button>
        ))}
      </div>

      <div className="page-heading">
        <div>
          <p className="eyebrow">
            {editingOrder
              ? `แก้ไข ${editingOrder.queueNumber}`
              : `ตรวจสอบออเดอร์ • ${channelLabels[channel]}`}
          </p>
          <h1>ตะกร้าสินค้า</h1>
        </div>
        <Link className="secondary" to="/order">
          <ArrowLeft size={16} /> กลับหน้ารับออเดอร์
        </Link>
      </div>

      {catalogueError && (
        <p className="validation" role="alert">
          {catalogueAdminErrorMessage(
            catalogueError,
            cataloguePricingUnavailableError,
          )}
        </p>
      )}

      {!items.length ? (
        <div className="empty">
          <ShoppingBag />
          <h2>ยังไม่มีสินค้าในตะกร้า</h2>
          <p>เลือกสินค้าอย่างน้อย 1 รายการก่อนส่งออเดอร์</p>
          <Link className="primary" to="/order">
            เลือกสินค้า
          </Link>
        </div>
      ) : (
        <form className="cart-layout" onSubmit={submit}>
          <section className="cart-items">
            {items.map((item) => (
              <article
                className={`cart-item ${item.validationError ? "invalid-item" : ""}`}
                key={item.id}
              >
                <div className="cart-item-main">
                  <div>
                    <h3>{item.productName}</h3>
                    <CartItemOptions options={item.selectedOptions ?? []} />
                    <ToppingPackagingDetails item={item} />
                    <strong>{money(item.unitPrice)} / ชิ้น</strong>
                    {(item.discountAmount ?? 0) > 0 && (
                      <small className="promo-saving-text">
                        ราคาปกติ {money(item.originalUnitPrice ?? item.unitPrice)}{" "}
                        • ส่วนลดโปร -{money(item.discountAmount ?? 0)}/ชิ้น
                      </small>
                    )}
                    {item.validationError && (
                      <p className="item-error">
                        <AlertTriangle size={14} /> {item.validationError}
                      </p>
                    )}
                  </div>
                  <div className="item-actions">
                    <button
                      type="button"
                      title="แก้ไข"
                      aria-label={`แก้ไข ${item.productName}`}
                      onClick={() => setEditingItem(item)}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      title="ทำสำเนา"
                      aria-label={`ทำสำเนา ${item.productName}`}
                      onClick={() => duplicate(item.id)}
                    >
                      <Copy size={16} />
                    </button>
                    <button
                      type="button"
                      title="ลบ"
                      aria-label={`ลบ ${item.productName}`}
                      className="danger-text"
                      onClick={() => remove(item.id)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
                <div className="cart-item-foot">
                  <div className="quantity">
                    <button
                      type="button"
                      aria-label="ลดจำนวน"
                      onClick={() =>
                        item.quantity === 1
                          ? remove(item.id)
                          : update(item.id, { quantity: item.quantity - 1 })
                      }
                    >
                      <Minus size={16} />
                    </button>
                    <b>{item.quantity}</b>
                    <button
                      type="button"
                      aria-label="เพิ่มจำนวน"
                      onClick={() =>
                        update(item.id, { quantity: item.quantity + 1 })
                      }
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                  <strong>{money(item.unitPrice * item.quantity)}</strong>
                </div>
              </article>
            ))}
          </section>

          <aside className="checkout-card">
            <h2>ข้อมูลออเดอร์</h2>
            <div className="selected-channel-summary">
              <span>ช่องทาง</span>
              <strong>{channelLabels[channel]}</strong>
            </div>
            <label>
              ชื่อลูกค้า <small>(ไม่บังคับ)</small>
              <input
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                placeholder="ลูกค้าทั่วไป"
              />
            </label>
            <fieldset>
              <legend>วิธีชำระเงิน</legend>
              <div className="v4-pay-pills">
                {paymentMethodsForChannel(channel).map((value) => (
                  <button
                    type="button"
                    key={value}
                    className={`v4-pay-pill ${paymentMethod === value ? "is-active" : ""}`}
                    aria-pressed={paymentMethod === value}
                    onClick={() => setPayment(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </fieldset>
            {isPlatform ? (
              <p className="v4-platform-guard">
                ช่องทางแพลตฟอร์มไม่ใช้ส่วนลดท้ายบิล (฿0)
              </p>
            ) : (
              <label>
                ส่วนลดท้ายบิล (บาท)
                <input
                  type="number"
                  min="0"
                  max={totals.subtotal}
                  value={discount}
                  onChange={(event) => setDiscount(Number(event.target.value))}
                />
              </label>
            )}
            <div className="totals">
              <p>
                <span>ยอดสินค้า</span>
                <b>{money(totals.subtotal)}</b>
              </p>
              {totals.discount > 0 && (
                <p>
                  <span>ส่วนลด</span>
                  <b>-{money(totals.discount)}</b>
                </p>
              )}
              <p className="grand">
                <span>ยอดสุทธิ</span>
                <b>{money(totals.total)}</b>
              </p>
            </div>
            {(error ||
              (hasZeroPricePlatformItem
                ? `มีรายการราคา 0฿ บน ${channelLabels[channel]} กรุณาลบหรือเปลี่ยนช่องทาง`
                : "")) && (
              <p className="validation">
                {error ||
                  `มีรายการราคา 0฿ บน ${channelLabels[channel]} กรุณาลบหรือเปลี่ยนช่องทาง`}
              </p>
            )}
            <button
              className="primary large"
              disabled={
                busy || invalidItems.length > 0 || hasZeroPricePlatformItem
              }
            >
              {busy
                ? "กำลังบันทึก…"
                : editingOrder
                  ? "บันทึกการแก้ไข"
                  : "สั่งออเดอร์"}
            </button>
          </aside>
        </form>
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
              channel={channel}
              surchargeChannel={orderSurchargeChannel(editingOrder, channel)}
              availability={toppingAvailability}
              initial={editingItem}
              onClose={() => setEditingItem(null)}
              onSave={(item) => {
                const repriced = priceCartItem(
                  item,
                  product,
                  channel,
                  toppings,
                  toppingAvailability,
                  optionGroups,
                  orderSurchargeChannel(editingOrder, channel),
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
