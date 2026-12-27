import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { calculateDiscountedPriceBreakdown } from "../lib";
import V4MockupApp from "./V4MockupApp";
import {
  createInitialV4OptionGroups,
  createInitialV4Orders,
  createInitialV4PackagingPricing,
  createInitialV4ProductCategoryMap,
  createInitialV4Products,
  createInitialV4Promotions,
  v4DefaultToppings,
} from "./mockData";
import {
  computeDeliveryPayout,
  computeOrderCashDue,
  filterOrdersByExclusions,
} from "./reportCalc";

afterEach(() => {
  cleanup();
});

function renderAt(path = "/v4-mockup") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <V4MockupApp />
    </MemoryRouter>,
  );
}

describe("V4 UI Redesign Mockup (Iteration 4)", () => {
  it("seeds exact 21 Production V3 products, 2 option groups, and preserves Grab 159 / apple-ohlala 89", () => {
    const products = createInitialV4Products();
    const groups = createInitialV4OptionGroups();
    expect(products).toHaveLength(21);
    expect(groups.map((g) => g.id).sort()).toEqual([
      "granola-flavour",
      "toppings",
    ]);
    expect(groups.find((g) => g.id === "granola-flavour")?.choices).toHaveLength(12);
    expect(groups.find((g) => g.id === "toppings")?.choices).toHaveLength(14);

    const greek250Orig = products.find((p) => p.id === "product-1797421881561");
    expect(greek250Orig?.channelPrices?.Grab).toBe(159);
    expect(greek250Orig?.channelPrices?.Lineman).toBe(189);

    const apple = products.find((p) => p.id === "apple-ohlala");
    expect(apple?.channelPrices?.["หน้าร้าน"]).toBe(69);
    expect(apple?.channelPrices?.Lineman).toBe(89);
    expect(apple?.channelPrices?.Grab).toBe(89);
  });

  it("enforces exact V3 rounding (Math.ceil LM vs Math.round Grab/Walk-in) and excludes separated fee from % discount", () => {
    const products = createInitialV4Products();
    const groups = createInitialV4OptionGroups();
    const promos = createInitialV4Promotions();
    const packaging = createInitialV4PackagingPricing();
    const apple = products.find((p) => p.id === "apple-ohlala")!;

    const walkIn = calculateDiscountedPriceBreakdown(
      apple,
      ["น้ำผึ้ง"],
      v4DefaultToppings,
      "หน้าร้าน",
      groups,
      "หน้าร้าน",
      promos,
    );
    expect(walkIn.breakdown.unitPrice).toBe(62);

    const lm = calculateDiscountedPriceBreakdown(
      apple,
      ["น้ำผึ้ง"],
      v4DefaultToppings,
      "Lineman",
      groups,
      "Lineman",
      promos,
    );
    expect(lm.breakdown.unitPrice).toBe(81);
    expect(lm.breakdown.unitPrice + packaging.lineman).toBe(86);

    const grab = calculateDiscountedPriceBreakdown(
      apple,
      ["น้ำผึ้ง"],
      v4DefaultToppings,
      "Grab",
      groups,
      "Grab",
      promos,
    );
    expect(grab.breakdown.unitPrice).toBe(80);
    expect(grab.breakdown.unitPrice + packaging.grab).toBe(85);
  });

  it("computes exact Thai delivery payout with GP + 7% VAT on GP", () => {
    const result = computeDeliveryPayout(1000, 30);
    expect(result.gpFee).toBeCloseTo(300, 4);
    expect(result.vatOnGp).toBeCloseTo(21, 4);
    expect(result.totalDeduction).toBeCloseTo(321, 4);
    expect(result.effectiveRatePercent).toBe(32.1);
    expect(result.netPayout).toBeCloseTo(679, 4);

    // Custom rate e.g. 32% -> 32 + 2.24 = 34.24%
    const r32 = computeDeliveryPayout(500, 32);
    expect(r32.effectiveRatePercent).toBe(34.24);
    expect(r32.netPayout).toBeCloseTo(328.8, 4);
  });

  it("filters out excluded categories/products accurately in report calculations", () => {
    const orders = createInitialV4Orders();
    const catMap = createInitialV4ProductCategoryMap();
    const beforeCups = orders
      .filter((o) => o.status === "completed")
      .flatMap((o) => o.items)
      .reduce((s, i) => s + i.quantity, 0);

    const excluded = filterOrdersByExclusions(
      orders.filter((o) => o.status === "completed"),
      ["bottled"],
      [],
      catMap,
    );
    const afterCups = excluded.orders
      .flatMap((o) => o.items)
      .reduce((s, i) => s + i.quantity, 0);
    expect(excluded.excludedCount).toBeGreaterThan(0);
    expect(afterCups).toBe(beforeCups - excluded.excludedCount);
  });

  it("renders clean single-line POS channels (no subtitles) and removes Cash Change Calculator from POS cart", () => {
    renderAt("/v4-mockup");

    expect(screen.getByRole("tab", { name: "หน้าร้าน" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Openchat" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "LINE MAN" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Grab" })).toBeTruthy();
    expect(screen.queryByText(/ปัดขึ้น/)).toBeNull();

    // 1-Tap Quick Add Oreo Greek & Duplicate
    fireEvent.click(screen.getByRole("button", { name: /Oreo Greek/i }));
    fireEvent.click(
      screen.getByRole("button", { name: "ทำซ้ำแก้ว Oreo Greek" }),
    );
    expect(
      screen.getByRole("button", { name: "ยืนยัน & ส่งคิว (2 แก้ว)" }),
    ).toBeTruthy();

    // Select cash in POS -> NO preset change calculator inside POS cart
    fireEvent.click(screen.getByRole("radio", { name: "เงินสด" }));
    expect(screen.queryByRole("button", { name: "รับพอดี" })).toBeNull();
    expect(screen.getByText(/คำนวณเงินทอนจะแสดงตอนกด/)).toBeTruthy();
  });

  it("separates Catalogue into 4 clean tabs with zero promo controls inside ตัวเลือก / ท็อปปิ้ง", () => {
    renderAt("/v4-mockup/catalogue");

    // 4 tabs exist
    expect(screen.getByRole("tab", { name: /เมนูหลัก/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /เช็คของหมด/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /ตัวเลือก \/ ท็อปปิ้ง/ })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /โปรโมชั่น/ })).toBeTruthy();

    // Disable Apple Ohlala from เมนูหลัก -> divider appears in both tabs
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "เปิดปิดการขาย Apple Ohlala จากเมนูหลัก",
      }),
    );
    expect(screen.getByText("ปิดการขายจากเมนูหลัก (1 รายการ)")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /เช็คของหมด/ }));
    expect(screen.getByText("ปิดการขายจากเมนูหลัก (1 รายการ)")).toBeTruthy();

    // Options tab must have NO promo controls and FULL CRUD buttons
    fireEvent.click(screen.getByRole("tab", { name: /ตัวเลือก \/ ท็อปปิ้ง/ }));
    expect(screen.queryByText(/ตามโปรร้าน/)).toBeNull();
    expect(
      screen.getByRole("button", { name: /เพิ่มกลุ่มตัวเลือกใหม่/ }),
    ).toBeTruthy();

    // Create new option group & archive/restore
    fireEvent.click(
      screen.getByRole("button", { name: /เพิ่มกลุ่มตัวเลือกใหม่/ }),
    );
    fireEvent.change(screen.getByLabelText("ชื่อกลุ่มตัวเลือก"), {
      target: { value: "ซอสราดพิเศษ" },
    });
    fireEvent.click(screen.getByRole("button", { name: "บันทึกกลุ่มตัวเลือก" }));
    expect(
      screen.getByRole("heading", { name: /ซอสราดพิเศษ \(0\)/ }),
    ).toBeTruthy();

    // Dedicated Promotions tab consolidates all promo controls
    fireEvent.click(screen.getByRole("tab", { name: /โปรโมชั่น/ }));
    expect(screen.getByText("โปรโมชั่นทั้งร้าน")).toBeTruthy();
    expect(screen.getByText(/โปรโมชั่นรายเมนู/)).toBeTruthy();
    expect(screen.getByText(/โปรโมชั่นตัวเลือก · ท็อปปิ้ง/)).toBeTruthy();
  });

  it("supports dynamic product category CRUD in Catalogue", () => {
    renderAt("/v4-mockup/catalogue");
    fireEvent.click(screen.getByRole("button", { name: /จัดการหมวดหมู่/ }));
    fireEvent.change(screen.getByLabelText("ชื่อหมวดหมู่ใหม่"), {
      target: { value: "เซ็ตของฝาก" },
    });
    fireEvent.click(screen.getByRole("button", { name: "เพิ่ม" }));
    expect(screen.getByDisplayValue("เซ็ตของฝาก")).toBeTruthy();
  });

  it("supports separate /v4-mockup/requests and /v4-mockup/queue routes plus Cash Change Modal on Queue completion", () => {
    const orders = createInitialV4Orders();
    const q11 = orders.find((o) => o.queueNumber === "Q011")!;
    expect(computeOrderCashDue(q11)).toBe(q11.total);

    // Separate QR Requests route
    renderAt("/v4-mockup/requests");
    expect(screen.getByRole("heading", { name: /คำขอ QR/ })).toBeTruthy();
    expect(screen.getByText("พี่เจนนี่")).toBeTruthy();
    cleanup();

    // Dedicated Queue route with Cash Change Confirmation Modal for Q011
    renderAt("/v4-mockup/queue");
    expect(screen.getByRole("heading", { name: /คิวทำออเดอร์/ })).toBeTruthy();
    // No merged inner tab bar
    expect(screen.queryByRole("tab", { name: /คำขอ Customer QR/ })).toBeNull();

    // Complete Q011 (paid in cash -> opens Cash Change Modal!)
    const q11Card = screen.getByText("Q011").closest("article")!;
    fireEvent.click(within(q11Card).getByRole("button", { name: /เสร็จสิ้น/ }));
    const dialog = screen.getByRole("dialog", { name: /รับเงินสดและทอนเงิน Q011/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "500" }));
    const expectedChange = 500 - q11.total;
    expect(dialog.textContent).toContain(`฿${expectedChange}`);
    fireEvent.click(
      within(dialog).getByRole("button", { name: /ยืนยันรับเงิน & ปิดคิว/ }),
    );

    // 5-second Undo Toast restores Q011
    const toast = screen.getByRole("status");
    expect(toast.textContent).toContain("เลิกทำ");
    fireEvent.click(within(toast).getByRole("button", { name: "เลิกทำ" }));
    expect(screen.getByText("Q011")).toBeTruthy();
  });

  it("removes GP preset buttons from Reports and renders GP + 7% VAT breakdown + exclusion filter", () => {
    renderAt("/v4-mockup/reports");
    expect(screen.queryByRole("button", { name: "25%" })).toBeNull();
    expect(screen.queryByRole("button", { name: "32%" })).toBeNull();
    expect(screen.getAllByText(/รวมหัก 32\.1%/).length).toBe(2);
    expect(screen.getAllByText(/หัก VAT 7% ของ GP/).length).toBeGreaterThanOrEqual(2);

    // Open exclusion filter & exclude bottled category
    fireEvent.click(screen.getByRole("button", { name: /กรองรายการ/ }));
    fireEvent.click(screen.getByRole("button", { name: "โยเกิร์ตขวด" }));
    expect(screen.getByText(/ไม่นับรวม 1 ตัวกรอง/)).toBeTruthy();
  });

  it("gates /v4-mockup/dev with PIN 1234 and keeps Customer QR isolated", () => {
    renderAt("/v4-mockup/dev");
    const input = screen.getByLabelText("รหัส PIN 4 หลัก");
    fireEvent.change(input, { target: { value: "0000" } });
    fireEvent.click(screen.getByRole("button", { name: /ปลดล็อกโหมด Dev/i }));
    expect(screen.getByText(/PIN ไม่ถูกต้อง/)).toBeTruthy();
    fireEvent.change(input, { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: /ปลดล็อกโหมด Dev/i }));
    expect(screen.getByText(/Backup \/ Restore v2/)).toBeTruthy();
    cleanup();

    renderAt("/v4-mockup/customer-qr");
    expect(screen.getByText("โหมดทดลอง")).toBeTruthy();
    expect(screen.queryByText(/LINE MAN/)).toBeNull();
    expect(screen.queryByText(/Grab/)).toBeNull();
    expect(screen.queryByText(/โหมดผู้ดูแลระบบ/)).toBeNull();
  });
});
