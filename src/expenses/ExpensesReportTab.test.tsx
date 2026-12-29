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
});
