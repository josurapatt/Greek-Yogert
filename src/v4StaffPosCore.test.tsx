import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { defaultProducts } from "./data";
import { businessDate } from "./lib";
import HistoryPage from "./pages/HistoryPage";
import OrderPage from "./pages/OrderPage";
import QueuePage from "./pages/QueuePage";
import ReportsPage from "./pages/ReportsPage";
import {
  computeDeliveryPayout,
  computeOrderCashDue,
  filterOrdersByDateRange,
  filterOrdersByExclusions,
  getReportDateBounds,
} from "./reporting";
import { AuthProvider, CartProvider, DataProvider } from "./store";
import type { ShopOrder } from "./types";
import { classifyProductCategory } from "./utils/posPreferences";

afterEach(cleanup);

function makeOrder(overrides: Partial<ShopOrder> = {}): ShopOrder {
  const today = businessDate();
  return {
    id: `${today.replaceAll("-", "")}-001`,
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

function renderWithProviders(
  ui: React.ReactElement,
  initialEntries = ["/order"],
) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <DataProvider>
          <CartProvider>{ui}</CartProvider>
        </DataProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Phase V4-1 pure reporting calculations", () => {
  it("computes Thai delivery payout using GP + 7% VAT on GP (32.1% at 30% GP)", () => {
    const result = computeDeliveryPayout(1000, 30);
    expect(result.gpFee).toBeCloseTo(300, 4);
    expect(result.vatOnGp).toBeCloseTo(21, 4);
    expect(result.totalDeduction).toBeCloseTo(321, 4);
    expect(result.effectiveRatePercent).toBe(32.1);
    expect(result.netPayout).toBeCloseTo(679, 4);
  });

  it("returns exact Asia/Bangkok bounds for all 5 presets", () => {
    const wed = "2026-07-15"; // Wednesday
    expect(getReportDateBounds("today", wed)).toEqual({ start: wed, end: wed });
    expect(getReportDateBounds("week", wed)).toEqual({
      start: "2026-07-13",
      end: wed,
    });
    expect(getReportDateBounds("month", wed)).toEqual({
      start: "2026-07-01",
      end: wed,
    });
    expect(getReportDateBounds("year", wed)).toEqual({
      start: "2026-01-01",
      end: wed,
    });
    expect(getReportDateBounds("all", wed)).toEqual({
      start: null,
      end: null,
    });

    const orders = [
      makeOrder({ id: "t", businessDate: "2026-07-15" }),
      makeOrder({ id: "w", businessDate: "2026-07-13" }),
      makeOrder({ id: "m", businessDate: "2026-07-02" }),
      makeOrder({ id: "y", businessDate: "2026-02-10" }),
      makeOrder({ id: "old", businessDate: "2025-12-31" }),
    ];
    expect(filterOrdersByDateRange(orders, "today", wed).map((o) => o.id)).toEqual(["t"]);
    expect(filterOrdersByDateRange(orders, "week", wed).map((o) => o.id)).toEqual(["t", "w"]);
    expect(filterOrdersByDateRange(orders, "month", wed).map((o) => o.id)).toEqual(["t", "w", "m"]);
    expect(filterOrdersByDateRange(orders, "year", wed).map((o) => o.id)).toEqual(["t", "w", "m", "y"]);
    expect(filterOrdersByDateRange(orders, "all", wed).map((o) => o.id)).toEqual(["t", "w", "m", "y", "old"]);
  });

  it("recalculates cups and totals when categories or products are excluded", () => {
    const order = makeOrder({
      items: [
        {
          id: "i1",
          productId: "plain-greek",
          productName: "Plain Greek",
          basePrice: 59,
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 2,
          unitPrice: 59,
          lineTotal: 118,
        },
        {
          id: "i2",
          productId: "plain-granola",
          productName: "กราโนล่าเปล่า",
          basePrice: 10,
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 1,
          unitPrice: 10,
          lineTotal: 10,
        },
      ],
      subtotal: 128,
      discount: 0,
      total: 128,
    });
    const map: Record<string, string> = {};
    defaultProducts.forEach((p) => {
      map[p.id] = classifyProductCategory(p);
    });
    const res = filterOrdersByExclusions([order], ["ท็อปปิ้ง / อื่นๆ"], [], map);
    expect(res.excludedCount).toBe(1);
    expect(res.orders).toHaveLength(1);
    expect(res.orders[0].total).toBe(118);
    expect(res.orders[0].items).toHaveLength(1);
  });

  it("computes exact cash due for single and mixed payment orders", () => {
    expect(computeOrderCashDue(makeOrder({ paymentMethod: "สด", total: 120 }))).toBe(120);
    expect(computeOrderCashDue(makeOrder({ paymentMethod: "โอน", total: 120 }))).toBe(0);
    const mixed = makeOrder({
      total: 100,
      items: [
        {
          id: "a",
          productId: "plain-greek",
          productName: "Plain Greek",
          basePrice: 60,
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 1,
          unitPrice: 60,
          lineTotal: 60,
          paymentMethod: "สด",
        },
        {
          id: "b",
          productId: "plain-greek",
          productName: "Plain Greek",
          basePrice: 40,
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 1,
          unitPrice: 40,
          lineTotal: 40,
          paymentMethod: "โอน",
        },
      ],
    });
    expect(computeOrderCashDue(mixed)).toBe(60);
  });
});

describe("Phase V4-1 interactive Staff POS views (demo mode)", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("gym-demo-email", "shop@example.com");
    localStorage.setItem("gym-products-v1", JSON.stringify(defaultProducts));
  });

  it("renders clean single-line channel switcher, quick-adds Plain Greek, toggles packaging, duplicates cup, and reorders cards", () => {
    renderWithProviders(<OrderPage />);

    // Clean channel buttons with zero technical helper subtitles
    expect(screen.getByRole("button", { name: "หน้าร้าน" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "OpenChat" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "LINE MAN" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Grab" })).toBeTruthy();
    expect(screen.queryByText(/ปัดขึ้น|ปัดมาตรฐาน/)).toBeNull();
    expect(screen.queryByText("รับพอดี")).toBeNull(); // Cash calculator moved to Queue

    // Quick-add Plain Greek (no modal)
    fireEvent.click(screen.getByRole("button", { name: /Plain Greek/ }));
    expect(screen.getByText("1 ถ้วย")).toBeTruthy();

    // 1-tap packaging toggle
    fireEvent.click(screen.getByRole("button", { name: /ราดเลย/ }));
    expect(screen.getByRole("button", { name: /📦 แยกท็อปปิ้ง/ })).toBeTruthy();

    // 1-tap duplicate cup
    fireEvent.click(screen.getByRole("button", { name: "ทำสำเนา Plain Greek" }));
    expect(screen.getByText("2 ถ้วย")).toBeTruthy();

    // Reorder mode locks card clicks and saves cleanly
    fireEvent.click(screen.getByRole("button", { name: /จัดลำดับ/ }));
    expect(screen.getByText(/โหมดจัดลำดับการ์ด/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /บันทึกลำดับ/ }));
    expect(screen.queryByText(/โหมดจัดลำดับการ์ด/)).toBeNull();
  }, 15000);

  it("renders product description lines, opens OrderDetailModal, and opens CashChangeModal for cash orders in Queue", async () => {
    const cashOrder = makeOrder({
      id: "cash-q1",
      queueNumber: "Q011",
      customerName: "พี่เมย์",
      paymentMethod: "สด",
      total: 59,
    });
    const transferOrder = makeOrder({
      id: "transfer-q2",
      queueNumber: "Q012",
      customerName: "น้องบอส",
      paymentMethod: "โอน",
      total: 59,
    });
    localStorage.setItem(
      "gym-orders-v1",
      JSON.stringify([cashOrder, transferOrder]),
    );

    renderWithProviders(<QueuePage />, ["/queue"]);

    // Description lines (freebies/included items) rendered under cups
    expect(screen.getAllByText(/คอร์นเฟลกส์/).length).toBeGreaterThanOrEqual(2);

    // Tap detail opens OrderDetailModal
    fireEvent.click(screen.getAllByRole("button", { name: /ดูรายละเอียด/ })[0]);
    expect(screen.getByRole("dialog", { name: /รายละเอียดออเดอร์ Q011/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ปิดรายละเอียด" }));

    // Completing cash order opens CashChangeModal
    fireEvent.click(screen.getByRole("button", { name: "เสร็จสิ้น Q011" }));
    expect(
      screen.getByRole("dialog", { name: /รับเงินสดและคำนวณเงินทอน Q011/ }),
    ).toBeTruthy();

    // Preset 100 -> change 41
    fireEvent.click(screen.getByRole("button", { name: "100" }));
    expect(screen.getByText(/฿41/)).toBeTruthy();

    // Insufficient cash disables confirm
    fireEvent.change(screen.getByLabelText("จำนวนเงินสดที่รับมา"), {
      target: { value: "20" },
    });
    expect(screen.getByText(/รับเงินไม่ครบ/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /ยืนยันรับเงิน & ปิดคิว/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    // Valid cash closes Q011
    fireEvent.change(screen.getByLabelText("จำนวนเงินสดที่รับมา"), {
      target: { value: "100" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ยืนยันรับเงิน & ปิดคิว/ }));
    await waitFor(() => expect(screen.queryByText("Q011")).toBeNull());

    // Completing non-cash order closes immediately without modal
    fireEvent.click(screen.getByRole("button", { name: "เสร็จสิ้น Q012" }));
    await waitFor(() => expect(screen.queryByText("Q012")).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("supports History detail modal, restore-to-queue, and edit-order in POS", async () => {
    const completedOrder = makeOrder({
      id: "hist-1",
      queueNumber: "Q021",
      customerName: "คุณต้น",
      status: "completed",
      completedAt: new Date().toISOString(),
    });
    localStorage.setItem("gym-orders-v1", JSON.stringify([completedOrder]));

    render(
      <MemoryRouter initialEntries={["/history"]}>
        <AuthProvider>
          <DataProvider>
            <CartProvider>
              <Routes>
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/order" element={<OrderPage />} />
              </Routes>
            </CartProvider>
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    // Open OrderDetailModal from History
    fireEvent.click(screen.getByRole("button", { name: /เปิดรายละเอียดออเดอร์ Q021/ }));
    expect(screen.getByRole("dialog", { name: /รายละเอียดออเดอร์ Q021/ })).toBeTruthy();

    // Edit order loads into POS edit mode
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /แก้ไขออเดอร์/,
      }),
    );
    await waitFor(() =>
      expect(screen.getByText(/กำลังแก้ไขออเดอร์ Q021/)).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole("button", { name: /ยกเลิกการแก้ไข/ }));

    // Restore back to queue removes from History
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "นำ Q021 กลับเข้าคิว" })).toBeTruthy(),
    );
    fireEvent.click(screen.getByRole("button", { name: "นำ Q021 กลับเข้าคิว" }));
    await waitFor(() => expect(screen.queryByText("Q021")).toBeNull());
  });

  it("renders Reports 5 presets, GP + 7% VAT breakdown without preset buttons, both sub-lines, and item exclusions", () => {
    const today = businessDate();
    localStorage.setItem(
      "gym-orders-v1",
      JSON.stringify([
        makeOrder({
          id: "lm-1",
          channel: "Lineman",
          paymentMethod: "Platform",
          status: "completed",
          businessDate: today,
          subtotal: 1000,
          total: 1000,
          items: [
            {
              id: "l1",
              productId: "plain-greek",
              productName: "Plain Greek",
              basePrice: 1000,
              selectedOptions: [],
              selectedOptionIds: [],
              quantity: 1,
              unitPrice: 1000,
              lineTotal: 1000,
            },
          ],
        }),
        makeOrder({
          id: "gr-1",
          channel: "หน้าร้าน",
          paymentMethod: "สด",
          status: "completed",
          businessDate: today,
          subtotal: 10,
          total: 10,
          items: [
            {
              id: "l2",
              productId: "plain-granola",
              productName: "กราโนล่าเปล่า",
              basePrice: 10,
              selectedOptions: [],
              selectedOptionIds: [],
              quantity: 1,
              unitPrice: 10,
              lineTotal: 10,
            },
          ],
        }),
      ]),
    );

    renderWithProviders(<ReportsPage />, ["/reports"]);

    // 5 presets present
    for (const label of ["วันนี้", "สัปดาห์นี้", "เดือนนี้", "ปีนี้", "ทั้งหมด"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }

    // No 25%/30%/32% GP preset buttons
    expect(screen.queryByRole("button", { name: "25%" })).toBeNull();
    expect(screen.queryByRole("button", { name: "30%" })).toBeNull();
    expect(screen.queryByRole("button", { name: "32%" })).toBeNull();

    // Both required sub-lines present inside grand net payout card
    expect(screen.getByText(/หักค่า GP \+ VAT 7% รวม/)).toBeTruthy();
    expect(screen.getByText(/รวมก่อนหัก GP ก่อนหัก VAT/)).toBeTruthy();

    // Exclusion filter recalculates cups & shows reset pill, and persists across remount
    fireEvent.click(screen.getByRole("button", { name: /กรองรายการ/ }));
    fireEvent.click(screen.getByRole("button", { name: "ท็อปปิ้ง / อื่นๆ" }));
    expect(screen.getByText(/ไม่นับรวม 1 ตัวกรอง/)).toBeTruthy();
    expect(localStorage.getItem("gym-pos-report-exclusions-v1")).toContain(
      "ท็อปปิ้ง / อื่นๆ",
    );
  });

  it("splits quantity > 1 items into independent per-cup checkboxes with green .v4-btn-success button", () => {
    const today = businessDate();
    localStorage.setItem(
      "gym-orders-v1",
      JSON.stringify([
        makeOrder({
          id: "multi-cup",
          queueNumber: "Q099",
          businessDate: today,
          items: [
            {
              id: "item-multi",
              productId: "plain-greek",
              productName: "Plain Greek",
              basePrice: 79,
              selectedOptions: [],
              selectedOptionIds: [],
              quantity: 2,
              unitPrice: 79,
              lineTotal: 158,
            },
          ],
          total: 158,
        }),
      ]),
    );
    const { container } = renderWithProviders(<QueuePage />, ["/queue"]);
    const cup1 = screen.getByRole("button", {
      name: "ติ๊กเสร็จ Plain Greek ถ้วยที่ 1",
    });
    const cup2 = screen.getByRole("button", {
      name: "ติ๊กเสร็จ Plain Greek ถ้วยที่ 2",
    });
    fireEvent.click(cup1);
    expect(cup1.getAttribute("aria-pressed")).toBe("true");
    expect(cup2.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelector(".v4-btn-success")).toBeTruthy();
  });

  it("renders PR #39 1:1 History cards without legacy history-row class", () => {
    const today = businessDate();
    localStorage.setItem(
      "gym-orders-v1",
      JSON.stringify([
        makeOrder({
          id: "hist-v4",
          queueNumber: "Q042",
          customerName: "คุณพลอย",
          channel: "Lineman",
          paymentMethod: "Platform",
          status: "completed",
          promoDiscountTotal: 15,
          businessDate: today,
          total: 94,
        }),
      ]),
    );
    const { container } = renderWithProviders(<HistoryPage />, ["/history"]);
    const card = container.querySelector(".v4-history-card");
    expect(card).toBeTruthy();
    expect(card?.classList.contains("history-row")).toBe(false);
    expect(screen.getByText("ลดโปร -฿15")).toBeTruthy();
  });
});
