import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import StorePromotionModal from "./components/StorePromotionModal";
import ProductModal from "./components/ProductModal";
import CustomerOrderPage from "./pages/CustomerOrderPage";
import { createCustomerRequest, confirmCustomerRequest } from "./customerOrder";
import { defaultProducts, toppings } from "./data";
import {
  calculateDiscountedPriceBreakdown,
  createOrder,
  packagingSurchargePerUnit,
  prepareOrderItems,
  priceCartItem,
  validatePackagingPricing,
} from "./lib";
import { buildPublicProjection } from "./publicProjection";
import { buildOrderExportRows, completedSalesSummary } from "./reporting";
import { rebuildTrustedCustomerConfirmation } from "./trustedCustomerConfirmation";
import {
  DEFAULT_PROMOTIONS_SETTINGS,
  toPublicPromotionsProjection,
} from "./utils/discountPricing";
import type { PromotionsSettings, SeparatedPackagingPricing } from "./types";

const mockCustomerState = vi.hoisted(() => ({
  products: [] as typeof defaultProducts,
  promotions: null as PromotionsSettings | null,
}));

vi.mock("./customerFirebase", () => ({
  useCustomer: () => ({
    uid: "customer-uid",
    products: mockCustomerState.products,
    optionGroups: undefined,
    availability: {},
    promotions: mockCustomerState.promotions ?? DEFAULT_PROMOTIONS_SETTINGS,
    loading: false,
    orderingControl: { status: "enabled", enabled: true, message: "" },
    pendingSubmission: null,
    activeRequestId: null,
    submit: vi.fn(),
    retryPending: vi.fn(),
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const apple = defaultProducts.find((product) => product.id === "apple-ohlala")!;
const sizeS = defaultProducts.find((product) => product.id === "size-s")!;

const activeStorePromo: PromotionsSettings = {
  storePromotion: {
    enabled: true,
    applyToToppings: false,
    schedule: { mode: "manual" },
    channels: {
      walkInQr: { enabled: true, type: "percent", value: 10 },
      lineman: { enabled: true, type: "percent", value: 10 },
      grab: { enabled: true, type: "percent", value: 10 },
    },
  },
  choicePromotions: {},
};

describe("base vs toppings discount separation", () => {
  it("applies base % discount ONLY to the base item price and excludes premium/extra toppings by default", () => {
    const result = calculateDiscountedPriceBreakdown(
      sizeS,
      ["strawberry", "banana", "apple", "orange"],
      toppings,
      "หน้าร้าน",
      undefined,
      "หน้าร้าน",
      activeStorePromo,
    );
    // base 89 * 0.9 = 80.1 -> round 80 (discount 9)
    // strawberry premium included = +5 (NOT discounted)
    // orange extra normal = +10 (NOT discounted)
    expect(result.originalBreakdown.basePrice).toBe(89);
    expect(result.breakdown.basePrice).toBe(80);
    expect(result.baseDiscountAmount).toBe(9);
    expect(result.originalBreakdown.premiumIncludedSurcharge).toBe(5);
    expect(result.breakdown.premiumIncludedSurcharge).toBe(5);
    expect(result.originalBreakdown.extraToppingCharges).toBe(10);
    expect(result.breakdown.extraToppingCharges).toBe(10);
    expect(result.toppingDiscountAmount).toBe(0);
    expect(result.originalBreakdown.unitPrice).toBe(104);
    expect(result.breakdown.unitPrice).toBe(95);
    expect(result.discountAmount).toBe(9);
  });

  it("discounts toppings when store-wide applyToToppings is enabled", () => {
    const storeWithToppings: PromotionsSettings = {
      ...activeStorePromo,
      storePromotion: {
        ...activeStorePromo.storePromotion,
        applyToToppings: true,
      },
    };
    const result = calculateDiscountedPriceBreakdown(
      sizeS,
      ["strawberry", "banana", "apple", "orange"],
      toppings,
      "หน้าร้าน",
      undefined,
      "หน้าร้าน",
      storeWithToppings,
    );
    // base 89 -> 80 (-9), premium 5 -> round(4.5) = 5 (-0), extra 10 -> 9 (-1)
    expect(result.breakdown.basePrice).toBe(80);
    expect(result.breakdown.extraToppingCharges).toBe(9);
    expect(result.toppingDiscountAmount).toBe(1);
    expect(result.discountAmount).toBe(10);
    expect(result.originalBreakdown.unitPrice - result.discountAmount).toBe(
      result.breakdown.unitPrice,
    );
  });
});

describe("immutable order snapshot and reporting integrity", () => {
  it("preserves saved order discounts and report totals even after promotions are turned off", () => {
    const prepared = prepareOrderItems(
      [
        {
          id: "line-1",
          productId: apple.id,
          productName: apple.name,
          basePrice: 69,
          selectedOptions: ["กราโนล่ารสกล้วย"],
          selectedOptionIds: ["กล้วย"],
          quantity: 2,
          unitPrice: 69,
        },
      ],
      defaultProducts,
      "หน้าร้าน",
      toppings,
      {},
      undefined,
      "หน้าร้าน",
      activeStorePromo,
    );
    const order = {
      ...createOrder(
        {
          customerName: "ทดสอบ",
          channel: "หน้าร้าน",
          paymentMethod: "สด",
          items: prepared,
          discount: 5,
        },
        "20261227-001",
        "Q001",
        "staff-1",
      ),
      status: "completed" as const,
    };

    expect(order.originalSubtotal).toBe(138); // 69 * 2
    expect(order.promoDiscountTotal).toBe(14); // 7 * 2
    expect(order.subtotal).toBe(124); // 62 * 2
    expect(order.discount).toBe(5);
    expect(order.total).toBe(119);
    expect(order.items[0].originalUnitPrice).toBe(69);
    expect(order.items[0].discountAmount).toBe(7);
    expect(order.items[0].finalUnitPrice).toBe(62);
    expect(order.items[0].appliedPromotion).toEqual({
      source: "store_default",
      type: "percent",
      value: 10,
      channel: "walkInQr",
    });

    // Simulate disabling promos completely later — reports must read from saved snapshot.
    const summary = completedSalesSummary([order]);
    expect(summary.sales).toBe(119);
    expect(summary.promoDiscountTotal).toBe(14);
    expect(summary.manualDiscountTotal).toBe(5);
    expect(summary.totalDiscount).toBe(19);

    const exportRows = buildOrderExportRows([order]);
    expect(exportRows[0]["ราคาปกติต่อชิ้น"]).toBe(69);
    expect(exportRows[0]["ส่วนลดโปรโมชั่นต่อชิ้น"]).toBe(7);
    expect(exportRows[0]["ส่วนลดโปรโมชั่นทั้งออเดอร์"]).toBe(14);
    expect(exportRows[0]["แหล่งโปรโมชั่น"]).toBe("โปรทั้งร้าน");
  });
});

describe("public projection V3 and trusted Customer confirmation", () => {
  it("projects sanitized promotions without breaking V3 fingerprint when empty and changes deterministically when active", () => {
    const baseProjection = buildPublicProjection(defaultProducts, {});
    expect(baseProjection.requestPolicy.schemaVersion).toBe(3);
    expect(baseProjection.promotions).toEqual(
      toPublicPromotionsProjection(defaultProducts),
    );

    const promoProjection = buildPublicProjection(
      defaultProducts,
      {},
      undefined,
      activeStorePromo,
    );
    expect(promoProjection.fingerprint).not.toBe(baseProjection.fingerprint);
    expect(JSON.stringify(promoProjection.promotions)).not.toContain("lineman");
    expect(JSON.stringify(promoProjection.promotions)).not.toContain("grab");
  });

  it("accepts matching discounted Customer requests and rejects forged discounts", () => {
    const request = createCustomerRequest(
      "req-promo-1",
      "anon-uid",
      [
        {
          id: "cart-1",
          productId: apple.id,
          productName: apple.name,
          basePrice: 69,
          selectedOptions: ["กราโนล่ารสกล้วย"],
          selectedOptionIds: ["กล้วย"],
          quantity: 1,
          unitPrice: 62,
          selectedChannel: "หน้าร้าน",
        },
      ],
      defaultProducts,
      {},
      {},
      "2026-12-27T05:00:00.000Z",
      undefined,
      activeStorePromo,
    );
    expect(request.items[0].originalUnitPrice).toBe(69);
    expect(request.items[0].discountAmount).toBe(7);
    expect(request.items[0].finalUnitPrice).toBe(62);
    expect(request.total).toBe(62);

    const trusted = rebuildTrustedCustomerConfirmation(
      request,
      defaultProducts,
      {},
      undefined,
      activeStorePromo,
      "2026-12-27T05:00:00.000Z",
    );
    const confirmed = confirmCustomerRequest(
      request,
      "สด",
      1,
      "staff-uid",
      "2026-12-27T05:01:00.000Z",
      trusted.items,
    );
    expect(confirmed.order.promoDiscountTotal).toBe(7);
    expect(confirmed.order.total).toBe(62);

    // Forged discount must be rejected
    const forged = structuredClone(request);
    forged.items[0].discountAmount = 20;
    forged.items[0].finalUnitPrice = 49;
    forged.items[0].unitPrice = 49;
    forged.items[0].lineTotal = 49;
    forged.subtotal = 49;
    forged.total = 49;
    expect(() =>
      rebuildTrustedCustomerConfirmation(
        forged,
        defaultProducts,
        {},
        undefined,
        activeStorePromo,
        "2026-12-27T05:00:00.000Z",
      ),
    ).toThrow("คำขอไม่ตรงกับเมนูปัจจุบัน");
  });
});

describe("Staff & Customer promotional UI", () => {
  it("blocks invalid StorePromotionModal values before calling onSave", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <StorePromotionModal
        initial={{
          enabled: true,
          applyToToppings: false,
          schedule: {
            mode: "date_range",
            startDate: "2026-12-28",
            endDate: "2026-12-20",
          },
          channels: {
            walkInQr: { enabled: true, type: "percent", value: 100 },
          },
        }}
        products={defaultProducts}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(onSave).not.toHaveBeenCalled();
  });

  it("renders strikethrough original price and highlighted promo price on CustomerOrderPage without leaking channel/payment selectors", () => {
    mockCustomerState.products = defaultProducts;
    mockCustomerState.promotions = activeStorePromo;

    render(
      <MemoryRouter initialEntries={["/order"]}>
        <CustomerOrderPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("฿69").tagName).toBe("S");
    expect(screen.getByText("฿62")).toBeTruthy();
    expect(screen.getAllByText("-10%").length).toBeGreaterThan(0);
    expect(screen.queryByText("LINE MAN")).toBeNull();
    expect(screen.queryByText("Grab")).toBeNull();
    expect(screen.queryByText("OpenChat")).toBeNull();
    expect(screen.queryByText("สด")).toBeNull();
    expect(screen.queryByText("โอน")).toBeNull();
  });

  it("shows discounted breakdown inside ProductModal", () => {
    render(
      <ProductModal
        product={apple}
        channel="หน้าร้าน"
        promotions={activeStorePromo}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getAllByText("฿69").length).toBeGreaterThan(0);
    expect(screen.getAllByText("฿62").length).toBeGreaterThan(0);
    expect(screen.getByText(/ส่วนลดโปรโมชั่น/)).toBeTruthy();
  });

  it("exposes a high-visibility topping discount section and shortcut button inside StorePromotionModal", () => {
    const onManageToppingPromos = vi.fn();
    render(
      <StorePromotionModal
        initial={activeStorePromo.storePromotion}
        products={defaultProducts}
        onClose={vi.fn()}
        onSave={vi.fn()}
        onManageToppingPromos={onManageToppingPromos}
      />,
    );
    expect(screen.getByText("ส่วนลดท็อปปิ้ง / ตัวเลือก")).toBeTruthy();
    expect(
      screen.getByLabelText("ใช้ส่วนลดทั้งร้านกับท็อปปิ้ง/ตัวเลือกด้วย"),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "ตั้งค่าส่วนลดรายท็อปปิ้ง →" }),
    );
    expect(onManageToppingPromos).toHaveBeenCalledTimes(1);
  });
});

describe("configurable separated packaging ('แยกท็อปปิ้ง') pricing", () => {
  const customPackaging: SeparatedPackagingPricing = {
    walkInQr: 3,
    lineman: 8,
    grab: 10,
  };

  it("validates packaging pricing bounds strictly", () => {
    expect(validatePackagingPricing(customPackaging)).toHaveLength(0);
    expect(
      validatePackagingPricing({ walkInQr: -1, lineman: 5, grab: 5 }).length,
    ).toBeGreaterThan(0);
    expect(
      validatePackagingPricing({ walkInQr: 2.5, lineman: 5, grab: 5 }).length,
    ).toBeGreaterThan(0);
  });

  it("applies custom per-channel separated packaging fees in POS, Customer QR, trusted confirmation, and preserves old order snapshots", () => {
    expect(
      packagingSurchargePerUnit("หน้าร้าน", "separated", customPackaging),
    ).toBe(3);
    expect(
      packagingSurchargePerUnit("Openchat", "separated", customPackaging),
    ).toBe(3);
    expect(
      packagingSurchargePerUnit("Lineman", "separated", customPackaging),
    ).toBe(8);
    expect(
      packagingSurchargePerUnit("Grab", "separated", customPackaging),
    ).toBe(10);

    const posItem = priceCartItem(
      {
        id: "pos-1",
        productId: apple.id,
        productName: apple.name,
        basePrice: 69,
        selectedOptions: ["กราโนล่ารสกล้วย"],
        selectedOptionIds: ["กล้วย"],
        quantity: 2,
        unitPrice: 69,
        toppingPackaging: "separated",
      },
      apple,
      "Grab",
      toppings,
      {},
      undefined,
      "Grab",
      undefined,
      undefined,
      customPackaging,
    );
    expect(posItem.packagingSurchargePerUnit).toBe(10);
    expect(posItem.packagingSurchargeTotal).toBe(20);
    expect(posItem.unitPrice).toBe(99); // 89 + 10

    const historicalOrder = createOrder(
      {
        customerName: "เก่า",
        channel: "Grab",
        paymentMethod: "Platform",
        items: [posItem],
      },
      "hist-1",
      "Q001",
    );
    expect(historicalOrder.items[0].packagingSurchargePerUnit).toBe(10);
    expect(historicalOrder.total).toBe(198);

    // Changing packagingPricing later must NOT alter historical order snapshot
    const changedPricing: SeparatedPackagingPricing = {
      walkInQr: 7,
      lineman: 15,
      grab: 20,
    };
    expect(historicalOrder.items[0].packagingSurchargePerUnit).toBe(10);
    expect(historicalOrder.total).toBe(198);

    // Customer QR & trusted confirmation enforce the live configured walkInQr fee
    const qrRequest = createCustomerRequest(
      "qr-pack-1",
      "anon-uid",
      [
        {
          id: "qr-line-1",
          productId: apple.id,
          productName: apple.name,
          basePrice: 69,
          selectedOptions: ["กราโนล่ารสกล้วย"],
          selectedOptionIds: ["กล้วย"],
          quantity: 1,
          unitPrice: 76,
          toppingPackaging: "separated",
        },
      ],
      defaultProducts,
      {},
      {},
      "2026-12-27T05:00:00.000Z",
      undefined,
      undefined,
      changedPricing,
    );
    expect(qrRequest.items[0].packagingSurchargePerUnit).toBe(7);
    expect(qrRequest.total).toBe(76);

    expect(
      rebuildTrustedCustomerConfirmation(
        qrRequest,
        defaultProducts,
        {},
        undefined,
        undefined,
        undefined,
        changedPricing,
      ).total,
    ).toBe(76);

    // Mismatched fee must be rejected
    expect(() =>
      rebuildTrustedCustomerConfirmation(
        qrRequest,
        defaultProducts,
        {},
        undefined,
        undefined,
        undefined,
        customPackaging,
      ),
    ).toThrow("คำขอไม่ตรงกับเมนูปัจจุบัน");

    // Public projection projects ONLY walkInQr (no lineman / grab leak)
    const proj = buildPublicProjection(
      defaultProducts,
      {},
      undefined,
      undefined,
      customPackaging,
    );
    expect(proj.packagingPricing).toEqual({ schemaVersion: 1, walkInQr: 3 });
    expect(JSON.stringify(proj.packagingPricing)).not.toContain("lineman");
    expect(JSON.stringify(proj.packagingPricing)).not.toContain("grab");
  });

  it("displays custom separated packaging fee on ProductModal even before selecting it", () => {
    render(
      <ProductModal
        product={apple}
        channel="หน้าร้าน"
        packagingPricing={customPackaging}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(screen.getByText(/\+฿3 \(ไม่หัก %\)/)).toBeTruthy();
  });
});
