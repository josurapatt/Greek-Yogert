import {
  ArrowUpDown,
  Copy,
  FolderCog,
  Plus,
  Save,
  Search,
  Tag,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CategoryManagerModal from "../components/CategoryManagerModal";
import GlobalPackagingAvailabilityToggle from "../components/GlobalPackagingAvailabilityToggle";
import OptionGroupManager from "../components/OptionGroupManager";
import { ReorderBanner, ReorderCardControls } from "../components/PosReorderKit";
import ProductImage from "../components/ProductImage";
import ProductImageUploadField from "../components/ProductImageUploadField";
import ProductOptionAssignmentsField from "../components/ProductOptionAssignmentsField";
import PromotionOverrideModal from "../components/PromotionOverrideModal";
import StorePromotionModal from "../components/StorePromotionModal";
import { catalogueAdminErrorMessage } from "../catalogueAdmin";
import { normalizeProduct, toppings } from "../data";
import { useShowLegacyFields } from "../devMode";
import {
  getChannelRules,
  getChoiceSurcharge,
  getProductPrice,
  money,
} from "../lib";
import { productSelectedOptionLimits } from "../customerRequestPolicy";
import {
  fallbackOptionGroups,
  normalizeProductOptionGroupAssignments,
  toppingsOptionGroupId,
} from "../optionCatalogue";
import { useData } from "../store";
import {
  AVAILABILITY_WRITE_TIMEOUT_MS,
  createSerialQueue,
} from "../utils/asyncQueue";
import {
  DEFAULT_PROMOTIONS_SETTINGS,
  formatChannelRuleSummary,
  formatOverrideChannelsSummary,
  formatPromotionBadge,
  formatScheduleSummary,
  getChoicePromotionConfig,
  getChoicePromotionKey,
  isScheduleActive,
  resolveProductPromotion,
  validateChoicePromotion,
  validateProductPromotion,
} from "../utils/discountPricing";
import {
  applyProductOrder,
  getProductCategoryName,
  loadFloatingChoices,
  loadManagedCategories,
  loadProductCategoryOverrides,
  loadProductOrder,
  saveManagedCategories,
  saveProductCategoryOverrides,
  saveProductOrder,
  type ManagedCategory,
} from "../utils/posPreferences";
import {
  partitionProductsForManagement,
  type OptimisticProductState,
} from "../utils/productSorting";
import { showStaffToast } from "../utils/staffToastBus";
import { createToggleCoalescer } from "../utils/toggleCoalescer";
import { useReorderDraft } from "../utils/useReorderDraft";
import type {
  ChannelGroup,
  ChannelToppingRules,
  ChoicePromotionConfig,
  OptionChoice,
  OptionGroup,
  OrderChannel,
  Product,
  ProductDisabledSource,
  ProductPromotionConfig,
  ToppingAvailability,
} from "../types";

type ProductsTab = "availability" | "products" | "groups" | "promotions";

const MAX_PRODUCT_PRICE = 100_000;
const MAX_SURCHARGE_PRICE = 10_000;

function channelPriceInputValue(
  product: Product,
  channel: OrderChannel,
): number | string {
  const channelPrices = product.channelPrices;
  if (channelPrices && channel in channelPrices) {
    const value = channelPrices[channel];
    return typeof value === "number" && Number.isFinite(value) ? value : "";
  }
  const fallback = getProductPrice(product, channel);
  return Number.isFinite(fallback) ? fallback : "";
}

const blankProduct = (catalogueToppings: OptionChoice[]) =>
  normalizeProduct({
    id: `product-${Date.now()}`,
    name: "สินค้าใหม่",
    price: 0,
    emoji: "🥣",
    description: ["กรีกโยเกิร์ต"],
    optionMode: "none",
    includedToppings: 0,
    maxSelectedOptions: 0,
    granolaOptions: ["กล้วย", "เบอร์รี่รวม", "ช็อกโกแลต", "น้ำผึ้ง"],
    availableToppingIds: catalogueToppings
      .filter((item) => item.active)
      .map((item) => item.id),
    premiumToppingIds: catalogueToppings
      .filter((item) => item.active && item.classification === "premium")
      .map((item) => item.id),
    premiumIncludedSurcharge: 5,
    extraNormalPrice: 10,
    extraPremiumPrice: 15,
    supportsSeparatedToppingPackaging: true,
    optionGroupAssignments: [],
    active: true,
  });

function productOptionSummary(
  product: Product,
  optionGroups: OptionGroup[],
): string {
  if (product.optionGroupAssignments !== undefined) {
    if (product.optionGroupAssignments.length === 0)
      return "ไม่มีตัวเลือกเพิ่มเติม";
    const names = product.optionGroupAssignments
      .map(
        (assignment) =>
          optionGroups.find((group) => group.id === assignment.groupId)
            ?.displayName,
      )
      .filter(Boolean);
    return names.length > 0
      ? `กลุ่ม: ${names.join(", ")}`
      : `${product.optionGroupAssignments.length} กลุ่มตัวเลือก`;
  }
  if (product.optionMode === "toppings")
    return `รวม ${product.includedToppings} ท็อปปิ้ง`;
  if (product.optionMode === "granola") return "เลือกรสกราโนล่า";
  return "ไม่มีตัวเลือกบังคับ";
}

export default function ProductsPage() {
  const {
    products: storedProducts,
    optionGroups: storedOptionGroups,
    promotions: storedPromotions,
    toppingAvailability,
    syncError = "",
    saveProduct,
    savePromotions,
    setToppingAvailability,
  } = useData();
  const promotions = storedPromotions ?? DEFAULT_PROMOTIONS_SETTINGS;
  const showLegacyFields = useShowLegacyFields();
  const optionGroups = storedOptionGroups ?? fallbackOptionGroups;
  const catalogueToppings =
    optionGroups.find((group) => group.id === toppingsOptionGroupId)?.choices ??
    toppings.map((topping, displayOrder) => ({
      id: topping.id,
      name: topping.name,
      active: true,
      displayOrder,
      classification: topping.premium
        ? ("premium" as const)
        : ("normal" as const),
      surcharge: 0,
      availabilityId: topping.id,
      everUsed: true,
    }));

  const [activeTab, setActiveTab] = useState<ProductsTab>("availability");
  const [editing, setEditing] = useState<Product | null>(null);
  const [descriptionText, setDescriptionText] = useState("");
  const [granolaOptionsText, setGranolaOptionsText] = useState("");
  const [editingCategory, setEditingCategory] = useState<string>("");
  const [saved, setSaved] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const productModalLockRef = useRef(false);
  const promoSaveLockRef = useRef(false);
  const storePromoLockRef = useRef(false);
  const [assignmentValidationError, setAssignmentValidationError] =
    useState("");
  useEffect(() => {
    setAssignmentValidationError("");
  }, [editing?.id]);
  const [pendingProductIds, setPendingProductIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [optimisticProductState, setOptimisticProductState] = useState<
    Record<string, OptimisticProductState>
  >({});
  const coalescerRef = useRef(
    createToggleCoalescer<{
      active: boolean;
      disabledSource: ProductDisabledSource | null;
      product: Product;
    }>(),
  );
  const storedProductsRef = useRef(storedProducts);
  const availabilityQueueRef = useRef(createSerialQueue());
  const reconcileOptimisticProducts = useCallback(
    (productsList: Product[]) => {
      setOptimisticProductState((current) => {
        const entries = Object.entries(current);
        if (entries.length === 0) return current;
        let changed = false;
        const next = { ...current };
        for (const [id, expected] of entries) {
          if (!coalescerRef.current.canReconcile(id, expected.rev ?? 0))
            continue;
          const stored = productsList.find((entry) => entry.id === id);
          if (!stored) continue;
          const storedSource =
            stored.active === false ? (stored.disabledSource ?? null) : null;
          const expectedSource =
            expected.active === false ? (expected.disabledSource ?? null) : null;
          if (
            stored.active === expected.active &&
            storedSource === expectedSource
          ) {
            delete next[id];
            changed = true;
          }
        }
        return changed ? next : current;
      });
    },
    [],
  );
  const clearOptimisticProduct = useCallback((productId: string) => {
    if (coalescerRef.current.isInFlight(productId)) return;
    setOptimisticProductState((current) => {
      // Return a fresh shallow copy so memoized product lists re-read after saves.
      const next = { ...current };
      delete next[productId];
      return next;
    });
  }, []);

  // Managed categories & shared card ordering (localStorage-backed)
  const [managedCategories, setManagedCategories] = useState<ManagedCategory[]>(
    () => loadManagedCategories(),
  );
  const [categoryOverrides, setCategoryOverrides] = useState<
    Record<string, string>
  >(() => loadProductCategoryOverrides());
  const [productOrderIds, setProductOrderIds] = useState<string[]>(() =>
    loadProductOrder(),
  );
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const reorder = useReorderDraft();

  const { primary: rawPrimary, menuDisabled: rawMenuDisabled } = useMemo(
    () => partitionProductsForManagement(storedProducts, optimisticProductState),
    [storedProducts, optimisticProductState],
  );
  const primaryProducts = useMemo(
    () => applyProductOrder(rawPrimary, productOrderIds),
    [rawPrimary, productOrderIds],
  );
  const menuDisabledProducts = useMemo(
    () => applyProductOrder(rawMenuDisabled, productOrderIds),
    [rawMenuDisabled, productOrderIds],
  );

  const displayedPrimary = useMemo(() => {
    if (!reorder.active) return primaryProducts;
    const byId = new Map(primaryProducts.map((p) => [p.id, p]));
    return reorder.draftIds
      .map((id) => byId.get(id))
      .filter((p): p is Product => Boolean(p));
  }, [reorder.active, reorder.draftIds, primaryProducts]);

  const [productStatusError, setProductStatusError] = useState("");
  const [pendingChoiceIds, setPendingChoiceIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [optimisticChoiceAvailable, setOptimisticChoiceAvailable] = useState<
    Record<string, { available: boolean; rev: number }>
  >({});
  const [choiceError, setChoiceError] = useState("");
  const choiceCoalescerRef = useRef(createToggleCoalescer<boolean>());
  const toppingAvailabilityRef = useRef(toppingAvailability);
  const reconcileOptimisticChoices = useCallback(
    (availabilityMap: ToppingAvailability) => {
      setOptimisticChoiceAvailable((current) => {
        const entries = Object.entries(current);
        if (entries.length === 0) return current;
        let changed = false;
        const next = { ...current };
        for (const [id, expected] of entries) {
          if (!choiceCoalescerRef.current.canReconcile(id, expected.rev))
            continue;
          const stored = availabilityMap[id] !== false;
          if (stored === expected.available) {
            delete next[id];
            changed = true;
          }
        }
        return changed ? next : current;
      });
    },
    [],
  );

  // Promotions Tab state
  const [storePromoOpen, setStorePromoOpen] = useState(false);
  const [promoSearch, setPromoSearch] = useState("");
  const [promoProductTarget, setPromoProductTarget] = useState<Product | null>(
    null,
  );
  const [promoChoiceTarget, setPromoChoiceTarget] =
    useState<OptionChoice | null>(null);
  const [promoError, setPromoError] = useState("");
  const [promoSaving, setPromoSaving] = useState(false);
  const toppingPromoSectionRef = useRef<HTMLDivElement | null>(null);
  const [floatingChoices, setFloatingChoices] = useState<OptionChoice[]>(() =>
    loadFloatingChoices(),
  );

  useEffect(() => {
    if (activeTab === "promotions") {
      setFloatingChoices(loadFloatingChoices());
    }
  }, [activeTab]);

  useEffect(() => {
    storedProductsRef.current = storedProducts;
    reconcileOptimisticProducts(storedProducts);
  }, [storedProducts, reconcileOptimisticProducts]);

  useEffect(() => {
    toppingAvailabilityRef.current = toppingAvailability;
    reconcileOptimisticChoices(toppingAvailability);
  }, [toppingAvailability, reconcileOptimisticChoices]);

  const change = <K extends keyof Product>(key: K, value: Product[K]) =>
    setEditing((product) => (product ? { ...product, [key]: value } : product));

  const setPrice = (channel: OrderChannel, value: number) =>
    setEditing((product) =>
      product
        ? {
            ...product,
            price: channel === "หน้าร้าน" ? value : product.price,
            channelPrices: { ...product.channelPrices, [channel]: value },
          }
        : product,
    );

  const setRule = <K extends keyof ChannelToppingRules>(
    group: ChannelGroup,
    key: K,
    value: ChannelToppingRules[K],
  ) =>
    setEditing((product) => {
      if (!product) return product;
      const current = getChannelRules(
        product,
        group === "platform" ? "Lineman" : "หน้าร้าน",
      );
      return {
        ...product,
        channelRules: {
          ...product.channelRules,
          [group]: { ...current, [key]: value },
        },
      };
    });

  const openEditor = (product: Product) => {
    setSaveError("");
    const normalized = normalizeProduct(product);
    setEditing(normalized);
    setDescriptionText(normalized.description.join("\n"));
    setGranolaOptionsText(normalized.granolaOptions.join(", "));
    setEditingCategory(
      getProductCategoryName(product, categoryOverrides, managedCategories),
    );
  };

  const openNewProduct = () => {
    setSaveError("");
    const blank = blankProduct(catalogueToppings);
    setEditing(blank);
    setDescriptionText(blank.description.join("\n"));
    setGranolaOptionsText(blank.granolaOptions.join(", "));
    setEditingCategory(managedCategories[0]?.name ?? "เมนูแนะนำ");
  };

  const save = async () => {
    if (!editing || saving || productModalLockRef.current) return;
    const trimmedName = editing.name.trim();
    if (!trimmedName) {
      setSaveError("กรุณากรอกชื่อสินค้า");
      return;
    }
    if (trimmedName.length > 120) {
      setSaveError("ชื่อสินค้าต้องไม่เกิน 120 ตัวอักษร");
      return;
    }
    if (
      !Number.isFinite(editing.price) ||
      editing.price < 0 ||
      editing.price > MAX_PRODUCT_PRICE
    ) {
      setSaveError(
        `ราคาสินค้าต้องเป็นตัวเลขระหว่าง 0 ถึง ${MAX_PRODUCT_PRICE.toLocaleString("en-US")} บาท`,
      );
      return;
    }
    const channelPriceLabels: Array<
      [keyof NonNullable<Product["channelPrices"]>, string]
    > = [
      ["หน้าร้าน", "หน้าร้าน"],
      ["Openchat", "OpenChat"],
      ["Lineman", "LINE MAN"],
      ["Grab", "Grab"],
    ];
    for (const [channel, label] of channelPriceLabels) {
      const value = editing.channelPrices?.[channel];
      if (
        value === undefined ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > MAX_PRODUCT_PRICE
      ) {
        setSaveError(
          `ราคาช่องทาง ${label} ต้องเป็นตัวเลขระหว่าง 0 ถึง ${MAX_PRODUCT_PRICE.toLocaleString("en-US")} บาท`,
        );
        return;
      }
    }
    const granolaOptions = granolaOptionsText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (editing.optionGroupAssignments === undefined) {
      if (editing.optionMode === "granola" && granolaOptions.length === 0) {
        setSaveError("กรุณาระบุรสกราโนล่าอย่างน้อย 1 รส");
        return;
      }
      if (editing.optionMode === "toppings") {
        if (
          !Number.isInteger(editing.includedToppings) ||
          editing.includedToppings < 0 ||
          editing.includedToppings > 10
        ) {
          setSaveError("จำนวนท็อปปิ้งที่รวมต้องเป็นจำนวนเต็มระหว่าง 0 ถึง 10");
          return;
        }
        const maxSelected = editing.maxSelectedOptions ?? 10;
        if (!Number.isInteger(maxSelected) || maxSelected < 0 || maxSelected > 10) {
          setSaveError("จำนวนท็อปปิ้งสูงสุดต้องเป็นจำนวนเต็มระหว่าง 0 ถึง 10");
          return;
        }
        if (maxSelected < editing.includedToppings) {
          setSaveError("จำนวนท็อปปิ้งสูงสุดต้องไม่น้อยกว่าจำนวนท็อปปิ้งที่รวม");
          return;
        }
        for (const channel of ["หน้าร้าน", "Lineman"] as const) {
          const ruleSet = getChannelRules(editing, channel);
          const surchargeValues = [
            ruleSet.premiumIncludedSurcharge,
            ruleSet.extraNormalPrice,
            ruleSet.extraPremiumPrice,
          ];
          if (
            surchargeValues.some(
              (value) =>
                !Number.isFinite(value) ||
                value < 0 ||
                value > MAX_SURCHARGE_PRICE,
            )
          ) {
            setSaveError(
              `ค่าธรรมเนียมท็อปปิ้งต้องเป็นตัวเลขระหว่าง 0 ถึง ${MAX_SURCHARGE_PRICE.toLocaleString("en-US")} บาท`,
            );
            return;
          }
        }
      }
    }
    const nextProduct: Product = {
      ...editing,
      name: trimmedName,
      emoji: editing.emoji.trim() || "🥣",
      description: descriptionText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean),
      ...(editing.optionMode === "granola" ? { granolaOptions } : {}),
    };
    const promoErrors = validateProductPromotion(
      nextProduct.promotion,
      nextProduct,
    );
    if (promoErrors.length > 0) {
      setSaveError(promoErrors.join(" • "));
      return;
    }
    if (assignmentValidationError) {
      setSaveError(assignmentValidationError);
      return;
    }
    productModalLockRef.current = true;
    try {
      setSaving(true);
      setSaveError("");
      const normalizedAssignments =
        nextProduct.optionGroupAssignments !== undefined
          ? normalizeProductOptionGroupAssignments(
              nextProduct.optionGroupAssignments,
            )
          : undefined;
      const normalizedProduct: Product =
        normalizedAssignments !== undefined
          ? { ...nextProduct, optionGroupAssignments: normalizedAssignments }
          : nextProduct;
      productSelectedOptionLimits(normalizedProduct, optionGroups);
      const productToSave: Product = normalizedProduct.active
        ? { ...normalizedProduct, disabledSource: undefined }
        : normalizedProduct;
      await saveProduct(productToSave);
      clearOptimisticProduct(productToSave.id);
      if (editingCategory) {
        const nextOverrides = {
          ...categoryOverrides,
          [editing.id]: editingCategory,
        };
        setCategoryOverrides(nextOverrides);
        saveProductCategoryOverrides(nextOverrides);
      }
      setSaved(editing.id);
      setEditing(null);
      setTimeout(() => setSaved(""), 1800);
    } catch (cause) {
      setSaveError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกสินค้าได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      productModalLockRef.current = false;
      setSaving(false);
    }
  };

  // Discontinue / Restore actions strictly inside Edit Product Modal
  const handleDiscontinueFromModal = async () => {
    if (!editing || saving || productModalLockRef.current) return;
    const snapshot = structuredClone(editing);
    productModalLockRef.current = true;
    try {
      setSaving(true);
      setSaveError("");
      await saveProduct({
        ...editing,
        active: false,
        disabledSource: "menu",
      });
      clearOptimisticProduct(snapshot.id);
      setEditing(null);
      showStaffToast({
        message: `ยกเลิกขาย "${snapshot.name}" แล้ว (ย้ายลงด้านล่างในเมนูหลัก)`,
        onUndo: async () => {
          await saveProduct(snapshot);
          clearOptimisticProduct(snapshot.id);
        },
      });
    } catch (cause) {
      setSaveError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถยกเลิกขายเมนูได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      productModalLockRef.current = false;
      setSaving(false);
    }
  };

  const handleRestoreFromModal = async () => {
    if (!editing || saving || productModalLockRef.current) return;
    const snapshot = structuredClone(editing);
    productModalLockRef.current = true;
    try {
      setSaving(true);
      setSaveError("");
      await saveProduct({
        ...editing,
        active: true,
        disabledSource: undefined,
      });
      clearOptimisticProduct(snapshot.id);
      setEditing(null);
      showStaffToast({
        message: `เปิดขาย "${snapshot.name}" อีกครั้งแล้ว`,
        onUndo: async () => {
          await saveProduct(snapshot);
          clearOptimisticProduct(snapshot.id);
        },
      });
    } catch (cause) {
      setSaveError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถเปิดขายเมนูได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      productModalLockRef.current = false;
      setSaving(false);
    }
  };

  const toggleProductActive = async (
    product: Product,
    source: ProductDisabledSource,
  ) => {
    const currentState = optimisticProductState[product.id];
    const currentActive = currentState ? currentState.active : product.active;
    const nextActive = !currentActive;
    const nextDisabledSource: ProductDisabledSource | null = nextActive
      ? null
      : source;
    const { rev, shouldStartFlush } = coalescerRef.current.schedule(
      product.id,
      {
        active: nextActive,
        disabledSource: nextDisabledSource,
        product,
      },
    );

    setOptimisticProductState((current) => ({
      ...current,
      [product.id]: {
        active: nextActive,
        disabledSource: nextDisabledSource,
        rev,
      },
    }));
    setPendingProductIds((current) => {
      const next = new Set(current);
      next.add(product.id);
      return next;
    });
    setProductStatusError("");

    if (!shouldStartFlush) return;

    while (true) {
      const intent = coalescerRef.current.getLatest(product.id);
      if (!intent) break;
      try {
        const payload: Product = intent.value.active
          ? {
              ...intent.value.product,
              active: true,
              disabledSource: undefined,
            }
          : {
              ...intent.value.product,
              active: false,
              disabledSource: intent.value.disabledSource ?? source,
            };
        const executed = await availabilityQueueRef.current.enqueue(
          async (ctx) => {
            ctx.throwIfTimedOut();
            const latest = coalescerRef.current.getLatest(product.id);
            if (!latest || latest.rev !== intent.rev) return false;
            await saveProduct(payload);
            ctx.throwIfTimedOut();
            return true;
          },
          { executionTimeoutMs: AVAILABILITY_WRITE_TIMEOUT_MS },
        );
        if (!executed) continue;
        const done = coalescerRef.current.markCommitted(product.id, intent.rev);
        if (done) {
          reconcileOptimisticProducts(storedProductsRef.current);
          setPendingProductIds((current) => {
            const next = new Set(current);
            next.delete(product.id);
            return next;
          });
          break;
        }
      } catch (cause) {
        const { isLatest } = coalescerRef.current.markFailed(
          product.id,
          intent.rev,
        );
        if (isLatest) {
          setOptimisticProductState((current) => {
            const next = { ...current };
            delete next[product.id];
            return next;
          });
          setPendingProductIds((current) => {
            const next = new Set(current);
            next.delete(product.id);
            return next;
          });
          setProductStatusError(
            catalogueAdminErrorMessage(
              cause,
              "ไม่สามารถเปลี่ยนสถานะเมนูได้ กรุณาลองใหม่",
            ),
          );
          break;
        }
      }
    }
  };

  const changeChoiceAvailability = async (
    availabilityId: string,
    available: boolean,
  ) => {
    const { rev, shouldStartFlush } = choiceCoalescerRef.current.schedule(
      availabilityId,
      available,
    );
    setOptimisticChoiceAvailable((current) => ({
      ...current,
      [availabilityId]: { available, rev },
    }));
    setPendingChoiceIds((current) => {
      const next = new Set(current);
      next.add(availabilityId);
      return next;
    });
    setChoiceError("");
    if (!shouldStartFlush) return;
    while (true) {
      const intent = choiceCoalescerRef.current.getLatest(availabilityId);
      if (!intent) break;
      try {
        const executed = await availabilityQueueRef.current.enqueue(
          async (ctx) => {
            ctx.throwIfTimedOut();
            const latest = choiceCoalescerRef.current.getLatest(availabilityId);
            if (!latest || latest.rev !== intent.rev) return false;
            await setToppingAvailability(availabilityId, intent.value);
            ctx.throwIfTimedOut();
            return true;
          },
          { executionTimeoutMs: AVAILABILITY_WRITE_TIMEOUT_MS },
        );
        if (!executed) continue;
        const done = choiceCoalescerRef.current.markCommitted(
          availabilityId,
          intent.rev,
        );
        if (done) {
          reconcileOptimisticChoices(toppingAvailabilityRef.current);
          setPendingChoiceIds((current) => {
            const next = new Set(current);
            next.delete(availabilityId);
            return next;
          });
          break;
        }
      } catch (cause) {
        const { isLatest } = choiceCoalescerRef.current.markFailed(
          availabilityId,
          intent.rev,
        );
        if (isLatest) {
          setOptimisticChoiceAvailable((current) => {
            const next = { ...current };
            delete next[availabilityId];
            return next;
          });
          setPendingChoiceIds((current) => {
            const next = new Set(current);
            next.delete(availabilityId);
            return next;
          });
          setChoiceError(
            catalogueAdminErrorMessage(
              cause,
              "ไม่สามารถเปลี่ยนสถานะเปิดขายได้ กรุณาลองใหม่",
            ),
          );
          break;
        }
      }
    }
  };

  const handleSaveCategories = (
    nextCategories: ManagedCategory[],
    renames: Array<{ oldName: string; newName: string }>,
  ) => {
    setManagedCategories(nextCategories);
    saveManagedCategories(nextCategories);
    if (renames.length > 0) {
      const renameMap = new Map(renames.map((r) => [r.oldName, r.newName]));
      const nextOverrides = { ...categoryOverrides };
      let changed = false;
      for (const product of storedProducts) {
        const current = getProductCategoryName(
          product,
          categoryOverrides,
          managedCategories,
        );
        const renamed = renameMap.get(current);
        if (renamed) {
          nextOverrides[product.id] = renamed;
          changed = true;
        }
      }
      if (changed) {
        setCategoryOverrides(nextOverrides);
        saveProductCategoryOverrides(nextOverrides);
      }
    }
    setCategoryModalOpen(false);
    showStaffToast({
      message: "บันทึกหมวดหมู่เมนูแล้ว (ซิงก์กับ POS เรียบร้อย)",
      durationMs: 3000,
    });
  };

  const categoryUsageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of storedProducts) {
      const name = getProductCategoryName(
        p,
        categoryOverrides,
        managedCategories,
      );
      counts[name] = (counts[name] ?? 0) + 1;
    }
    return counts;
  }, [storedProducts, categoryOverrides, managedCategories]);

  const handleSaveProductReorder = () => {
    const prevOrder = [...productOrderIds];
    const hiddenIds = menuDisabledProducts.map((p) => p.id);
    const finalOrder = [...reorder.draftIds, ...hiddenIds];
    setProductOrderIds(finalOrder);
    saveProductOrder(finalOrder);
    reorder.cancel();
    showStaffToast({
      message: "บันทึกลำดับเมนูแล้ว (ซิงก์ POS / เมนูหลัก / เช็คของหมด)",
      onUndo: () => {
        setProductOrderIds(prevOrder);
        saveProductOrder(prevOrder);
      },
    });
  };

  // Deduplicate active choices by availabilityId (plus floating pool choices for Tab 4 promotions)
  const deduplicatedActiveChoices = useMemo(() => {
    const map = new Map<
      string,
      { choice: OptionChoice; groupNames: string[]; minOrder: number }
    >();
    for (const group of optionGroups.filter((g) => g.active)) {
      for (const choice of group.choices.filter((c) => c.active)) {
        const key = choice.availabilityId ?? choice.id;
        const existing = map.get(key);
        if (!existing) {
          map.set(key, {
            choice,
            groupNames: [group.displayName],
            minOrder: group.displayOrder * 1000 + choice.displayOrder,
          });
        } else {
          if (!existing.groupNames.includes(group.displayName)) {
            existing.groupNames.push(group.displayName);
          }
        }
      }
    }
    return [...map.entries()]
      .sort(([, a], [, b]) => a.minOrder - b.minOrder)
      .map(([availabilityId, data]) => ({ availabilityId, ...data }));
  }, [optionGroups]);

  const promoPoolChoices = useMemo(() => {
    const map = new Map<
      string,
      { availabilityId: string; choice: OptionChoice; groupNames: string[] }
    >();
    for (const entry of deduplicatedActiveChoices) {
      map.set(entry.availabilityId, {
        availabilityId: entry.availabilityId,
        choice: entry.choice,
        groupNames: entry.groupNames,
      });
    }
    for (const floating of floatingChoices) {
      if (!floating.active) continue;
      const key = floating.availabilityId ?? floating.id;
      if (!map.has(key)) {
        map.set(key, {
          availabilityId: key,
          choice: floating,
          groupNames: [],
        });
      }
    }
    return [...map.values()];
  }, [deduplicatedActiveChoices, floatingChoices]);

  const promoChoiceIsLegacyTopping = useMemo(() => {
    if (!promoChoiceTarget) return false;
    const targetKey = getChoicePromotionKey(promoChoiceTarget);
    return optionGroups.some(
      (group) =>
        group.pricingMode === "legacy-topping" &&
        group.choices.some(
          (choice) =>
            choice.id === promoChoiceTarget.id ||
            (choice.availabilityId ?? choice.id) === targetKey,
        ),
    );
  }, [optionGroups, promoChoiceTarget]);

  const saveQuickProductPromo = async (
    product: Product,
    nextConfig: ProductPromotionConfig,
  ) => {
    if (promoSaving || promoSaveLockRef.current) return;
    const errors = validateProductPromotion(nextConfig, product);
    if (errors.length > 0) {
      setPromoError(errors.join(" • "));
      return;
    }
    promoSaveLockRef.current = true;
    setPromoError("");
    setPromoSaving(true);
    try {
      await saveProduct({ ...product, promotion: nextConfig });
      clearOptimisticProduct(product.id);
      setPromoProductTarget(null);
      showStaffToast({
        message: `บันทึกโปรโมชั่นสำหรับ "${product.name}" แล้ว`,
        durationMs: 2500,
      });
    } catch (cause) {
      setPromoError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกโปรโมชั่นเมนูได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      promoSaveLockRef.current = false;
      setPromoSaving(false);
    }
  };

  const saveQuickChoicePromo = async (
    choice: OptionChoice,
    nextConfig: ChoicePromotionConfig,
  ) => {
    if (promoSaving || promoSaveLockRef.current) return;
    const errors = validateChoicePromotion(
      nextConfig,
      choice,
      getChoiceSurcharge,
      { isLegacyTopping: promoChoiceIsLegacyTopping },
    );
    if (errors.length > 0) {
      setPromoError(errors.join(" • "));
      return;
    }
    promoSaveLockRef.current = true;
    setPromoError("");
    setPromoSaving(true);
    try {
      const promoKey = getChoicePromotionKey(choice);
      const nextChoicePromotions: Record<string, ChoicePromotionConfig> = {
        ...promotions.choicePromotions,
        [promoKey]: nextConfig,
      };
      const relatedIds = new Set<string>([choice.id]);
      for (const group of optionGroups) {
        for (const candidate of group.choices) {
          if ((candidate.availabilityId ?? candidate.id) === promoKey)
            relatedIds.add(candidate.id);
        }
      }
      for (const floating of floatingChoices) {
        if ((floating.availabilityId ?? floating.id) === promoKey)
          relatedIds.add(floating.id);
      }
      for (const relatedId of relatedIds) {
        if (relatedId !== promoKey) delete nextChoicePromotions[relatedId];
      }
      await savePromotions?.({
        ...promotions,
        choicePromotions: nextChoicePromotions,
      });
      setPromoChoiceTarget(null);
      showStaffToast({
        message: `บันทึกโปรโมชั่นตัวเลือก "${choice.name}" แล้ว`,
        durationMs: 2500,
      });
    } catch (cause) {
      setPromoError(
        catalogueAdminErrorMessage(
          cause,
          "ไม่สามารถบันทึกโปรโมชั่นตัวเลือกได้ กรุณาลองใหม่",
        ),
      );
    } finally {
      promoSaveLockRef.current = false;
      setPromoSaving(false);
    }
  };

  const isEditingExisting = Boolean(
    editing && storedProducts.some((p) => p.id === editing.id),
  );

  const filteredPromoProducts = useMemo(() => {
    const q = promoSearch.trim().toLocaleLowerCase("th");
    return primaryProducts.filter(
      (p) => !q || p.name.toLocaleLowerCase("th").includes(q),
    );
  }, [primaryProducts, promoSearch]);

  return (
    <div className="page v4-catalogue-page">
      <div className="page-heading v4-page-heading">
        <div>
          <h1>จัดการสินค้า</h1>
        </div>
        {activeTab === "products" && (
          <div className="v4-section-actions">
            <button
              type="button"
              className="v4-btn v4-btn-secondary"
              disabled={reorder.active}
              onClick={() => setCategoryModalOpen(true)}
            >
              <FolderCog size={16} /> จัดการหมวดหมู่
            </button>
            <button
              className="primary v4-btn v4-btn-primary"
              type="button"
              disabled={reorder.active}
              onClick={openNewProduct}
            >
              <Plus size={16} /> เพิ่มสินค้า
            </button>
          </div>
        )}
      </div>

      {showLegacyFields && (
        <div className="notice" role="status">
          <strong>โหมด Dev เปิดอยู่:</strong> กำลังแสดงฟิลด์ Legacy
          และข้อมูลเทคนิคชั่วคราวในเซสชันนี้
        </div>
      )}

      {/* 4 Clean Tabs */}
      <div
        className="page-tabs v4-four-tabs"
        role="tablist"
        aria-label="หมวดจัดการสินค้า"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "availability"}
          className={activeTab === "availability" ? "tab active" : "tab"}
          onClick={() => {
            reorder.cancel();
            setActiveTab("availability");
          }}
        >
          เช็คของหมด
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "products"}
          className={activeTab === "products" ? "tab active" : "tab"}
          onClick={() => {
            reorder.cancel();
            setActiveTab("products");
          }}
        >
          เมนูหลัก
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "groups"}
          className={activeTab === "groups" ? "tab active" : "tab"}
          onClick={() => {
            reorder.cancel();
            setActiveTab("groups");
          }}
        >
          ตัวเลือก / ท็อปปิ้ง
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "promotions"}
          className={activeTab === "promotions" ? "tab active" : "tab"}
          onClick={() => {
            reorder.cancel();
            setActiveTab("promotions");
          }}
        >
          โปรโมชั่น
        </button>
      </div>

      {(syncError || productStatusError || choiceError) && (
        <div className="validation availability-error-toast">
          <span role="alert">
            {productStatusError || choiceError || syncError}
          </span>
          {(productStatusError || choiceError) && (
            <button
              type="button"
              className="inline-helper-btn"
              onClick={() => {
                setProductStatusError("");
                setChoiceError("");
              }}
            >
              ปิด
            </button>
          )}
        </div>
      )}

      {/* TAB 1: เช็คของหมด */}
      {activeTab === "availability" && (
        <section className="availability-panel" role="tabpanel">
          <GlobalPackagingAvailabilityToggle className="global-packaging-summary" />

          <div className="v4-section-head">
            <div>
              <h2>สถานะเมนูหลัก</h2>
              <p>
                เปิดหรือปิดขายชั่วคราว มีผลทั้งหน้าร้านและ QR
                {menuDisabledProducts.length > 0 && (
                  <span className="v4-hidden-note">
                    {" "}
                    · ซ่อนเมนูที่ปิดขายจากเมนูหลัก {menuDisabledProducts.length} รายการ
                  </span>
                )}
              </p>
            </div>
            {!reorder.active && (
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => reorder.start(primaryProducts.map((p) => p.id))}
              >
                <ArrowUpDown size={16} /> จัดลำดับ
              </button>
            )}
          </div>

          {reorder.active && (
            <ReorderBanner
              label="เมนูหลัก (เช็คของหมด)"
              onSave={handleSaveProductReorder}
              onCancel={reorder.cancel}
            />
          )}

          <div
            className={`availability-grid availability-products-grid ${reorder.active ? "is-reordering" : ""}`}
          >
            {displayedPrimary.map((product, idx) => {
              const optState = optimisticProductState[product.id];
              const isActive = optState ? optState.active : product.active;
              const disabledSource = optState
                ? optState.disabledSource
                : product.disabledSource;
              const isPending = pendingProductIds.has(product.id);
              return (
                <article
                  data-reorder-id={reorder.active ? product.id : undefined}
                  className={`availability-card availability-product-card ${isActive ? "available" : "sold-out"} ${reorder.active ? "is-reordering" : ""}`}
                  key={product.id}
                >
                  {reorder.active && (
                    <ReorderCardControls
                      index={idx}
                      total={displayedPrimary.length}
                      label={product.name}
                      axis="horizontal"
                      handleProps={reorder.handleProps(
                        product.id,
                        product.name,
                      )}
                      onMovePrev={() => reorder.moveBy(idx, -1)}
                      onMoveNext={() => reorder.moveBy(idx, 1)}
                    />
                  )}
                  <div className="availability-product-info">
                    <ProductImage
                      product={product}
                      emojiClassName="availability-emoji"
                    />
                    <div>
                      <strong>{product.name}</strong>
                      <small>{money(getProductPrice(product, "หน้าร้าน"))}</small>
                      {!isActive && disabledSource === "availability" && (
                        <span className="source-status-pill from-availability">
                          หมด
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="availability-product-action">
                    <span
                      className={`status ${isActive ? "completed" : "cancelled"}`}
                    >
                      {isActive ? "เปิดขาย" : "หมด"}
                    </span>
                    <label
                      className="switch"
                      data-pending={isPending || undefined}
                    >
                      <input
                        aria-label={`เปิดขาย ${product.name}`}
                        aria-busy={isPending || undefined}
                        type="checkbox"
                        disabled={reorder.active}
                        checked={isActive}
                        onChange={() =>
                          void toggleProductActive(product, "availability")
                        }
                      />
                      <span />
                    </label>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="section-heading">
            <h2>สถานะตัวเลือก ท็อปปิ้ง และรสชาติ</h2>
            <p>
              รวมรายการซ้ำอัตโนมัติ — ปิดของหมด 1 ครั้งมีผลกับทุกกลุ่มที่ผูกตัวเลือกนั้น
            </p>
          </div>
          <div className="availability-grid">
            {deduplicatedActiveChoices.map(
              ({ availabilityId, choice, groupNames }) => {
                const available =
                  optimisticChoiceAvailable[availabilityId]?.available ??
                  toppingAvailability[availabilityId] !== false;
                const isPending = pendingChoiceIds.has(availabilityId);
                return (
                  <article
                    className={`availability-card ${available ? "available" : "sold-out"}`}
                    key={availabilityId}
                  >
                    <div className="availability-choice-info">
                      <strong>{choice.name}</strong>
                      <small>
                        {groupNames.join(", ")} ·{" "}
                        {choice.classification === "premium"
                          ? "พรีเมียม"
                          : "ปกติ"}
                        {choice.surcharge > 0
                          ? ` · +${choice.surcharge} บาท`
                          : ""}
                      </small>
                    </div>
                    <div className="availability-product-action">
                      <b className={available ? "state-available" : "state-out"}>
                        {available ? "เปิดขาย" : "หมด"}
                      </b>
                      <label
                        className="switch"
                        data-pending={isPending || undefined}
                      >
                        <input
                          aria-label={`เปิดขาย ${choice.name}`}
                          aria-busy={isPending || undefined}
                          type="checkbox"
                          checked={available}
                          onChange={() =>
                            void changeChoiceAvailability(
                              availabilityId,
                              !available,
                            )
                          }
                        />
                        <span />
                      </label>
                    </div>
                  </article>
                );
              },
            )}
          </div>
        </section>
      )}

      {/* TAB 2: เมนูหลัก (NO outer toggle switch!) */}
      {activeTab === "products" && (
        <section role="tabpanel">
          <div className="v4-section-head">
            <div>
              <h2>เมนูหลักทั้งหมด ({primaryProducts.length} เมนูที่เปิดขาย/หมดชั่วคราว)</h2>
              <p className="muted">
                หากต้องการยกเลิกขายถาวรให้กด “แก้ไข” แล้วใช้ปุ่มสีแดงด้านล่างของหน้าต่าง
              </p>
            </div>
            {!reorder.active && (
              <button
                type="button"
                className="v4-btn v4-btn-secondary"
                onClick={() => reorder.start(primaryProducts.map((p) => p.id))}
              >
                <ArrowUpDown size={16} /> จัดลำดับ
              </button>
            )}
          </div>

          {reorder.active && (
            <ReorderBanner
              label="เมนูหลัก"
              onSave={handleSaveProductReorder}
              onCancel={reorder.cancel}
            />
          )}

          {(() => {
            const renderManageCard = (product: Product, index?: number) => {
              const optState = optimisticProductState[product.id];
              const isActive = optState ? optState.active : product.active;
              const disabledSource = optState
                ? optState.disabledSource
                : product.disabledSource;
              const categoryName = getProductCategoryName(
                product,
                categoryOverrides,
                managedCategories,
              );
              const walkInPromo = resolveProductPromotion(
                product,
                "หน้าร้าน",
                promotions,
              );
              const linemanPromo = resolveProductPromotion(
                product,
                "Lineman",
                promotions,
              );
              const grabPromo = resolveProductPromotion(
                product,
                "Grab",
                promotions,
              );
              const walkInBadge = formatPromotionBadge(
                walkInPromo.appliedPromotion,
              );
              const renderPrice = (
                label: string,
                promo: ReturnType<typeof resolveProductPromotion>,
              ) =>
                promo.discountAmount > 0 ? (
                  <span>
                    {label} <s>{money(promo.originalPrice)}</s>{" "}
                    <b>{money(promo.finalPrice)}</b>
                  </span>
                ) : (
                  <span>
                    {label} {money(promo.originalPrice)}
                  </span>
                );
              const showReorder = reorder.active && index !== undefined;

              return (
                <article
                  data-reorder-id={showReorder ? product.id : undefined}
                  className={`manage-card v4-manage-card-clean ${!isActive ? "disabled" : ""} ${showReorder ? "is-reordering" : ""}`}
                  key={product.id}
                >
                  {showReorder && (
                    <ReorderCardControls
                      index={index}
                      total={displayedPrimary.length}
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
                  <div className="v4-manage-card-row">
                    <ProductImage
                      product={product}
                      emojiClassName="manage-emoji"
                    />
                    <div className="v4-manage-card-info">
                      <h2>{product.name}</h2>
                      <div className="manage-card-prices">
                        {renderPrice("หน้าร้าน/QR", walkInPromo)}
                        {renderPrice("LINE MAN", linemanPromo)}
                        {renderPrice("Grab", grabPromo)}
                      </div>
                      <div className="manage-card-meta">
                        <span className="v4-member-pill">{categoryName}</span>
                        <strong>
                          {productOptionSummary(product, optionGroups)}
                        </strong>
                        {walkInBadge && (
                          <span className="promo-pill">
                            {walkInPromo.appliedPromotion.source ===
                            "item_override"
                              ? `ลดเฉพาะเมนู ${walkInBadge}`
                              : `ลดทั้งร้าน ${walkInBadge}`}
                          </span>
                        )}
                        {!isActive && disabledSource === "menu" && (
                          <span className="source-status-pill from-menu">
                            ปิดจากเมนูหลัก
                          </span>
                        )}
                        {!isActive && disabledSource === "availability" && (
                          <span className="source-status-pill from-availability">
                            หมด
                          </span>
                        )}
                      </div>
                      {saved === product.id && (
                        <small className="saved">บันทึกแล้ว</small>
                      )}
                    </div>
                    <button
                      className="secondary v4-btn v4-btn-secondary"
                      type="button"
                      disabled={reorder.active}
                      onClick={() => openEditor(product)}
                    >
                      แก้ไข
                    </button>
                  </div>
                </article>
              );
            };
            return (
              <>
                <div className={`manage-grid ${reorder.active ? "is-reordering" : ""}`}>
                  {displayedPrimary.map((product, idx) =>
                    renderManageCard(product, idx),
                  )}
                </div>
                {menuDisabledProducts.length > 0 && (
                  <>
                    <div
                      className="disabled-section-divider"
                      role="separator"
                      aria-label={`ปิดการขายจากเมนูหลัก (${menuDisabledProducts.length} รายการ)`}
                    >
                      <span>
                        ปิดการขายจากเมนูหลัก ({menuDisabledProducts.length}{" "}
                        รายการ)
                      </span>
                    </div>
                    <div className="manage-grid">
                      {menuDisabledProducts.map((product) =>
                        renderManageCard(product),
                      )}
                    </div>
                  </>
                )}
              </>
            );
          })()}
        </section>
      )}

      {/* TAB 3: ตัวเลือก / ท็อปปิ้ง (NO promo controls!) */}
      {activeTab === "groups" && (
        <section role="tabpanel">
          <OptionGroupManager showLegacyFields={showLegacyFields} />
        </section>
      )}

      {/* TAB 4: โปรโมชั่น (Dedicated Promo Workspace) */}
      {activeTab === "promotions" && (() => {
        const storePromo = promotions.storePromotion;
        const storeScheduleActive = isScheduleActive(storePromo.schedule);
        const isStoreLive = storePromo.enabled && storeScheduleActive;
        return (
          <section className="v4-promo-tab" role="tabpanel">
            <article
              className={`store-promo-banner ${isStoreLive ? "active" : ""}`}
            >
              <div className="store-promo-banner-info">
                <div className="store-promo-banner-title">
                  <Tag />
                  <h2>โปรโมชั่นเริ่มต้นทั้งร้าน</h2>
                  <span
                    className={`status ${isStoreLive ? "completed" : "cancelled"}`}
                  >
                    {isStoreLive
                      ? "กำลังลดราคา"
                      : storePromo.enabled
                        ? "นอกช่วงวันที่"
                        : "ปิดอยู่"}
                  </span>
                </div>
                <p>
                  {storePromo.enabled ? (
                    <>
                      หน้าร้าน/QR:{" "}
                      {formatChannelRuleSummary(storePromo.channels.walkInQr)} •
                      LINE MAN:{" "}
                      {formatChannelRuleSummary(storePromo.channels.lineman)} •
                      Grab:{" "}
                      {formatChannelRuleSummary(storePromo.channels.grab)} •{" "}
                      {formatScheduleSummary(storePromo.schedule)}
                      {storePromo.applyToToppings
                        ? " • รวมท็อปปิ้ง"
                        : " • เฉพาะเมนูหลัก"}
                    </>
                  ) : (
                    "ยังไม่ได้เปิดใช้โปรโมชั่นทั้งร้าน กดตั้งค่าเพื่อกำหนดส่วนลดรายช่องทางหรือช่วงวันที่"
                  )}
                </p>
              </div>
              <div className="store-promo-banner-actions">
                <button
                  className="primary v4-btn v4-btn-primary"
                  type="button"
                  onClick={() => setStorePromoOpen(true)}
                >
                  ตั้งค่าโปรโมชั่นทั้งร้าน
                </button>
              </div>
            </article>

            {promoError && (
              <p className="validation" role="alert">
                {promoError}
              </p>
            )}

            {/* Per-product promo overrides */}
            <div className="v4-promo-section">
              <div className="v4-section-head">
                <div>
                  <h2>ส่วนลดเฉพาะเมนู</h2>
                  <p className="muted">
                    แต่ละเมนูสืบทอดโปรโมชั่นทั้งร้านเป็นค่าเริ่มต้น หรือตั้งค่าไม่ร่วมโปรฯ / ลดเฉพาะเมนูได้
                  </p>
                </div>
                <label className="v4-search-box is-compact">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="text"
                    aria-label="ค้นหาเมนูเพื่อตั้งค่าโปรโมชั่น"
                    placeholder="ค้นหาเมนู..."
                    value={promoSearch}
                    onChange={(e) => setPromoSearch(e.target.value)}
                  />
                </label>
              </div>
              <div className="v4-promo-list-grid">
                {filteredPromoProducts.map((product) => {
                  const promoCfg = product.promotion;
                  const optedOut =
                    promoCfg?.inheritStoreDiscount === false &&
                    promoCfg.overrideMode !== "custom";
                  const custom =
                    promoCfg?.inheritStoreDiscount === false &&
                    promoCfg.overrideMode === "custom";
                  const resolved = resolveProductPromotion(
                    product,
                    "หน้าร้าน",
                    promotions,
                  );
                  const badge = formatPromotionBadge(resolved.appliedPromotion);
                  return (
                    <article className="v4-promo-row-card" key={product.id}>
                      <div className="v4-promo-row-info">
                        <strong>{product.name}</strong>
                        <small>
                          หน้าร้าน {money(getProductPrice(product, "หน้าร้าน"))}
                          {resolved.discountAmount > 0 &&
                            ` → ${money(resolved.finalPrice)}`}
                        </small>
                        <div className="v4-membership-tags">
                          {optedOut ? (
                            <span className="promo-pill muted-pill">
                              ไม่ร่วมโปรฯ
                            </span>
                          ) : custom ? (
                            <span className="promo-pill">
                              เฉพาะ: {formatOverrideChannelsSummary(promoCfg)}
                            </span>
                          ) : badge ? (
                            <span className="promo-pill">
                              ตามโปรทั้งร้าน {badge}
                            </span>
                          ) : (
                            <span className="v4-member-pill is-floating">
                              ตามโปรทั้งร้าน
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="v4-btn v4-btn-secondary"
                        onClick={() => {
                          setPromoError("");
                          setPromoProductTarget(product);
                        }}
                      >
                        ตั้งค่า
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>

            {/* Per-topping/choice promo overrides */}
            <div className="v4-promo-section" ref={toppingPromoSectionRef}>
              <div className="v4-section-head">
                <div>
                  <h2>ส่วนลดเฉพาะท็อปปิ้ง / ตัวเลือก</h2>
                  <p className="muted">
                    {storePromo.enabled && storePromo.applyToToppings
                      ? "ขณะนี้เปิดใช้โปรโมชั่นทั้งร้านกับท็อปปิ้งด้วย"
                      : "ค่าเริ่มต้นท็อปปิ้งจะไม่ถูกหักส่วนลดตามโปรทั้งร้าน"}
                  </p>
                </div>
              </div>
              <div className="v4-promo-list-grid">
                {promoPoolChoices.map(({ availabilityId, choice, groupNames }) => {
                  const cfg = getChoicePromotionConfig(
                    choice,
                    promotions.choicePromotions,
                  );
                  const optedOut =
                    cfg?.inheritStoreDiscount === false &&
                    cfg.overrideMode !== "custom";
                  const custom =
                    cfg?.inheritStoreDiscount === false &&
                    cfg.overrideMode === "custom";
                  return (
                    <article className="v4-promo-row-card" key={availabilityId}>
                      <div className="v4-promo-row-info">
                        <strong>{choice.name}</strong>
                        <small>
                          {groupNames.length > 0
                            ? groupNames.join(", ")
                            : "ยังไม่ผูกกลุ่ม"}
                        </small>
                        <div className="v4-membership-tags">
                          {optedOut ? (
                            <span className="promo-pill muted-pill">
                              ไม่ร่วมโปรฯ
                            </span>
                          ) : custom ? (
                            <span className="promo-pill">
                              เฉพาะ: {formatOverrideChannelsSummary(cfg)}
                            </span>
                          ) : (
                            <span className="v4-member-pill is-floating">
                              ตามค่าเริ่มต้น
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="v4-btn v4-btn-secondary"
                        onClick={() => {
                          setPromoError("");
                          setPromoChoiceTarget(choice);
                        }}
                      >
                        ตั้งค่า
                      </button>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        );
      })()}

      {/* Edit / Add Product Modal */}
      {editing &&
        (() => {
          const storefrontRules = getChannelRules(editing, "หน้าร้าน");
          const platformRules = getChannelRules(editing, "Lineman");
          const isDiscontinued =
            !editing.active && editing.disabledSource === "menu";
          return (
            <div
              className="v4-backdrop"
              role="dialog"
              aria-modal="true"
              onClick={(e) => {
                if (!saving && e.target === e.currentTarget) setEditing(null);
              }}
            >
              <section className="v4-modal v4-modal-lg product-editor">
                <div className="v4-modal-head">
                  <div>
                    <p className="v4-eyebrow">จัดการสินค้า</p>
                    <h2>
                      {isEditingExisting ? `แก้ไข ${editing.name}` : "เพิ่มสินค้า"}
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="v4-btn v4-btn-ghost v4-btn-icon"
                    aria-label="ปิดหน้าต่าง"
                    disabled={saving}
                    onClick={() => setEditing(null)}
                  >
                    ×
                  </button>
                </div>
                <div className="v4-modal-body">
                <div className="form-grid">
                  <ProductImageUploadField
                    product={editing}
                    disabled={saving}
                  />
                  <label>
                    ชื่อสินค้า
                    <input
                      value={editing.name}
                      disabled={saving}
                      onChange={(event) => change("name", event.target.value)}
                    />
                  </label>
                  <label>
                    หมวดหมู่เมนู
                    <select
                      aria-label="หมวดหมู่เมนู"
                      disabled={saving}
                      value={editingCategory}
                      onChange={(event) =>
                        setEditingCategory(event.target.value)
                      }
                    >
                      {managedCategories.map((cat) => (
                        <option key={cat.id} value={cat.name}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    อีโมจิ
                    <input
                      value={editing.emoji}
                      disabled={saving}
                      onChange={(event) => change("emoji", event.target.value)}
                    />
                    <small className="hint">ใช้แสดงแทนเมื่อยังไม่มีรูปภาพ</small>
                  </label>
                  <label>
                    ราคาหน้าร้าน
                    <input
                      type="number"
                      min="0"
                      disabled={saving}
                      value={channelPriceInputValue(editing, "หน้าร้าน")}
                      onChange={(event) => {
                        const raw = event.target.value.trim();
                        setPrice(
                          "หน้าร้าน",
                          raw === "" ? Number.NaN : Number(raw),
                        );
                      }}
                    />
                  </label>
                  <label>
                    ราคา Openchat
                    <input
                      type="number"
                      min="0"
                      disabled={saving}
                      value={channelPriceInputValue(editing, "Openchat")}
                      onChange={(event) => {
                        const raw = event.target.value.trim();
                        setPrice(
                          "Openchat",
                          raw === "" ? Number.NaN : Number(raw),
                        );
                      }}
                    />
                  </label>
                  <label>
                    ราคา LINE MAN
                    <input
                      type="number"
                      min="0"
                      disabled={saving}
                      value={channelPriceInputValue(editing, "Lineman")}
                      onChange={(event) => {
                        const raw = event.target.value.trim();
                        setPrice(
                          "Lineman",
                          raw === "" ? Number.NaN : Number(raw),
                        );
                      }}
                    />
                  </label>
                  <label>
                    ราคา Grab
                    <input
                      type="number"
                      min="0"
                      disabled={saving}
                      value={channelPriceInputValue(editing, "Grab")}
                      onChange={(event) => {
                        const raw = event.target.value.trim();
                        setPrice(
                          "Grab",
                          raw === "" ? Number.NaN : Number(raw),
                        );
                      }}
                    />
                    <button
                      type="button"
                      className="inline-helper-btn"
                      disabled={saving}
                      onClick={() => {
                        const linemanPrice = getProductPrice(
                          editing,
                          "Lineman",
                        );
                        if (!Number.isFinite(linemanPrice)) return;
                        setPrice("Grab", linemanPrice);
                      }}
                    >
                      <Copy /> คัดลอก LINE MAN → Grab
                    </button>
                  </label>
                  <ProductOptionAssignmentsField
                    onChange={(assignments) =>
                      change("optionGroupAssignments", assignments)
                    }
                    onValidationChange={setAssignmentValidationError}
                    optionGroups={optionGroups}
                    product={editing}
                    showLegacyFields={showLegacyFields}
                  />
                  {showLegacyFields &&
                    editing.optionGroupAssignments === undefined && (
                      <details className="wide legacy-product-settings">
                        <summary>การตั้งค่าตัวเลือกแบบเดิม</summary>
                        <div className="form-grid">
                          <label>
                            รูปแบบตัวเลือกเดิม
                            <select
                              value={editing.optionMode}
                              disabled={saving}
                              onChange={(event) =>
                                setEditing((product) => {
                                  if (!product) return product;
                                  const optionMode = event.target
                                    .value as Product["optionMode"];
                                  return {
                                    ...product,
                                    optionMode,
                                    maxSelectedOptions:
                                      optionMode === "none"
                                        ? 0
                                        : optionMode === "granola"
                                          ? 1
                                          : Math.max(
                                              product.includedToppings,
                                              10,
                                            ),
                                  };
                                })
                              }
                            >
                              <option value="none">ไม่มี</option>
                              <option value="granola">เลือกรสกราโนล่า</option>
                              <option value="toppings">เลือกท็อปปิ้ง</option>
                            </select>
                          </label>
                          {editing.optionMode === "toppings" && (
                            <label>
                              จำนวนท็อปปิ้งที่รวม
                              <input
                                type="number"
                                min="0"
                                max="10"
                                disabled={saving}
                                value={
                                  Number.isFinite(editing.includedToppings)
                                    ? editing.includedToppings
                                    : ""
                                }
                                onChange={(event) => {
                                  const raw = event.target.value.trim();
                                  change(
                                    "includedToppings",
                                    raw === "" ? Number.NaN : Number(raw),
                                  );
                                }}
                              />
                            </label>
                          )}
                          {editing.optionMode === "toppings" && (
                            <label>
                              จำนวนท็อปปิ้งสูงสุด
                              <input
                                type="number"
                                min={editing.includedToppings}
                                max="10"
                                disabled={saving}
                                value={
                                  Number.isFinite(
                                    editing.maxSelectedOptions ?? 10,
                                  )
                                    ? (editing.maxSelectedOptions ?? 10)
                                    : ""
                                }
                                onChange={(event) => {
                                  const raw = event.target.value.trim();
                                  change(
                                    "maxSelectedOptions",
                                    raw === "" ? Number.NaN : Number(raw),
                                  );
                                }}
                              />
                            </label>
                          )}
                          {editing.optionMode === "granola" && (
                            <label className="wide">
                              รสกราโนล่า (คั่นด้วยจุลภาค)
                              <input
                                value={granolaOptionsText}
                                disabled={saving}
                                onChange={(event) =>
                                  setGranolaOptionsText(event.target.value)
                                }
                              />
                            </label>
                          )}
                        </div>
                      </details>
                    )}
                  <label className="wide">
                    รายละเอียด (หนึ่งบรรทัดต่อรายการ)
                    <textarea
                      rows={3}
                      value={descriptionText}
                      disabled={saving}
                      onChange={(event) =>
                        setDescriptionText(event.target.value)
                      }
                    />
                  </label>
                  <label className="inline-check wide v4-sep-packaging-row">
                    <input
                      type="checkbox"
                      disabled={saving}
                      checked={
                        editing.supportsSeparatedToppingPackaging !== false
                      }
                      onChange={(event) =>
                        change(
                          "supportsSeparatedToppingPackaging",
                          event.target.checked,
                        )
                      }
                    />{" "}
                    รองรับแยกท็อปปิ้ง
                  </label>
                </div>

                {/* Discontinue / Restore card directly below รองรับแยกท็อปปิ้ง */}
                {isEditingExisting && (
                  <div
                    className={`v4-discontinue-card ${isDiscontinued ? "is-restore" : "is-danger"}`}
                  >
                    <div>
                      <strong>
                        {isDiscontinued
                          ? "เปิดขายเมนูนี้อีกครั้ง"
                          : "ยกเลิกขายเมนูนี้"}
                      </strong>
                      <small>
                        {isDiscontinued
                          ? "เมนูจะกลับไปแสดงบน POS, Customer QR และแท็บเช็คของหมด"
                          : "เมนูจะถูกซ่อนจาก POS, QR และเช็คของหมด และย้ายลงด้านล่างในเมนูหลัก"}
                      </small>
                    </div>
                    {isDiscontinued ? (
                      <button
                        type="button"
                        className="v4-btn v4-btn-restore"
                        disabled={saving}
                        onClick={() => void handleRestoreFromModal()}
                      >
                        เปิดขายอีกครั้ง
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="v4-btn v4-btn-danger-solid"
                        disabled={saving}
                        onClick={() => void handleDiscontinueFromModal()}
                      >
                        ยกเลิก
                      </button>
                    )}
                  </div>
                )}

                {showLegacyFields &&
                  editing.optionGroupAssignments === undefined &&
                  editing.optionMode === "toppings" && (
                    <details className="legacy-product-settings">
                      <summary>ราคาและกฎท็อปปิ้งแบบเดิม</summary>
                      <fieldset className="rule-fieldset">
                        <legend>กฎหน้าร้าน / Openchat</legend>
                        <div className="form-grid">
                          <label>
                            ค่าพรีเมียมในโควตา
                            <input
                              type="number"
                              min="0"
                              disabled={saving}
                              value={
                                Number.isFinite(
                                  storefrontRules.premiumIncludedSurcharge,
                                )
                                  ? storefrontRules.premiumIncludedSurcharge
                                  : ""
                              }
                              onChange={(event) => {
                                const raw = event.target.value.trim();
                                setRule(
                                  "storefront",
                                  "premiumIncludedSurcharge",
                                  raw === "" ? Number.NaN : Number(raw),
                                );
                              }}
                            />
                          </label>
                          <label>
                            ท็อปปิ้งปกติเพิ่ม
                            <input
                              type="number"
                              min="0"
                              disabled={saving}
                              value={
                                Number.isFinite(storefrontRules.extraNormalPrice)
                                  ? storefrontRules.extraNormalPrice
                                  : ""
                              }
                              onChange={(event) => {
                                const raw = event.target.value.trim();
                                setRule(
                                  "storefront",
                                  "extraNormalPrice",
                                  raw === "" ? Number.NaN : Number(raw),
                                );
                              }}
                            />
                          </label>
                          <label>
                            ท็อปปิ้งพรีเมียมเพิ่ม
                            <input
                              type="number"
                              min="0"
                              disabled={saving}
                              value={
                                Number.isFinite(storefrontRules.extraPremiumPrice)
                                  ? storefrontRules.extraPremiumPrice
                                  : ""
                              }
                              onChange={(event) => {
                                const raw = event.target.value.trim();
                                setRule(
                                  "storefront",
                                  "extraPremiumPrice",
                                  raw === "" ? Number.NaN : Number(raw),
                                );
                              }}
                            />
                          </label>
                          <label className="inline-check">
                            <input
                              type="checkbox"
                              disabled={saving}
                              checked={storefrontRules.allowDuplicateToppings}
                              onChange={(event) =>
                                setRule(
                                  "storefront",
                                  "allowDuplicateToppings",
                                  event.target.checked,
                                )
                              }
                            />{" "}
                            อนุญาตเลือกซ้ำ
                          </label>
                        </div>
                      </fieldset>
                      <fieldset className="rule-fieldset">
                        <legend>กฎ LINE MAN / Grab</legend>
                        <div className="form-grid">
                          <label>
                            ค่าพรีเมียมในโควตา
                            <input
                              type="number"
                              min="0"
                              disabled={saving}
                              value={
                                Number.isFinite(
                                  platformRules.premiumIncludedSurcharge,
                                )
                                  ? platformRules.premiumIncludedSurcharge
                                  : ""
                              }
                              onChange={(event) => {
                                const raw = event.target.value.trim();
                                setRule(
                                  "platform",
                                  "premiumIncludedSurcharge",
                                  raw === "" ? Number.NaN : Number(raw),
                                );
                              }}
                            />
                          </label>
                          <label>
                            ราคาเพิ่มพิเศษ
                            <input
                              type="number"
                              min="0"
                              disabled={saving}
                              value={
                                Number.isFinite(platformRules.extraNormalPrice)
                                  ? platformRules.extraNormalPrice
                                  : ""
                              }
                              onChange={(event) => {
                                const raw = event.target.value.trim();
                                const value =
                                  raw === "" ? Number.NaN : Number(raw);
                                setRule("platform", "extraNormalPrice", value);
                                setRule("platform", "extraPremiumPrice", value);
                              }}
                            />
                          </label>
                          <label className="inline-check">
                            <input
                              type="checkbox"
                              disabled={saving}
                              checked={platformRules.allowDuplicateToppings}
                              onChange={(event) =>
                                setRule(
                                  "platform",
                                  "allowDuplicateToppings",
                                  event.target.checked,
                                )
                              }
                            />{" "}
                            อนุญาตเลือกซ้ำ
                          </label>
                        </div>
                      </fieldset>
                    </details>
                  )}

                {saveError && (
                  <p className="validation" role="alert">
                    {saveError}
                  </p>
                )}
                </div>
                <div className="v4-modal-foot">
                  <button
                    className="secondary v4-btn v4-btn-secondary"
                    type="button"
                    disabled={saving}
                    onClick={() => setEditing(null)}
                  >
                    ปิด
                  </button>
                  <button
                    className="primary v4-btn v4-btn-primary"
                    type="button"
                    disabled={saving}
                    onClick={() => void save()}
                  >
                    <Save size={16} />{" "}
                    {saving ? "กำลังบันทึก…" : "บันทึกสินค้า"}
                  </button>
                </div>
              </section>
            </div>
          );
        })()}

      {categoryModalOpen && (
        <CategoryManagerModal
          categories={managedCategories}
          usageCounts={categoryUsageCounts}
          onClose={() => setCategoryModalOpen(false)}
          onSave={handleSaveCategories}
        />
      )}

      {storePromoOpen && (
        <StorePromotionModal
          initial={promotions.storePromotion}
          products={[...primaryProducts, ...menuDisabledProducts]}
          onClose={() => setStorePromoOpen(false)}
          onManageToppingPromos={() => {
            setStorePromoOpen(false);
            setActiveTab("promotions");
            setTimeout(() => {
              toppingPromoSectionRef.current?.scrollIntoView({
                behavior: "smooth",
              });
            }, 60);
          }}
          onSave={async (nextStorePromotion) => {
            if (storePromoLockRef.current) return;
            if (!savePromotions) {
              throw new Error(
                "ไม่สามารถบันทึกโปรโมชั่นทั้งร้านได้ กรุณาลองใหม่",
              );
            }
            storePromoLockRef.current = true;
            try {
              await savePromotions({
                ...promotions,
                storePromotion: nextStorePromotion,
              });
            } finally {
              storePromoLockRef.current = false;
            }
          }}
        />
      )}

      {promoProductTarget && (
        <PromotionOverrideModal
          title={`ส่วนลดเฉพาะเมนู ${promoProductTarget.name}`}
          subtitle="กำหนดส่วนลดแยกตามช่องทาง และระยะเวลาเป็นเวลาไทย (UTC+7)"
          initial={promoProductTarget.promotion}
          saving={promoSaving}
          saveError={promoError}
          basePrices={{
            walkInQr: getProductPrice(promoProductTarget, "หน้าร้าน"),
            lineman: getProductPrice(promoProductTarget, "Lineman"),
            grab: getProductPrice(promoProductTarget, "Grab"),
          }}
          onClose={() => {
            setPromoProductTarget(null);
            setPromoError("");
          }}
          onSave={(nextConfig) =>
            saveQuickProductPromo(promoProductTarget, nextConfig)
          }
        />
      )}

      {promoChoiceTarget && (
        <PromotionOverrideModal
          title={`ส่วนลดเฉพาะตัวเลือก ${promoChoiceTarget.name}`}
          subtitle="ใช้กับราคาเพิ่มของตัวเลือกนี้เท่านั้น (สามารถลดเหลือ 0 บาทได้)"
          initial={getChoicePromotionConfig(
            promoChoiceTarget,
            promotions.choicePromotions,
          )}
          allowZero
          ignoreZeroBasePrice={promoChoiceIsLegacyTopping}
          saving={promoSaving}
          saveError={promoError}
          basePrices={{
            walkInQr: getChoiceSurcharge(promoChoiceTarget, "หน้าร้าน"),
            lineman: getChoiceSurcharge(promoChoiceTarget, "Lineman"),
            grab: getChoiceSurcharge(promoChoiceTarget, "Grab"),
          }}
          onClose={() => {
            setPromoChoiceTarget(null);
            setPromoError("");
          }}
          onSave={(nextConfig) =>
            saveQuickChoicePromo(promoChoiceTarget, nextConfig)
          }
        />
      )}
    </div>
  );
}
