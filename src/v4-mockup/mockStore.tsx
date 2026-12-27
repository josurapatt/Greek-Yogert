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
  priceCartItem,
  repriceCartItems,
} from "../lib";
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
  type UndoToastState,
  type V4MockupContextValue,
} from "./mockContext";
import {
  createInitialV4Availability,
  createInitialV4CustomerRequests,
  createInitialV4OptionGroups,
  createInitialV4Orders,
  createInitialV4PackagingPricing,
  createInitialV4Products,
  createInitialV4Promotions,
  v4DefaultToppings,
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
  const [optionGroups, setOptionGroups] = useState<OptionGroup[]>(
    createInitialV4OptionGroups,
  );
  const [toppingAvailability, setToppingAvailabilityState] =
    useState<ToppingAvailability>(createInitialV4Availability);
  const [promotions, setPromotions] = useState<PromotionsSettings>(
    createInitialV4Promotions,
  );
  const [packagingPricing, setPackagingPricing] =
    useState<SeparatedPackagingPricing>(createInitialV4PackagingPricing);
  const [orders, setOrders] = useState<ShopOrder[]>(createInitialV4Orders);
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
      repriceCartItems(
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
        ? priceCartItem(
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
        ? priceCartItem(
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
          return priceCartItem(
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

  const submitPosOrder = useCallback((): ShopOrder | null => {
    if (!liveCart.length) return null;
    if (liveCart.some((item) => item.validationError)) {
      showToast("กรุณาแก้ไขรายการที่มีแจ้งเตือนสีแดงก่อนบันทึกออเดอร์");
      return null;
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
      const now = new Date().toISOString();
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                status,
                updatedAt: now,
                ...(status === "completed"
                  ? { completedAt: now }
                  : status === "cancelled"
                    ? { cancelledAt: now }
                    : {}),
              }
            : o,
        ),
      );
      pulseSync();
      const label =
        status === "completed"
          ? `เสิร์ฟคิว ${previous.queueNumber} เรียบร้อย`
          : status === "cancelled"
            ? `ยกเลิกคิว ${previous.queueNumber} แล้ว`
            : `ย้ายคิว ${previous.queueNumber} กลับเข้าคิวทำ`;
      showToast(label, "เลิกทำ", () => {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? previous : o)),
        );
        pulseSync();
      });
    },
    [orders, pulseSync, showToast],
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
      const repriced = repriceCartItems(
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
      const priced = repriceCartItems(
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

  const saveProduct = useCallback(
    (
      product: Product,
      options?: {
        source?: ProductDisabledSource;
        uploadedImageDataUrl?: string | null;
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
      const target = products.find((p) => p.id === productId);
      showToast(
        nextActive
          ? `เปิดขาย "${target?.name ?? productId}" แล้ว`
          : source === "menu"
            ? `ปิดขาย "${target?.name ?? productId}" (ย้ายไปกลุ่มปิดจากเมนูหลัก)`
            : `แจ้งหมดชั่วคราว "${target?.name ?? productId}" (คงตำแหน่งเดิม)`,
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

  const updateOptionChoice = useCallback(
    (groupId: string, choice: OptionChoice) => {
      setOptionGroups((prev) =>
        prev.map((group) =>
          group.id === groupId
            ? {
                ...group,
                choices: group.choices.map((c) =>
                  c.id === choice.id ? choice : c,
                ),
              }
            : group,
        ),
      );
      pulseSync();
      showToast(`อัปเดตตัวเลือก "${choice.name}" แล้ว`);
    },
    [pulseSync, showToast],
  );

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
        setOptionGroups(data.optionGroups as OptionGroup[]);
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
      optionGroups,
      toppings: v4DefaultToppings,
      toppingAvailability,
      promotions,
      packagingPricing,
      orders,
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
      checkedCups,
      toggleCupCheck,
      checkAllOrderCups,
      setOrderStatus,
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
      saveProduct,
      toggleProductActive,
      setToppingAvailability,
      updateOptionChoice,
      updatePromotions,
      updatePackagingPricing,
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
      addToCart,
      approveCustomerRequest,
      autoResetChannel,
      channel,
      checkAllOrderCups,
      checkedCups,
      clearCart,
      customerName,
      customerRequests,
      devUnlocked,
      disableQrIntake,
      dismissToast,
      duplicateCartItem,
      enableQrIntake,
      exportBackupJson,
      grabGpPercent,
      importBackupJson,
      lastBackupAt,
      linemanGpPercent,
      liveCart,
      manualDiscount,
      optionGroups,
      orders,
      packagingPricing,
      paymentMethod,
      productImages,
      products,
      promotions,
      qrDisabledMessage,
      qrDisabledReason,
      qrIntakeEnabled,
      rejectCustomerRequest,
      removeCartItem,
      saveProduct,
      setCartItemQty,
      setChannel,
      setOrderStatus,
      setToppingAvailability,
      showLegacyFields,
      showNotice,
      simulateIncomingQrRequest,
      soundEnabled,
      submitCustomerQrOrder,
      submitPosOrder,
      syncStatus,
      toast,
      toggleCartItemPackaging,
      toggleCupCheck,
      toggleProductActive,
      toppingAvailability,
      triggerUndo,
      updateCartItem,
      updateOptionChoice,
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
