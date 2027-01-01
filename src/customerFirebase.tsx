/* oxlint-disable react/only-export-components -- provider and its typed hook intentionally share this module */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { defaultProducts } from "./data";
import { fallbackOptionGroups } from "./optionCatalogue";
import {
  readPublicOptionGroups,
  subscribePublicOptionGroups,
} from "./optionCatalogueRepository";
import { ensureCustomerAnonymousSession } from "./customerAnonymousAuth";
import { toFirestoreData } from "./firestoreData";
import { auth, authPersistenceReady, db, firebaseReady } from "./firebase";
import { runtimeConfig } from "@runtime-config";
import {
  createCustomerRequest,
  customerPublicProductToProduct,
  waitingForShop,
} from "./customerOrder";
import {
  DEFAULT_PACKAGING_PRICING,
  DEFAULT_PUBLIC_PACKAGING_PRICING,
  normalizePublicPackagingPricing,
  publicPackagingPricingToSettings,
} from "./lib";
import {
  applyPublicProductOverrides,
  DEFAULT_PROMOTIONS_SETTINGS,
  DEFAULT_PUBLIC_PROMOTIONS,
  normalizePublicPromotionsProjection,
  publicPromotionsToSettings,
} from "./utils/discountPricing";
import type {
  CartItem,
  CustomerOrderRequest,
  OptionGroup,
  PublicCustomerProduct,
  Product,
  PromotionsSettings,
  PublicPromotionsProjection,
  PublicSeparatedPackagingPricing,
  SeparatedPackagingPricing,
  ToppingAvailability,
} from "./types";
import {
  parsePublicCustomerOrderingControl,
  type CustomerOrderingControlState,
} from "./customerOrderingControl";
import {
  assertCustomerSubmissionCooldown,
  assertCustomerProfileSubmissionAvailable,
  clearCustomerSubmissionEnvelope,
  clearPreparedCustomerSubmissionEnvelope,
  customerSubmissionStorageEvent,
  loadCustomerActiveRequestId,
  loadCustomerProfileActiveRequest,
  loadCustomerSubmissionEnvelope,
  markCustomerSubmissionUncertain,
  markCustomerSubmissionSubmitted,
  prepareCustomerSubmissionEnvelope,
  recordCustomerSubmissionAccepted,
  withCustomerSubmissionLock,
  type CustomerSubmissionEnvelope,
} from "./customerSubmissionRetry";
import {
  hydrateCustomerRequest,
  splitCustomerRequestForWrite,
} from "./customerRequestChunks";

interface CustomerValue {
  uid: string | null;
  products: Product[];
  optionGroups: OptionGroup[];
  availability: ToppingAvailability;
  promotions: PromotionsSettings;
  packagingPricing: SeparatedPackagingPricing;
  loading: boolean;
  authError: string;
  orderingControl: CustomerOrderingControlState;
  pendingSubmission: CustomerSubmissionEnvelope | null;
  activeRequestId: string | null;
  submit(
    items: CartItem[],
    input: { customerName?: string; customerNote?: string },
  ): Promise<CustomerOrderRequest>;
  retryPending(): Promise<CustomerOrderRequest>;
  discardPending(): Promise<CustomerOrderRequest | null>;
  retryAuth(): void;
}
const CustomerContext = createContext<CustomerValue | null>(null);

export function shouldInitializeCustomerFirebase(
  enabled: boolean,
  hasAuth: boolean,
): boolean {
  return enabled && hasAuth;
}

export function firestoreErrorCode(cause: unknown): string {
  if (!cause || typeof cause !== "object" || !("code" in cause)) return "";
  const code = (cause as { code?: unknown }).code;
  if (typeof code !== "string") return "";
  const normalized = code.toLowerCase();
  return normalized.startsWith("firestore/")
    ? normalized.slice("firestore/".length)
    : normalized;
}

export function isDeterministicRejectError(cause: unknown): boolean {
  const code = firestoreErrorCode(cause);
  return (
    code === "permission-denied" ||
    code === "invalid-argument" ||
    code === "failed-precondition" ||
    code === "out-of-range"
  );
}

export function isDeterministicNotFoundProbeError(cause: unknown): boolean {
  const code = firestoreErrorCode(cause);
  return code === "permission-denied" || code === "not-found";
}

export function CustomerProvider({
  children,
  enabled = runtimeConfig.customerQrEnabled,
}: {
  children: ReactNode;
  enabled?: boolean;
}) {
  const [uid, setUid] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>(() =>
    firebaseReady ? [] : defaultProducts,
  );
  const [optionGroups, setOptionGroups] = useState<OptionGroup[]>(() =>
    fallbackOptionGroups.map((group) => structuredClone(group)),
  );
  const [availability, setAvailability] = useState<ToppingAvailability>({});
  const [publicPromotions, setPublicPromotions] =
    useState<PublicPromotionsProjection>(() =>
      structuredClone(DEFAULT_PUBLIC_PROMOTIONS),
    );
  const [publicPackagingPricing, setPublicPackagingPricing] =
    useState<PublicSeparatedPackagingPricing>(() => ({
      ...DEFAULT_PUBLIC_PACKAGING_PRICING,
    }));
  const [loading, setLoading] = useState(Boolean(firebaseReady));
  const [authError, setAuthError] = useState("");
  const [authRetryTick, setAuthRetryTick] = useState(0);
  const [orderingControl, setOrderingControl] =
    useState<CustomerOrderingControlState>(() =>
      firebaseReady
        ? {
            status: "loading",
            enabled: false,
            message: "กำลังตรวจสอบสถานะร้าน…",
          }
        : { status: "enabled", enabled: true, message: "" },
    );
  const [pendingSubmission, setPendingSubmission] =
    useState<CustomerSubmissionEnvelope | null>(null);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  useEffect(() => {
    if (!shouldInitializeCustomerFirebase(enabled, Boolean(auth)) || !auth) {
      setLoading(false);
      return;
    }
    const customerAuth = auth;
    let active = true;
    let stop = () => {};
    void authPersistenceReady
      .then(() => {
        if (!active) return;
        stop = onAuthStateChanged(customerAuth, (user) => {
          if (!active) return;
          if (user) {
            setUid(user.uid);
            setAuthError("");
            setLoading(false);
          } else {
            void ensureCustomerAnonymousSession(customerAuth)
              .then((anonUser) => {
                if (!active) return;
                setUid(anonUser.uid);
                setAuthError("");
                setLoading(false);
              })
              .catch((cause) => {
                if (!active) return;
                setAuthError(
                  cause instanceof Error && cause.message
                    ? cause.message
                    : "ไม่สามารถเชื่อมต่อระบบสั่งซื้อได้ กรุณาลองใหม่",
                );
                setLoading(false);
              });
          }
        });
      })
      .catch((cause) => {
        if (!active) return;
        setAuthError(
          cause instanceof Error && cause.message
            ? cause.message
            : "ไม่สามารถเชื่อมต่อระบบสั่งซื้อได้ กรุณาลองใหม่",
        );
        setLoading(false);
      });
    return () => {
      active = false;
      stop();
    };
  }, [enabled, authRetryTick]);
  const retryAuth = useCallback(() => {
    if (!shouldInitializeCustomerFirebase(enabled, Boolean(auth)) || !auth) {
      setAuthError("");
      setLoading(false);
      return;
    }
    setAuthError("");
    setLoading(true);
    setAuthRetryTick((t) => t + 1);
  }, [enabled]);
  useEffect(() => {
    if (!db || !uid) return;
    const firestore = db;
    const menuQuery = query(collection(firestore, "publicMenu"), limit(100));
    const stopMenu = onSnapshot(
      menuQuery,
      (snapshot) =>
        setProducts(
          snapshot.docs.map((row) =>
            customerPublicProductToProduct(
              row.data() as PublicCustomerProduct,
            ),
          ),
        ),
      () => undefined,
    );
    const stopAvailability = onSnapshot(
      doc(firestore, "publicSettings", "toppingAvailability"),
      (snapshot) =>
        setAvailability(
          (snapshot.data()?.availability as ToppingAvailability | undefined) ??
            {},
        ),
      () => undefined,
    );
    const stopOptionGroups = subscribePublicOptionGroups(
      firestore,
      setOptionGroups,
      () =>
        setOptionGroups(
          fallbackOptionGroups.map((group) => structuredClone(group)),
        ),
    );
    const stopControl = onSnapshot(
      doc(firestore, "publicSettings", "customerOrdering"),
      (snapshot) =>
        setOrderingControl(
          snapshot.exists()
            ? parsePublicCustomerOrderingControl(snapshot.data())
            : parsePublicCustomerOrderingControl(null),
        ),
      () => setOrderingControl(parsePublicCustomerOrderingControl(null)),
    );
    const stopPromotions = onSnapshot(
      doc(firestore, "publicSettings", "promotions"),
      (snapshot) =>
        setPublicPromotions(
          snapshot.exists()
            ? normalizePublicPromotionsProjection(snapshot.data())
            : structuredClone(DEFAULT_PUBLIC_PROMOTIONS),
        ),
      () => setPublicPromotions(structuredClone(DEFAULT_PUBLIC_PROMOTIONS)),
    );
    const stopPackagingPricing = onSnapshot(
      doc(firestore, "publicSettings", "packagingPricing"),
      (snapshot) =>
        setPublicPackagingPricing(
          snapshot.exists()
            ? normalizePublicPackagingPricing(snapshot.data())
            : { ...DEFAULT_PUBLIC_PACKAGING_PRICING },
        ),
      () =>
        setPublicPackagingPricing({ ...DEFAULT_PUBLIC_PACKAGING_PRICING }),
    );
    const syncSubmissionState = () => {
      const envelope = loadCustomerSubmissionEnvelope(uid);
      setPendingSubmission(envelope?.state === "submitted" ? null : envelope);
      setActiveRequestId(loadCustomerActiveRequestId(uid));
    };
    syncSubmissionState();
    const reconcileActiveRequest = async () => {
      const requestId = loadCustomerActiveRequestId(uid);
      if (!requestId) return;
      try {
        const snapshot = await getDoc(
          doc(firestore, "customerOrderRequests", requestId),
        );
        if (!snapshot.exists()) return;
        const request = await hydrateCustomerRequest(
          firestore,
          snapshot.data() as CustomerOrderRequest,
        );
        if (request.ownerUid !== uid || request.id !== requestId) return;
        if (request.status === waitingForShop) setActiveRequestId(requestId);
        else {
          clearCustomerSubmissionEnvelope(uid, requestId);
          setPendingSubmission(null);
          setActiveRequestId(null);
        }
      } catch {
        // Preserve the exact active ID through temporary status/read failures.
      }
    };
    void reconcileActiveRequest();
    const handleStorage = () => syncSubmissionState();
    window.addEventListener("storage", handleStorage);
    window.addEventListener(customerSubmissionStorageEvent, handleStorage);
    return () => {
      stopMenu();
      stopAvailability();
      stopOptionGroups();
      stopControl();
      stopPromotions();
      stopPackagingPricing();
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(customerSubmissionStorageEvent, handleStorage);
    };
  }, [uid]);
  const resolveActiveRequest = useCallback(
    async (activeId: string) => {
      if (!uid) throw new Error("กำลังเชื่อมต่อระบบ กรุณาลองใหม่");
      try {
        const activeSnapshot = await getDoc(
          doc(db!, "customerOrderRequests", activeId),
        );
        if (!activeSnapshot.exists())
          throw new Error("ไม่พบคำขอเดิมที่บันทึกไว้");
        const activeRequest = await hydrateCustomerRequest(
          db!,
          activeSnapshot.data() as CustomerOrderRequest,
        );
        if (activeRequest.ownerUid !== uid || activeRequest.id !== activeId)
          throw new Error("ตรวจสอบคำขอเดิมไม่ได้");
        if (activeRequest.status === waitingForShop) {
          setPendingSubmission(null);
          setActiveRequestId(activeId);
          return activeRequest;
        }
        clearCustomerSubmissionEnvelope(uid, activeId);
        setPendingSubmission(null);
        setActiveRequestId(null);
        return null;
      } catch (cause) {
        throw new Error(
          "มีคำขอเดิมอยู่ แต่ยังเปิดสถานะไม่ได้ ระบบจะเก็บรหัสเดิมและไม่สร้างคำขอใหม่",
          { cause },
        );
      }
    },
    [uid],
  );
  const executeEnvelope = useCallback(
    async (envelope: CustomerSubmissionEnvelope) => {
    if (!uid) throw new Error("กำลังเชื่อมต่อระบบ กรุณาลองใหม่");
    if (!orderingControl.enabled)
      throw new Error(
        orderingControl.message || "ร้านปิดรับคำสั่งซื้อใหม่ชั่วคราว",
      );

    return withCustomerSubmissionLock(uid, async () => {
      let commitAttempted = false;
      try {
        const storedEnvelope = loadCustomerSubmissionEnvelope(uid);
        if (storedEnvelope) envelope = storedEnvelope;
        if (envelope.ownerUid !== uid)
          throw new Error(
            "ตัวตนสำหรับคำขอเปลี่ยนไป ระบบจะไม่สร้างคำขอใหม่ กรุณาติดต่อพนักงาน",
          );
        const profileState = loadCustomerProfileActiveRequest(uid);
        if (profileState.status === "blocked")
          throw new Error(
            "ตัวตนสำหรับคำขอเปลี่ยนไป ระบบจะไม่สร้างคำขอใหม่ กรุณาติดต่อพนักงาน",
          );
        if (profileState.status === "active") {
          const activeRequest = await resolveActiveRequest(
            profileState.pointer.requestId,
          );
          if (activeRequest) return activeRequest;
        }
        let uncertainProbeConfirmedMissing = false;
        if (db && envelope.state === "uncertain") {
          let existingSnapshot: Awaited<ReturnType<typeof getDoc>> | null = null;
          try {
            existingSnapshot = await getDoc(
              doc(db, "customerOrderRequests", envelope.retryId),
            );
          } catch (probeCause) {
            // Nonexistent request IDs are intentionally unreadable. Replaying the
            // same atomic create is safe; an accepted create becomes a denied
            // update and is reconciled by the post-write exact-document probe.
            if (isDeterministicNotFoundProbeError(probeCause))
              uncertainProbeConfirmedMissing = true;
          }
          if (existingSnapshot) {
            if (existingSnapshot.exists()) {
              let recovered: CustomerOrderRequest | null = null;
              try {
                recovered = await hydrateCustomerRequest(
                  db,
                  existingSnapshot.data() as CustomerOrderRequest,
                );
              } catch (hydrateCause) {
                // Hydration failures remain ambiguous; never replay blindly.
                throw new Error(
                  "ยังยืนยันผลการส่งไม่ได้ คำขอเดิมถูกเก็บไว้แล้ว กรุณากดลองตรวจสอบอีกครั้ง ห้ามส่งรายการใหม่",
                  { cause: hydrateCause },
                );
              }
              if (recovered) {
                if (
                  recovered.ownerUid !== uid ||
                  recovered.id !== envelope.retryId ||
                  recovered.retryId !== envelope.retryId
                )
                  throw new Error(
                    "ไม่สามารถตรวจสอบคำขอเดิมได้ กรุณาติดต่อพนักงาน",
                  );
                markCustomerSubmissionSubmitted(envelope);
                setPendingSubmission(null);
                setActiveRequestId(recovered.id);
                recordCustomerSubmissionAccepted(uid);
                return recovered;
              }
            } else {
              uncertainProbeConfirmedMissing = true;
            }
          }
        }
        let latestProducts = products;
        let latestAvailability = availability;
        let latestOptionGroups = optionGroups;
        let latestPromotionsProjection = publicPromotions;
        let latestPackagingProjection = publicPackagingPricing;
        if (db) {
          const [
            menuSnapshot,
            availabilitySnapshot,
            catalogue,
            promoResult,
            packagingResult,
          ] = await Promise.all([
            getDocs(query(collection(db, "publicMenu"), limit(100))),
            getDoc(doc(db, "publicSettings", "toppingAvailability")),
            readPublicOptionGroups(db),
            getDoc(doc(db, "publicSettings", "promotions")).catch(() => null),
            getDoc(doc(db, "publicSettings", "packagingPricing")).catch(
              () => null,
            ),
          ]);
          latestProducts = menuSnapshot.docs.map((row) =>
            customerPublicProductToProduct(row.data() as PublicCustomerProduct),
          );
          latestAvailability =
            (availabilitySnapshot.data()?.availability as
              | ToppingAvailability
              | undefined) ?? {};
          latestOptionGroups = catalogue;
          latestPromotionsProjection = promoResult?.exists()
            ? normalizePublicPromotionsProjection(promoResult.data())
            : structuredClone(DEFAULT_PUBLIC_PROMOTIONS);
          latestPackagingProjection = packagingResult?.exists()
            ? normalizePublicPackagingPricing(packagingResult.data())
            : { ...DEFAULT_PUBLIC_PACKAGING_PRICING };
          setProducts(latestProducts);
          setAvailability(latestAvailability);
          setOptionGroups(latestOptionGroups);
          setPublicPromotions(latestPromotionsProjection);
          setPublicPackagingPricing(latestPackagingProjection);
        }
        const latestProductsWithPromo = applyPublicProductOverrides(
          latestProducts,
          latestPromotionsProjection,
        );
        const latestPromotionsSettings = publicPromotionsToSettings(
          latestPromotionsProjection,
        );
        const latestPackagingSettings = publicPackagingPricingToSettings(
          latestPackagingProjection,
        );
        let request: CustomerOrderRequest;
        try {
          request = createCustomerRequest(
            envelope.retryId,
            uid,
            envelope.items,
            latestProductsWithPromo,
            latestAvailability,
            envelope.input,
            undefined,
            latestOptionGroups,
            latestPromotionsSettings,
            latestPackagingSettings,
          );
        } catch (cause) {
          if (
            envelope.state === "uncertain" &&
            (!db || uncertainProbeConfirmedMissing)
          ) {
            clearCustomerSubmissionEnvelope(uid, envelope.retryId);
            setPendingSubmission(null);
          }
          throw cause;
        }
        if (db) {
          const firestore = db;
          const boundaryState = loadCustomerProfileActiveRequest(uid);
          if (boundaryState.status === "blocked")
            throw new Error(
              "ตัวตนสำหรับคำขอเปลี่ยนไป ระบบจะไม่สร้างคำขอใหม่ กรุณาติดต่อพนักงาน",
            );
          if (boundaryState.status === "active") {
            const activeRequest = await resolveActiveRequest(
              boundaryState.pointer.requestId,
            );
            if (activeRequest) return activeRequest;
          }
          try {
            const { parent, itemDocuments, groups } =
              splitCustomerRequestForWrite(request);
            const batch = writeBatch(firestore);
            batch.set(doc(firestore, "customerOrderRequests", envelope.retryId), {
              ...toFirestoreData(parent),
              submittedAt: serverTimestamp(),
            });
            itemDocuments.forEach((entry) =>
              batch.set(
                doc(
                  firestore,
                  "customerOrderRequests",
                  envelope.retryId,
                  "items",
                  entry.id,
                ),
                toFirestoreData(entry.value),
              ),
            );
            groups.forEach((entry) =>
              batch.set(
                doc(
                  firestore,
                  "customerOrderRequests",
                  envelope.retryId,
                  "itemGroups",
                  entry.id,
                ),
                toFirestoreData(entry.value),
              ),
            );
            commitAttempted = true;
            await batch.commit();
          } catch (cause) {
            let postCommitProbeConfirmedMissing = false;
            try {
              const recovered = await getDoc(
                doc(db, "customerOrderRequests", envelope.retryId),
              );
              if (recovered.exists()) {
                const value = await hydrateCustomerRequest(
                  db,
                  recovered.data() as CustomerOrderRequest,
                );
                if (
                  value.ownerUid === uid &&
                  value.id === envelope.retryId &&
                  value.retryId === envelope.retryId
                ) {
                  markCustomerSubmissionSubmitted(envelope);
                  setPendingSubmission(null);
                  setActiveRequestId(value.id);
                  recordCustomerSubmissionAccepted(uid);
                  return value;
                }
              } else {
                postCommitProbeConfirmedMissing = true;
              }
            } catch (probeCause) {
              // The exact-document recovery probe is intentionally best effort.
              if (isDeterministicNotFoundProbeError(probeCause))
                postCommitProbeConfirmedMissing = true;
            }
            if (
              isDeterministicRejectError(cause) &&
              postCommitProbeConfirmedMissing
            ) {
              clearCustomerSubmissionEnvelope(uid, envelope.retryId);
              setPendingSubmission(null);
              throw new Error(
                firestoreErrorCode(cause) === "permission-denied"
                  ? "ระบบไม่สามารถส่งคำขอนี้ได้ อาจปิดรับคำสั่งซื้อชั่วคราวหรือข้อมูลเมนูมีการเปลี่ยนแปลง กรุณาตรวจสอบรายการแล้วลองใหม่"
                  : "ข้อมูลคำขอไม่ถูกต้องตามเงื่อนไขล่าสุด กรุณาตรวจสอบรายการแล้วลองใหม่",
                { cause },
              );
            }
            const uncertain = markCustomerSubmissionUncertain(envelope);
            setPendingSubmission(uncertain);
            throw new Error(
              "ยังยืนยันผลการส่งไม่ได้ คำขอเดิมถูกเก็บไว้แล้ว กรุณากดลองตรวจสอบอีกครั้ง ห้ามส่งรายการใหม่",
              { cause },
            );
          }
        }
        markCustomerSubmissionSubmitted(envelope);
        setPendingSubmission(null);
        setActiveRequestId(request.id);
        recordCustomerSubmissionAccepted(uid);
        return request;
      } catch (cause) {
        if (!commitAttempted && envelope.state === "prepared") {
          clearPreparedCustomerSubmissionEnvelope(uid, envelope.retryId);
          setPendingSubmission(null);
        }
        throw cause;
      }
    });
    },
    [
      uid,
      orderingControl,
      products,
      availability,
      optionGroups,
      publicPromotions,
      publicPackagingPricing,
      resolveActiveRequest,
    ],
  );
  const submit = useCallback(
    async (
      items: CartItem[],
      input: { customerName?: string; customerNote?: string },
    ) => {
      if (!uid) throw new Error("กำลังเชื่อมต่อระบบ กรุณาลองใหม่");
      if (!orderingControl.enabled)
        throw new Error(
          orderingControl.message || "ร้านปิดรับคำสั่งซื้อใหม่ชั่วคราว",
        );
      assertCustomerProfileSubmissionAvailable(uid);
      if (activeRequestId)
        throw new Error("มีคำขอที่รอร้านยืนยันอยู่ กรุณากลับไปดูสถานะคำขอเดิม");
      assertCustomerSubmissionCooldown(uid);
      const envelope = prepareCustomerSubmissionEnvelope(uid, items, input);
      setPendingSubmission(envelope);
      return executeEnvelope(envelope);
    },
    [uid, orderingControl, activeRequestId, executeEnvelope],
  );
  const retryPending = useCallback(async () => {
    if (!uid) throw new Error("กำลังเชื่อมต่อระบบ กรุณาลองใหม่");
    const envelope = loadCustomerSubmissionEnvelope(uid);
    if (!envelope) throw new Error("ไม่พบคำขอที่รอตรวจสอบ");
    return executeEnvelope(envelope);
  }, [uid, executeEnvelope]);
  const discardPending = useCallback(async () => {
    if (!uid) throw new Error("กำลังเชื่อมต่อระบบ กรุณาลองใหม่");
    return withCustomerSubmissionLock(uid, async () => {
      const envelope = loadCustomerSubmissionEnvelope(uid);
      if (!envelope) {
        setPendingSubmission(null);
        return null;
      }
      if (envelope.ownerUid !== uid)
        throw new Error(
          "ตัวตนสำหรับคำขอเปลี่ยนไป ระบบจะไม่สร้างคำขอใหม่ กรุณาติดต่อพนักงาน",
        );
      const profileState = loadCustomerProfileActiveRequest(uid);
      if (profileState.status === "blocked")
        throw new Error(
          "ตัวตนสำหรับคำขอเปลี่ยนไป ระบบจะไม่สร้างคำขอใหม่ กรุณาติดต่อพนักงาน",
        );
      if (profileState.status === "active") {
        const activeRequest = await resolveActiveRequest(
          profileState.pointer.requestId,
        );
        if (activeRequest) return activeRequest;
      }
      if (db) {
        const firestore = db;
        let existing: Awaited<ReturnType<typeof getDoc>> | null = null;
        try {
          existing = await getDoc(
            doc(firestore, "customerOrderRequests", envelope.retryId),
          );
        } catch (probeCause) {
          if (!isDeterministicNotFoundProbeError(probeCause)) {
            throw new Error(
              "ยังไม่สามารถตรวจสอบกับระบบได้ว่าคำขอเดิมถูกส่งสำเร็จหรือไม่ กรุณาลองใหม่เมื่อเชื่อมต่ออินเทอร์เน็ต",
              { cause: probeCause },
            );
          }
        }
        if (existing?.exists()) {
          const recovered = await hydrateCustomerRequest(
            firestore,
            existing.data() as CustomerOrderRequest,
          );
          if (
            recovered.ownerUid !== uid ||
            recovered.id !== envelope.retryId ||
            recovered.retryId !== envelope.retryId
          )
            throw new Error(
              "ไม่สามารถตรวจสอบคำขอเดิมได้ กรุณาติดต่อพนักงาน",
            );
          markCustomerSubmissionSubmitted(envelope);
          setPendingSubmission(null);
          setActiveRequestId(recovered.id);
          recordCustomerSubmissionAccepted(uid);
          return recovered;
        }
      }
      clearCustomerSubmissionEnvelope(uid, envelope.retryId);
      setPendingSubmission(null);
      return null;
    });
  }, [uid, resolveActiveRequest]);
  const resolvedProducts = useMemo(
    () => applyPublicProductOverrides(products, publicPromotions),
    [products, publicPromotions],
  );
  const resolvedPromotions = useMemo(
    () =>
      firebaseReady
        ? publicPromotionsToSettings(publicPromotions)
        : DEFAULT_PROMOTIONS_SETTINGS,
    [publicPromotions],
  );
  const resolvedPackagingPricing = useMemo(
    () =>
      firebaseReady
        ? publicPackagingPricingToSettings(publicPackagingPricing)
        : DEFAULT_PACKAGING_PRICING,
    [publicPackagingPricing],
  );
  const value = useMemo<CustomerValue>(
    () => ({
      uid,
      products: resolvedProducts,
      optionGroups,
      availability,
      promotions: resolvedPromotions,
      packagingPricing: resolvedPackagingPricing,
      loading,
      authError,
      orderingControl,
      pendingSubmission,
      activeRequestId,
      submit,
      retryPending,
      discardPending,
      retryAuth,
    }),
    [
      uid,
      resolvedProducts,
      optionGroups,
      availability,
      resolvedPromotions,
      resolvedPackagingPricing,
      loading,
      authError,
      orderingControl,
      pendingSubmission,
      activeRequestId,
      submit,
      retryPending,
      discardPending,
      retryAuth,
    ],
  );
  return (
    <CustomerContext.Provider value={value}>{children}</CustomerContext.Provider>
  );
}

export function useCustomer() {
  const value = useContext(CustomerContext);
  if (!value) throw new Error("CustomerProvider missing");
  return value;
}
