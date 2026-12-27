import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createOrder,
  nextLocalQueue,
  normalizePaymentMethod,
  orderTotals,
} from "../lib";
import { v4PriceCartItem, v4RepriceCartItems } from "./v4OptionHelpers";
import type {
  CartItem,
  CustomerOrderRequest,
  OptionChoice,
  OptionGroup,
  OrderChannel,
  PaymentMethod,
  Product,
  ProductDisabledSource,
  PromotionsSettings,
  SeparatedPackagingPricing,
  ShopOrder,
  StaffPaymentMethod,
  ToppingAvailability,
} from "../types";
import {
  V4MockupContext,
  type CashSettlementRecord,
  type UndoToastState,
  type V4MockupContextValue,
} from "./mockContext";
import {
  createInitialV4Availability,
  createInitialV4Categories,
  createInitialV4ChoiceLibrary,
  createInitialV4CustomerRequests,
  createInitialV4OptionGroupConfigs,
  createInitialV4Orders,
  createInitialV4PackagingPricing,
  createInitialV4ProductCategoryMap,
  createInitialV4Products,
  createInitialV4Promotions,
  materializeV4OptionGroups,
  v4DefaultToppings,
  type V4CategoryItem,
  type V4ChoiceLibraryItem,
  type V4OptionGroupConfig,
} from "./mockData";

function playChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Web Audio may be blocked before user gesture.
  }
}

export function V4MockupProvider({ children }: { children: ReactNode }) {
  const [products, setProducts] = useState<Product[]>(createInitialV4Products);
  const [categories, setCategories] = useState<V4CategoryItem[]>(
    createInitialV4Categories,
  );
  const [productCategoryMap, setProductCategoryMap] = useState<
    Record<string, string>
  >(createInitialV4ProductCategoryMap);
  const [choiceLibrary, setChoiceLibrary] = useState<V4ChoiceLibraryItem[]>(
    createInitialV4ChoiceLibrary,
  );
  const [optionGroupConfigs, setOptionGroupConfigs] = useState<
    V4OptionGroupConfig[]
  >(createInitialV4OptionGroupConfigs);
  const optionGroups = useMemo<OptionGroup[]>(
    () => materializeV4OptionGroups(optionGroupConfigs, choiceLibrary),
    [optionGroupConfigs, choiceLibrary],
  );
  const [toppingAvailability, setToppingAvailabilityState] =
    useState<ToppingAvailability>(createInitialV4Availability);
  const [promotions, setPromotions] = useState<PromotionsSettings>(
    createInitialV4Promotions,
  );
  const [packagingPricing, setPackagingPricing] =
    useState<SeparatedPackagingPricing>(createInitialV4PackagingPricing);
  const [orders, setOrders] = useState<ShopOrder[]>(createInitialV4Orders);
  const [cashSettlements, setCashSettlements] = useState<
    Record<string, CashSettlementRecord>
  >({});
  const [excludedCategoryIds, setExcludedCategoryIds] = useState<string[]>([]);
  const [excludedProductIds, setExcludedProductIds] = useState<string[]>([]);
  const [customerRequests, setCustomerRequests] = useState<
    CustomerOrderRequest[]
  >(createInitialV4CustomerRequests);
  const [productImages, setProductImages] = useState<Record<string, string>>(
    {},
  );

  // POS State
  const [channel, setChannelState] = useState<OrderChannel>("หน้าร้าน");
  const [autoResetChannel, setAutoResetChannel] = useState(true);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("โอน");
  const [manualDiscount, setManualDiscount] = useState(0);
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editingOrderQueueNumber, setEditingOrderQueueNumber] = useState<
    string | null
  >(null);

  // KDS & Undo Toast
  const [checkedCups, setCheckedCups] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [toast, setToast] = useState<UndoToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  // Settings & Preferences
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"online" | "saving">("online");
  const [linemanGpPercent, setLinemanGpPercent] = useState(30);
  const [grabGpPercent, setGrabGpPercent] = useState(30);
  const [qrIntakeEnabled, setQrIntakeEnabled] = useState(true);
  const [qrDisabledReason, setQrDisabledReason] = useState("");
  const [qrDisabledMessage, setQrDisabledMessage] = useState(
    "ขณะนี้คิวหน้าร้านแน่นมาก ปิดรับคำสั่งซื้อออนไลน์ชั่วคราว กรุณาสั่งที่หน้าร้านหรือรอสักครู่",
  );
  const [devUnlocked, setDevUnlocked] = useState(false);
  const [showLegacyFields, setShowLegacyFields] = useState(false);
  const [lastBackupAt, setLastBackupAt] = useState("");

  const pulseSync = useCallback(() => {
    setSyncStatus("saving");
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      setSyncStatus("online");
    }, 650);
  }, []);

  const showToast = useCallback(
    (message: string, undoLabel?: string, onUndo?: () => void) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      const id = Date.now();
      setToast({ id, message, undoLabel, onUndo, expiresAt: id + 5000 });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 5000);
    },
    [],
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const triggerUndo = useCallback(() => {
    if (toast?.onUndo) {
      toast.onUndo();
    }
    dismissToast();
  }, [dismissToast, toast]);

  const showNotice = useCallback(
    (message: string) => showToast(message),
    [showToast],
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  // Reprice cart cleanly whenever channel, products, options, availability, promos, or packaging fee change
  const liveCart = useMemo(
    () =>
      v4RepriceCartItems(
        cart,
        products,
        channel,
        v4DefaultToppings,
        toppingAvailability,
        optionGroups,
        channel,
        promotions,
        undefined,
        packagingPricing,
      ),
    [
      cart,
      channel,
      optionGroups,
      packagingPricing,
      products,
      promotions,
      toppingAvailability,
    ],
  );

  const setChannel = useCallback((nextChannel: OrderChannel) => {
    setChannelState(nextChannel);
    setPaymentMethod((curr) => normalizePaymentMethod(nextChannel, curr));
  }, []);

  const addToCart = useCallback(
    (item: CartItem) => {
      const product = products.find((p) => p.id === item.productId);
      const priced = product
        ? v4PriceCartItem(
            item,
            product,
            channel,
            v4DefaultToppings,
            toppingAvailability,
            optionGroups,
            channel,
            promotions,
            undefined,
            packagingPricing,
          )
        : item;
      setCart((prev) => [...prev, priced]);
      showToast(`เพิ่ม ${item.productName} ลงตะกร้าแล้ว`);
    },
    [
      channel,
      optionGroups,
      packagingPricing,
      products,
      promotions,
      showToast,
      toppingAvailability,
    ],
  );

  const updateCartItem = useCallback(
    (item: CartItem) => {
      const product = products.find((p) => p.id === item.productId);
      const priced = product
        ? v4PriceCartItem(
            item,
            product,
            channel,
            v4DefaultToppings,
            toppingAvailability,
            optionGroups,
            channel,
            promotions,
            undefined,
            packagingPricing,
          )
        : item;
      setCart((prev) => prev.map((row) => (row.id === item.id ? priced : row)));
      showToast(`อัปเดต ${item.productName} แล้ว`);
    },
    [
      channel,
      optionGroups,
      packagingPricing,
      products,
      promotions,
      showToast,
      toppingAvailability,
    ],
  );

  const duplicateCartItem = useCallback(
    (itemId: string) => {
      setCart((prev) => {
        const idx = prev.findIndex((row) => row.id === itemId);
        if (idx < 0) return prev;
        const source = prev[idx];
        const copy: CartItem = {
          ...source,
          id: `cup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          quantity: 1,
        };
        const next = [...prev];
        next.splice(idx + 1, 0, copy);
        return next;
      });
      showToast("ทำซ้ำแก้วแล้ว");
    },
    [showToast],
  );

  const toggleCartItemPackaging = useCallback(
    (itemId: string) => {
      setCart((prev) =>
        prev.map((row) => {
          if (row.id !== itemId) return row;
          const nextPack =
            row.toppingPackaging === "separated" ? "included" : "separated";
          const product = products.find((p) => p.id === row.productId);
          if (!product) return { ...row, toppingPackaging: nextPack };
          return v4PriceCartItem(
            { ...row, toppingPackaging: nextPack },
            product,
            channel,
            v4DefaultToppings,
            toppingAvailability,
            optionGroups,
            channel,
            promotions,
            undefined,
            packagingPricing,
          );
        }),
      );
    },
    [
      channel,
      optionGroups,
      packagingPricing,
      products,
      promotions,
      toppingAvailability,
    ],
  );

  const setCartItemQty = useCallback((itemId: string, qty: number) => {
    setCart((prev) => {
      if (qty <= 0) return prev.filter((row) => row.id !== itemId);
      return prev.map((row) =>
        row.id === itemId
          ? {
              ...row,
              quantity: qty,
              lineTotal: row.unitPrice * qty,
              packagingSurchargeTotal:
                (row.packagingSurchargePerUnit ?? 0) * qty,
            }
          : row,
      );
    });
  }, []);

  const removeCartItem = useCallback((itemId: string) => {
    setCart((prev) => prev.filter((row) => row.id !== itemId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setCustomerName("");
    setManualDiscount(0);
  }, []);

  const startEditingOrder = useCallback(
    (orderId: string) => {
      const target = orders.find((o) => o.id === orderId);
      if (!target) return;
      setChannelState(target.channel);
      setCustomerName(target.customerName);
      setPaymentMethod(normalizePaymentMethod(target.channel, target.paymentMethod));
      setManualDiscount(target.discount || 0);
      setCart(target.items.map((item) => ({ ...item })));
      setEditingOrderId(target.id);
      setEditingOrderQueueNumber(target.queueNumber);
      showToast(`กำลังแก้ไขออเดอร์ ${target.queueNumber}`);
    },
    [orders, showToast],
  );

  const cancelEditingOrder = useCallback(() => {
    setEditingOrderId(null);
    setEditingOrderQueueNumber(null);
    setCart([]);
    setCustomerName("");
    setManualDiscount(0);
  }, []);

  const submitPosOrder = useCallback((): ShopOrder | null => {
    if (!liveCart.length) return null;
    if (liveCart.some((item) => item.validationError)) {
      showToast("กรุณาแก้ไขรายการที่มีแจ้งเตือนสีแดงก่อนบันทึกออเดอร์");
      return null;
    }

    // Update existing order in place when editing
    if (editingOrderId) {
      const existing = orders.find((o) => o.id === editingOrderId);
      if (existing) {
        const totals = orderTotals(liveCart, manualDiscount);
        const originalSubtotal = liveCart.reduce(
          (sum, item) =>
            sum + (item.originalUnitPrice ?? item.unitPrice) * item.quantity,
          0,
        );
        const promoDiscountTotal = liveCart.reduce(
          (sum, item) => sum + (item.discountAmount ?? 0) * item.quantity,
          0,
        );
        const updatedOrder: ShopOrder = {
          ...existing,
          customerName: customerName.trim() || existing.customerName,
          channel,
          paymentMethod: normalizePaymentMethod(channel, paymentMethod),
          items: liveCart.map((i) => ({ ...i })),
          subtotal: totals.subtotal,
          discount: totals.discount,
          total: totals.total,
          originalSubtotal,
          promoDiscountTotal,
          updatedAt: new Date().toISOString(),
        };
        setOrders((prev) =>
          prev.map((o) => (o.id === editingOrderId ? updatedOrder : o)),
        );
        setEditingOrderId(null);
        setEditingOrderQueueNumber(null);
        setCart([]);
        setCustomerName("");
        setManualDiscount(0);
        pulseSync();
        showToast(`บันทึกการแก้ไขออเดอร์ ${updatedOrder.queueNumber} แล้ว`);
        return updatedOrder;
      }
    }

    const { id, queue } = nextLocalQueue(orders);
    const created = createOrder(
      {
        customerName:
          customerName.trim() ||
          (channel === "Lineman"
            ? `LM-${queue.slice(1)}`
            : channel === "Grab"
              ? `GR-${queue.slice(1)}`
              : "ลูกค้าหน้าร้าน"),
        channel,
        paymentMethod: normalizePaymentMethod(channel, paymentMethod),
        items: liveCart,
        discount: manualDiscount,
      },
      id,
      queue,
      "staff-demo",
    );
    setOrders((prev) => [created, ...prev]);
    setCart([]);
    setCustomerName("");
    setManualDiscount(0);
    if (autoResetChannel && channel !== "หน้าร้าน") {
      setChannelState("หน้าร้าน");
      setPaymentMethod("โอน");
    }
    pulseSync();
    if (soundEnabled) playChime();
    showToast(`ส่งคิว ${created.queueNumber} (${created.channel}) แล้ว`);
    return created;
  }, [
    autoResetChannel,
    channel,
    customerName,
    editingOrderId,
    liveCart,
    manualDiscount,
    orders,
    paymentMethod,
    pulseSync,
    showToast,
    soundEnabled,
  ]);

  const toggleCupCheck = useCallback((orderId: string, cupKey: string) => {
    setCheckedCups((prev) => {
      const current = prev[orderId] ?? {};
      return {
        ...prev,
        [orderId]: { ...current, [cupKey]: !current[cupKey] },
      };
    });
  }, []);

  const checkAllOrderCups = useCallback((orderId: string, cupKeys: string[]) => {
    setCheckedCups((prev) => {
      const current = prev[orderId] ?? {};
      const allChecked = cupKeys.every((k) => current[k]);
      const next: Record<string, boolean> = {};
      for (const k of cupKeys) next[k] = !allChecked;
      return { ...prev, [orderId]: next };
    });
  }, []);

  const setOrderStatus = useCallback(
    (orderId: string, status: ShopOrder["status"]) => {
      const previous = orders.find((o) => o.id === orderId);
      if (!previous) return;
      const previousSettlement = cashSettlements[orderId];
      const now = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const next: ShopOrder = { ...o, status, updatedAt: now };
          if (status === "completed") {
            next.completedAt = now;
            delete next.cancelledAt;
          } else if (status === "cancelled") {
            next.cancelledAt = now;
            delete next.completedAt;
          } else {
            delete next.completedAt;
            delete next.cancelledAt;
          }
          return next;
        }),
      );
      if (status === "pending" && previousSettlement) {
        setCashSettlements((prev) => {
          const copy = { ...prev };
          delete copy[orderId];
          return copy;
        });
      }
      pulseSync();
      const label =
        status === "completed"
          ? `เสิร์ฟคิว ${previous.queueNumber} เรียบร้อย`
          : status === "cancelled"
            ? `ยกเลิกคิว ${previous.queueNumber} แล้ว`
            : `นำคิว ${previous.queueNumber} กลับเข้าคิวทำแล้ว`;
      showToast(label, "เลิกทำ", () => {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? previous : o)),
        );
        if (previousSettlement) {
          setCashSettlements((prev) => ({
            ...prev,
            [orderId]: previousSettlement,
          }));
        }
        pulseSync();
      });
    },
    [cashSettlements, orders, pulseSync, showToast],
  );

  const disableQrIntake = useCallback(
    (reason: string, message: string) => {
      setQrIntakeEnabled(false);
      setQrDisabledReason(reason);
      setQrDisabledMessage(message);
      pulseSync();
      showToast("ปิดรับออเดอร์ Customer QR ชั่วคราวแล้ว");
    },
    [pulseSync, showToast],
  );

  const enableQrIntake = useCallback(() => {
    setQrIntakeEnabled(true);
    setQrDisabledReason("");
    pulseSync();
    showToast("เปิดรับออเดอร์ Customer QR แล้ว");
  }, [pulseSync, showToast]);

  const approveCustomerRequest = useCallback(
    (requestId: string, method: StaffPaymentMethod): ShopOrder | null => {
      const req = customerRequests.find((r) => r.id === requestId);
      if (!req || req.status !== "รอร้านยืนยัน") return null;
      const { id, queue } = nextLocalQueue(orders);
      const repriced = v4RepriceCartItems(
        req.items,
        products,
        "หน้าร้าน",
        v4DefaultToppings,
        toppingAvailability,
        optionGroups,
        "customerQr",
        promotions,
        undefined,
        packagingPricing,
      );
      const order = createOrder(
        {
          customerName: req.customerName || "ลูกค้า QR",
          channel: "หน้าร้าน",
          paymentMethod: method,
          items: repriced,
        },
        id,
        queue,
        "staff-demo",
      );
      order.pricingSource = "customerQr";
      const now = new Date().toISOString();
      setOrders((prev) => [order, ...prev]);
      setCustomerRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: "ร้านรับออเดอร์แล้ว",
                confirmedOrderId: order.id,
                queueNumber: order.queueNumber,
                paymentMethod: method,
                confirmedAt: now,
                updatedAt: now,
              }
            : r,
        ),
      );
      pulseSync();
      if (soundEnabled) playChime();
      showToast(
        `อนุมัติคำขอ QR → คิว ${order.queueNumber} (${method})`,
      );
      return order;
    },
    [
      customerRequests,
      optionGroups,
      orders,
      packagingPricing,
      products,
      promotions,
      pulseSync,
      showToast,
      soundEnabled,
      toppingAvailability,
    ],
  );

  const rejectCustomerRequest = useCallback(
    (requestId: string, reason: string) => {
      const now = new Date().toISOString();
      setCustomerRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? {
                ...r,
                status: "ปฏิเสธ",
                rejectionReason: reason.trim() || "วัตถุดิบไม่พอชั่วคราว",
                rejectedAt: now,
                updatedAt: now,
              }
            : r,
        ),
      );
      pulseSync();
      showToast("ปฏิเสธคำขอ Customer QR แล้ว");
    },
    [pulseSync, showToast],
  );

  const submitCustomerQrOrder = useCallback(
    ({
      items,
      customerName: name,
      customerNote: note,
    }: {
      items: CartItem[];
      customerName: string;
      customerNote: string;
    }): CustomerOrderRequest => {
      const priced = v4RepriceCartItems(
        items,
        products,
        "หน้าร้าน",
        v4DefaultToppings,
        toppingAvailability,
        optionGroups,
        "customerQr",
        promotions,
        undefined,
        packagingPricing,
      );
      const totals = orderTotals(priced);
      const now = new Date().toISOString();
      const request: CustomerOrderRequest = {
        schemaVersion: 2,
        id: `req-qr-${Date.now().toString().slice(-4)}`,
        ownerUid: "anon-preview-user",
        status: "รอร้านยืนยัน",
        channel: "หน้าร้าน",
        customerName: name.trim() || "ลูกค้าหน้าร้าน (QR)",
        customerNote: note.trim(),
        items: priced,
        subtotal: totals.subtotal,
        total: totals.total,
        itemCount: priced.reduce((sum, i) => sum + i.quantity, 0),
        createdAt: now,
        updatedAt: now,
      };
      setCustomerRequests((prev) => [request, ...prev]);
      pulseSync();
      if (soundEnabled) playChime();
      showToast(`มีคำขอ QR ใหม่เข้ามา (${request.customerName})`);
      return request;
    },
    [
      optionGroups,
      packagingPricing,
      products,
      promotions,
      pulseSync,
      showToast,
      soundEnabled,
      toppingAvailability,
    ],
  );

  const simulateIncomingQrRequest = useCallback(() => {
    const sampleProduct = products.find((p) => p.id === "apple-ohlala") ?? products[0];
    const item: CartItem = {
      id: `qr-sim-${Date.now()}`,
      productId: sampleProduct.id,
      productName: sampleProduct.name,
      basePrice: sampleProduct.price,
      selectedOptions: sampleProduct.optionMode === "granola" ? ["น้ำผึ้ง"] : [],
      selectedOptionIds: sampleProduct.optionMode === "granola" ? ["น้ำผึ้ง"] : [],
      quantity: 1,
      unitPrice: sampleProduct.price,
      toppingPackaging: "separated",
    };
    const names = ["น้องมิ้นท์", "คุณก้อง", "พี่แนน", "คุณบีม"];
    return submitCustomerQrOrder({
      items: [item],
      customerName: names[customerRequests.length % names.length],
      customerNote: "รับหน้าร้านครับ/ค่ะ (จำลอง QR)",
    });
  }, [customerRequests.length, products, submitCustomerQrOrder]);

  const completeOrderWithCash = useCallback(
    (orderId: string, cashDue: number, cashReceived: number) => {
      const previous = orders.find((o) => o.id === orderId);
      if (!previous) return;
      const now = new Date().toISOString();
      const cashChange = Math.max(0, cashReceived - cashDue);
      const settlement: CashSettlementRecord = {
        cashDue,
        cashReceived,
        cashChange,
      };
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? { ...o, status: "completed", updatedAt: now, completedAt: now }
            : o,
        ),
      );
      setCashSettlements((prev) => ({ ...prev, [orderId]: settlement }));
      pulseSync();
      showToast(
        `ปิดคิว ${previous.queueNumber} · รับ ฿${cashReceived.toLocaleString()} · ทอน ฿${cashChange.toLocaleString()}`,
        "เลิกทำ",
        () => {
          setOrders((prev) =>
            prev.map((o) => (o.id === orderId ? previous : o)),
          );
          setCashSettlements((prev) => {
            const copy = { ...prev };
            delete copy[orderId];
            return copy;
          });
          pulseSync();
        },
      );
    },
    [orders, pulseSync, showToast],
  );

  const addCategory = useCallback(
    (name: string): V4CategoryItem | null => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const id = `cat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const item: V4CategoryItem = { id, name: trimmed };
      setCategories((prev) => [...prev, item]);
      pulseSync();
      showToast(`เพิ่มหมวดหมู่ "${trimmed}" แล้ว`);
      return item;
    },
    [pulseSync, showToast],
  );

  const renameCategory = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setCategories((prev) =>
        prev.map((cat) => (cat.id === id ? { ...cat, name: trimmed } : cat)),
      );
      pulseSync();
    },
    [pulseSync],
  );

  const reorderCategory = useCallback(
    (id: string, direction: "up" | "down") => {
      setCategories((prev) => {
        const idx = prev.findIndex((c) => c.id === id);
        if (idx < 0) return prev;
        const nextIdx = direction === "up" ? idx - 1 : idx + 1;
        if (nextIdx < 0 || nextIdx >= prev.length) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(idx, 1);
        copy.splice(nextIdx, 0, moved);
        return copy;
      });
      pulseSync();
    },
    [pulseSync],
  );

  const deleteCategory = useCallback(
    (id: string): { ok: boolean; error?: string } => {
      const count = products.filter(
        (p) => productCategoryMap[p.id] === id,
      ).length;
      if (count > 0) {
        return {
          ok: false,
          error: `ไม่สามารถลบได้ เนื่องจากยังมีเมนู ${count} รายการอยู่ในหมวดหมู่นี้`,
        };
      }
      setCategories((prev) => prev.filter((c) => c.id !== id));
      setExcludedCategoryIds((prev) => prev.filter((cid) => cid !== id));
      pulseSync();
      showToast("ลบหมวดหมู่เรียบร้อย");
      return { ok: true };
    },
    [productCategoryMap, products, pulseSync, showToast],
  );

  const saveProduct = useCallback(
    (
      product: Product,
      options?: {
        source?: ProductDisabledSource;
        uploadedImageDataUrl?: string | null;
        categoryId?: string;
      },
    ) => {
      const normalized: Product = {
        ...product,
        disabledSource: product.active
          ? null
          : (product.disabledSource ?? options?.source ?? "menu"),
      };
      setProducts((prev) => {
        const exists = prev.some((p) => p.id === normalized.id);
        return exists
          ? prev.map((p) => (p.id === normalized.id ? normalized : p))
          : [...prev, normalized];
      });
      if (options?.categoryId) {
        setProductCategoryMap((prev) => ({
          ...prev,
          [normalized.id]: options.categoryId as string,
        }));
      }
      if (options?.uploadedImageDataUrl === null) {
        setProductImages((prev) => {
          const copy = { ...prev };
          delete copy[normalized.id];
          return copy;
        });
      } else if (options?.uploadedImageDataUrl) {
        setProductImages((prev) => ({
          ...prev,
          [normalized.id]: options.uploadedImageDataUrl as string,
        }));
      }
      pulseSync();
      showToast(`บันทึกเมนู "${normalized.name}" แล้ว`);
    },
    [pulseSync, showToast],
  );

  const toggleProductActive = useCallback(
    (
      productId: string,
      nextActive: boolean,
      source: ProductDisabledSource,
    ) => {
      const target = products.find((p) => p.id === productId);
      const prevActive = target?.active ?? true;
      const prevDisabledSource = target?.disabledSource ?? null;

      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId
            ? {
                ...p,
                active: nextActive,
                disabledSource: nextActive ? null : source,
              }
            : p,
        ),
      );
      pulseSync();
      showToast(
        nextActive
          ? `เปิดขาย "${target?.name ?? productId}" อีกครั้งแล้ว`
          : source === "menu"
            ? `ยกเลิกขาย "${target?.name ?? productId}" (ย้ายไปกลุ่มปิดจากเมนูหลัก)`
            : `แจ้งหมด "${target?.name ?? productId}" (คงตำแหน่งเดิม)`,
        "เลิกทำ",
        () => {
          setProducts((prev) =>
            prev.map((p) =>
              p.id === productId
                ? {
                    ...p,
                    active: prevActive,
                    disabledSource: prevDisabledSource,
                  }
                : p,
            ),
          );
          pulseSync();
        },
      );
    },
    [products, pulseSync, showToast],
  );

  const setToppingAvailability = useCallback(
    (availabilityId: string, available: boolean) => {
      setToppingAvailabilityState((prev) => ({
        ...prev,
        [availabilityId]: available,
      }));
      pulseSync();
    },
    [pulseSync],
  );

  const addOptionGroup = useCallback(
    (group: OptionGroup) => {
      const { choices, ...rest } = group;
      const memberChoiceIds = choices.map((c) => c.id);
      if (choices.length > 0) {
        setChoiceLibrary((prev) => {
          const existing = new Set(prev.map((c) => c.id));
          const additions = choices.filter((c) => !existing.has(c.id));
          return additions.length ? [...prev, ...additions] : prev;
        });
      }
      setOptionGroupConfigs((prev) => [...prev, { ...rest, memberChoiceIds }]);
      pulseSync();
      showToast(`เพิ่มกลุ่มตัวเลือก "${group.displayName}" แล้ว`);
    },
    [pulseSync, showToast],
  );

  const updateOptionGroup = useCallback(
    (group: OptionGroup) => {
      const { choices: _choices, ...rest } = group;
      void _choices;
      setOptionGroupConfigs((prev) =>
        prev.map((g) =>
          g.id === group.id
            ? { ...rest, memberChoiceIds: g.memberChoiceIds }
            : g,
        ),
      );
      pulseSync();
      showToast(`บันทึกกลุ่มตัวเลือก "${group.displayName}" แล้ว`);
    },
    [pulseSync, showToast],
  );

  const toggleOptionGroupActive = useCallback(
    (groupId: string, active: boolean) => {
      setOptionGroupConfigs((prev) =>
        prev.map((g) => (g.id === groupId ? { ...g, active } : g)),
      );
      pulseSync();
      showToast(active ? "กู้คืนกลุ่มตัวเลือกแล้ว" : "เก็บถาวรกลุ่มตัวเลือกแล้ว");
    },
    [pulseSync, showToast],
  );

  const createLibraryChoice = useCallback(
    (choice: OptionChoice) => {
      const availId = choice.availabilityId ?? choice.id;
      setChoiceLibrary((prev) => [
        ...prev,
        {
          ...choice,
          displayOrder: prev.length,
        },
      ]);
      setToppingAvailabilityState((prev) => ({ ...prev, [availId]: true }));
      pulseSync();
      showToast(`เพิ่ม "${choice.name}" ลงคลังตัวเลือกแล้ว`);
    },
    [pulseSync, showToast],
  );

  const updateLibraryChoice = useCallback(
    (choice: OptionChoice) => {
      setChoiceLibrary((prev) =>
        prev.map((c) =>
          c.id === choice.id
            ? { ...choice, displayOrder: c.displayOrder }
            : c,
        ),
      );
      pulseSync();
      showToast(`อัปเดตตัวเลือก "${choice.name}" แล้ว`);
    },
    [pulseSync, showToast],
  );

  const toggleArchiveLibraryChoice = useCallback(
    (choiceId: string, active: boolean) => {
      const target = choiceLibrary.find((c) => c.id === choiceId);
      const prevActive = target?.active ?? true;
      setChoiceLibrary((prev) =>
        prev.map((c) => (c.id === choiceId ? { ...c, active } : c)),
      );
      pulseSync();
      showToast(
        active
          ? `กู้คืน "${target?.name ?? choiceId}" แล้ว`
          : `เก็บถาวร "${target?.name ?? choiceId}" แล้ว`,
        "เลิกทำ",
        () => {
          setChoiceLibrary((prev) =>
            prev.map((c) =>
              c.id === choiceId ? { ...c, active: prevActive } : c,
            ),
          );
          pulseSync();
        },
      );
    },
    [choiceLibrary, pulseSync, showToast],
  );

  const setGroupMembers = useCallback(
    (groupId: string, memberChoiceIds: string[]) => {
      const group = optionGroupConfigs.find((g) => g.id === groupId);
      if (!group) return;
      const prevIds = [...group.memberChoiceIds];
      const nextIds = Array.from(new Set(memberChoiceIds));
      setOptionGroupConfigs((prev) =>
        prev.map((g) =>
          g.id === groupId ? { ...g, memberChoiceIds: nextIds } : g,
        ),
      );
      pulseSync();
      showToast(
        `อัปเดตสมาชิกกลุ่ม "${group.displayName}" (${nextIds.length} รายการ)`,
        "เลิกทำ",
        () => {
          setOptionGroupConfigs((prev) =>
            prev.map((g) =>
              g.id === groupId ? { ...g, memberChoiceIds: prevIds } : g,
            ),
          );
          pulseSync();
        },
      );
    },
    [optionGroupConfigs, pulseSync, showToast],
  );

  const unlinkChoiceFromGroup = useCallback(
    (groupId: string, choiceId: string) => {
      const group = optionGroupConfigs.find((g) => g.id === groupId);
      const choice = choiceLibrary.find((c) => c.id === choiceId);
      if (!group) return;
      const prevIds = [...group.memberChoiceIds];
      setOptionGroupConfigs((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? {
                ...g,
                memberChoiceIds: g.memberChoiceIds.filter(
                  (id) => id !== choiceId,
                ),
              }
            : g,
        ),
      );
      pulseSync();
      showToast(
        `นำ "${choice?.name ?? choiceId}" ออกจาก "${group.displayName}" แล้ว (ยังอยู่ในคลัง)`,
        "เลิกทำ",
        () => {
          setOptionGroupConfigs((prev) =>
            prev.map((g) =>
              g.id === groupId ? { ...g, memberChoiceIds: prevIds } : g,
            ),
          );
          pulseSync();
        },
      );
    },
    [choiceLibrary, optionGroupConfigs, pulseSync, showToast],
  );

  const addOptionChoice = useCallback(
    (groupId: string, choice: OptionChoice) => {
      createLibraryChoice(choice);
      setOptionGroupConfigs((prev) =>
        prev.map((g) =>
          g.id === groupId && !g.memberChoiceIds.includes(choice.id)
            ? { ...g, memberChoiceIds: [...g.memberChoiceIds, choice.id] }
            : g,
        ),
      );
    },
    [createLibraryChoice],
  );

  const updateOptionChoice = useCallback(
    (_groupId: string, choice: OptionChoice) => {
      updateLibraryChoice(choice);
    },
    [updateLibraryChoice],
  );

  const toggleOptionChoiceActive = useCallback(
    (_groupId: string, choiceId: string, active: boolean) => {
      toggleArchiveLibraryChoice(choiceId, active);
    },
    [toggleArchiveLibraryChoice],
  );

  // Part B: iPad Card Reorder Actions (all with 5s Undo Toast)
  const reorderProducts = useCallback(
    (orderedVisibleIds: string[]) => {
      const prevProducts = [...products];
      setProducts((prev) => {
        const idSet = new Set(orderedVisibleIds);
        const byId = new Map(prev.map((p) => [p.id, p]));
        const slots: number[] = [];
        prev.forEach((p, idx) => {
          if (idSet.has(p.id)) slots.push(idx);
        });
        if (slots.length !== orderedVisibleIds.length) return prev;
        const next = [...prev];
        slots.forEach((slotIdx, orderIdx) => {
          const item = byId.get(orderedVisibleIds[orderIdx]);
          if (item) next[slotIdx] = item;
        });
        return next;
      });
      pulseSync();
      showToast("บันทึกลำดับเมนูแล้ว", "เลิกทำ", () => {
        setProducts(prevProducts);
        pulseSync();
      });
    },
    [products, pulseSync, showToast],
  );

  const reorderLibraryChoices = useCallback(
    (orderedVisibleIds: string[]) => {
      const prevLibrary = [...choiceLibrary];
      setChoiceLibrary((prev) => {
        const idSet = new Set(orderedVisibleIds);
        const byId = new Map(prev.map((c) => [c.id, c]));
        const slots: number[] = [];
        prev.forEach((c, idx) => {
          if (idSet.has(c.id)) slots.push(idx);
        });
        if (slots.length !== orderedVisibleIds.length) return prev;
        const next = [...prev];
        slots.forEach((slotIdx, orderIdx) => {
          const item = byId.get(orderedVisibleIds[orderIdx]);
          if (item) next[slotIdx] = item;
        });
        return next.map((c, idx) => ({ ...c, displayOrder: idx }));
      });
      pulseSync();
      showToast("บันทึกลำดับคลังตัวเลือกแล้ว", "เลิกทำ", () => {
        setChoiceLibrary(prevLibrary);
        pulseSync();
      });
    },
    [choiceLibrary, pulseSync, showToast],
  );

  const reorderOptionGroups = useCallback(
    (orderedGroupIds: string[]) => {
      const prevConfigs = [...optionGroupConfigs];
      setOptionGroupConfigs((prev) => {
        const idSet = new Set(orderedGroupIds);
        const byId = new Map(prev.map((g) => [g.id, g]));
        const slots: number[] = [];
        prev.forEach((g, idx) => {
          if (idSet.has(g.id)) slots.push(idx);
        });
        if (slots.length !== orderedGroupIds.length) return prev;
        const next = [...prev];
        slots.forEach((slotIdx, orderIdx) => {
          const item = byId.get(orderedGroupIds[orderIdx]);
          if (item) next[slotIdx] = item;
        });
        return next.map((g, idx) => ({ ...g, displayOrder: (idx + 1) * 10 }));
      });
      pulseSync();
      showToast("บันทึกลำดับกลุ่มตัวเลือกแล้ว", "เลิกทำ", () => {
        setOptionGroupConfigs(prevConfigs);
        pulseSync();
      });
    },
    [optionGroupConfigs, pulseSync, showToast],
  );

  const reorderGroupMembers = useCallback(
    (groupId: string, orderedChoiceIds: string[]) => {
      const target = optionGroupConfigs.find((g) => g.id === groupId);
      if (!target) return;
      const prevIds = [...target.memberChoiceIds];
      setOptionGroupConfigs((prev) =>
        prev.map((g) => {
          if (g.id !== groupId) return g;
          const idSet = new Set(orderedChoiceIds);
          const slots: number[] = [];
          g.memberChoiceIds.forEach((id, idx) => {
            if (idSet.has(id)) slots.push(idx);
          });
          if (slots.length !== orderedChoiceIds.length) return g;
          const next = [...g.memberChoiceIds];
          slots.forEach((slotIdx, orderIdx) => {
            next[slotIdx] = orderedChoiceIds[orderIdx];
          });
          return { ...g, memberChoiceIds: next };
        }),
      );
      pulseSync();
      showToast(
        `บันทึกลำดับสมาชิกในกลุ่ม "${target.displayName}" แล้ว`,
        "เลิกทำ",
        () => {
          setOptionGroupConfigs((prev) =>
            prev.map((g) =>
              g.id === groupId ? { ...g, memberChoiceIds: prevIds } : g,
            ),
          );
          pulseSync();
        },
      );
    },
    [optionGroupConfigs, pulseSync, showToast],
  );

  const toggleExcludedCategory = useCallback((categoryId: string) => {
    setExcludedCategoryIds((prev) =>
      prev.includes(categoryId)
        ? prev.filter((id) => id !== categoryId)
        : [...prev, categoryId],
    );
  }, []);

  const toggleExcludedProduct = useCallback((productId: string) => {
    setExcludedProductIds((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [...prev, productId],
    );
  }, []);

  const resetReportExclusions = useCallback(() => {
    setExcludedCategoryIds([]);
    setExcludedProductIds([]);
  }, []);

  const updatePromotions = useCallback(
    (next: PromotionsSettings) => {
      setPromotions({ ...next, updatedAt: new Date().toISOString() });
      pulseSync();
      showToast("บันทึกการตั้งค่าโปรโมชั่นแล้ว");
    },
    [pulseSync, showToast],
  );

  const updatePackagingPricing = useCallback(
    (next: SeparatedPackagingPricing) => {
      setPackagingPricing({ ...next, updatedAt: new Date().toISOString() });
      pulseSync();
      showToast("บันทึกราคาแยกท็อปปิ้งต่อช่องทางแล้ว");
    },
    [pulseSync, showToast],
  );

  const exportBackupJson = useCallback(() => {
    const createdAt = new Date().toISOString();
    setLastBackupAt(createdAt);
    return JSON.stringify(
      {
        version: 2,
        source: "v4-mockup-in-memory",
        createdAt,
        products,
        optionGroups,
        promotions,
        packagingPricing,
        toppingAvailability,
        orders,
      },
      null,
      2,
    );
  }, [
    optionGroups,
    orders,
    packagingPricing,
    products,
    promotions,
    toppingAvailability,
  ]);

  const importBackupJson = useCallback(
    (raw: unknown): { ok: boolean; message: string } => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return { ok: false, message: "รูปแบบไฟล์ JSON ไม่ถูกต้อง" };
      }
      const data = raw as Record<string, unknown>;
      if (!Array.isArray(data.products)) {
        return { ok: false, message: "ไม่พบรายการสินค้า (products) ในไฟล์สำรอง" };
      }
      setProducts(data.products as Product[]);
      if (Array.isArray(data.optionGroups)) {
        const importedGroups = data.optionGroups as OptionGroup[];
        const byId = new Map<string, OptionChoice>();
        for (const g of importedGroups) {
          for (const c of g.choices) {
            if (!byId.has(c.id)) byId.set(c.id, c);
          }
        }
        setChoiceLibrary(Array.from(byId.values()));
        setOptionGroupConfigs(
          importedGroups.map(({ choices, ...rest }) => ({
            ...rest,
            memberChoiceIds: choices.map((c) => c.id),
          })),
        );
      }
      if (data.promotions && typeof data.promotions === "object") {
        setPromotions(data.promotions as PromotionsSettings);
      }
      if (data.packagingPricing && typeof data.packagingPricing === "object") {
        setPackagingPricing(data.packagingPricing as SeparatedPackagingPricing);
      }
      if (Array.isArray(data.orders)) {
        setOrders(data.orders as ShopOrder[]);
      }
      pulseSync();
      showToast("กู้คืนข้อมูลสำรองลงหน่วยความจำเรียบร้อย");
      return { ok: true, message: "กู้คืนข้อมูลสำรองเรียบร้อย (เฉพาะ Mockup ในหน่วยความจำ)" };
    },
    [pulseSync, showToast],
  );

  const value = useMemo<V4MockupContextValue>(
    () => ({
      products,
      categories,
      productCategoryMap,
      choiceLibrary,
      optionGroupConfigs,
      optionGroups,
      toppings: v4DefaultToppings,
      toppingAvailability,
      promotions,
      packagingPricing,
      orders,
      cashSettlements,
      customerRequests,
      productImages,
      channel,
      setChannel,
      autoResetChannel,
      setAutoResetChannel,
      cart: liveCart,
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
      startEditingOrder,
      cancelEditingOrder,
      checkedCups,
      toggleCupCheck,
      checkAllOrderCups,
      setOrderStatus,
      completeOrderWithCash,
      toast,
      dismissToast,
      triggerUndo,
      showNotice,
      qrIntakeEnabled,
      qrDisabledReason,
      qrDisabledMessage,
      disableQrIntake,
      enableQrIntake,
      approveCustomerRequest,
      rejectCustomerRequest,
      simulateIncomingQrRequest,
      submitCustomerQrOrder,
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
      excludedCategoryIds,
      excludedProductIds,
      toggleExcludedCategory,
      toggleExcludedProduct,
      resetReportExclusions,
      soundEnabled,
      setSoundEnabled,
      syncStatus,
      linemanGpPercent,
      setLinemanGpPercent,
      grabGpPercent,
      setGrabGpPercent,
      devUnlocked,
      setDevUnlocked,
      showLegacyFields,
      setShowLegacyFields,
      lastBackupAt,
      exportBackupJson,
      importBackupJson,
    }),
    [
      addCategory,
      addOptionChoice,
      addOptionGroup,
      addToCart,
      approveCustomerRequest,
      autoResetChannel,
      cancelEditingOrder,
      cashSettlements,
      categories,
      channel,
      checkAllOrderCups,
      checkedCups,
      choiceLibrary,
      clearCart,
      completeOrderWithCash,
      createLibraryChoice,
      customerName,
      customerRequests,
      deleteCategory,
      devUnlocked,
      disableQrIntake,
      dismissToast,
      duplicateCartItem,
      editingOrderId,
      editingOrderQueueNumber,
      enableQrIntake,
      excludedCategoryIds,
      excludedProductIds,
      exportBackupJson,
      grabGpPercent,
      importBackupJson,
      lastBackupAt,
      linemanGpPercent,
      liveCart,
      manualDiscount,
      optionGroupConfigs,
      optionGroups,
      orders,
      packagingPricing,
      paymentMethod,
      productCategoryMap,
      productImages,
      products,
      promotions,
      qrDisabledMessage,
      qrDisabledReason,
      qrIntakeEnabled,
      rejectCustomerRequest,
      removeCartItem,
      renameCategory,
      reorderCategory,
      reorderGroupMembers,
      reorderLibraryChoices,
      reorderOptionGroups,
      reorderProducts,
      resetReportExclusions,
      saveProduct,
      setCartItemQty,
      setChannel,
      setGroupMembers,
      setOrderStatus,
      setToppingAvailability,
      showLegacyFields,
      showNotice,
      simulateIncomingQrRequest,
      soundEnabled,
      startEditingOrder,
      submitCustomerQrOrder,
      submitPosOrder,
      syncStatus,
      toast,
      toggleArchiveLibraryChoice,
      toggleCartItemPackaging,
      toggleCupCheck,
      toggleExcludedCategory,
      toggleExcludedProduct,
      toggleOptionChoiceActive,
      toggleOptionGroupActive,
      toggleProductActive,
      toppingAvailability,
      triggerUndo,
      unlinkChoiceFromGroup,
      updateCartItem,
      updateLibraryChoice,
      updateOptionChoice,
      updateOptionGroup,
      updatePackagingPricing,
      updatePromotions,
    ],
  );

  return (
    <V4MockupContext.Provider value={value}>
      {children}
    </V4MockupContext.Provider>
  );
}
