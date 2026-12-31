import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
import StaffToastHost from "./components/StaffToastHost";
import { defaultProducts } from "./data";
import { businessDate, getProductPrice } from "./lib";
import OrderDetailPage from "./pages/OrderDetailPage";
import OrderPage from "./pages/OrderPage";
import { CartProvider } from "./store";
import type { ShopOrder } from "./types";
import {
  getCashSettlement,
  saveCashSettlement,
} from "./utils/posPreferences";
import { dismissStaffToast } from "./utils/staffToastBus";

function createDeferred<T = void>() {
  let resolveFn!: (value: T | PromiseLike<T>) => void;
  let rejectFn!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

function makeOrder(overrides: Partial<ShopOrder> = {}): ShopOrder {
  const today = businessDate();
  return {
    id: `${today.replaceAll("-", "")}-901`,
    queueNumber: "Q901",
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

const mockStore = vi.hoisted(() => ({
  orders: [] as ShopOrder[],
  optionGroups: [],
  promotions: {
    schemaVersion: 1 as const,
    enabled: false,
    rules: [],
    updatedAt: "",
    updatedBy: "",
  },
  packagingPricing: { walkInQr: 5, lineman: 5, grab: 5 },
  toppingAvailability: {},
  submitOrder: vi.fn(),
  replaceOrder: vi.fn(),
  setOrderStatus: vi.fn(),
}));

vi.mock("./firebase", () => ({
  db: null,
  auth: null,
  firebaseReady: false,
  isAppleTouchSafari: () => false,
}));

vi.mock("./store", async () => {
  const actual = await vi.importActual<typeof import("./store")>("./store");
  return {
    ...actual,
    useData: () => ({
      products: defaultProducts,
      optionGroups: mockStore.optionGroups,
      promotions: mockStore.promotions,
      packagingPricing: mockStore.packagingPricing,
      catalogueError: "",
      toppingAvailability: mockStore.toppingAvailability,
      orders: mockStore.orders,
      submitOrder: mockStore.submitOrder,
      replaceOrder: mockStore.replaceOrder,
      setOrderStatus: mockStore.setOrderStatus,
    }),
  };
});

beforeEach(() => {
  localStorage.clear();
  dismissStaffToast();
  mockStore.orders = [];
  mockStore.submitOrder.mockReset();
  mockStore.replaceOrder.mockReset();
  mockStore.setOrderStatus.mockReset();
});

afterEach(() => {
  act(() => {
    dismissStaffToast();
  });
  cleanup();
});

function renderOrderPage() {
  return render(
    <MemoryRouter initialEntries={["/order"]}>
      <CartProvider>
        <OrderPage />
        <StaffToastHost />
      </CartProvider>
    </MemoryRouter>,
  );
}

function renderOrderDetailPage(orderId: string) {
  return render(
    <MemoryRouter initialEntries={[`/orders/${orderId}`]}>
      <CartProvider>
        <Routes>
          <Route path="/orders/:id" element={<OrderDetailPage />} />
          <Route path="/queue" element={<div>QUEUE PAGE</div>} />
        </Routes>
        <StaffToastHost />
      </CartProvider>
    </MemoryRouter>,
  );
}

describe("PR-H2 OrderPage hardening", () => {
  it("prevents synchronous double-submit and locks checkout inputs until submit settles", async () => {
    const deferred = createDeferred<ShopOrder>();
    const createdOrder = makeOrder({ id: "ord-1", queueNumber: "Q101", total: 59 });
    mockStore.submitOrder.mockImplementation(() => deferred.promise);

    const { container } = renderOrderPage();
    fireEvent.click(screen.getByRole("button", { name: /Plain Greek/ }));

    const customerInput = screen.getByPlaceholderText("ลูกค้าทั่วไป") as HTMLInputElement;
    const discountToggle = screen.getByRole("button", { name: "+ ลดบิล" }) as HTMLButtonElement;
    fireEvent.click(discountToggle);
    const discountInput = screen.getByLabelText("ส่วนลดท้ายบิล (บาท)") as HTMLInputElement;
    const form = container.querySelector("form.v4-cart-form") as HTMLFormElement;

    // Two synchronous submits in the same tick before React re-renders busy=true
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(mockStore.submitOrder).toHaveBeenCalledTimes(1);
    expect(customerInput.disabled).toBe(true);
    expect(discountToggle.disabled).toBe(true);
    expect(discountInput.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "ล้างตะกร้า" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "OpenChat" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "โอน" }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => {
      deferred.resolve(createdOrder);
      await deferred.promise;
    });

    await waitFor(() => {
      expect(customerInput.disabled).toBe(false);
    });
    expect(screen.getByText(/สร้างคิว Q101 เรียบร้อย/)).toBeTruthy();
  });

  it("resets customerName/discount/billDiscountOpen on clear cart and restores using the current channel on Undo", async () => {
    const plainGreek = defaultProducts.find((p) => p.id === "plain-greek")!;
    const walkInPrice = getProductPrice(plainGreek, "หน้าร้าน");
    const linemanPrice = getProductPrice(plainGreek, "Lineman");
    expect(linemanPrice).not.toBe(walkInPrice);

    renderOrderPage();
    fireEvent.click(screen.getByRole("button", { name: /Plain Greek/ }));

    const customerInput = screen.getByPlaceholderText("ลูกค้าทั่วไป") as HTMLInputElement;
    fireEvent.change(customerInput, { target: { value: "คุณเอ" } });
    fireEvent.click(screen.getByRole("button", { name: "+ ลดบิล" }));
    const discountInput = screen.getByLabelText("ส่วนลดท้ายบิล (บาท)") as HTMLInputElement;
    fireEvent.change(discountInput, { target: { value: "10" } });

    // Clear cart resets metadata and closes discount box
    fireEvent.click(screen.getByRole("button", { name: "ล้างตะกร้า" }));
    expect(customerInput.value).toBe("");
    expect(screen.queryByLabelText("ส่วนลดท้ายบิล (บาท)")).toBeNull();
    expect(screen.getByRole("button", { name: "+ ลดบิล" })).toBeTruthy();

    // Undo on same channel restores items, customerName, discount, and open discount panel
    fireEvent.click(screen.getByRole("button", { name: /เลิกทำ/ }));
    await waitFor(() => expect(screen.getByText("1 ถ้วย")).toBeTruthy());
    expect(customerInput.value).toBe("คุณเอ");
    expect((screen.getByLabelText("ส่วนลดท้ายบิล (บาท)") as HTMLInputElement).value).toBe("10");

    // Clear again, switch channel to Lineman, then Undo -> reprices to Lineman & keeps discount = 0
    fireEvent.click(screen.getByRole("button", { name: "ล้างตะกร้า" }));
    fireEvent.click(screen.getByRole("button", { name: "LINE MAN" }));
    fireEvent.click(screen.getByRole("button", { name: /เลิกทำ/ }));

    await waitFor(() => expect(screen.getByText("1 ถ้วย")).toBeTruthy());
    expect(customerInput.value).toBe("คุณเอ");
    expect(screen.queryByLabelText("ส่วนลดท้ายบิล (บาท)")).toBeNull();
    expect(
      screen.getByRole("button", {
        name: new RegExp(`ส่งออเดอร์เข้าคิว · ฿${linemanPrice}`),
      }),
    ).toBeTruthy();
  });

  it("clamps bill discount when subtotal decreases or items are removed", async () => {
    const plainGreek = defaultProducts.find((p) => p.id === "plain-greek")!;
    const unitPrice = getProductPrice(plainGreek, "หน้าร้าน");

    renderOrderPage();
    fireEvent.click(screen.getByRole("button", { name: /Plain Greek/ }));
    fireEvent.click(screen.getByRole("button", { name: `เพิ่มจำนวน ${plainGreek.name}` }));

    fireEvent.click(screen.getByRole("button", { name: "+ ลดบิล" }));
    const discountInput = screen.getByLabelText("ส่วนลดท้ายบิล (บาท)") as HTMLInputElement;
    fireEvent.change(discountInput, { target: { value: String(unitPrice * 2 - 18) } });
    expect(Number(discountInput.value)).toBe(unitPrice * 2 - 18);

    // Decrease quantity from 2 to 1 -> discount clamps to single-cup subtotal
    fireEvent.click(screen.getByRole("button", { name: `ลดจำนวน ${plainGreek.name}` }));
    await waitFor(() => {
      expect(Number(discountInput.value)).toBe(unitPrice);
    });

    // Remove last item -> discount clamps to 0
    fireEvent.click(screen.getByRole("button", { name: `ลบ ${plainGreek.name}` }));
    await waitFor(() => {
      expect(discountInput.value).toBe("");
    });
  });
});

describe("PR-H2 OrderDetailPage hardening", () => {
  it("guards synchronous double-submit on status change and cash confirm", async () => {
    const statusDeferred = createDeferred<void>();
    mockStore.setOrderStatus.mockImplementation(() => statusDeferred.promise);
    const pendingCashOrder = makeOrder({ id: "ord-cash-lock", queueNumber: "Q501", total: 59 });
    mockStore.orders = [pendingCashOrder];

    renderOrderDetailPage(pendingCashOrder.id);

    // Double-click cancel -> called once synchronously
    const cancelBtn = screen.getByRole("button", { name: /ยกเลิกออเดอร์/ });
    fireEvent.click(cancelBtn);
    fireEvent.click(cancelBtn);
    expect(mockStore.setOrderStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      statusDeferred.resolve();
      await statusDeferred.promise;
    });
    mockStore.setOrderStatus.mockReset();

    // Cash confirm double-submit -> called once synchronously
    const cashDeferred = createDeferred<void>();
    mockStore.setOrderStatus.mockImplementation(() => cashDeferred.promise);
    fireEvent.click(screen.getByRole("button", { name: /รายการพร้อมส่ง \/ เสร็จสิ้น/ }));
    const dialog = screen.getByRole("dialog");
    const confirmBtn = within(dialog).getByRole("button", { name: /ยืนยันรับเงิน & ปิดคิว/ });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(mockStore.setOrderStatus).toHaveBeenCalledTimes(1);

    await act(async () => {
      cashDeferred.resolve();
      await cashDeferred.promise;
    });
  });

  it("computes cashDue live from order while CashChangeModal is open", async () => {
    mockStore.setOrderStatus.mockResolvedValue(undefined);
    const initialOrder = makeOrder({ id: "ord-live-due", queueNumber: "Q502", total: 59 });
    mockStore.orders = [initialOrder];

    const { rerender } = renderOrderDetailPage(initialOrder.id);
    fireEvent.click(screen.getByRole("button", { name: /รายการพร้อมส่ง \/ เสร็จสิ้น/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("฿59")).toBeTruthy();

    // Order total updates live from 59 to 100 while modal is open
    mockStore.orders = [{ ...initialOrder, total: 100, subtotal: 100 }];
    rerender(
      <MemoryRouter initialEntries={[`/orders/${initialOrder.id}`]}>
        <CartProvider>
          <Routes>
            <Route path="/orders/:id" element={<OrderDetailPage />} />
            <Route path="/queue" element={<div>QUEUE PAGE</div>} />
          </Routes>
          <StaffToastHost />
        </CartProvider>
      </MemoryRouter>,
    );

    expect(within(screen.getByRole("dialog")).getByText("฿100")).toBeTruthy();
    // 59 < live 100 -> confirm button disabled
    expect(
      (
        within(screen.getByRole("dialog")).getByRole("button", {
          name: /ยืนยันรับเงิน & ปิดคิว/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    fireEvent.change(screen.getByLabelText("จำนวนเงินสดที่รับมา"), {
      target: { value: "150" },
    });
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /ยืนยันรับเงิน & ปิดคิว/,
      }),
    );

    await waitFor(() => {
      expect(getCashSettlement(initialOrder.id)?.cashDue).toBe(100);
      expect(getCashSettlement(initialOrder.id)?.cashChange).toBe(50);
    });
  });

  it("blocks completing when order leaves pending status", () => {
    mockStore.setOrderStatus.mockResolvedValue(undefined);
    const pendingOrder = makeOrder({ id: "ord-pending-guard", queueNumber: "Q503", total: 59 });
    mockStore.orders = [pendingOrder];

    const { rerender } = renderOrderDetailPage(pendingOrder.id);
    fireEvent.click(screen.getByRole("button", { name: /รายการพร้อมส่ง \/ เสร็จสิ้น/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    // Status changes externally to cancelled -> modal auto-closes & complete action disappears
    mockStore.orders = [{ ...pendingOrder, status: "cancelled" }];
    rerender(
      <MemoryRouter initialEntries={[`/orders/${pendingOrder.id}`]}>
        <CartProvider>
          <Routes>
            <Route path="/orders/:id" element={<OrderDetailPage />} />
            <Route path="/queue" element={<div>QUEUE PAGE</div>} />
          </Routes>
          <StaffToastHost />
        </CartProvider>
      </MemoryRouter>,
    );

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /รายการพร้อมส่ง \/ เสร็จสิ้น/ })).toBeNull();
    expect(mockStore.setOrderStatus).not.toHaveBeenCalled();
  });

  it("restores cashSettlement and cash banner when Undo is clicked after restoring order to queue", async () => {
    const completedOrder = makeOrder({
      id: "ord-undo-cash",
      queueNumber: "Q504",
      status: "completed",
      total: 59,
      completedAt: new Date().toISOString(),
    });
    mockStore.orders = [completedOrder];
    saveCashSettlement(completedOrder.id, {
      cashDue: 59,
      cashReceived: 100,
      cashChange: 41,
      settledAt: "2026-12-31T08:00:00.000Z",
    });
    mockStore.setOrderStatus.mockResolvedValue(undefined);

    const { container } = renderOrderDetailPage(completedOrder.id);
    expect(container.querySelector(".v4-detail-cash-banner")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /นำกลับเข้าคิว/ }));
    await waitFor(() => {
      expect(getCashSettlement(completedOrder.id)).toBeUndefined();
      expect(container.querySelector(".v4-detail-cash-banner")).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: /เลิกทำ/ }));
    await waitFor(() => {
      expect(mockStore.setOrderStatus).toHaveBeenCalledWith(completedOrder.id, "completed");
      expect(getCashSettlement(completedOrder.id)).toMatchObject({
        cashDue: 59,
        cashReceived: 100,
        cashChange: 41,
      });
      expect(container.querySelector(".v4-detail-cash-banner")).toBeTruthy();
    });
  });
});

describe("PR-H2 mobile drawer and z-index CSS guardrails", () => {
  it("pins mobile cart drawer bottom-only, hides closed drawer from clicks, clears mobile bar, and keeps picker menu below --z-sticky", () => {
    const staffCss = readFileSync(
      resolve(process.cwd(), "src/staff-pos-v4.css"),
      "utf8",
    );
    const expensesCss = readFileSync(
      resolve(process.cwd(), "src/expenses/expenses.css"),
      "utf8",
    );
    expect(staffCss).not.toContain("\r\n");
    expect(expensesCss).not.toContain("\r\n");

    expect(staffCss).toContain("main > .page.v4-pos-page");
    expect(staffCss).toContain("padding: 0.65rem 0.75rem calc(5.25rem + env(safe-area-inset-bottom, 0px));");
    expect(staffCss).toMatch(/\.v4-pos-cart-pane\s*\{[^}]*top:\s*auto;/);
    expect(staffCss).toMatch(/\.v4-pos-cart-pane\s*\{[^}]*visibility:\s*hidden;/);
    expect(staffCss).toMatch(/\.v4-pos-cart-pane\s*\{[^}]*pointer-events:\s*none;/);
    expect(staffCss).toMatch(/\.v4-pos-cart-pane\.is-mobile-open\s*\{[^}]*visibility:\s*visible;/);
    expect(staffCss).toMatch(/\.v4-pos-cart-pane\.is-mobile-open\s*\{[^}]*pointer-events:\s*auto;/);
    expect(expensesCss).toMatch(/\.v4-exp-picker-menu\s*\{[^}]*z-index:\s*calc\(var\(--z-sticky\)\s*-\s*1\);/);
  });
});
