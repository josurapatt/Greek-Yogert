import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StaffToastHost from "../components/StaffToastHost";
import { defaultProducts } from "../data";
import type {
  OptionGroup,
  Product,
  PromotionsSettings,
  SeparatedPackagingPricing,
  ShopOrder,
  ToppingAvailability,
} from "../types";
import { dismissStaffToast } from "../utils/staffToastBus";
import OrderDetailPage from "./OrderDetailPage";

const mockStore = vi.hoisted(() => ({
  orders: [] as ShopOrder[],
  products: [] as Product[],
  optionGroups: [] as OptionGroup[],
  promotions: {
    storePromotion: {
      enabled: false,
      applyToToppings: false,
      schedule: { mode: "manual" },
      channels: {},
    },
    choicePromotions: {},
  } as PromotionsSettings,
  packagingPricing: {
    walkInQr: 5,
    lineman: 5,
    grab: 5,
  } as SeparatedPackagingPricing,
  toppingAvailability: {} as ToppingAvailability,
  setOrderStatus: vi.fn(),
}));

const mockCart = vi.hoisted(() => ({
  editOrder: vi.fn(),
}));

const mockFirebase = vi.hoisted(() => ({
  db: null as unknown,
}));

const mockStaffFirestore = vi.hoisted(() => ({
  getOrderById: vi.fn(),
}));

vi.mock("../store", () => ({
  useData: () => ({
    orders: mockStore.orders,
    products: mockStore.products,
    optionGroups: mockStore.optionGroups,
    promotions: mockStore.promotions,
    packagingPricing: mockStore.packagingPricing,
    toppingAvailability: mockStore.toppingAvailability,
    setOrderStatus: mockStore.setOrderStatus,
  }),
  useCart: () => ({
    editOrder: mockCart.editOrder,
  }),
}));

vi.mock("../firebase", () => ({
  get db() {
    return mockFirebase.db;
  },
}));

vi.mock("../staffFirestore", () => ({
  getOrderById: mockStaffFirestore.getOrderById,
}));

function createDeferred<T>() {
  let resolveFn!: (value: T | PromiseLike<T>) => void;
  let rejectFn!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

function makeOrder(overrides: Partial<ShopOrder> = {}): ShopOrder {
  return {
    id: "20270101-901",
    queueNumber: "Q901",
    businessDate: "2027-01-01",
    customerName: "ลูกค้าทดสอบ",
    channel: "หน้าร้าน",
    paymentMethod: "สด",
    status: "pending",
    items: [
      {
        id: "item-1",
        productId: "plain-greek",
        productName: "Plain Greek",
        basePrice: 59,
        selectedOptions: [],
        selectedOptionIds: [],
        quantity: 1,
        unitPrice: 59,
        lineTotal: 59,
        toppingPackaging: "included",
      },
    ],
    subtotal: 59,
    discount: 0,
    total: 59,
    originalSubtotal: 59,
    promoDiscountTotal: 0,
    createdAt: "2027-01-01T03:00:00.000Z",
    updatedAt: "2027-01-01T03:00:00.000Z",
    ...overrides,
  };
}

function renderOrderDetailPage(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/orders/:id" element={<OrderDetailPage />} />
        <Route path="/queue" element={<div>QUEUE PAGE</div>} />
        <Route path="/history" element={<div>HISTORY PAGE</div>} />
        <Route path="/order" element={<div>ORDER PAGE</div>} />
      </Routes>
      <StaffToastHost />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  dismissStaffToast();
  mockStore.orders = [];
  mockStore.products = defaultProducts;
  mockStore.optionGroups = [];
  mockStore.promotions = {
    storePromotion: {
      enabled: false,
      applyToToppings: false,
      schedule: { mode: "manual" },
      channels: {},
    },
    choicePromotions: {},
  };
  mockStore.packagingPricing = { walkInQr: 5, lineman: 5, grab: 5 };
  mockStore.toppingAvailability = {};
  mockStore.setOrderStatus.mockReset();
  mockStore.setOrderStatus.mockResolvedValue(undefined);
  mockCart.editOrder.mockReset();
  mockFirebase.db = null;
  mockStaffFirestore.getOrderById.mockReset();
});

afterEach(() => {
  act(() => {
    dismissStaffToast();
  });
  cleanup();
  localStorage.clear();
});

describe("OrderDetailPage", () => {
  it("renders the created success banner only when ?created=1 is present", () => {
    const order = makeOrder({ id: "ord-created", queueNumber: "Q123" });
    mockStore.orders = [order];

    const { container, unmount } = renderOrderDetailPage(
      `/orders/${order.id}?created=1`,
    );
    const banner = container.querySelector(".success-banner");
    expect(banner).toBeTruthy();
    expect(banner?.textContent).toContain("รับออเดอร์เรียบร้อย");
    expect(banner?.textContent).toContain("คิว Q123");
    unmount();

    const { container: withoutQuery } = renderOrderDetailPage(
      `/orders/${order.id}`,
    );
    expect(withoutQuery.querySelector(".success-banner")).toBeNull();
  });

  it("renders the not-found state with a link back to /queue", () => {
    renderOrderDetailPage("/orders/missing-order");

    expect(screen.getByText("ไม่พบออเดอร์")).toBeTruthy();
    const link = screen.getByRole("link", { name: "กลับไปหน้าคิว" });
    expect(link.getAttribute("href")).toBe("/queue");
  });

  it("loads a missing order directly from Firestore and renders the loaded order", async () => {
    const fakeDb = { name: "mock-db" };
    mockFirebase.db = fakeDb;
    const deferred = createDeferred<ShopOrder | null>();
    const loadedOrder = makeOrder({
      id: "ord-firestore",
      queueNumber: "Q777",
      customerName: "ลูกค้า Firestore",
    });
    mockStaffFirestore.getOrderById.mockReturnValue(deferred.promise);

    renderOrderDetailPage(`/orders/${loadedOrder.id}`);

    expect(screen.getByText("กำลังเปิดออเดอร์…")).toBeTruthy();
    expect(mockStaffFirestore.getOrderById).toHaveBeenCalledWith(
      fakeDb,
      loadedOrder.id,
    );

    await act(async () => {
      deferred.resolve(loadedOrder);
      await deferred.promise;
    });

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 1, name: "Q777" }),
      ).toBeTruthy();
    });
    expect(screen.queryByText("กำลังเปิดออเดอร์…")).toBeNull();
    expect(screen.getByText("ลูกค้า Firestore")).toBeTruthy();
  });

  it("shows a Firestore load error when direct order loading fails", async () => {
    mockFirebase.db = { name: "mock-db" };
    mockStaffFirestore.getOrderById.mockRejectedValue(new Error("network"));
    const { container } = renderOrderDetailPage("/orders/ord-load-error");

    await waitFor(() => {
      expect(container.querySelector(".validation")?.textContent).toBe(
        "เปิดออเดอร์ไม่สำเร็จ",
      );
    });
    expect(screen.getByText("ไม่พบออเดอร์")).toBeTruthy();
  });

  it("renders order detail, packaging, price breakdown, discounts, totals, and pending back link", () => {
    const order = makeOrder({
      id: "ord-detail",
      queueNumber: "Q204",
      customerName: "คุณสมศรี",
      channel: "Lineman",
      paymentMethod: "โอน",
      status: "pending",
      originalSubtotal: 200,
      promoDiscountTotal: 20,
      discount: 15,
      subtotal: 165,
      total: 165,
      items: [
        {
          id: "item-detail",
          productId: "plain-greek",
          productName: "Plain Greek",
          basePrice: 80,
          selectedOptions: ["น้ำผึ้ง", "กล้วย"],
          selectedOptionIds: [],
          quantity: 2,
          unitPrice: 90,
          lineTotal: 180,
          originalUnitPrice: 100,
          discountAmount: 10,
          toppingPackaging: "separated",
          packagingSurchargePerUnit: 5,
          packagingSurchargeTotal: 10,
          priceBreakdown: {
            basePrice: 80,
            premiumIncludedSurcharge: 10,
            extraToppingCharges: 15,
            unitPrice: 105,
          },
        },
      ],
    });
    mockStore.orders = [order];

    const { container } = renderOrderDetailPage(`/orders/${order.id}`);

    expect(
      screen.getByRole("heading", { level: 1, name: "Q204" }),
    ).toBeTruthy();
    expect(container.querySelector(".status.pending")?.textContent).toBe(
      "รอจัดเตรียม",
    );
    expect(screen.getByText("คุณสมศรี")).toBeTruthy();
    expect(screen.getByText("LINE MAN")).toBeTruthy();
    expect(screen.getByText("โอน")).toBeTruthy();
    expect(container.querySelector(".order-total strong")?.textContent).toBe(
      "฿165",
    );

    const chips = Array.from(container.querySelectorAll(".v4-desc-chip")).map(
      (chip) => chip.textContent,
    );
    expect(chips).toEqual([
      "• กรีกโยเกิร์ต 1 สกู๊ป (65 กรัม)",
      "• คอร์นเฟลกส์",
      "• น้ำผึ้ง",
    ]);
    expect(screen.getByText("น้ำผึ้ง • กล้วย")).toBeTruthy();

    const packaging =
      container.querySelector(".packaging-detail")?.textContent ?? "";
    expect(packaging).toContain("รูปแบบท็อปปิ้ง: แยกท็อปปิ้ง");
    expect(packaging).toContain("ค่าบรรจุภัณฑ์ ฿5/ถ้วย");
    expect(packaging).toContain("รวม ฿10");
    expect(
      screen.getByText(
        "ราคาหลัก ฿80 • พรีเมียม +฿10 • เพิ่มพิเศษ +฿15",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("ราคาเต็ม ฿200 • ส่วนลด -฿20"),
    ).toBeTruthy();

    const totals = container.querySelector(".detail-totals") as HTMLElement;
    expect(within(totals).getByText("ยอดสินค้ารวม")).toBeTruthy();
    expect(within(totals).getByText("฿200")).toBeTruthy();
    expect(within(totals).getByText("ยอดส่วนลดรวม")).toBeTruthy();
    expect(within(totals).getByText("-฿35")).toBeTruthy();
    expect(within(totals).getByText("ยอดสุทธิรวม")).toBeTruthy();
    expect(within(totals).getByText("฿165")).toBeTruthy();

    expect(
      screen.getByRole("link", { name: /กลับ/ }).getAttribute("href"),
    ).toBe("/queue");
  });

  it("renders completed and cancelled badges with a history back link", () => {
    const completed = makeOrder({
      id: "ord-completed",
      queueNumber: "Q301",
      status: "completed",
      completedAt: "2027-01-01T04:00:00.000Z",
    });
    mockStore.orders = [completed];
    const first = renderOrderDetailPage(`/orders/${completed.id}`);
    expect(first.container.querySelector(".status.completed")?.textContent).toBe(
      "เสร็จสิ้น",
    );
    expect(
      screen.getByRole("link", { name: /กลับ/ }).getAttribute("href"),
    ).toBe("/history");
    first.unmount();

    const cancelled = makeOrder({
      id: "ord-cancelled",
      queueNumber: "Q302",
      status: "cancelled",
    });
    mockStore.orders = [cancelled];
    const second = renderOrderDetailPage(`/orders/${cancelled.id}`);
    expect(second.container.querySelector(".status.cancelled")?.textContent).toBe(
      "ยกเลิก",
    );
    expect(
      screen.getByRole("link", { name: /กลับ/ }).getAttribute("href"),
    ).toBe("/history");
  });

  it("completes a non-cash pending order directly, navigates to /queue, and shows an Undo toast", async () => {
    const order = makeOrder({
      id: "ord-transfer",
      queueNumber: "Q205",
      paymentMethod: "โอน",
      subtotal: 59,
      total: 59,
    });
    mockStore.orders = [order];

    renderOrderDetailPage(`/orders/${order.id}`);
    fireEvent.click(
      screen.getByRole("button", { name: /รายการพร้อมส่ง \/ เสร็จสิ้น/ }),
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => {
      expect(mockStore.setOrderStatus).toHaveBeenCalledWith(
        order.id,
        "completed",
      );
      expect(screen.getByText("QUEUE PAGE")).toBeTruthy();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("ปิดคิว Q205 เรียบร้อย")).toBeTruthy();
    expect(screen.getByRole("button", { name: /เลิกทำ/ })).toBeTruthy();
  });

  it("cancels a pending order and surfaces status errors while re-enabling buttons", async () => {
    const order = makeOrder({ id: "ord-cancel-fail", queueNumber: "Q206" });
    mockStore.orders = [order];
    mockStore.setOrderStatus.mockRejectedValue(new Error("ยกเลิกไม่สำเร็จ"));

    const { container } = renderOrderDetailPage(`/orders/${order.id}`);
    fireEvent.click(screen.getByRole("button", { name: /ยกเลิกออเดอร์/ }));

    await waitFor(() => {
      expect(mockStore.setOrderStatus).toHaveBeenCalledWith(
        order.id,
        "cancelled",
      );
      expect(container.querySelector(".validation")?.textContent).toBe(
        "ยกเลิกไม่สำเร็จ",
      );
      expect(
        (
          screen.getByRole("button", {
            name: /ยกเลิกออเดอร์/,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    expect(
      (
        screen.getByRole("button", {
          name: /รายการพร้อมส่ง \/ เสร็จสิ้น/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    expect(
      (
        screen.getByRole("button", {
          name: /แก้ไขออเดอร์/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("passes current catalogue context to editOrder and navigates to /order", async () => {
    const order = makeOrder({ id: "ord-edit", queueNumber: "Q207" });
    const optionGroups: OptionGroup[] = [
      {
        id: "group-1",
        displayName: "ท็อปปิ้ง",
        active: true,
        displayOrder: 1,
        required: false,
        minSelections: 0,
        maxSelections: 3,
        allowDuplicates: false,
        pricingMode: "choice-surcharge",
        choices: [],
      },
    ];
    const promotions: PromotionsSettings = {
      storePromotion: {
        enabled: false,
        applyToToppings: false,
        schedule: { mode: "manual" },
        channels: {},
      },
      choicePromotions: {},
    };
    const packagingPricing: SeparatedPackagingPricing = {
      walkInQr: 5,
      lineman: 10,
      grab: 15,
    };
    const toppingAvailability: ToppingAvailability = { "topping-x": false };
    mockStore.orders = [order];
    mockStore.optionGroups = optionGroups;
    mockStore.promotions = promotions;
    mockStore.packagingPricing = packagingPricing;
    mockStore.toppingAvailability = toppingAvailability;

    renderOrderDetailPage(`/orders/${order.id}`);
    fireEvent.click(screen.getByRole("button", { name: /แก้ไขออเดอร์/ }));

    expect(mockCart.editOrder).toHaveBeenCalledTimes(1);
    expect(mockCart.editOrder).toHaveBeenCalledWith(
      order,
      defaultProducts,
      toppingAvailability,
      optionGroups,
      promotions,
      packagingPricing,
    );
    await waitFor(() => {
      expect(screen.getByText("ORDER PAGE")).toBeTruthy();
    });
  });
});
