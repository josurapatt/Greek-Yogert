import { createContext, useContext } from "react";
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
  Topping,
  ToppingAvailability,
} from "../types";

import type {
  V4CategoryItem,
  V4ChoiceLibraryItem,
  V4OptionGroupConfig,
} from "./mockData";

export interface CashSettlementRecord {
  cashDue: number;
  cashReceived: number;
  cashChange: number;
}

export interface UndoToastState {
  id: number;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
  expiresAt: number;
}

export interface ChannelMeta {
  channel: OrderChannel;
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  border: string;
  tierLabel: string;
}

export const V4_CHANNEL_META: Record<OrderChannel, ChannelMeta> = {
  หน้าร้าน: {
    channel: "หน้าร้าน",
    label: "หน้าร้าน",
    shortLabel: "หน้าร้าน",
    color: "#57468f",
    bg: "#ede9f9",
    border: "#7161ad",
    tierLabel: "Walk-in / QR",
  },
  Openchat: {
    channel: "Openchat",
    label: "Openchat",
    shortLabel: "Openchat",
    color: "#226085",
    bg: "#e2f1fa",
    border: "#3c88b5",
    tierLabel: "Walk-in / QR",
  },
  Lineman: {
    channel: "Lineman",
    label: "LINE MAN",
    shortLabel: "LINE MAN",
    color: "#1a6e39",
    bg: "#e1f4e8",
    border: "#2f9e59",
    tierLabel: "ปัดขึ้น (ceil)",
  },
  Grab: {
    channel: "Grab",
    label: "Grab",
    shortLabel: "Grab",
    color: "#156e4d",
    bg: "#dcf5ec",
    border: "#00b14f",
    tierLabel: "ปัดเศษ (.5 ขึ้น)",
  },
};

export interface V4MockupContextValue {
  products: Product[];
  categories: V4CategoryItem[];
  productCategoryMap: Record<string, string>;
  choiceLibrary: V4ChoiceLibraryItem[];
  optionGroupConfigs: V4OptionGroupConfig[];
  optionGroups: OptionGroup[];
  toppings: Topping[];
  toppingAvailability: ToppingAvailability;
  promotions: PromotionsSettings;
  packagingPricing: SeparatedPackagingPricing;
  orders: ShopOrder[];
  cashSettlements: Record<string, CashSettlementRecord>;
  customerRequests: CustomerOrderRequest[];
  productImages: Record<string, string>;

  // POS cart
  channel: OrderChannel;
  setChannel: (channel: OrderChannel) => void;
  autoResetChannel: boolean;
  setAutoResetChannel: (value: boolean) => void;
  cart: CartItem[];
  customerName: string;
  setCustomerName: (name: string) => void;
  paymentMethod: PaymentMethod;
  setPaymentMethod: (method: PaymentMethod) => void;
  manualDiscount: number;
  setManualDiscount: (value: number) => void;
  addToCart: (item: CartItem) => void;
  updateCartItem: (item: CartItem) => void;
  duplicateCartItem: (itemId: string) => void;
  toggleCartItemPackaging: (itemId: string) => void;
  setCartItemQty: (itemId: string, qty: number) => void;
  removeCartItem: (itemId: string) => void;
  clearCart: () => void;
  submitPosOrder: () => ShopOrder | null;
  editingOrderId: string | null;
  editingOrderQueueNumber: string | null;
  startEditingOrder: (orderId: string) => void;
  cancelEditingOrder: () => void;

  // KDS queue & Undo toast
  checkedCups: Record<string, Record<string, boolean>>;
  toggleCupCheck: (orderId: string, cupKey: string) => void;
  checkAllOrderCups: (orderId: string, cupKeys: string[]) => void;
  setOrderStatus: (orderId: string, status: ShopOrder["status"]) => void;
  completeOrderWithCash: (
    orderId: string,
    cashDue: number,
    cashReceived: number,
  ) => void;
  toast: UndoToastState | null;
  dismissToast: () => void;
  triggerUndo: () => void;
  showNotice: (message: string) => void;

  // Customer QR inbox & emergency kill switch
  qrIntakeEnabled: boolean;
  qrDisabledReason: string;
  qrDisabledMessage: string;
  disableQrIntake: (reason: string, message: string) => void;
  enableQrIntake: () => void;
  approveCustomerRequest: (
    requestId: string,
    method: StaffPaymentMethod,
  ) => ShopOrder | null;
  rejectCustomerRequest: (requestId: string, reason: string) => void;
  simulateIncomingQrRequest: () => CustomerOrderRequest;
  submitCustomerQrOrder: (params: {
    items: CartItem[];
    customerName: string;
    customerNote: string;
  }) => CustomerOrderRequest;

  // Category management
  addCategory: (name: string) => V4CategoryItem | null;
  renameCategory: (id: string, name: string) => void;
  reorderCategory: (id: string, direction: "up" | "down") => void;
  deleteCategory: (id: string) => { ok: boolean; error?: string };

  // Catalogue management
  saveProduct: (
    product: Product,
    options?: {
      source?: ProductDisabledSource;
      uploadedImageDataUrl?: string | null;
      categoryId?: string;
    },
  ) => void;
  toggleProductActive: (
    productId: string,
    nextActive: boolean,
    source: ProductDisabledSource,
  ) => void;
  setToppingAvailability: (availabilityId: string, available: boolean) => void;
  addOptionGroup: (group: OptionGroup) => void;
  updateOptionGroup: (group: OptionGroup) => void;
  toggleOptionGroupActive: (groupId: string, active: boolean) => void;
  addOptionChoice: (groupId: string, choice: OptionChoice) => void;
  updateOptionChoice: (groupId: string, choice: OptionChoice) => void;
  toggleOptionChoiceActive: (
    groupId: string,
    choiceId: string,
    active: boolean,
  ) => void;
  // Standalone Choice Pool & Many-to-Many Group Membership (Iteration 8)
  createLibraryChoice: (choice: OptionChoice) => void;
  updateLibraryChoice: (choice: OptionChoice) => void;
  toggleArchiveLibraryChoice: (choiceId: string, active: boolean) => void;
  setGroupMembers: (groupId: string, memberChoiceIds: string[]) => void;
  unlinkChoiceFromGroup: (groupId: string, choiceId: string) => void;
  // iPad Card Reorder Mode (Iteration 8)
  reorderProducts: (orderedVisibleIds: string[]) => void;
  reorderLibraryChoices: (orderedVisibleIds: string[]) => void;
  reorderOptionGroups: (orderedGroupIds: string[]) => void;
  reorderGroupMembers: (groupId: string, orderedChoiceIds: string[]) => void;
  updatePromotions: (next: PromotionsSettings) => void;
  updatePackagingPricing: (next: SeparatedPackagingPricing) => void;

  // Report exclusions
  excludedCategoryIds: string[];
  excludedProductIds: string[];
  toggleExcludedCategory: (categoryId: string) => void;
  toggleExcludedProduct: (productId: string) => void;
  resetReportExclusions: () => void;

  // Preferences, reports, backup & dev mode
  soundEnabled: boolean;
  setSoundEnabled: (value: boolean) => void;
  syncStatus: "online" | "saving";
  linemanGpPercent: number;
  setLinemanGpPercent: (value: number) => void;
  grabGpPercent: number;
  setGrabGpPercent: (value: number) => void;
  devUnlocked: boolean;
  setDevUnlocked: (value: boolean) => void;
  showLegacyFields: boolean;
  setShowLegacyFields: (value: boolean) => void;
  lastBackupAt: string;
  exportBackupJson: () => string;
  importBackupJson: (raw: unknown) => { ok: boolean; message: string };
}

export const V4MockupContext = createContext<V4MockupContextValue | null>(null);

export function useV4Mockup(): V4MockupContextValue {
  const ctx = useContext(V4MockupContext);
  if (!ctx) {
    throw new Error("useV4Mockup must be used inside V4MockupProvider");
  }
  return ctx;
}
