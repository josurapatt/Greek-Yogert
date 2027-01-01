/* oxlint-disable react/only-export-components -- providers and their typed hooks intentionally share this module */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import { auth, db, firebaseReady } from "./firebase";
import { runtimeConfig } from "@runtime-config";
import {
  defaultProducts,
  mergeProducts,
  normalizeProduct,
  toppings,
} from "./data";
import { toFirestoreData } from "./firestoreData";
import {
  canManageCustomerOrdering,
  isAuthorizedStaffDocument,
  unauthorizedStaffMessage,
} from "./staffAuthorization";
import { removeCustomerRequest } from "./customerRequests";
import {
  buildPublicProjection,
  publicProjectionWritePlan,
  publicProjectionControlId,
  publicProjectionSchemaVersion,
  type PublicProjection,
} from "./publicProjection";
import {
  fallbackOptionGroups,
  mergeOptionGroupsWithFallback,
  normalizeOptionGroup,
  normalizeProductOptionGroupAssignments,
} from "./optionCatalogue";
import {
  readPrivateOptionGroups,
  subscribePrivateOptionGroups,
  writePrivateOptionGroup,
} from "./optionCatalogueRepository";
import {
  assertCatalogueControlUnchanged,
  catalogueControlVersion,
  prepareCatalogueForBackupRestore,
  prepareOptionGroupSave,
  prepareProductCatalogueSave,
  sameOptionGroup,
} from "./catalogueAdmin";
import {
  getOrderById,
  subscribePendingCustomerRequests,
  subscribePendingOrders,
} from "./staffFirestore";
import { subscribeProductImages } from "./productImages";
import {
  CATALOGUE_WRITE_TIMEOUT_MS,
  createSerialQueue,
  type SerialQueueTaskContext,
} from "./utils/asyncQueue";
import {
  DEFAULT_PROMOTIONS_SETTINGS,
  normalizePromotionsSettings,
} from "./utils/discountPricing";
import {
  applyCartItemUpdate,
  businessDate,
  createOrder,
  DEFAULT_PACKAGING_PRICING,
  nextLocalQueue,
  normalizeOrderItemsForSave,
  normalizePackagingPricing,
  normalizeToppingPackaging,
  orderTotals,
  prepareOrderItems,
  repriceCartItems,
  orderSurchargeChannel,
  validatePaymentMethod,
} from "./lib";
import type {
  CartItem,
  CustomerOrderRequest,
  OrderChannel,
  OrderDraft,
  OptionGroup,
  Product,
  PromotionsSettings,
  SeparatedPackagingPricing,
  ShopOrder,
  ToppingAvailability,
} from "./types";

interface SessionUser {
  uid: string;
  email: string;
  isAnonymous?: boolean;
  canManageCustomerOrdering?: boolean;
}

interface AuthValue {
  user: SessionUser | null;
  loading: boolean;
  isDemo: boolean;
  isAnonymous: boolean;
  authorizationError: string;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
}
const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(() => {
    const email = localStorage.getItem("gym-demo-email");
    return !firebaseReady && email ? { uid: "demo-user", email } : null;
  });
  const [loading, setLoading] = useState(firebaseReady);
  const [authorizationError, setAuthorizationError] = useState("");
  useEffect(() => {
    if (!auth) return;
    const firebaseAuth = auth;
    let active = true;
    let seq = 0;
    const unsubscribe = onAuthStateChanged(firebaseAuth, (account) => {
      const currentSeq = ++seq;
      const isCurrent = () => active && currentSeq === seq;
      void (async () => {
        if (!isCurrent()) return;
        if (!account) {
          setUser(null);
          setLoading(false);
          return;
        }
        if (account.isAnonymous) {
          setUser({
            uid: account.uid,
            email: account.email ?? "",
            isAnonymous: account.isAnonymous,
          });
          setLoading(false);
          return;
        }
        if (!db) {
          setUser(null);
          setAuthorizationError("ไม่สามารถตรวจสอบสิทธิ์พนักงานได้");
          await signOut(firebaseAuth);
          if (!isCurrent()) return;
          setLoading(false);
          return;
        }
        try {
          const authorization = await getDoc(doc(db, "users", account.uid));
          if (!isCurrent()) return;
          const data = authorization.data();
          if (isAuthorizedStaffDocument(data)) {
            setAuthorizationError("");
            setUser({
              uid: account.uid,
              email: account.email ?? "",
              isAnonymous: false,
              canManageCustomerOrdering: canManageCustomerOrdering(data),
            });
            return;
          }
          setAuthorizationError(unauthorizedStaffMessage);
          if (!isCurrent()) return;
          await signOut(firebaseAuth);
        } catch {
          if (!isCurrent()) return;
          setUser(null);
          setAuthorizationError("ไม่สามารถตรวจสอบสิทธิ์พนักงานได้");
          if (!isCurrent()) return;
          await signOut(firebaseAuth);
        } finally {
          if (isCurrent()) setLoading(false);
        }
      })();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);
  const login = useCallback(async (email: string, password: string) => {
    setAuthorizationError("");
    if (auth) {
      await signInWithEmailAndPassword(auth, email, password);
      return;
    }
    if (!email.trim() || password.length < 6)
      throw new Error("กรุณากรอกอีเมลและรหัสผ่านอย่างน้อย 6 ตัวอักษร");
    localStorage.setItem("gym-demo-email", email.trim());
    setUser({ uid: "demo-user", email: email.trim() });
  }, []);
  const logout = useCallback(async () => {
    if (auth) await signOut(auth);
    localStorage.removeItem("gym-demo-email");
    setUser(null);
  }, []);
  const value = useMemo<AuthValue>(
    () => ({
      user,
      loading,
      isDemo: !firebaseReady,
      isAnonymous: Boolean(user?.isAnonymous),
      authorizationError,
      login,
      logout,
    }),
    [user, loading, authorizationError, login, logout],
  );
  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider missing");
  return value;
}

interface DataValue {
  products: Product[];
  optionGroups: OptionGroup[];
  promotions: PromotionsSettings;
  packagingPricing: SeparatedPackagingPricing;
  catalogueError: string;
  syncError?: string;
  orders: ShopOrder[];
  customerRequests: CustomerOrderRequest[];
  toppingAvailability: ToppingAvailability;
  loading: boolean;
  isSaving?: boolean;
  queueIncomplete: boolean;
  customerRequestsIncomplete: boolean;
  dismissCustomerRequest(id: string): void;
  submitOrder(draft: OrderDraft): Promise<ShopOrder>;
  replaceOrder(
    id: string,
    draft: OrderDraft,
    existingOrder?: ShopOrder,
  ): Promise<void>;
  setOrderStatus(id: string, status: ShopOrder["status"]): Promise<void>;
  saveProduct(product: Product): Promise<void>;
  saveOptionGroup(
    group: OptionGroup,
    previous?: OptionGroup,
  ): Promise<OptionGroup | void>;
  savePromotions(next: PromotionsSettings): Promise<void>;
  savePackagingPricing(next: SeparatedPackagingPricing): Promise<void>;
  setToppingAvailability(id: string, available: boolean): Promise<void>;
  importBackup(data: {
    products: Product[];
    orders: ShopOrder[];
    optionGroups?: OptionGroup[];
    promotions?: PromotionsSettings;
    packagingPricing?: SeparatedPackagingPricing;
  }): Promise<void>;
}

const VALID_ORDER_STATUSES = new Set<ShopOrder["status"]>([
  "pending",
  "completed",
  "cancelled",
]);

function isPlainObjectRecord(
  value: unknown,
): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function validateBackupOrders(orders: unknown[]): ShopOrder[] {
  const seenIds = new Set<string>();
  const validated: ShopOrder[] = [];
  for (let index = 0; index < orders.length; index += 1) {
    const raw = orders[index];
    const orderError = (reason?: string) =>
      new Error(
        `ข้อมูลออเดอร์ในไฟล์สำรองไม่ถูกต้อง (รายการที่ ${index + 1}${reason ? `: ${reason}` : ""})`,
      );
    if (!isPlainObjectRecord(raw)) throw orderError("รูปแบบไม่ใช่ object");
    if (
      typeof raw.id !== "string" ||
      raw.id.length === 0 ||
      raw.id.includes("/")
    )
      throw orderError("id ไม่ถูกต้อง");
    if (seenIds.has(raw.id)) throw orderError("id ซ้ำกัน");
    seenIds.add(raw.id);
    if (typeof raw.queueNumber !== "string" || raw.queueNumber.length === 0)
      throw orderError("queueNumber ไม่ถูกต้อง");
    if (
      typeof raw.businessDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(raw.businessDate)
    )
      throw orderError("businessDate ไม่ถูกต้อง");
    if (typeof raw.customerName !== "string")
      throw orderError("customerName ไม่ถูกต้อง");
    if (
      typeof raw.status !== "string" ||
      !VALID_ORDER_STATUSES.has(raw.status as ShopOrder["status"])
    )
      throw orderError("status ไม่ถูกต้อง");
    if (
      !Array.isArray(raw.items) ||
      raw.items.length === 0 ||
      raw.items.some((item) => !isPlainObjectRecord(item))
    )
      throw orderError("items ไม่ถูกต้อง");
    if (typeof raw.subtotal !== "number" || !Number.isFinite(raw.subtotal))
      throw orderError("subtotal ไม่ถูกต้อง");
    if (typeof raw.discount !== "number" || !Number.isFinite(raw.discount))
      throw orderError("discount ไม่ถูกต้อง");
    if (
      typeof raw.total !== "number" ||
      !Number.isFinite(raw.total) ||
      raw.total < 0
    )
      throw orderError("total ไม่ถูกต้อง");
    if (typeof raw.createdAt !== "string" || raw.createdAt.length === 0)
      throw orderError("createdAt ไม่ถูกต้อง");
    try {
      toFirestoreData(raw);
    } catch {
      throw orderError("ข้อมูลมีค่า undefined ใน array");
    }
    validated.push(raw as unknown as ShopOrder);
  }
  return validated;
}

export function deriveBackupCounterSequences(
  orders: ShopOrder[],
): Map<string, number> {
  const maxByDate = new Map<string, number>();
  for (const order of orders) {
    const queueMatch = order.queueNumber.match(/^[Qq](\d+)$/);
    const idMatch = queueMatch ? null : order.id.match(/-(\d+)$/);
    const rawDigits = queueMatch?.[1] ?? idMatch?.[1];
    if (!rawDigits) continue;
    const seq = Number.parseInt(rawDigits, 10);
    if (!Number.isInteger(seq) || seq <= 0) continue;
    const current = maxByDate.get(order.businessDate) ?? 0;
    if (seq > current) maxByDate.set(order.businessDate, seq);
  }
  return maxByDate;
}

const DataContext = createContext<DataValue | null>(null);
const PRODUCTS_KEY = "gym-products-v1";
const ORDERS_KEY = "gym-orders-v1";
const TOPPING_AVAILABILITY_KEY = "gym-topping-availability-v1";
const OPTION_GROUPS_KEY = "gym-option-groups-v1";
const PROMOTIONS_KEY = "gym-promotions-v1";
const PACKAGING_PRICING_KEY = "gym-packaging-pricing-v1";

const readLocal = <T,>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) || "") as T;
  } catch {
    return fallback;
  }
};

export function DataProvider({ children }: { children: ReactNode }) {
  const { user, isAnonymous } = useAuth();
  const [products, setProducts] = useState<Product[]>(() =>
    firebaseReady
      ? []
      : mergeProducts(readLocal(PRODUCTS_KEY, defaultProducts)),
  );
  const [optionGroups, setOptionGroups] = useState<OptionGroup[]>(() =>
    firebaseReady
      ? fallbackOptionGroups.map((group) => structuredClone(group))
      : mergeOptionGroupsWithFallback(readLocal(OPTION_GROUPS_KEY, [])),
  );
  const [promotions, setPromotions] = useState<PromotionsSettings>(() =>
    firebaseReady
      ? structuredClone(DEFAULT_PROMOTIONS_SETTINGS)
      : normalizePromotionsSettings(
          readLocal(PROMOTIONS_KEY, DEFAULT_PROMOTIONS_SETTINGS),
        ),
  );
  const [packagingPricing, setPackagingPricing] =
    useState<SeparatedPackagingPricing>(() =>
      firebaseReady
        ? { ...DEFAULT_PACKAGING_PRICING }
        : normalizePackagingPricing(
            readLocal(PACKAGING_PRICING_KEY, DEFAULT_PACKAGING_PRICING),
          ),
    );
  const [catalogueError, setCatalogueError] = useState("");
  const [syncErrors, setSyncErrors] = useState<Record<string, string>>({});
  const syncError = useMemo(
    () => Object.values(syncErrors)[0] ?? "",
    [syncErrors],
  );
  const catalogueWriteQueueRef = useRef(createSerialQueue());
  const productsRef = useRef<Product[]>(products);
  const optionGroupsRef = useRef<OptionGroup[]>(optionGroups);
  useEffect(() => {
    productsRef.current = products;
  }, [products]);
  useEffect(() => {
    optionGroupsRef.current = optionGroups;
  }, [optionGroups]);

  const loadProductsAndCatalogue = useCallback(
    async (
      firestore: Firestore,
      forceRefresh = false,
    ): Promise<{ products: Product[]; catalogue: OptionGroup[] }> => {
      if (
        !forceRefresh &&
        productsRef.current.length > 0 &&
        optionGroupsRef.current.length > 0
      ) {
        return {
          products: productsRef.current.map(normalizeProduct),
          catalogue: optionGroupsRef.current,
        };
      }
      const [current, catalogue] = await Promise.all([
        getDocs(query(collection(firestore, "products"), limit(100))),
        readPrivateOptionGroups(firestore),
      ]);
      const products = current.docs.map((entry) =>
        normalizeProduct(entry.data() as Product),
      );
      productsRef.current = products;
      optionGroupsRef.current = catalogue;
      return { products, catalogue };
    },
    [],
  );

  const runWithContentionRetry = useCallback(
    async <T,>(
      task: () => Promise<T>,
      ctx?: SerialQueueTaskContext,
    ): Promise<T> => {
      ctx?.throwIfTimedOut();
      try {
        return await task();
      } catch (cause) {
        const code =
          cause &&
          typeof cause === "object" &&
          "code" in cause &&
          typeof cause.code === "string"
            ? cause.code.toLowerCase()
            : "";
        if (code.includes("aborted") && !ctx?.timedOut) {
          ctx?.throwIfTimedOut();
          return task();
        }
        throw cause;
      }
    },
    [],
  );
  const [orders, setOrders] = useState<ShopOrder[]>(() =>
    firebaseReady ? [] : readLocal(ORDERS_KEY, []),
  );
  const [customerRequests, setCustomerRequests] = useState<
    CustomerOrderRequest[]
  >([]);
  const [toppingAvailability, setAvailability] = useState<ToppingAvailability>(
    () => (firebaseReady ? {} : readLocal(TOPPING_AVAILABILITY_KEY, {})),
  );
  const [loading, setLoading] = useState(Boolean(db));
  const [savingCount, setSavingCount] = useState(0);
  const trackSaving = useCallback(async <T,>(task: () => Promise<T>): Promise<T> => {
    setSavingCount((count) => count + 1);
    try {
      return await task();
    } finally {
      setSavingCount((count) => Math.max(0, count - 1));
    }
  }, []);
  const [queueIncomplete, setQueueIncomplete] = useState(false);
  const [customerRequestsIncomplete, setCustomerRequestsIncomplete] =
    useState(false);

  useEffect(() => {
    setCatalogueError("");
    setSyncErrors({});
    if (!db || !user || isAnonymous) {
      setLoading(false);
      return;
    }
    const setListenerError = (key: string, message: string | null) => {
      setSyncErrors((current) => {
        if (message === null) {
          if (!(key in current)) return current;
          const next = { ...current };
          delete next[key];
          return next;
        }
        if (current[key] === message) return current;
        return { ...current, [key]: message };
      });
    };
    const stopProducts = onSnapshot(
      query(collection(db, "products"), limit(100)),
      (snapshot) => {
        const rows = snapshot.docs.map((entry) => entry.data() as Product);
        setProducts(
          rows.length
            ? mergeProducts(rows)
            : defaultProducts.map(normalizeProduct),
        );
        if (!rows.length)
          defaultProducts.forEach(
            (product) => void setDoc(doc(db!, "products", product.id), product),
          );
        setListenerError("products", null);
        setLoading(false);
      },
      () => {
        setListenerError(
          "products",
          "การเชื่อมต่อรายการสินค้าขาดหาย กรุณารีเฟรชหน้าเว็บ",
        );
        setLoading(false);
      },
    );
    const stopOrders = subscribePendingOrders(
      db,
      (rows, incomplete) => {
        setOrders(rows);
        setQueueIncomplete(incomplete);
        setListenerError("orders", null);
      },
      () =>
        setListenerError(
          "orders",
          "การเชื่อมต่อคิวออเดอร์ขาดหาย กรุณารีเฟรชหน้าเว็บ",
        ),
    );
    let optionGroupsErroredInTick = false;
    const stopOptionGroups = subscribePrivateOptionGroups(
      db,
      (groups) => {
        if (!optionGroupsErroredInTick) setCatalogueError("");
        setOptionGroups(groups);
      },
      (cause) => {
        optionGroupsErroredInTick = true;
        queueMicrotask(() => {
          optionGroupsErroredInTick = false;
        });
        setCatalogueError(
          cause.message ||
            "การเชื่อมต่อกลุ่มตัวเลือกขาดหาย กรุณารีเฟรชหน้าเว็บ",
        );
      },
    );
    const stopAvailability = onSnapshot(
      doc(db, "settings", "toppingAvailability"),
      (snapshot) => {
        setAvailability(
          (snapshot.data()?.availability as ToppingAvailability | undefined) ??
            {},
        );
        setListenerError("availability", null);
      },
      () => {
        setListenerError(
          "availability",
          "การเชื่อมต่อสถานะของหมดขาดหาย กรุณารีเฟรชหน้าเว็บ",
        );
      },
    );
    const stopPromotions = onSnapshot(
      doc(db, "settings", "promotions"),
      (snapshot) => {
        setPromotions(
          snapshot.exists()
            ? normalizePromotionsSettings(snapshot.data())
            : structuredClone(DEFAULT_PROMOTIONS_SETTINGS),
        );
        setListenerError("promotions", null);
      },
      () => {
        setListenerError(
          "promotions",
          "การเชื่อมต่อโปรโมชั่นขาดหาย กรุณารีเฟรชหน้าเว็บ",
        );
      },
    );
    const stopPackagingPricing = onSnapshot(
      doc(db, "settings", "packagingPricing"),
      (snapshot) => {
        setPackagingPricing(
          snapshot.exists()
            ? normalizePackagingPricing(snapshot.data())
            : { ...DEFAULT_PACKAGING_PRICING },
        );
        setListenerError("packagingPricing", null);
      },
      () => {
        setListenerError(
          "packagingPricing",
          "การเชื่อมต่อราคาแยกท็อปปิ้งขาดหาย กรุณารีเฟรชหน้าเว็บ",
        );
      },
    );
    const stopProductImages = subscribeProductImages(db, () =>
      setListenerError(
        "productImages",
        "การเชื่อมต่อรูปสินค้าขาดหาย กรุณารีเฟรชหน้าเว็บ",
      ),
    );
    let customerRequestsErroredInTick = false;
    const stopCustomerRequests = runtimeConfig.customerQrEnabled
      ? subscribePendingCustomerRequests(
          db,
          (rows, incomplete) => {
            setCustomerRequests(rows);
            setCustomerRequestsIncomplete(incomplete);
            if (!customerRequestsErroredInTick)
              setListenerError("customerRequests", null);
          },
          () => {
            customerRequestsErroredInTick = true;
            queueMicrotask(() => {
              customerRequestsErroredInTick = false;
            });
            setListenerError(
              "customerRequests",
              "การเชื่อมต่อคำขอ QR ขาดหาย กรุณารีเฟรชหน้าเว็บ",
            );
          },
        )
      : () => undefined;
    return () => {
      stopProducts();
      stopOrders();
      stopOptionGroups();
      stopAvailability();
      stopPromotions();
      stopPackagingPricing();
      stopProductImages();
      stopCustomerRequests();
    };
  }, [user, isAnonymous]);

  useEffect(() => {
    if (!db) localStorage.setItem(PRODUCTS_KEY, JSON.stringify(products));
  }, [products]);
  useEffect(() => {
    if (!db) localStorage.setItem(ORDERS_KEY, JSON.stringify(orders));
  }, [orders]);
  useEffect(() => {
    if (!db)
      localStorage.setItem(
        TOPPING_AVAILABILITY_KEY,
        JSON.stringify(toppingAvailability),
      );
  }, [toppingAvailability]);
  useEffect(() => {
    if (!db)
      localStorage.setItem(OPTION_GROUPS_KEY, JSON.stringify(optionGroups));
  }, [optionGroups]);
  useEffect(() => {
    if (!db) localStorage.setItem(PROMOTIONS_KEY, JSON.stringify(promotions));
  }, [promotions]);
  useEffect(() => {
    if (!db)
      localStorage.setItem(
        PACKAGING_PRICING_KEY,
        JSON.stringify(packagingPricing),
      );
  }, [packagingPricing]);

  const submitOrder = useCallback(
    async (draft: OrderDraft) =>
      trackSaving(async () => {
        if (!draft.items.length)
          throw new Error("ตะกร้าว่าง ไม่สามารถส่งออเดอร์ได้");
        const paymentError = validatePaymentMethod(
          draft.channel,
          draft.paymentMethod,
        );
        if (paymentError) throw new Error(paymentError);
        const preparedDraft = {
          ...draft,
          items: prepareOrderItems(
            draft.items,
            products,
            draft.channel,
            toppings,
            toppingAvailability,
            optionGroups,
            draft.channel,
            promotions,
            undefined,
            packagingPricing,
          ),
        };
        if (db) {
          const firestore = db;
          const date = businessDate();
          return runTransaction(firestore, async (transaction) => {
            const counterRef = doc(firestore, "counters", date);
            const counter = await transaction.get(counterRef);
            const sequence = (counter.data()?.lastSequence ?? 0) + 1;
            const padded = String(sequence).padStart(3, "0");
            const order = toFirestoreData(
              createOrder(
                preparedDraft,
                `${date.replaceAll("-", "")}-${padded}`,
                `Q${padded}`,
                user?.uid,
              ),
            );
            transaction.set(counterRef, {
              lastSequence: sequence,
              updatedAt: order.createdAt,
            });
            transaction.set(doc(firestore, "orders", order.id), order);
            return order;
          });
        }
        const next = nextLocalQueue(orders);
        const order = createOrder(preparedDraft, next.id, next.queue, user?.uid);
        setOrders((current) => [order, ...current]);
        return order;
      }),
    [
      orders,
      products,
      toppingAvailability,
      optionGroups,
      promotions,
      packagingPricing,
      trackSaving,
      user,
    ],
  );

  const replaceOrder = useCallback(
    async (id: string, draft: OrderDraft, existingOrder?: ShopOrder) =>
      trackSaving(async () => {
        if (!draft.items.length)
          throw new Error("ตะกร้าว่าง ไม่สามารถส่งออเดอร์ได้");
        const current =
          orders.find((order) => order.id === id) ??
          existingOrder ??
          (db ? await getOrderById(db, id) : null);
        if (!current) throw new Error("ไม่พบออเดอร์ที่ต้องการแก้ไข");
        const paymentError = validatePaymentMethod(
          draft.channel,
          draft.paymentMethod,
        );
        if (paymentError) throw new Error(paymentError);
        const preparedItems = prepareOrderItems(
          draft.items,
          products,
          draft.channel,
          toppings,
          toppingAvailability,
          optionGroups,
          orderSurchargeChannel(current, draft.channel),
          promotions,
          undefined,
          packagingPricing,
        );
        const items = normalizeOrderItemsForSave(
          preparedItems,
          draft.channel,
        );
        const totals = orderTotals(items, draft.discount);
        const originalSubtotal = items.reduce(
          (sum, item) =>
            sum + (item.originalUnitPrice ?? item.unitPrice) * item.quantity,
          0,
        );
        const promoDiscountTotal = items.reduce(
          (sum, item) => sum + (item.discountAmount ?? 0) * item.quantity,
          0,
        );
        const patch = toFirestoreData({
          customerName: draft.customerName.trim() || "ลูกค้าทั่วไป",
          channel: draft.channel,
          paymentMethod: draft.paymentMethod,
          items,
          ...totals,
          originalSubtotal,
          promoDiscountTotal,
          updatedAt: new Date().toISOString(),
        });
        if (db)
          await updateDoc(doc(db, "orders", id), {
            ...patch,
            paymentMethods: deleteField(),
          });
        else
          setOrders((rows) =>
            rows.map((order) => {
              if (order.id !== id) return order;
              const { paymentMethods: _paymentMethods, ...rest } = order;
              void _paymentMethods;
              return { ...rest, ...patch };
            }),
          );
      }),
    [
      trackSaving,
      orders,
      products,
      toppingAvailability,
      optionGroups,
      promotions,
      packagingPricing,
    ],
  );

  const setOrderStatus = useCallback(
    async (id: string, status: ShopOrder["status"]) =>
      trackSaving(async () => {
        const now = new Date().toISOString();
        const patch: Partial<ShopOrder> = { status, updatedAt: now };
        if (status === "completed") patch.completedAt = now;
        if (status === "cancelled") patch.cancelledAt = now;
        if (status === "pending") {
          patch.completedAt = undefined;
          patch.cancelledAt = undefined;
        }
        if (db) {
          const firebasePatch =
            status === "pending"
              ? {
                  ...patch,
                  completedAt: deleteField(),
                  cancelledAt: deleteField(),
                }
              : patch;
          await setDoc(doc(db, "orders", id), firebasePatch, { merge: true });
        } else
          setOrders((rows) =>
            rows.map((order) =>
              order.id === id ? { ...order, ...patch } : order,
            ),
          );
      }),
    [trackSaving],
  );

  const writePublicProjectionChanges = useCallback(
    (
      transaction: Parameters<typeof writePrivateOptionGroup>[0],
      firestore: Firestore,
      current: PublicProjection,
      next: PublicProjection,
    ) => {
      const plan = publicProjectionWritePlan(current, next);
      plan.menuIds.forEach((id) =>
        transaction.set(
          doc(firestore, "publicMenu", id),
          toFirestoreData(next.menu[id]),
        ),
      );
      plan.optionGroupIds.forEach((id) =>
        transaction.set(
          doc(firestore, "publicOptionGroups", id),
          toFirestoreData(next.optionGroups[id]),
        ),
      );
      if (plan.updatePromotions)
        transaction.set(
          doc(firestore, "publicSettings", "promotions"),
          toFirestoreData(next.promotions),
        );
      if (plan.updatePackagingPricing)
        transaction.set(
          doc(firestore, "publicSettings", "packagingPricing"),
          toFirestoreData(next.packagingPricing),
        );
      if (!plan.updatePolicyAndControl) return;
      transaction.set(
        doc(firestore, "publicSettings", "customerRequestPolicy"),
        toFirestoreData(next.requestPolicy),
      );
      transaction.set(
        doc(firestore, "publicProjectionControl", publicProjectionControlId),
        toFirestoreData(next.control),
      );
    },
    [],
  );

  const saveProduct = useCallback(
    async (product: Product) => {
    const normalized = normalizeProduct(product);
    if (normalized.optionGroupAssignments !== undefined) {
      normalized.optionGroupAssignments =
        normalizeProductOptionGroupAssignments(
          normalized.optionGroupAssignments,
        );
    }
    if (db) {
      const firestore = db;
      return catalogueWriteQueueRef.current.enqueue(
        async (ctx) => {
          let forceRefresh = false;
          return runWithContentionRetry(async () => {
            ctx.throwIfTimedOut();
            const { products: currentProducts, catalogue } =
              await loadProductsAndCatalogue(firestore, forceRefresh);
            const controlRef = doc(
              firestore,
              "publicProjectionControl",
              publicProjectionControlId,
            );
            let committedCatalogue: OptionGroup[] = catalogue;
            ctx.throwIfTimedOut();
            await runTransaction(firestore, async (transaction) => {
              const availabilityRef = doc(
                firestore,
                "settings",
                "toppingAvailability",
              );
              const promotionsRef = doc(firestore, "settings", "promotions");
              const packagingPricingRef = doc(
                firestore,
                "settings",
                "packagingPricing",
              );
              const [
                control,
                availability,
                promotionsSnapshot,
                packagingSnapshot,
              ] = await Promise.all([
                transaction.get(controlRef),
                transaction.get(availabilityRef),
                transaction.get(promotionsRef),
                transaction.get(packagingPricingRef),
              ]);
              ctx.throwIfTimedOut();
              const canonicalAvailability =
                (availability.data()?.availability as
                  | ToppingAvailability
                  | undefined) ?? {};
              const canonicalPromotions = promotionsSnapshot.exists()
                ? normalizePromotionsSettings(promotionsSnapshot.data())
                : undefined;
              const canonicalPackagingPricing = packagingSnapshot.exists()
                ? normalizePackagingPricing(packagingSnapshot.data())
                : undefined;
              const currentProjection = buildPublicProjection(
                currentProducts,
                canonicalAvailability,
                catalogue,
                canonicalPromotions,
                canonicalPackagingPricing,
              );
              if (
                !forceRefresh &&
                control.exists() &&
                control.data()?.schemaVersion ===
                  publicProjectionSchemaVersion &&
                typeof control.data()?.fingerprint === "string" &&
                control.data()?.fingerprint !== currentProjection.fingerprint
              ) {
                forceRefresh = true;
                throw Object.assign(new Error("Catalogue cache is stale"), {
                  code: "aborted",
                  staleCatalogueCache: true,
                });
              }
              const prepared = prepareProductCatalogueSave({
                product: normalized,
                products: currentProducts,
                catalogue,
              });
              committedCatalogue = prepared.catalogue;
              const projection = buildPublicProjection(
                prepared.products,
                canonicalAvailability,
                prepared.catalogue,
                canonicalPromotions,
                canonicalPackagingPricing,
              );
              transaction.set(
                doc(firestore, "products", normalized.id),
                toFirestoreData(normalized),
              );
              prepared.catalogue.forEach((group) => {
                const previous = catalogue.find(
                  (entry) => entry.id === group.id,
                );
                if (!sameOptionGroup(previous, group))
                  writePrivateOptionGroup(
                    transaction,
                    firestore,
                    group,
                    previous,
                  );
              });
              writePublicProjectionChanges(
                transaction,
                firestore,
                currentProjection,
                projection,
              );
            });
            ctx.throwIfTimedOut();
            // Targeted reconciliation: update ONLY the committed product so
            // saving A never overwrites B's newer state during rapid toggles.
            const nextProducts = [
              ...productsRef.current.filter(
                (entry) => entry.id !== normalized.id,
              ),
              normalized,
            ];
            productsRef.current = nextProducts;
            optionGroupsRef.current = committedCatalogue;
            setProducts((prev) => [
              ...prev.filter((entry) => entry.id !== normalized.id),
              normalized,
            ]);
            setOptionGroups(committedCatalogue);
          }, ctx);
        },
        { executionTimeoutMs: CATALOGUE_WRITE_TIMEOUT_MS },
      );
    } else {
      const prepared = prepareProductCatalogueSave({
        product: normalized,
        products,
        catalogue: optionGroups,
      });
      setProducts(prepared.products);
      setOptionGroups(prepared.catalogue);
    }
    },
    [
      loadProductsAndCatalogue,
      optionGroups,
      products,
      runWithContentionRetry,
      writePublicProjectionChanges,
    ],
  );

  const saveOptionGroup = useCallback(
    async (group: OptionGroup, previous?: OptionGroup) => {
    const normalized = normalizeOptionGroup(group);
    if (db) {
      const firestore = db;
      const controlRef = doc(
        firestore,
        "publicProjectionControl",
        publicProjectionControlId,
      );
      return catalogueWriteQueueRef.current.enqueue(
        async (ctx) => {
          return runWithContentionRetry(async () => {
            ctx.throwIfTimedOut();
            const baselineControl = await getDoc(controlRef);
            const baselineControlVersion = catalogueControlVersion(
              baselineControl.exists(),
              baselineControl.data(),
            );
            const [currentProductsSnapshot, catalogue] = await Promise.all([
              getDocs(query(collection(firestore, "products"), limit(100))),
              readPrivateOptionGroups(firestore),
            ]);
            ctx.throwIfTimedOut();
            const currentProducts = currentProductsSnapshot.docs.map((entry) =>
              normalizeProduct(entry.data() as Product),
            );
            let committedCatalogue: OptionGroup[] = catalogue;
            let committedGroup: OptionGroup = normalized;
            await runTransaction(firestore, async (transaction) => {
              const availabilityRef = doc(
                firestore,
                "settings",
                "toppingAvailability",
              );
              const promotionsRef = doc(firestore, "settings", "promotions");
              const packagingPricingRef = doc(
                firestore,
                "settings",
                "packagingPricing",
              );
              const groupRef = doc(firestore, "optionGroups", normalized.id);
              const [
                control,
                availability,
                promotionsSnapshot,
                packagingSnapshot,
                persistedGroup,
              ] = await Promise.all([
                transaction.get(controlRef),
                transaction.get(availabilityRef),
                transaction.get(promotionsRef),
                transaction.get(packagingPricingRef),
                transaction.get(groupRef),
              ]);
              ctx.throwIfTimedOut();
              const canonicalAvailability =
                (availability.data()?.availability as
                  | ToppingAvailability
                  | undefined) ?? {};
              const canonicalPromotions = promotionsSnapshot.exists()
                ? normalizePromotionsSettings(promotionsSnapshot.data())
                : undefined;
              const canonicalPackagingPricing = packagingSnapshot.exists()
                ? normalizePackagingPricing(packagingSnapshot.data())
                : undefined;
              assertCatalogueControlUnchanged(
                baselineControlVersion,
                control.exists(),
                control.data(),
              );
              const currentProjection = buildPublicProjection(
                currentProducts,
                canonicalAvailability,
                catalogue,
                canonicalPromotions,
                canonicalPackagingPricing,
              );
              const currentGroup = catalogue.find(
                (entry) => entry.id === normalized.id,
              );
              if (previous) {
                if (!sameOptionGroup(previous, currentGroup))
                  throw new Error(
                    "This option group changed concurrently. Reload and try again.",
                  );
              } else if (persistedGroup.exists()) {
                throw new Error("An option group with this ID already exists");
              }
              const prepared = prepareOptionGroupSave({
                previous: currentGroup,
                next: normalized,
                catalogue,
                products: currentProducts,
              });
              committedCatalogue = prepared.catalogue;
              committedGroup = prepared.group;
              const projection = buildPublicProjection(
                currentProducts,
                canonicalAvailability,
                prepared.catalogue,
                canonicalPromotions,
                canonicalPackagingPricing,
              );
              writePrivateOptionGroup(
                transaction,
                firestore,
                prepared.group,
                currentGroup,
                { parentSnapshot: persistedGroup },
              );
              writePublicProjectionChanges(
                transaction,
                firestore,
                currentProjection,
                projection,
              );
            });
            ctx.throwIfTimedOut();
            optionGroupsRef.current = committedCatalogue;
            setOptionGroups(committedCatalogue);
            return committedGroup;
          }, ctx);
        },
        { executionTimeoutMs: CATALOGUE_WRITE_TIMEOUT_MS },
      );
    } else {
      const prepared = prepareOptionGroupSave({
        previous,
        next: normalized,
        catalogue: optionGroups,
        products,
      });
      setOptionGroups(prepared.catalogue);
      return prepared.group;
    }
    },
    [
      optionGroups,
      products,
      runWithContentionRetry,
      writePublicProjectionChanges,
    ],
  );

  const savePromotions = useCallback(
    async (next: PromotionsSettings) => {
    const normalized: PromotionsSettings = {
      ...normalizePromotionsSettings(next),
      updatedAt: new Date().toISOString(),
    };
    if (db) {
      const firestore = db;
      return catalogueWriteQueueRef.current.enqueue(
        async (ctx) => {
          let forceRefresh = false;
          return runWithContentionRetry(async () => {
            ctx.throwIfTimedOut();
            const { products: currentProducts, catalogue } =
              await loadProductsAndCatalogue(firestore, forceRefresh);
            const controlRef = doc(
              firestore,
              "publicProjectionControl",
              publicProjectionControlId,
            );
            const promotionsRef = doc(firestore, "settings", "promotions");
            const availabilityRef = doc(
              firestore,
              "settings",
              "toppingAvailability",
            );
            const packagingPricingRef = doc(
              firestore,
              "settings",
              "packagingPricing",
            );
            ctx.throwIfTimedOut();
            await runTransaction(firestore, async (transaction) => {
              const [
                control,
                availability,
                currentPromotionsSnapshot,
                packagingSnapshot,
              ] = await Promise.all([
                transaction.get(controlRef),
                transaction.get(availabilityRef),
                transaction.get(promotionsRef),
                transaction.get(packagingPricingRef),
              ]);
              ctx.throwIfTimedOut();
              const canonicalAvailability =
                (availability.data()?.availability as
                  | ToppingAvailability
                  | undefined) ?? {};
              const currentPromotions = currentPromotionsSnapshot.exists()
                ? normalizePromotionsSettings(currentPromotionsSnapshot.data())
                : undefined;
              const canonicalPackagingPricing = packagingSnapshot.exists()
                ? normalizePackagingPricing(packagingSnapshot.data())
                : undefined;
              const currentProjection = buildPublicProjection(
                currentProducts,
                canonicalAvailability,
                catalogue,
                currentPromotions,
                canonicalPackagingPricing,
              );
              if (
                !forceRefresh &&
                control.exists() &&
                control.data()?.schemaVersion ===
                  publicProjectionSchemaVersion &&
                typeof control.data()?.fingerprint === "string" &&
                control.data()?.fingerprint !== currentProjection.fingerprint
              ) {
                forceRefresh = true;
                throw Object.assign(new Error("Catalogue cache is stale"), {
                  code: "aborted",
                  staleCatalogueCache: true,
                });
              }
              const projection = buildPublicProjection(
                currentProducts,
                canonicalAvailability,
                catalogue,
                normalized,
                canonicalPackagingPricing,
              );
              transaction.set(promotionsRef, toFirestoreData(normalized));
              writePublicProjectionChanges(
                transaction,
                firestore,
                currentProjection,
                projection,
              );
            });
            ctx.throwIfTimedOut();
            setPromotions(normalized);
          }, ctx);
        },
        { executionTimeoutMs: CATALOGUE_WRITE_TIMEOUT_MS },
      );
    } else {
      setPromotions(normalized);
    }
    },
    [
      loadProductsAndCatalogue,
      runWithContentionRetry,
      writePublicProjectionChanges,
    ],
  );

  const savePackagingPricing = useCallback(
    async (next: SeparatedPackagingPricing) => {
    const normalized: SeparatedPackagingPricing = {
      ...normalizePackagingPricing(next),
      updatedAt: new Date().toISOString(),
    };
    if (db) {
      const firestore = db;
      return catalogueWriteQueueRef.current.enqueue(
        async (ctx) => {
          let forceRefresh = false;
          return runWithContentionRetry(async () => {
            ctx.throwIfTimedOut();
            const { products: currentProducts, catalogue } =
              await loadProductsAndCatalogue(firestore, forceRefresh);
            const controlRef = doc(
              firestore,
              "publicProjectionControl",
              publicProjectionControlId,
            );
            const promotionsRef = doc(firestore, "settings", "promotions");
            const availabilityRef = doc(
              firestore,
              "settings",
              "toppingAvailability",
            );
            const packagingPricingRef = doc(
              firestore,
              "settings",
              "packagingPricing",
            );
            ctx.throwIfTimedOut();
            await runTransaction(firestore, async (transaction) => {
              const [
                control,
                availability,
                currentPromotionsSnapshot,
                currentPackagingSnapshot,
              ] = await Promise.all([
                transaction.get(controlRef),
                transaction.get(availabilityRef),
                transaction.get(promotionsRef),
                transaction.get(packagingPricingRef),
              ]);
              ctx.throwIfTimedOut();
              const canonicalAvailability =
                (availability.data()?.availability as
                  | ToppingAvailability
                  | undefined) ?? {};
              const canonicalPromotions = currentPromotionsSnapshot.exists()
                ? normalizePromotionsSettings(
                    currentPromotionsSnapshot.data(),
                  )
                : undefined;
              const currentPackaging = currentPackagingSnapshot.exists()
                ? normalizePackagingPricing(currentPackagingSnapshot.data())
                : undefined;
              const currentProjection = buildPublicProjection(
                currentProducts,
                canonicalAvailability,
                catalogue,
                canonicalPromotions,
                currentPackaging,
              );
              if (
                !forceRefresh &&
                control.exists() &&
                control.data()?.schemaVersion ===
                  publicProjectionSchemaVersion &&
                typeof control.data()?.fingerprint === "string" &&
                control.data()?.fingerprint !== currentProjection.fingerprint
              ) {
                forceRefresh = true;
                throw Object.assign(new Error("Catalogue cache is stale"), {
                  code: "aborted",
                  staleCatalogueCache: true,
                });
              }
              const projection = buildPublicProjection(
                currentProducts,
                canonicalAvailability,
                catalogue,
                canonicalPromotions,
                normalized,
              );
              transaction.set(packagingPricingRef, toFirestoreData(normalized));
              writePublicProjectionChanges(
                transaction,
                firestore,
                currentProjection,
                projection,
              );
            });
            ctx.throwIfTimedOut();
            setPackagingPricing(normalized);
          }, ctx);
        },
        { executionTimeoutMs: CATALOGUE_WRITE_TIMEOUT_MS },
      );
    } else {
      setPackagingPricing(normalized);
    }
    },
    [
      loadProductsAndCatalogue,
      runWithContentionRetry,
      writePublicProjectionChanges,
    ],
  );

  const setToppingAvailability = useCallback(
    async (id: string, available: boolean) => {
    if (db) {
      const firestore = db;
      return catalogueWriteQueueRef.current.enqueue(
        async (ctx) => {
          let forceRefresh = false;
          return runWithContentionRetry(async () => {
            ctx.throwIfTimedOut();
            const { products: currentProducts, catalogue } =
              await loadProductsAndCatalogue(firestore, forceRefresh);
            const controlRef = doc(
              firestore,
              "publicProjectionControl",
              publicProjectionControlId,
            );
            const privateRef = doc(
              firestore,
              "settings",
              "toppingAvailability",
            );
            const promotionsRef = doc(firestore, "settings", "promotions");
            const packagingPricingRef = doc(
              firestore,
              "settings",
              "packagingPricing",
            );
            let committedAvailability: ToppingAvailability = {};
            ctx.throwIfTimedOut();
            await runTransaction(firestore, async (transaction) => {
              const [
                control,
                current,
                promotionsSnapshot,
                packagingSnapshot,
              ] = await Promise.all([
                transaction.get(controlRef),
                transaction.get(privateRef),
                transaction.get(promotionsRef),
                transaction.get(packagingPricingRef),
              ]);
              ctx.throwIfTimedOut();
              const currentAvailability =
                (current.data()?.availability as
                  | ToppingAvailability
                  | undefined) ?? {};
              const canonicalPromotions = promotionsSnapshot.exists()
                ? normalizePromotionsSettings(promotionsSnapshot.data())
                : undefined;
              const canonicalPackagingPricing = packagingSnapshot.exists()
                ? normalizePackagingPricing(packagingSnapshot.data())
                : undefined;
              const next = {
                ...currentAvailability,
                [id]: available,
              };
              committedAvailability = next;
              const currentProjection = buildPublicProjection(
                currentProducts,
                currentAvailability,
                catalogue,
                canonicalPromotions,
                canonicalPackagingPricing,
              );
              if (
                !forceRefresh &&
                control.exists() &&
                control.data()?.schemaVersion ===
                  publicProjectionSchemaVersion &&
                typeof control.data()?.fingerprint === "string" &&
                control.data()?.fingerprint !== currentProjection.fingerprint
              ) {
                forceRefresh = true;
                throw Object.assign(new Error("Catalogue cache is stale"), {
                  code: "aborted",
                  staleCatalogueCache: true,
                });
              }
              const projection = buildPublicProjection(
                currentProducts,
                next,
                catalogue,
                canonicalPromotions,
                canonicalPackagingPricing,
              );
              transaction.set(privateRef, {
                availability: next,
                updatedAt: new Date().toISOString(),
              });
              transaction.set(
                doc(firestore, "publicSettings", "toppingAvailability"),
                { availability: next },
              );
              writePublicProjectionChanges(
                transaction,
                firestore,
                currentProjection,
                projection,
              );
            });
            ctx.throwIfTimedOut();
            setAvailability(committedAvailability);
          }, ctx);
        },
        { executionTimeoutMs: CATALOGUE_WRITE_TIMEOUT_MS },
      );
    } else setAvailability((current) => ({ ...current, [id]: available }));
    },
    [
      loadProductsAndCatalogue,
      runWithContentionRetry,
      writePublicProjectionChanges,
    ],
  );

  const importBackup = useCallback(
    async (data: {
      products: Product[];
      orders: ShopOrder[];
      optionGroups?: OptionGroup[];
      promotions?: PromotionsSettings;
      packagingPricing?: SeparatedPackagingPricing;
    }) => {
    if (
      !data ||
      typeof data !== "object" ||
      !Array.isArray(data.products) ||
      !Array.isArray(data.orders) ||
      (data.optionGroups !== undefined && !Array.isArray(data.optionGroups))
    )
      throw new Error("รูปแบบไฟล์สำรองไม่ถูกต้อง");
    const validatedOrders = validateBackupOrders(data.orders);
    await catalogueWriteQueueRef.current.enqueue(async () => {
      if (db) {
        const firestore = db;
        const importedProducts = data.products.map(normalizeProduct);
        const [
          current,
          catalogue,
          availabilitySnapshot,
          promotionsSnapshot,
          packagingSnapshot,
        ] = await Promise.all([
          getDocs(query(collection(firestore, "products"), limit(100))),
          readPrivateOptionGroups(firestore),
          getDoc(doc(firestore, "settings", "toppingAvailability")),
          getDoc(doc(firestore, "settings", "promotions")),
          getDoc(doc(firestore, "settings", "packagingPricing")),
        ]);
        const canonicalAvailability =
          (availabilitySnapshot.data()?.availability as
            | ToppingAvailability
            | undefined) ?? {};
        const nextPromotions = data.promotions
          ? normalizePromotionsSettings(data.promotions)
          : promotionsSnapshot.exists()
            ? normalizePromotionsSettings(promotionsSnapshot.data())
            : undefined;
        const nextPackagingPricing = data.packagingPricing
          ? normalizePackagingPricing(data.packagingPricing)
          : packagingSnapshot.exists()
            ? normalizePackagingPricing(packagingSnapshot.data())
            : undefined;
        const importedIds = new Set(
          importedProducts.map((product) => product.id),
        );
        const source = [
          ...current.docs
            .map((entry) => normalizeProduct(entry.data() as Product))
            .filter((entry) => !importedIds.has(entry.id)),
          ...importedProducts,
        ];
        const prepared = prepareCatalogueForBackupRestore(
          source,
          catalogue,
          data.optionGroups,
        );
        const projection = buildPublicProjection(
          prepared.products,
          canonicalAvailability,
          prepared.catalogue,
          nextPromotions,
          nextPackagingPricing,
        );

        type BatchOp = {
          reference: DocumentReference;
          data: DocumentData;
        };
        const ops: BatchOp[] = [];
        const writer = {
          set(reference: DocumentReference, payload: DocumentData) {
            ops.push({
              reference,
              data: toFirestoreData(payload),
            });
            return reference;
          },
        };
        importedProducts.forEach((product) =>
          writer.set(
            doc(firestore, "products", product.id),
            product as unknown as DocumentData,
          ),
        );
        prepared.catalogue.forEach((group) => {
          const previous = catalogue.find((entry) => entry.id === group.id);
          if (!sameOptionGroup(previous, group))
            writePrivateOptionGroup(writer, firestore, group, previous);
        });
        if (data.promotions && nextPromotions)
          writer.set(
            doc(firestore, "settings", "promotions"),
            nextPromotions as unknown as DocumentData,
          );
        if (data.packagingPricing && nextPackagingPricing)
          writer.set(
            doc(firestore, "settings", "packagingPricing"),
            nextPackagingPricing as unknown as DocumentData,
          );
        Object.entries(projection.menu).forEach(([id, value]) =>
          writer.set(
            doc(firestore, "publicMenu", id),
            value as unknown as DocumentData,
          ),
        );
        Object.entries(projection.optionGroups).forEach(([id, value]) =>
          writer.set(
            doc(firestore, "publicOptionGroups", id),
            value as unknown as DocumentData,
          ),
        );
        writer.set(
          doc(firestore, "publicSettings", "toppingAvailability"),
          { availability: projection.availability } as unknown as DocumentData,
        );
        writer.set(
          doc(firestore, "publicSettings", "promotions"),
          projection.promotions as unknown as DocumentData,
        );
        writer.set(
          doc(firestore, "publicSettings", "packagingPricing"),
          projection.packagingPricing as unknown as DocumentData,
        );
        const finalOps: BatchOp[] = [
          {
            reference: doc(
              firestore,
              "publicSettings",
              "customerRequestPolicy",
            ),
            data: toFirestoreData(projection.requestPolicy),
          },
          {
            reference: doc(
              firestore,
              "publicProjectionControl",
              publicProjectionControlId,
            ),
            data: toFirestoreData(projection.control),
          },
        ];
        const chunks: BatchOp[][] = [];
        for (let index = 0; index < ops.length; index += 400)
          chunks.push(ops.slice(index, index + 400));
        if (
          chunks.length > 0 &&
          chunks[chunks.length - 1].length + finalOps.length <= 400
        )
          chunks[chunks.length - 1].push(...finalOps);
        else chunks.push(finalOps);
        for (const chunk of chunks) {
          const batch = writeBatch(firestore);
          for (const op of chunk) batch.set(op.reference, op.data);
          await batch.commit();
        }

        productsRef.current = prepared.products;
        optionGroupsRef.current = prepared.catalogue;

        const counterEntries = [
          ...deriveBackupCounterSequences(validatedOrders).entries(),
        ];
        for (let index = 0; index < counterEntries.length; index += 20) {
          await Promise.all(
            counterEntries
              .slice(index, index + 20)
              .map(([date, importedMaxSeq]) =>
                runTransaction(firestore, async (transaction) => {
                  const counterRef = doc(firestore, "counters", date);
                  const snapshot = await transaction.get(counterRef);
                  const rawSeq = snapshot.data()?.lastSequence;
                  const existingSeq =
                    snapshot.exists() &&
                    typeof rawSeq === "number" &&
                    Number.isInteger(rawSeq) &&
                    rawSeq >= 0
                      ? rawSeq
                      : 0;
                  const nextSequence = Math.max(existingSeq, importedMaxSeq);
                  if (!snapshot.exists() || nextSequence > existingSeq) {
                    transaction.set(counterRef, {
                      lastSequence: nextSequence,
                      updatedAt: new Date().toISOString(),
                    });
                  }
                }),
              ),
          );
        }

        const restoreOrder = async (order: ShopOrder) => {
          const orderRef = doc(firestore, "orders", order.id);
          const snapshot = await getDoc(orderRef);
          const sanitized = toFirestoreData(order);
          if (!snapshot.exists() && order.status !== "pending") {
            await setDoc(
              orderRef,
              toFirestoreData({
                ...order,
                status: "pending" as const,
                completedAt: undefined,
                cancelledAt: undefined,
              }),
            );
          }
          await setDoc(orderRef, sanitized);
        };
        for (let index = 0; index < validatedOrders.length; index += 20) {
          await Promise.all(
            validatedOrders.slice(index, index + 20).map(restoreOrder),
          );
        }
        return;
      }
      const importedProducts = data.products.map(normalizeProduct);
      const prepared = prepareCatalogueForBackupRestore(
        importedProducts,
        optionGroups,
        data.optionGroups,
      );
      productsRef.current = prepared.products;
      optionGroupsRef.current = prepared.catalogue;
      setProducts(prepared.products);
      setOptionGroups(prepared.catalogue);
      if (data.promotions)
        setPromotions(normalizePromotionsSettings(data.promotions));
      if (data.packagingPricing)
        setPackagingPricing(normalizePackagingPricing(data.packagingPricing));
      setOrders(validatedOrders);
    });
    },
    [optionGroups],
  );

  const dismissCustomerRequest = useCallback(
    (id: string) =>
      setCustomerRequests((rows) => removeCustomerRequest(rows, id)),
    [],
  );
  const value = useMemo<DataValue>(
    () => ({
      products,
      optionGroups,
      promotions,
      packagingPricing,
      catalogueError,
      syncError,
      orders,
      customerRequests,
      toppingAvailability,
      loading,
      isSaving: savingCount > 0,
      queueIncomplete,
      customerRequestsIncomplete,
      dismissCustomerRequest,
      submitOrder,
      replaceOrder,
      setOrderStatus,
      saveProduct,
      saveOptionGroup,
      savePromotions,
      savePackagingPricing,
      setToppingAvailability,
      importBackup,
    }),
    [
      products,
      optionGroups,
      promotions,
      packagingPricing,
      catalogueError,
      syncError,
      orders,
      customerRequests,
      toppingAvailability,
      loading,
      savingCount,
      queueIncomplete,
      customerRequestsIncomplete,
      dismissCustomerRequest,
      submitOrder,
      replaceOrder,
      setOrderStatus,
      saveProduct,
      saveOptionGroup,
      savePromotions,
      savePackagingPricing,
      setToppingAvailability,
      importBackup,
    ],
  );
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData() {
  const value = useContext(DataContext);
  if (!value) throw new Error("DataProvider missing");
  return value;
}

interface CartValue {
  items: CartItem[];
  editingOrder: ShopOrder | null;
  channel: OrderChannel | null;
  add(item: CartItem): void;
  update(id: string, patch: Partial<CartItem>): void;
  remove(id: string): void;
  duplicate(id: string): void;
  clear(): void;
  cancelEdit(): void;
  editOrder(
    order: ShopOrder,
    products: Product[],
    availability?: ToppingAvailability,
    optionGroups?: OptionGroup[],
    promotions?: PromotionsSettings,
    packagingPricing?: SeparatedPackagingPricing,
  ): void;
  changeChannel(
    channel: OrderChannel,
    products: Product[],
    availability?: ToppingAvailability,
    optionGroups?: OptionGroup[],
    promotions?: PromotionsSettings,
    packagingPricing?: SeparatedPackagingPricing,
  ): void;
  revalidate(
    products: Product[],
    availability?: ToppingAvailability,
    optionGroups?: OptionGroup[],
    promotions?: PromotionsSettings,
    packagingPricing?: SeparatedPackagingPricing,
  ): void;
}
const CartContext = createContext<CartValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() =>
    firebaseReady ? [] : readLocal("gym-cart-v1", []),
  );
  const [editingOrder, setEditingOrder] = useState<ShopOrder | null>(null);
  const [channel, setChannel] = useState<OrderChannel | null>(null);
  useEffect(() => {
    if (firebaseReady) localStorage.removeItem("gym-cart-v1");
    else localStorage.setItem("gym-cart-v1", JSON.stringify(items));
  }, [items]);
  const add = useCallback(
    (item: CartItem) =>
      setItems((rows) => {
        const exact = rows.find(
          (entry) =>
            entry.productId === item.productId &&
            normalizeToppingPackaging(entry.toppingPackaging) ===
              normalizeToppingPackaging(item.toppingPackaging) &&
            JSON.stringify(entry.selectedOptionIds) ===
              JSON.stringify(item.selectedOptionIds),
        );
        return exact
          ? rows.map((entry) =>
              entry.id === exact.id
                ? applyCartItemUpdate(entry, {
                    quantity: entry.quantity + item.quantity,
                  })
                : entry,
            )
          : [...rows, item];
      }),
    [],
  );
  const update = useCallback(
    (id: string, patch: Partial<CartItem>) =>
      setItems((rows) =>
        rows.map((item) =>
          item.id === id ? applyCartItemUpdate(item, patch) : item,
        ),
      ),
    [],
  );
  const remove = useCallback(
    (id: string) => setItems((rows) => rows.filter((item) => item.id !== id)),
    [],
  );
  const duplicate = useCallback(
    (id: string) =>
      setItems((rows) => {
        const item = rows.find((entry) => entry.id === id);
        return item
          ? [
              ...rows,
              applyCartItemUpdate(
                { ...item, id: crypto.randomUUID() },
                { quantity: 1 },
              ),
            ]
          : rows;
      }),
    [],
  );
  const clear = useCallback(() => {
    setItems([]);
    setEditingOrder(null);
    setChannel(null);
  }, []);
  const cancelEdit = useCallback(() => {
    setItems([]);
    setEditingOrder(null);
  }, []);
  const editOrder = useCallback(
    (
      order: ShopOrder,
      products: Product[],
      availability: ToppingAvailability = {},
      optionGroups?: OptionGroup[],
      promotions?: PromotionsSettings,
      packagingPricing?: SeparatedPackagingPricing,
    ) => {
      setItems(
        repriceCartItems(
          order.items.map((item) => ({
            ...item,
            id: crypto.randomUUID(),
            selectedChannel: order.channel,
          })),
          products,
          order.channel,
          toppings,
          availability,
          optionGroups,
          orderSurchargeChannel(order, order.channel),
          promotions,
          undefined,
          packagingPricing,
        ),
      );
      setEditingOrder(order);
      setChannel(order.channel);
    },
    [],
  );
  const changeChannel = useCallback(
    (
      nextChannel: OrderChannel,
      products: Product[],
      availability: ToppingAvailability = {},
      optionGroups?: OptionGroup[],
      promotions?: PromotionsSettings,
      packagingPricing?: SeparatedPackagingPricing,
    ) => {
      setItems((rows) =>
        repriceCartItems(
          rows,
          products,
          nextChannel,
          toppings,
          availability,
          optionGroups,
          orderSurchargeChannel(editingOrder, nextChannel),
          promotions,
          undefined,
          packagingPricing,
        ),
      );
      setChannel(nextChannel);
    },
    [editingOrder],
  );
  const revalidate = useCallback(
    (
      products: Product[],
      availability: ToppingAvailability = {},
      optionGroups?: OptionGroup[],
      promotions?: PromotionsSettings,
      packagingPricing?: SeparatedPackagingPricing,
    ) => {
      if (channel)
        setItems((rows) =>
          repriceCartItems(
            rows,
            products,
            channel,
            toppings,
            availability,
            optionGroups,
            orderSurchargeChannel(editingOrder, channel),
            promotions,
            undefined,
            packagingPricing,
          ),
        );
    },
    [channel, editingOrder],
  );
  const value = useMemo<CartValue>(
    () => ({
      items,
      editingOrder,
      channel,
      add,
      update,
      remove,
      duplicate,
      clear,
      cancelEdit,
      editOrder,
      changeChannel,
      revalidate,
    }),
    [
      items,
      editingOrder,
      channel,
      add,
      update,
      remove,
      duplicate,
      clear,
      cancelEdit,
      editOrder,
      changeChannel,
      revalidate,
    ],
  );
  return (
    <CartContext.Provider value={value}>{children}</CartContext.Provider>
  );
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error("CartProvider missing");
  return value;
}
