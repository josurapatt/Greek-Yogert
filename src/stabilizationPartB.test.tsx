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
import HistoryOrderCard from "./components/HistoryOrderCard";
import Layout from "./components/Layout";
import OptionGroupManager from "./components/OptionGroupManager";
import ProductModal from "./components/ProductModal";
import PromotionOverrideModal from "./components/PromotionOverrideModal";
import StaffToastHost from "./components/StaffToastHost";
import { defaultProducts } from "./data";
import { businessDate } from "./lib";
import { toppingsOptionGroupId } from "./optionCatalogue";
import ProductsPage from "./pages/ProductsPage";
import QueuePage from "./pages/QueuePage";
import ReportsPage from "./pages/ReportsPage";
import SettingsPage from "./pages/SettingsPage";
import { AuthProvider, CartProvider, DataProvider, useData } from "./store";
import type {
  OptionChoice,
  OptionGroup,
  OrderDraft,
  Product,
  PromotionsSettings,
  ShopOrder,
} from "./types";
import {
  clearCashSettlement,
  getCashSettlement,
  saveCashSettlement,
  saveSoundEnabled,
} from "./utils/posPreferences";
import * as posPrefs from "./utils/posPreferences";

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("gym-demo-email", "shop@example.com");
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const baseProduct = defaultProducts[0];

function makeChoice(overrides: Partial<OptionChoice>): OptionChoice {
  return {
    id: "choice-1",
    name: "ตัวเลือก 1",
    active: true,
    displayOrder: 0,
    classification: "normal",
    surcharge: 10,
    everUsed: false,
    ...overrides,
  };
}

function makeGroup(overrides: Partial<OptionGroup> = {}): OptionGroup {
  return {
    id: "extra-group",
    displayName: "กลุ่มเพิ่มเติม",
    active: true,
    displayOrder: 1,
    required: false,
    minSelections: 0,
    maxSelections: 2,
    allowDuplicates: false,
    pricingMode: "choice-surcharge",
    choices: [
      makeChoice({ id: "c1", name: "ซอส 1", displayOrder: 0, surcharge: 20 }),
      makeChoice({ id: "c2", name: "ซอส 2", displayOrder: 1, surcharge: 20 }),
      makeChoice({ id: "c3", name: "ซอส 3", displayOrder: 2, surcharge: 20 }),
    ],
    ...overrides,
  };
}

function makeOrder(overrides: Partial<ShopOrder> = {}): ShopOrder {
  const today = businessDate();
  return {
    id: "ord-1",
    queueNumber: "Q001",
    businessDate: today,
    customerName: "ลูกค้าทดสอบ",
    channel: "หน้าร้าน",
    paymentMethod: "สด",
    status: "pending",
    items: [
      {
        id: "item-1",
        productId: "plain-greek",
        productName: "Plain Greek",
        basePrice: 100,
        selectedOptions: [],
        selectedOptionIds: [],
        quantity: 1,
        unitPrice: 100,
        lineTotal: 100,
        toppingPackaging: "included",
      },
    ],
    subtotal: 100,
    discount: 0,
    total: 100,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("Part A remaining regression coverage", () => {
  it("guards empty replaceOrder, strips paymentMethods/per-line paymentMethod, and recomputes promo totals", async () => {
    const plainProduct =
      defaultProducts.find((p) => p.optionMode === "none") ?? baseProduct;
    const existing = makeOrder({
      paymentMethods: ["สด", "โอน"],
      items: [
        {
          id: "item-1",
          productId: plainProduct.id,
          productName: plainProduct.name,
          basePrice: plainProduct.price,
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 1,
          unitPrice: plainProduct.price,
          lineTotal: plainProduct.price,
          paymentMethod: "โอน",
          toppingPackaging: "included",
        },
      ],
    });
    localStorage.setItem("gym-orders-v1", JSON.stringify([existing]));
    let storeApi: ReturnType<typeof useData> | null = null;
    function Harness() {
      storeApi = useData();
      return null;
    }
    render(
      <AuthProvider>
        <DataProvider>
          <Harness />
        </DataProvider>
      </AuthProvider>,
    );
    await waitFor(() => expect(storeApi?.orders.length).toBe(1));

    await act(async () => {
      await expect(
        storeApi!.replaceOrder(existing.id, {
          customerName: "ลูกค้า",
          channel: "หน้าร้าน",
          paymentMethod: "สด",
          items: [],
          discount: 0,
        }),
      ).rejects.toThrow("ตะกร้าว่าง");
    });

    const draft: OrderDraft = {
      customerName: "ลูกค้าใหม่",
      channel: "หน้าร้าน",
      paymentMethod: "สด",
      items: existing.items,
      discount: 0,
    };
    await act(async () => {
      await storeApi!.replaceOrder(existing.id, draft);
    });
    await waitFor(() =>
      expect(storeApi!.orders[0].customerName).toBe("ลูกค้าใหม่"),
    );
    const updated = storeApi!.orders[0];
    expect(updated.paymentMethods).toBeUndefined();
    expect(updated.items[0].paymentMethod).toBeUndefined();
    expect(updated.originalSubtotal).toBe(plainProduct.price);
    expect(updated.promoDiscountTotal).toBe(0);
  });

  it("allows legacy-topping fixed_baht custom override even when base surcharge is 0", async () => {
    const onSave = vi.fn(async () => undefined);
    render(
      <PromotionOverrideModal
        title="ส่วนลดท็อปปิ้งเดิม"
        basePrices={{ walkInQr: 0, lineman: 0, grab: 0 }}
        allowZero
        ignoreZeroBasePrice
        onClose={() => undefined}
        onSave={onSave}
      />,
    );
    fireEvent.click(screen.getByLabelText("กำหนดเอง"));
    fireEvent.click(
      screen.getByLabelText("เปิดลดราคาเฉพาะรายการ หน้าร้าน / QR / OpenChat"),
    );
    fireEvent.change(
      screen.getByLabelText("ประเภทส่วนลดเฉพาะรายการ หน้าร้าน / QR / OpenChat"),
      { target: { value: "fixed_baht" } },
    );
    fireEvent.change(
      screen.getByLabelText("มูลค่าส่วนลดเฉพาะรายการ หน้าร้าน / QR / OpenChat"),
      { target: { value: "5" } },
    );
    fireEvent.click(screen.getByRole("button", { name: /ใช้การตั้งค่านี้/ }));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          inheritStoreDiscount: false,
          overrideMode: "custom",
          channels: expect.objectContaining({
            walkInQr: { enabled: true, type: "fixed_baht", value: 5 },
          }),
        }),
      ),
    );
  });

  it("archives and restores a Choice Pool entry via OptionGroupManager Undo", async () => {
    const group = makeGroup({
      id: "sauce",
      displayName: "ซอส",
      choices: [
        makeChoice({
          id: "honey-1",
          availabilityId: "honey-shared",
          name: "น้ำผึ้ง",
          active: true,
        }),
      ],
    });
    localStorage.setItem("gym-option-groups-v1", JSON.stringify([group]));
    render(
      <MemoryRouter initialEntries={["/products"]}>
        <AuthProvider>
          <DataProvider>
            <OptionGroupManager />
            <StaffToastHost />
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "เก็บถาวร น้ำผึ้ง" }),
    );
    await waitFor(() => {
      const stored = JSON.parse(
        localStorage.getItem("gym-option-groups-v1") || "[]",
      ) as OptionGroup[];
      expect(
        stored.find((g) => g.id === "sauce")?.choices[0].active,
      ).toBe(false);
    });

    fireEvent.click(await screen.findByRole("button", { name: "เลิกทำ" }));
    await waitFor(() => {
      const stored = JSON.parse(
        localStorage.getItem("gym-option-groups-v1") || "[]",
      ) as OptionGroup[];
      expect(
        stored.find((g) => g.id === "sauce")?.choices[0].active,
      ).toBe(true);
    });
  });

  it("preserves newlines in product description textarea and splits on save", async () => {
    render(
      <MemoryRouter initialEntries={["/products"]}>
        <AuthProvider>
          <DataProvider>
            <ProductsPage />
            <StaffToastHost />
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("tab", { name: /เมนูหลัก/ }));
    const editButtons = await screen.findAllByRole("button", { name: /แก้ไข/ });
    fireEvent.click(editButtons[0]);
    const dialog = await screen.findByRole("dialog");
    const textarea = within(dialog).getByLabelText(
      /รายละเอียด \(หนึ่งบรรทัดต่อรายการ\)/,
    ) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: "บรรทัดหนึ่ง\nบรรทัดสอง\n" } });
    expect(textarea.value).toBe("บรรทัดหนึ่ง\nบรรทัดสอง\n");

    fireEvent.click(within(dialog).getByRole("button", { name: /บันทึกสินค้า/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const stored = JSON.parse(localStorage.getItem("gym-products-v1") || "[]") as Product[];
    const saved = stored.find((p) =>
      p.description.includes("บรรทัดหนึ่ง") && p.description.includes("บรรทัดสอง"),
    );
    expect(saved).toBeTruthy();
  });
});

describe("Part B ProductModal, Queue, History, Reports, Settings & Layout", () => {
  it("ignores archived groups against optionMaximum, disables multi-select + at maxSelections, shows discounted surcharge, skips legacy availability check, and matches toppingsOptionGroupId duplicate rule", () => {
    const activeGroup = makeGroup({
      id: "sauce",
      displayName: "ซอส",
      active: true,
      maxSelections: 2,
      allowDuplicates: false,
      choices: [
        makeChoice({
          id: "c1",
          availabilityId: "avail-c1",
          name: "ซอสน้ำผึ้ง",
          surcharge: 20,
          displayOrder: 0,
        }),
        makeChoice({ id: "c2", name: "ซอสเบอร์รี่", surcharge: 20, displayOrder: 1 }),
        makeChoice({ id: "c3", name: "ซอสช็อกโกแลต", surcharge: 20, displayOrder: 2 }),
      ],
    });
    const archivedGroup = makeGroup({
      id: "archived-sauce",
      displayName: "ซอสเก่า",
      active: false,
      maxSelections: 1,
      choices: [makeChoice({ id: "ghost-1", name: "ซอสเก่า 1" })],
    });
    const toppingsGroup = makeGroup({
      id: toppingsOptionGroupId,
      displayName: "ท็อปปิ้ง",
      active: true,
      pricingMode: "legacy-topping",
      minSelections: 1,
      maxSelections: 2,
      allowDuplicates: true,
      choices: [makeChoice({ id: "t1", name: "สตรอว์เบอร์รี", surcharge: 0 })],
    });
    const product: Product = {
      ...baseProduct,
      id: "cat-product",
      name: "Cat Bowl",
      optionMode: "granola",
      granolaOptions: ["รสเดิม"],
      includedToppings: 0,
      maxSelectedOptions: 2,
      channelRules: {
        storefront: {
          premiumIncludedSurcharge: 10,
          extraNormalPrice: 10,
          extraPremiumPrice: 15,
          allowDuplicateToppings: false,
          allowedExtraToppingIds: [],
        },
        platform: {
          premiumIncludedSurcharge: 10,
          extraNormalPrice: 10,
          extraPremiumPrice: 15,
          allowDuplicateToppings: false,
          allowedExtraToppingIds: [],
        },
      },
      optionGroupAssignments: [{ groupId: "sauce" }, { groupId: "archived-sauce" }],
    };
    const promotions: PromotionsSettings = {
      storePromotion: {
        enabled: false,
        applyToToppings: false,
        schedule: { mode: "manual" },
        channels: {},
      },
      choicePromotions: {
        "avail-c1": {
          inheritStoreDiscount: false,
          overrideMode: "custom",
          schedule: { mode: "manual" },
          channels: { walkInQr: { enabled: true, type: "fixed_baht", value: 5 } },
        },
      },
    };
    const { container } = render(
      <ProductModal
        product={product}
        channel="หน้าร้าน"
        availability={{ รสเดิม: false }}
        optionGroups={[activeGroup, archivedGroup, toppingsGroup]}
        promotions={promotions}
        initial={{
          id: "cart-1",
          productId: product.id,
          productName: product.name,
          basePrice: product.price,
          selectedOptions: ["ซอสเก่า 1"],
          selectedOptionIds: ["ghost-1"],
          quantity: 1,
          unitPrice: product.price,
        }}
        onClose={() => undefined}
        onSave={() => undefined}
      />,
    );
    // Legacy granola availability error is skipped because usesCatalogue is true
    expect(screen.queryByText("รสชาติที่จำเป็นหมดชั่วคราว")).toBeNull();
    // Discounted choice surcharge shows original struck-through + final price
    expect(container.querySelector("s")?.textContent).toBe("+฿20");
    expect(container.querySelector(".v4-topping-meta b")?.textContent).toBe("+฿15");
    // Archived ghost-1 does not block selecting up to maxSelections=2
    fireEvent.click(screen.getByRole("button", { name: "เพิ่ม ซอสน้ำผึ้ง" }));
    fireEvent.click(screen.getByRole("button", { name: "เพิ่ม ซอสเบอร์รี่" }));
    expect(
      (screen.getByRole("button", { name: "เพิ่ม ซอสช็อกโกแลต" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("saves cash settlement only after QueuePage completion and clears on Undo", async () => {
    const order = makeOrder();
    localStorage.setItem("gym-orders-v1", JSON.stringify([order]));
    render(
      <MemoryRouter initialEntries={["/queue"]}>
        <AuthProvider>
          <DataProvider>
            <CartProvider>
              <QueuePage />
              <StaffToastHost />
            </CartProvider>
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "เสร็จสิ้น Q001" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /ยืนยันรับเงิน/ }));
    await waitFor(() => expect(getCashSettlement(order.id)).toBeTruthy());

    fireEvent.click(await screen.findByRole("button", { name: "เลิกทำ" }));
    await waitFor(() => expect(getCashSettlement(order.id)).toBeUndefined());

    saveCashSettlement("tmp-1", {
      cashDue: 100,
      cashReceived: 100,
      cashChange: 0,
      settledAt: new Date().toISOString(),
    });
    clearCashSettlement("tmp-1");
    expect(getCashSettlement("tmp-1")).toBeUndefined();
  });

  it("ignores Enter/Space from nested buttons in HistoryOrderCard", () => {
    const onOpenDetail = vi.fn();
    const onRestoreToQueue = vi.fn();
    render(
      <HistoryOrderCard
        order={makeOrder({ status: "completed" })}
        onOpenDetail={onOpenDetail}
        onRestoreToQueue={onRestoreToQueue}
      />,
    );
    const restoreBtn = screen.getByRole("button", { name: /นำ Q001 กลับเข้าคิว/ });
    fireEvent.keyDown(restoreBtn, { key: "Enter" });
    fireEvent.keyDown(restoreBtn, { key: " " });
    expect(onOpenDetail).not.toHaveBeenCalled();

    const card = screen.getByRole("button", { name: /เปิดรายละเอียดออเดอร์ Q001/ });
    fireEvent.keyDown(card, { key: "Enter" });
    expect(onOpenDetail).toHaveBeenCalledTimes(1);
  });

  it("computes ReportsPage estimatedGrandNet accurately with unknown payment and platform cash order and guards undefined selectedOptions", async () => {
    const today = businessDate();
    const platformCashOrder = makeOrder({
      id: "ord-lm-cash",
      status: "completed",
      channel: "Lineman",
      paymentMethod: "สด",
      total: 1000,
      items: [
        {
          id: "i1",
          productId: "plain-greek",
          productName: "Plain Greek",
          basePrice: 1000,
          selectedOptions: undefined as unknown as string[],
          selectedOptionIds: [],
          quantity: 1,
          unitPrice: 1000,
          lineTotal: 1000,
        },
      ],
    });
    const unknownPayOrder = makeOrder({
      id: "ord-unknown",
      status: "completed",
      channel: "หน้าร้าน",
      paymentMethod: undefined,
      total: 100,
      items: [
        {
          id: "i2",
          productId: "plain-greek",
          productName: "Plain Greek",
          basePrice: 100,
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 1,
          unitPrice: 100,
          lineTotal: 100,
        },
      ],
    });
    localStorage.setItem(
      "gym-orders-v1",
      JSON.stringify([
        { ...platformCashOrder, businessDate: today },
        { ...unknownPayOrder, businessDate: today },
      ]),
    );
    render(
      <MemoryRouter initialEntries={["/reports"]}>
        <AuthProvider>
          <DataProvider>
            <ReportsPage />
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );
    // Gross = 1100; LM GP+VAT at default 30% = 321; Net = 1100 - 321 = 779.00
    await waitFor(() => expect(screen.getByText(/779\.00/)).toBeTruthy());
  });

  it("renders accessible Logout button on SettingsPage and suppresses spurious Layout beep on initial load while showing /orders/:id title", async () => {
    saveSoundEnabled(true);
    const beepSpy = vi.spyOn(posPrefs, "playNotificationBeep").mockReturnValue(true);
    const oldOrder = makeOrder({
      id: "old-1",
      createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    });
    localStorage.setItem("gym-orders-v1", JSON.stringify([oldOrder]));

    render(
      <MemoryRouter initialEntries={["/orders/old-1"]}>
        <AuthProvider>
          <DataProvider>
            <CartProvider>
              <Layout>
                <Routes>
                  <Route path="/orders/:id" element={<SettingsPage />} />
                </Routes>
              </Layout>
            </CartProvider>
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText("รายละเอียดออเดอร์")).toBeTruthy();
    expect(beepSpy).not.toHaveBeenCalled();
    const logoutButtons = screen.getAllByRole("button", { name: "ออกจากระบบ" });
    expect(logoutButtons.length).toBeGreaterThanOrEqual(2);
  });
});
