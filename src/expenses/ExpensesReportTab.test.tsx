import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { businessDate } from "../lib";
import ReportsPage from "../pages/ReportsPage";
import { AuthProvider, CartProvider, DataProvider } from "../store";
import type { ShopOrder } from "../types";
import ExpensesReportTab from "./ExpensesReportTab";

const xlsxMocks = vi.hoisted(() => ({
  jsonToSheet: vi.fn((rows: unknown[]) => ({ rows })),
  bookNew: vi.fn(() => ({ sheets: {} as Record<string, unknown> })),
  bookAppendSheet: vi.fn(
    (book: { sheets: Record<string, unknown> }, sheet: unknown, name: string) => {
      book.sheets[name] = sheet;
    },
  ),
  writeFile: vi.fn(),
}));

vi.mock("xlsx", () => ({
  utils: {
    json_to_sheet: xlsxMocks.jsonToSheet,
    book_new: xlsxMocks.bookNew,
    book_append_sheet: xlsxMocks.bookAppendSheet,
  },
  writeFile: xlsxMocks.writeFile,
}));

function makeCompletedOrder(overrides: Partial<ShopOrder> = {}): ShopOrder {
  const today = businessDate();
  return {
    id: "ord-1",
    queueNumber: "Q001",
    businessDate: today,
    customerName: "ลูกค้าทดสอบ",
    channel: "Lineman",
    paymentMethod: "Platform",
    status: "completed",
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
    subtotal: 1000,
    discount: 0,
    total: 1000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

afterEach(cleanup);

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  localStorage.setItem("gym-demo-email", "shop@example.com");
  localStorage.setItem(
    "gym-orders-v1",
    JSON.stringify([makeCompletedOrder()]),
  );
});

describe("ReportsPage Expenses comparison tab", () => {
  it("switches to รายจ่าย & เทียบยอด, shares date range & exact GP+VAT sales, expands SKU history, and exports 3-sheet xlsx", async () => {
    render(
      <MemoryRouter initialEntries={["/reports"]}>
        <AuthProvider>
          <DataProvider>
            <CartProvider>
              <ReportsPage />
            </CartProvider>
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    // Default tab is ยอดขาย
    expect(screen.getByText(/หักค่า GP \+ VAT 7% รวม/)).toBeTruthy();

    // Switch to รายจ่าย & เทียบยอด
    fireEvent.click(screen.getByRole("tab", { name: "รายจ่าย & เทียบยอด" }));

    await waitFor(() =>
      expect(screen.getByText("รายจ่ายรวมในช่วงที่เลือก")).toBeTruthy(),
    );

    // Exact GP+VAT net (1000 - 300 - 21 = 679.00) and gross (1,000.00) from ReportsPage
    expect(screen.getByText(/679\.00/)).toBeTruthy();
    expect(screen.getByText(/ยอดขายก่อนหัก GP:.*1,000\.00/)).toBeTruthy();

    // Switch shared date range to เดือนนี้ to load multi-entry SKUs
    fireEvent.click(screen.getByRole("button", { name: "เดือนนี้" }));
    await waitFor(() =>
      expect(screen.getByText(/นมสดพาสเจอร์ไรส์/)).toBeTruthy(),
    );

    // Expand SKU row to inspect nested individual purchase entries
    const expandBtn = screen.getByRole("button", {
      name: /นมสดพาสเจอร์ไรส์/,
    });
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(expandBtn);
    expect(expandBtn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/สั่งเพิ่มรอบเช้า/)).toBeTruthy();

    // Export 3-sheet Excel lazily
    fireEvent.click(screen.getByRole("button", { name: /ส่งออกรายจ่าย/ }));
    await waitFor(() => expect(xlsxMocks.writeFile).toHaveBeenCalledTimes(1));
    expect(xlsxMocks.bookAppendSheet).toHaveBeenCalledTimes(3);
    expect(xlsxMocks.bookAppendSheet.mock.calls.map((c) => c[2])).toEqual([
      "สรุปตามรหัสสินค้า",
      "สรุปตามหมวดหมู่",
      "รายการซื้อทั้งหมด",
    ]);
  });

  it("keeps full-shop sales on the expenses comparison tab when Sales-tab exclusion filters are active", async () => {
    const orders = [
      makeCompletedOrder({ id: "ord-lineman", queueNumber: "Q001" }),
      makeCompletedOrder({
        id: "ord-walkin",
        queueNumber: "Q002",
        channel: "หน้าร้าน",
        paymentMethod: "สด",
        items: [
          {
            id: "l2",
            productId: "apple-ohlala",
            productName: "Apple Ohlala",
            basePrice: 100,
            selectedOptions: [],
            selectedOptionIds: [],
            quantity: 1,
            unitPrice: 100,
            lineTotal: 100,
          },
        ],
        subtotal: 100,
        discount: 0,
        total: 100,
      }),
    ];
    localStorage.setItem("gym-orders-v1", JSON.stringify(orders));
    localStorage.setItem(
      "gym-pos-report-exclusions-v1",
      JSON.stringify({ categories: [], products: ["plain-greek"] }),
    );

    render(
      <MemoryRouter initialEntries={["/reports"]}>
        <AuthProvider>
          <DataProvider>
            <CartProvider>
              <ReportsPage />
            </CartProvider>
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    const salesKpi = screen
      .getByText("ยอดขายสุทธิหลังโปรฯ (ก่อนหัก GP)")
      .closest("article");
    expect(salesKpi?.textContent).toContain("฿100");
    expect(salesKpi?.textContent).not.toContain("1,100");

    fireEvent.click(screen.getByRole("tab", { name: "รายจ่าย & เทียบยอด" }));
    await waitFor(() =>
      expect(screen.getByText("รายจ่ายรวมในช่วงที่เลือก")).toBeTruthy(),
    );

    await waitFor(() =>
      expect(screen.getByText(/ยอดขายก่อนหัก GP:.*1,100\.00/)).toBeTruthy(),
    );
    expect(screen.getByText(/779\.00/)).toBeTruthy();
  });

  it("renders empty orders cleanly on the expenses comparison tab", async () => {
    localStorage.setItem("gym-orders-v1", "[]");

    render(
      <MemoryRouter initialEntries={["/reports"]}>
        <AuthProvider>
          <DataProvider>
            <CartProvider>
              <ReportsPage />
            </CartProvider>
          </DataProvider>
        </AuthProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("tab", { name: "รายจ่าย & เทียบยอด" }));
    await waitFor(() =>
      expect(screen.getByText("รายจ่ายรวมในช่วงที่เลือก")).toBeTruthy(),
    );
    await waitFor(() =>
      expect(screen.getByText(/นมสดพาสเจอร์ไรส์/)).toBeTruthy(),
    );

    expect(document.body.textContent).toContain("฿0.00");
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
  });
});

describe("ExpensesReportTab direct rendering", () => {
  const baseProps = {
    rangeLabel: "วันนี้",
  };

  it("shows ellipses for loading and non-finite sales without NaN or Infinity", async () => {
    const today = businessDate();
    render(
      <ExpensesReportTab
        {...baseProps}
        startDate={today}
        endDate={today}
        grossSales={Number.NaN}
        netSalesAfterGpVat={Number.POSITIVE_INFINITY}
        salesLoading={true}
        salesComplete={true}
      />,
    );

    await waitFor(() =>
      expect(screen.getByText(/นมสดพาสเจอร์ไรส์/)).toBeTruthy(),
    );

    const netCard = screen
      .getByText("ยอดขายเทียบ (ยอดรับจริงสุทธิหลังหัก GP + VAT 7%)")
      .closest("article");
    expect(
      netCard?.querySelector(".v4-exp-kpi-value")?.textContent,
    ).toBe("…");
    expect(screen.getByText(/ยอดขายก่อนหัก GP:/).textContent).toContain("…");
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
  });

  it("collapses an expanded SKU row when the date range changes", async () => {
    const today = businessDate();
    const { rerender } = render(
      <ExpensesReportTab
        {...baseProps}
        startDate={today}
        endDate={today}
        grossSales={1000}
        netSalesAfterGpVat={779}
        salesLoading={false}
        salesComplete={true}
      />,
    );

    const expandBtn = await screen.findByRole("button", {
      name: /นมสดพาสเจอร์ไรส์/,
    });
    expect(expandBtn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(expandBtn);
    expect(expandBtn.getAttribute("aria-expanded")).toBe("true");

    rerender(
      <ExpensesReportTab
        {...baseProps}
        startDate="2020-01-01"
        endDate={today}
        grossSales={1000}
        netSalesAfterGpVat={779}
        salesLoading={false}
        salesComplete={true}
      />,
    );

    await waitFor(() => {
      const refreshedBtn = screen.getByRole("button", {
        name: /นมสดพาสเจอร์ไรส์/,
      });
      expect(refreshedBtn.getAttribute("aria-expanded")).toBe("false");
    });
  });

  it("writes the export workbook only once on rapid double-click", async () => {
    const today = businessDate();
    render(
      <ExpensesReportTab
        {...baseProps}
        startDate={today}
        endDate={today}
        grossSales={1100}
        netSalesAfterGpVat={779}
        salesLoading={false}
        salesComplete={true}
      />,
    );

    const exportBtn = await screen.findByRole("button", {
      name: /ส่งออกรายจ่าย/,
    });
    await waitFor(() =>
      expect((exportBtn as HTMLButtonElement).disabled).toBe(false),
    );

    fireEvent.click(exportBtn);
    fireEvent.click(exportBtn);

    await waitFor(() => expect(xlsxMocks.writeFile).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(xlsxMocks.writeFile).toHaveBeenCalledTimes(1);
  });
});
