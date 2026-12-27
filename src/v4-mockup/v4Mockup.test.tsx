import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { calculateDiscountedPriceBreakdown } from "../lib";
import V4MockupApp from "./V4MockupApp";
import {
  createInitialV4OptionGroups,
  createInitialV4PackagingPricing,
  createInitialV4Products,
  createInitialV4Promotions,
  v4DefaultToppings,
} from "./mockData";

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

describe("V4 UI Redesign Mockup", () => {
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

    // 10% off 69 = 62.1 -> Math.round = 62 (walk-in)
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

    // 10% off 89 = 80.1 -> Math.ceil = 81 (LINE MAN), Math.round = 80 (Grab)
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

  it("supports split-pane POS add, 1-tap duplicate cup, and quick cash change calculator", () => {
    renderAt("/v4-mockup");

    // Add Oreo Greek (no required options)
    fireEvent.click(screen.getByRole("button", { name: /Oreo Greek/i }));
    fireEvent.click(screen.getByRole("button", { name: /เพิ่มลงตะกร้า/i }));

    // 1-tap duplicate cup
    fireEvent.click(
      screen.getByRole("button", { name: "ทำซ้ำแก้ว Oreo Greek" }),
    );
    expect(screen.getAllByText(/2 แก้ว/).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("button", { name: "ยืนยัน & ส่งคิว (2 แก้ว)" }),
    ).toBeTruthy();

    // Switch to cash & tap 500 preset
    fireEvent.click(screen.getByRole("radio", { name: "เงินสด" }));
    fireEvent.click(screen.getByRole("button", { name: "500" }));
    // Oreo Greek 69 -> 10% off = 62 * 2 = 124 -> change from 500 = 376
    expect(screen.getByText("฿376")).toBeTruthy();
  });

  it("sorts menu-disabled items under divider in both tabs while keeping stock-disabled items in place", () => {
    renderAt("/v4-mockup/catalogue");

    // Disable Apple Ohlala from เมนูหลัก
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "เปิดปิดการขาย Apple Ohlala จากเมนูหลัก",
      }),
    );
    expect(screen.getByText("ปิดการขายจากเมนูหลัก (1 รายการ)")).toBeTruthy();

    // Switch to เช็คของหมด and verify divider is preserved
    fireEvent.click(screen.getByRole("tab", { name: "เช็คของหมด" }));
    expect(screen.getByText("ปิดการขายจากเมนูหลัก (1 รายการ)")).toBeTruthy();

    // Toggle Biscoff Greek off from เช็คของหมด -> divider count must stay 1
    fireEvent.click(
      screen.getByRole("checkbox", { name: "เช็คของหมด Biscoff Greek" }),
    );
    expect(screen.getByText("ปิดการขายจากเมนูหลัก (1 รายการ)")).toBeTruthy();
  });

  it("supports KDS cup check-off and 5-second Undo Toast on complete", () => {
    renderAt("/v4-mockup/queue");

    const cupBtn = screen.getAllByRole("button", { name: /Size S/i })[0];
    fireEvent.click(cupBtn);
    expect(cupBtn.getAttribute("aria-pressed")).toBe("true");

    const completeButtons = screen.getAllByRole("button", { name: /เสร็จสิ้น/i });
    fireEvent.click(completeButtons[0]);

    const toast = screen.getByRole("status");
    expect(toast.textContent).toContain("เลิกทำ");
    fireEvent.click(within(toast).getByRole("button", { name: "เลิกทำ" }));
    expect(screen.getByText("Q011")).toBeTruthy();
  });

  it("gates /v4-mockup/dev with PIN 1234", () => {
    renderAt("/v4-mockup/dev");
    const input = screen.getByLabelText("รหัส PIN 4 หลัก");
    fireEvent.change(input, { target: { value: "0000" } });
    fireEvent.click(screen.getByRole("button", { name: /ปลดล็อกโหมด Dev/i }));
    expect(screen.getByText(/PIN ไม่ถูกต้อง/)).toBeTruthy();

    fireEvent.change(input, { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: /ปลดล็อกโหมด Dev/i }));
    expect(screen.getByText(/Backup \/ Restore v2/)).toBeTruthy();
  });

  it("keeps Customer QR preview strictly isolated with zero Staff/Dev controls", () => {
    renderAt("/v4-mockup/customer-qr");
    expect(screen.getByText("โหมดทดลอง")).toBeTruthy();
    expect(screen.queryByText(/LINE MAN/)).toBeNull();
    expect(screen.queryByText(/Grab/)).toBeNull();
    expect(screen.queryByText(/โหมดผู้ดูแลระบบ/)).toBeNull();
    expect(screen.queryByText(/ตั้งค่าร้าน/)).toBeNull();
  });
});
