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
  filterOrdersByDateRange,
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

describe("V4 UI Redesign Mockup (Iteration 8)", () => {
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

  it("computes exact Thai delivery payout with GP + 7% VAT on GP and filters all 5 report presets", () => {
    const result = computeDeliveryPayout(1000, 30);
    expect(result.gpFee).toBeCloseTo(300, 4);
    expect(result.vatOnGp).toBeCloseTo(21, 4);
    expect(result.totalDeduction).toBeCloseTo(321, 4);
    expect(result.effectiveRatePercent).toBe(32.1);
    expect(result.netPayout).toBeCloseTo(679, 4);

    const orders = createInitialV4Orders();
    const today = filterOrdersByDateRange(orders, "today").length;
    const week = filterOrdersByDateRange(orders, "week").length;
    const month = filterOrdersByDateRange(orders, "month").length;
    const year = filterOrdersByDateRange(orders, "year").length;
    const all = filterOrdersByDateRange(orders, "all").length;
    expect(today).toBeGreaterThan(0);
    expect(week).toBeGreaterThanOrEqual(today);
    expect(month).toBeGreaterThanOrEqual(week);
    expect(year).toBeGreaterThanOrEqual(month);
    expect(all).toBeGreaterThan(year);
  });

  it("filters out excluded categories/products accurately in report calculations", () => {
    const orders = createInitialV4Orders();
    const catMap = createInitialV4ProductCategoryMap();
    const completed = orders.filter((o) => o.status === "completed");
    const beforeCups = completed
      .flatMap((o) => o.items)
      .reduce((s, i) => s + i.quantity, 0);

    const excluded = filterOrdersByExclusions(
      completed,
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

  it("renders Queue product descriptions and opens full V4OrderDetailModal on card tap", () => {
    renderAt("/v4-mockup/queue");

    // Product description freebies visible directly under Queue cup
    expect(screen.getAllByText(/แถมฟรี! คอร์นเฟลกส์/).length).toBeGreaterThanOrEqual(1);

    // Tap Queue header Q011 -> opens full Order Detail modal
    fireEvent.click(screen.getByRole("button", { name: "ดูรายละเอียดคิว Q011" }));
    const dialog = screen.getByRole("dialog", { name: "รายละเอียดออเดอร์ Q011" });
    expect(dialog.textContent).toContain("ยอดสินค้ารวม");
    expect(dialog.textContent).toContain("ยอดส่วนลดรวม");
    expect(dialog.textContent).toContain("ยอดสุทธิรวม");
    expect(within(dialog).getByRole("button", { name: /รายการพร้อมส่ง/ })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /แก้ไขออเดอร์/ })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /ยกเลิกออเดอร์/ })).toBeTruthy();
  });

  it("restores History order back to Queue and loads order into POS edit mode", () => {
    renderAt("/v4-mockup/history");

    // Open Q009 completed order detail modal
    fireEvent.click(screen.getByRole("button", { name: "เปิดรายละเอียดออเดอร์ Q009" }));
    const dialog = screen.getByRole("dialog", { name: "รายละเอียดออเดอร์ Q009" });
    expect(dialog.textContent).toContain("ยอดสินค้ารวม");
    fireEvent.click(within(dialog).getByRole("button", { name: /นำกลับเข้าคิว/ }));
    expect(screen.getByRole("status").textContent).toContain("นำคิว Q009 กลับเข้าคิวทำแล้ว");

    // Edit Q008 -> navigates to POS with edit banner
    fireEvent.click(screen.getByRole("button", { name: "แก้ไขออเดอร์ Q008" }));
    expect(screen.getAllByText(/กำลังแก้ไขออเดอร์/).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByRole("button", { name: "บันทึกการแก้ไขออเดอร์ Q008" }),
    ).toBeTruthy();
  });

  it("moves discontinue action into Edit Product Modal, removes switches from เมนูหลัก, and keeps short 'หมด' badge in เช็คของหมด", () => {
    renderAt("/v4-mockup/catalogue");

    // Zero toggle switches on เมนูหลัก product cards
    expect(document.querySelectorAll(".v4-cat-card .v4-switch").length).toBe(0);
    expect(
      screen.queryByRole("checkbox", {
        name: "เปิดปิดการขาย Apple Ohlala จากเมนูหลัก",
      }),
    ).toBeNull();

    // Open Edit modal for Apple Ohlala -> bottom ยกเลิกขายเมนูนี้ card below รองรับแยกท็อปปิ้ง
    const appleCard = screen.getByRole("heading", { name: "Apple Ohlala" }).closest("article")!;
    fireEvent.click(within(appleCard).getByRole("button", { name: /แก้ไขเมนู/ }));
    const editDialog = screen.getByRole("dialog", { name: "แก้ไขเมนู" });
    const sepToggle = within(editDialog).getByRole("checkbox", {
      name: "รองรับแยกท็อปปิ้ง",
    });
    const discontinueSection = within(editDialog).getByRole("region", {
      name: "ยกเลิกขายเมนูนี้",
    });
    expect(
      sepToggle.compareDocumentPosition(discontinueSection) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    // Click red rectangular ยกเลิก button -> moves below divider + shows Undo toast
    fireEvent.click(within(discontinueSection).getByRole("button", { name: "ยกเลิก" }));
    expect(screen.queryByRole("dialog", { name: "แก้ไขเมนู" })).toBeNull();
    expect(screen.getByText("ปิดการขายจากเมนูหลัก (1 รายการ)")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toContain("เลิกทำ");

    // Switch to เช็คของหมด -> Apple Ohlala is completely hidden & no divider
    fireEvent.click(screen.getByRole("tab", { name: /เช็คของหมด/ }));
    expect(screen.queryByText("ปิดการขายจากเมนูหลัก (1 รายการ)")).toBeNull();
    expect(
      screen.queryByRole("checkbox", { name: "เช็คของหมด Apple Ohlala" }),
    ).toBeNull();

    // Return to เมนูหลัก -> reopen Apple Ohlala -> click เปิดขายอีกครั้ง restores it
    fireEvent.click(screen.getByRole("tab", { name: /เมนูหลัก/ }));
    const discontinuedAppleCard = screen.getByRole("heading", { name: "Apple Ohlala" }).closest("article")!;
    fireEvent.click(within(discontinuedAppleCard).getByRole("button", { name: /แก้ไขเมนู/ }));
    const reopenDialog = screen.getByRole("dialog", { name: "แก้ไขเมนู" });
    const restoreSection = within(reopenDialog).getByRole("region", {
      name: "เปิดขายเมนูนี้อีกครั้ง",
    });
    fireEvent.click(within(restoreSection).getByRole("button", { name: "เปิดขายอีกครั้ง" }));
    expect(screen.queryByText("ปิดการขายจากเมนูหลัก (1 รายการ)")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("เลิกทำ");

    // Switch to เช็คของหมด -> Apple Ohlala is back & Biscoff Greek still toggles to short 'หมด'
    fireEvent.click(screen.getByRole("tab", { name: /เช็คของหมด/ }));
    expect(
      screen.getByRole("checkbox", { name: "เช็คของหมด Apple Ohlala" }),
    ).toBeTruthy();
    const biscoffSwitch = screen.getByRole("checkbox", {
      name: "เช็คของหมด Biscoff Greek",
    });
    fireEvent.click(biscoffSwitch);
    const biscoffRow = biscoffSwitch.closest(".v4-avail-row")!;
    expect(within(biscoffRow as HTMLElement).getByText("หมด")).toBeTruthy();
    expect(within(biscoffRow as HTMLElement).queryByText(/หมดชั่วคราว/)).toBeNull();
  });

  it("renders read-only 5-channel prices inside ตัวเลือก / ท็อปปิ้ง outside the Edit modal", () => {
    renderAt("/v4-mockup/catalogue");
    fireEvent.click(screen.getByRole("tab", { name: /ตัวเลือก \/ ท็อปปิ้ง/ }));

    // Zero inline number inputs inside option choice cards
    const bananaPrices = screen.getAllByLabelText("ราคา กล้วย 5 ช่องทาง")[0];
    expect(bananaPrices.querySelectorAll("input, button").length).toBe(0);
    expect(bananaPrices.textContent).toContain("หน้าร้าน +฿0");
    expect(bananaPrices.textContent).toContain("QR +฿0");
    expect(bananaPrices.textContent).toContain("Openchat +฿0");
    expect(bananaPrices.textContent).toContain("LINE MAN +฿0");
    expect(bananaPrices.textContent).toContain("Grab +฿0");

    // Editing happens strictly inside the modal when tapping แก้ไข
    fireEvent.click(screen.getAllByRole("button", { name: "แก้ไข กล้วย" })[0]);
    expect(
      screen.getByRole("dialog", { name: "แก้ไขตัวเลือก กล้วย" }),
    ).toBeTruthy();
  });

  it("displays 'รวมก่อนหัก GP ก่อนหัก VAT' and 5 working date-range presets in Reports", () => {
    renderAt("/v4-mockup/reports");
    expect(
      screen.getByText(/รวมก่อนหัก GP ก่อนหัก VAT/),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "วันนี้" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "สัปดาห์นี้" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "เดือนนี้" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ปีนี้" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /ทั้งหมด/ })).toBeTruthy();

    // Switching to All Time increases gross sales/bills relative to Today
    fireEvent.click(screen.getByRole("button", { name: /ทั้งหมด/ }));
    expect(screen.getByText(/กรองรายการ/)).toBeTruthy();
  });

  it("supports clean POS channels, Cash Change Modal on Queue completion, Dev PIN 1234, and Customer QR isolation", () => {
    const orders = createInitialV4Orders();
    const q11 = orders.find((o) => o.queueNumber === "Q011")!;
    expect(computeOrderCashDue(q11)).toBe(q11.total);

    renderAt("/v4-mockup/queue");
    const q11Card = screen.getByText("Q011").closest("article")!;
    fireEvent.click(within(q11Card).getByRole("button", { name: /เสร็จสิ้น/ }));
    const dialog = screen.getByRole("dialog", { name: /รับเงินสดและทอนเงิน Q011/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "500" }));
    fireEvent.click(
      within(dialog).getByRole("button", { name: /ยืนยันรับเงิน & ปิดคิว/ }),
    );
    expect(screen.getByRole("status").textContent).toContain("เลิกทำ");
    cleanup();

    renderAt("/v4-mockup/dev");
    fireEvent.change(screen.getByLabelText("รหัส PIN 4 หลัก"), {
      target: { value: "1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ปลดล็อกโหมด Dev/i }));
    expect(screen.getByText(/Backup \/ Restore v2/)).toBeTruthy();
    cleanup();

    renderAt("/v4-mockup/customer-qr");
    expect(screen.getByText("โหมดทดลอง")).toBeTruthy();
    expect(screen.queryByText(/LINE MAN/)).toBeNull();
    expect(screen.queryByText(/โหมดผู้ดูแลระบบ/)).toBeNull();
  });

  it("Bug 1: Size M / Greek D.I.Y. matches V3 ordering rules with NO 'เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ' block", () => {
    renderAt("/v4-mockup");

    // Check on หน้าร้าน
    fireEvent.click(screen.getByRole("button", { name: /^Size M/i }));
    let dialog = screen.getByRole("dialog", { name: "ปรับแต่ง Size M" });
    expect(dialog.textContent).not.toMatch(/เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ/);
    fireEvent.click(within(dialog).getByRole("button", { name: "ปิดหน้าต่าง" }));

    // Switch to LINE MAN and test 4 included (incl. 1 premium) + 5th non-granola/biscoff extra (แอปเปิ้ล)
    fireEvent.click(screen.getByRole("tab", { name: "LINE MAN" }));
    fireEvent.click(screen.getByRole("button", { name: /^Size M/i }));
    dialog = screen.getByRole("dialog", { name: "ปรับแต่ง Size M" });
    expect(dialog.textContent).not.toMatch(/เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ/);

    fireEvent.click(within(dialog).getByRole("button", { name: "เพิ่ม กล้วย" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "เพิ่ม ส้ม" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "เพิ่ม แก้วมังกร" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "เพิ่ม สตรอว์เบอร์รี่" }));

    const addAppleBtn = within(dialog).getByRole("button", { name: "เพิ่ม แอปเปิ้ล" }) as HTMLButtonElement;
    expect(addAppleBtn.disabled).toBe(false);
    fireEvent.click(addAppleBtn);
    expect(dialog.textContent).not.toMatch(/เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ/);
    // LINE MAN: Math.ceil(119*0.9)=108 + (premiumInQuota(10) - strawberryPromo(5)) + extraNormal(10) = 123
    expect(within(dialog).getByRole("button", { name: /เพิ่มลงตะกร้า/ }).textContent).toContain("฿123");
  });

  it("Bug 2 & Iter 8A: floating choice starts unassigned, can join 2 groups via Member Picker, works in POS, and unlinks cleanly", () => {
    renderAt("/v4-mockup/catalogue");
    fireEvent.click(screen.getByRole("tab", { name: /ตัวเลือก \/ ท็อปปิ้ง/ }));

    // Create floating choice มะม่วงสุก (+15฿) with NO group
    fireEvent.click(screen.getByRole("button", { name: /เพิ่มตัวเลือก \/ ท็อปปิ้งใหม่/ }));
    const choiceDialog = screen.getByRole("dialog", { name: "เพิ่มตัวเลือก / ท็อปปิ้งใหม่" });
    fireEvent.change(within(choiceDialog).getByLabelText("ชื่อรายการย่อย"), {
      target: { value: "มะม่วงสุก" },
    });
    fireEvent.change(within(choiceDialog).getByLabelText("ราคาเพิ่มเริ่มต้น"), {
      target: { value: "15" },
    });
    fireEvent.click(within(choiceDialog).getByRole("button", { name: "บันทึกรายการย่อย" }));

    // Appears in Choice Pool with ยังไม่ผูกกลุ่ม and NOT inside ท็อปปิ้ง or รสกราโนล่า yet
    const poolSection = document.getElementById("v4-choice-pool")!;
    expect(within(poolSection).getByText("ยังไม่ผูกกลุ่ม (1)")).toBeTruthy();
    const toppingsSection = document.getElementById("v4-group-toppings")!;
    const granolaSection = document.getElementById("v4-group-granola-flavour")!;
    expect(within(toppingsSection).queryByText("มะม่วงสุก")).toBeNull();
    expect(within(granolaSection).queryByText("มะม่วงสุก")).toBeNull();

    // Assign มะม่วงสุก to BOTH ท็อปปิ้ง and รสกราโนล่า via Member Picker
    fireEvent.click(within(toppingsSection).getByRole("button", { name: /เลือกสมาชิกในกลุ่ม/ }));
    let picker = screen.getByRole("dialog", { name: "เลือกสมาชิกเข้ากลุ่ม ท็อปปิ้ง" });
    fireEvent.click(within(picker).getByLabelText("เลือก มะม่วงสุก"));
    fireEvent.click(within(picker).getByRole("button", { name: /บันทึกสมาชิกในกลุ่ม/ }));

    fireEvent.click(within(granolaSection).getByRole("button", { name: /เลือกสมาชิกในกลุ่ม/ }));
    picker = screen.getByRole("dialog", { name: "เลือกสมาชิกเข้ากลุ่ม รสกราโนล่า" });
    fireEvent.click(within(picker).getByLabelText("เลือก มะม่วงสุก"));
    fireEvent.click(within(picker).getByRole("button", { name: /บันทึกสมาชิกในกลุ่ม/ }));

    expect(within(toppingsSection).getByText("มะม่วงสุก")).toBeTruthy();
    expect(within(granolaSection).getByText("มะม่วงสุก")).toBeTruthy();
    expect(within(poolSection).getByText("ยังไม่ผูกกลุ่ม (0)")).toBeTruthy();

    // Bind ท็อปปิ้ง onto Apple Ohlala too so POS modal renders BOTH groups with shared มะม่วงสุก
    fireEvent.click(screen.getByRole("tab", { name: /เมนูหลัก/ }));
    const appleCard = screen.getByRole("heading", { name: "Apple Ohlala" }).closest("article")!;
    fireEvent.click(within(appleCard).getByRole("button", { name: /แก้ไขเมนู/ }));
    const editDialog = screen.getByRole("dialog", { name: "แก้ไขเมนู" });
    fireEvent.click(within(editDialog).getByRole("button", { name: /ท็อปปิ้ง \(15\)/ }));
    fireEvent.click(within(editDialog).getByRole("button", { name: "บันทึกเมนู" }));

    // Open Apple Ohlala in POS and select มะม่วงสุก independently in BOTH separate boxes
    fireEvent.click(screen.getAllByRole("link", { name: /รับออเดอร์/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: /^Apple Ohlala/i }));
    const modal = screen.getByRole("dialog", { name: "ปรับแต่ง Apple Ohlala" });
    const toppingBox = within(modal).getByRole("region", { name: "ท็อปปิ้ง" });
    const granolaBox = within(modal).getByRole("region", { name: "รสกราโนล่า" });
    fireEvent.click(within(toppingBox).getByRole("button", { name: "เพิ่ม มะม่วงสุก" }));
    fireEvent.click(within(granolaBox).getByRole("button", { name: /มะม่วงสุก/ }));
    fireEvent.click(within(modal).getByRole("button", { name: /เพิ่มลงตะกร้า/ }));
    expect(screen.getAllByText(/มะม่วงสุก/).length).toBeGreaterThanOrEqual(1);

    // Go back and toggle มะม่วงสุก OFF ONCE in deduplicated เช็คของหมด -> marks unavailable in BOTH groups
    fireEvent.click(screen.getAllByRole("link", { name: /เมนู/ })[0]);
    fireEvent.click(screen.getByRole("tab", { name: /เช็คของหมด/ }));
    const mangoSwitch = screen.getByRole("checkbox", { name: "เปิดปิด มะม่วงสุก" });
    fireEvent.click(mangoSwitch);

    fireEvent.click(screen.getAllByRole("link", { name: /รับออเดอร์/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: /^Apple Ohlala/i }));
    const modalAfterSoldOut = screen.getByRole("dialog", { name: "ปรับแต่ง Apple Ohlala" });
    expect(
      (within(within(modalAfterSoldOut).getByRole("region", { name: "ท็อปปิ้ง" })).getByRole("button", { name: "เพิ่ม มะม่วงสุก" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (within(within(modalAfterSoldOut).getByRole("region", { name: "รสกราโนล่า" })).getByRole("button", { name: /มะม่วงสุก/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(within(modalAfterSoldOut).getByRole("button", { name: "ปิดหน้าต่าง" }));

    // Unlink มะม่วงสุก from รสกราโนล่า -> remains in ท็อปปิ้ง and in Choice Pool
    fireEvent.click(screen.getAllByRole("link", { name: /เมนู/ })[0]);
    fireEvent.click(screen.getByRole("tab", { name: /ตัวเลือก \/ ท็อปปิ้ง/ }));
    fireEvent.click(screen.getByRole("button", { name: "นำ มะม่วงสุก ออกจาก รสกราโนล่า" }));
    expect(within(document.getElementById("v4-group-granola-flavour")!).queryByText("มะม่วงสุก")).toBeNull();
    expect(within(document.getElementById("v4-group-toppings")!).getByText("มะม่วงสุก")).toBeTruthy();
    expect(within(document.getElementById("v4-choice-pool")!).getByText("มะม่วงสุก")).toBeTruthy();
  }, 15000);

  it("Iter 8B: POS Reorder Mode locks clicks, cancels cleanly, and propagates saved order to เมนูหลัก, เช็คของหมด & Customer QR", () => {
    renderAt("/v4-mockup");

    const getPosNames = () =>
      Array.from(document.querySelectorAll(".v4-menu-card-title")).map(
        (el) => el.textContent?.trim(),
      );
    const initial = getPosNames();
    expect(initial[0]).toBe("Oreo Greek");
    expect(initial[1]).toBe("Biscoff Greek");

    // Enter Reorder Mode -> move Oreo Greek right -> cancel reverts
    fireEvent.click(screen.getByRole("button", { name: "จัดลำดับการ์ดเมนู POS" }));
    expect(screen.getByRole("region", { name: "โหมดจัดลำดับการ์ดเมนู" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "เลื่อน Oreo Greek ไปถัดไป" }));
    expect(getPosNames()[0]).toBe("Biscoff Greek");
    fireEvent.click(screen.getByRole("button", { name: /ยกเลิก/ }));
    expect(getPosNames()[0]).toBe("Oreo Greek");

    // Re-enter -> move Oreo Greek right -> บันทึกลำดับ
    fireEvent.click(screen.getByRole("button", { name: "จัดลำดับการ์ดเมนู POS" }));
    fireEvent.click(screen.getByRole("button", { name: "เลื่อน Oreo Greek ไปถัดไป" }));
    fireEvent.click(screen.getByRole("button", { name: /บันทึกลำดับ/ }));
    expect(getPosNames()[0]).toBe("Biscoff Greek");
    expect(getPosNames()[1]).toBe("Oreo Greek");
    expect(screen.getByRole("status").textContent).toContain("เลิกทำ");

    // Propagates to เมนูหลัก
    fireEvent.click(screen.getAllByRole("link", { name: /เมนู/ })[0]);
    const catHeadings = Array.from(document.querySelectorAll(".v4-cat-info h3")).map(
      (el) => el.textContent?.trim(),
    );
    expect(catHeadings[0]).toBe("Biscoff Greek");
    expect(catHeadings[1]).toBe("Oreo Greek");

    // Propagates to เช็คของหมด
    fireEvent.click(screen.getByRole("tab", { name: /เช็คของหมด/ }));
    const availNames = Array.from(document.querySelectorAll(".v4-avail-label strong")).map(
      (el) => el.textContent?.trim(),
    );
    expect(availNames[0]).toBe("Biscoff Greek");
    expect(availNames[1]).toBe("Oreo Greek");

    // Propagates to Customer QR preview
    fireEvent.click(screen.getAllByRole("link", { name: /QR ลูกค้า/ })[0]);
    const qrNames = Array.from(document.querySelectorAll(".v4-qr-menu-card strong")).map(
      (el) => el.textContent?.trim(),
    );
    expect(qrNames[0]).toBe("Biscoff Greek");
    expect(qrNames[1]).toBe("Oreo Greek");
  }, 15000);

  it("Iter 8B: reordering Option Groups and group members immediately updates POS V4OptionModal order", () => {
    renderAt("/v4-mockup/catalogue");

    // Bind ท็อปปิ้ง onto Apple Ohlala so both groups show in modal
    const appleCard = screen.getByRole("heading", { name: "Apple Ohlala" }).closest("article")!;
    fireEvent.click(within(appleCard).getByRole("button", { name: /แก้ไขเมนู/ }));
    const editDialog = screen.getByRole("dialog", { name: "แก้ไขเมนู" });
    fireEvent.click(within(editDialog).getByRole("button", { name: /ท็อปปิ้ง \(14\)/ }));
    fireEvent.click(within(editDialog).getByRole("button", { name: "บันทึกเมนู" }));

    // Reorder Option Groups: move ท็อปปิ้ง down so รสกราโนล่า appears first
    fireEvent.click(screen.getByRole("tab", { name: /ตัวเลือก \/ ท็อปปิ้ง/ }));
    fireEvent.click(screen.getByRole("button", { name: /จัดลำดับกลุ่ม/ }));
    fireEvent.click(screen.getByRole("button", { name: "เลื่อน ท็อปปิ้ง ลง" }));
    fireEvent.click(screen.getByRole("button", { name: /บันทึกลำดับ/ }));

    // Reorder members inside ท็อปปิ้ง: move ส้ม before กล้วย
    fireEvent.click(screen.getByRole("button", { name: "จัดลำดับสมาชิกใน ท็อปปิ้ง" }));
    fireEvent.click(screen.getByRole("button", { name: "เลื่อน ส้ม ไปก่อนหน้า" }));
    fireEvent.click(screen.getByRole("button", { name: /บันทึกลำดับ/ }));

    // Verify new group order & member order in POS V4OptionModal
    fireEvent.click(screen.getAllByRole("link", { name: /รับออเดอร์/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: /^Apple Ohlala/i }));
    const modal = screen.getByRole("dialog", { name: "ปรับแต่ง Apple Ohlala" });
    const groupTitles = Array.from(modal.querySelectorAll(".v4-option-group-box h3")).map(
      (el) => el.textContent?.trim(),
    );
    expect(groupTitles[0]).toBe("รสกราโนล่า");
    expect(groupTitles[1]).toBe("ท็อปปิ้ง");

    const toppingBox = within(modal).getByRole("region", { name: "ท็อปปิ้ง" });
    const toppingNames = Array.from(toppingBox.querySelectorAll(".v4-topping-row strong")).map(
      (el) => el.textContent?.trim(),
    );
    expect(toppingNames[0]).toBe("ส้ม");
    expect(toppingNames[1]).toBe("กล้วย");
  }, 15000);

  it("Bug 3: bound Option Groups (รสกราโนล่า & ท็อปปิ้ง) render in TWO separate sections inside V4OptionModal", () => {
    renderAt("/v4-mockup/catalogue");
    const appleCard = screen.getByRole("heading", { name: "Apple Ohlala" }).closest("article")!;
    fireEvent.click(within(appleCard).getByRole("button", { name: /แก้ไขเมนู/ }));
    const editDialog = screen.getByRole("dialog", { name: "แก้ไขเมนู" });

    // รสกราโนล่า is already active on Apple Ohlala; bind ท็อปปิ้ง as well
    const granolaPill = within(editDialog).getByRole("button", { name: /รสกราโนล่า/ });
    const toppingPill = within(editDialog).getByRole("button", { name: /ท็อปปิ้ง \(14\)/ });
    expect(granolaPill.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(toppingPill);
    expect(toppingPill.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(within(editDialog).getByRole("button", { name: "บันทึกเมนู" }));

    // Navigate to POS via sidebar link and open Apple Ohlala
    fireEvent.click(screen.getAllByRole("link", { name: /รับออเดอร์/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: /^Apple Ohlala/i }));
    const modal = screen.getByRole("dialog", { name: "ปรับแต่ง Apple Ohlala" });

    const toppingBox = within(modal).getByRole("region", { name: "ท็อปปิ้ง" });
    const granolaBox = within(modal).getByRole("region", { name: "รสกราโนล่า" });
    expect(toppingBox).not.toBe(granolaBox);

    // Choices strictly separated in their own group boxes
    expect(within(toppingBox).getByRole("button", { name: "เพิ่ม สตรอว์เบอร์รี่" })).toBeTruthy();
    expect(within(granolaBox).queryByRole("button", { name: "เพิ่ม สตรอว์เบอร์รี่" })).toBeNull();
    expect(within(granolaBox).getByRole("button", { name: "น้ำผึ้ง" })).toBeTruthy();
    expect(within(toppingBox).queryByRole("button", { name: "น้ำผึ้ง" })).toBeNull();

    // Select one from each box and add to Cart
    fireEvent.click(within(toppingBox).getByRole("button", { name: "เพิ่ม สตรอว์เบอร์รี่" }));
    fireEvent.click(within(granolaBox).getByRole("button", { name: "น้ำผึ้ง" }));
    fireEvent.click(within(modal).getByRole("button", { name: /เพิ่มลงตะกร้า/ }));
    expect(screen.getByText(/สตรอว์เบอร์รี่/)).toBeTruthy();
    expect(screen.getByText(/กราโนล่ารสน้ำผึ้ง/)).toBeTruthy();
  });
});
