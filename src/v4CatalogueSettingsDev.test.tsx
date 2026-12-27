import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import ProductModal from "./components/ProductModal";
import { defaultProducts } from "./data";
import { fallbackOptionGroups } from "./optionCatalogue";
import OrderPage from "./pages/OrderPage";
import ProductsPage from "./pages/ProductsPage";
import SettingsPage from "./pages/SettingsPage";
import type { OptionGroup, Product } from "./types";
import { AuthProvider, CartProvider, DataProvider } from "./store";

afterEach(cleanup);

function renderApp(ui: React.ReactElement, initialEntries = ["/products"]) {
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

describe("Phase V4-2 Catalogue (4 Tabs), Choice Pool, Reorder & Categories", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("gym-demo-email", "shop@example.com");
    localStorage.setItem("gym-products-v1", JSON.stringify(defaultProducts));
    localStorage.setItem(
      "gym-option-groups-v1",
      JSON.stringify(fallbackOptionGroups),
    );
  });

  it("renders all 4 clean tabs and isolates promotions strictly in Tab 4", () => {
    renderApp(<ProductsPage />);

    expect(screen.getByRole("tab", { name: "เช็คของหมด" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "เมนูหลัก" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "ตัวเลือก / ท็อปปิ้ง" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "โปรโมชั่น" })).toBeTruthy();

    // Tab 3 has NO promotion summary card
    fireEvent.click(screen.getByRole("tab", { name: "ตัวเลือก / ท็อปปิ้ง" }));
    expect(screen.queryByText("ส่วนลดท็อปปิ้ง / ตัวเลือก")).toBeNull();
    expect(screen.queryByRole("button", { name: "ตั้งค่าโปรโมชั่นทั้งร้าน" })).toBeNull();
    expect(screen.getByText(/คลังตัวเลือก \/ ท็อปปิ้งทั้งหมด/)).toBeTruthy();

    // Tab 4 consolidates all promo controls
    fireEvent.click(screen.getByRole("tab", { name: "โปรโมชั่น" }));
    expect(screen.getByRole("button", { name: "ตั้งค่าโปรโมชั่นทั้งร้าน" })).toBeTruthy();
    expect(screen.getByText("ส่วนลดเฉพาะเมนู")).toBeTruthy();
    expect(screen.getByText("ส่วนลดเฉพาะท็อปปิ้ง / ตัวเลือก")).toBeTruthy();
  }, 15000);

  it("removes outer toggle switch on เมนูหลัก, discontinues via Edit Modal red button, hides from เช็คของหมด, and restores cleanly", async () => {
    renderApp(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));

    // Zero outer toggle switches in เมนูหลัก
    expect(screen.queryByLabelText("สถานะเปิดขาย Apple Ohlala")).toBeNull();

    const appleCard = screen
      .getByRole("heading", { name: "Apple Ohlala" })
      .closest("article")!;
    fireEvent.click(within(appleCard).getByRole("button", { name: "แก้ไข" }));

    expect(screen.getByText("ยกเลิกขายเมนูนี้")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));

    await waitFor(() =>
      expect(
        screen.getByRole("separator", {
          name: "ปิดการขายจากเมนูหลัก (1 รายการ)",
        }),
      ).toBeTruthy(),
    );

    // Hidden completely from เช็คของหมด
    fireEvent.click(screen.getByRole("tab", { name: "เช็คของหมด" }));
    expect(screen.queryByText("Apple Ohlala")).toBeNull();
    expect(screen.getByText(/ซ่อนเมนูที่ปิดขายจากเมนูหลัก 1 รายการ/)).toBeTruthy();

    // Reopen in เมนูหลัก and restore
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    const discontinuedCard = screen
      .getByRole("heading", { name: "Apple Ohlala" })
      .closest("article")!;
    fireEvent.click(
      within(discontinuedCard).getByRole("button", { name: "แก้ไข" }),
    );
    expect(screen.getByText("เปิดขายเมนูนี้อีกครั้ง")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "เปิดขายอีกครั้ง" }));

    await waitFor(() => expect(screen.queryByRole("separator")).toBeNull());
  });

  it("creates a floating choice in Choice Pool, assigns it via Member Picker, and unlinks without deleting from pool", async () => {
    renderApp(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "ตัวเลือก / ท็อปปิ้ง" }));

    // Create floating choice with 0 groups
    fireEvent.click(
      screen.getByRole("button", { name: /เพิ่มตัวเลือก \/ ท็อปปิ้งใหม่/ }),
    );
    fireEvent.change(screen.getByLabelText("ชื่อตัวเลือก"), {
      target: { value: "มะม่วงสุก" },
    });
    fireEvent.change(screen.getByLabelText("ราคาเพิ่มเริ่มต้น"), {
      target: { value: "15" },
    });
    fireEvent.click(screen.getByRole("button", { name: /บันทึกรายละเอียด/ }));

    await waitFor(() => expect(screen.getByText("มะม่วงสุก")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "ยังไม่ผูกกลุ่ม" }));
    expect(screen.getByText("มะม่วงสุก")).toBeTruthy();

    // Read-only 5-channel price strip exists (not buttons)
    const strip = screen.getByLabelText("ราคา 5 ช่องทางของ มะม่วงสุก");
    expect(strip.querySelectorAll("button")).toHaveLength(0);

    // Assign มะม่วงสุก into ท็อปปิ้ง via Member Picker
    const toppingGroupCard = screen
      .getByRole("heading", { name: "ท็อปปิ้ง" })
      .closest("article")!;
    fireEvent.click(
      within(toppingGroupCard).getByRole("button", {
        name: /เลือกสมาชิกในกลุ่ม/,
      }),
    );
    const pickerDialog = screen.getByRole("dialog", {
      name: /เลือกสมาชิกเข้ากลุ่ม ท็อปปิ้ง/,
    });
    fireEvent.click(within(pickerDialog).getByLabelText(/มะม่วงสุก/));
    fireEvent.click(
      within(pickerDialog).getByRole("button", { name: /บันทึกสมาชิกในกลุ่ม/ }),
    );

    await waitFor(() =>
      expect(
        within(toppingGroupCard).getByRole("button", {
          name: "นำ มะม่วงสุก ออกจาก ท็อปปิ้ง",
        }),
      ).toBeTruthy(),
    );

    // Unlink (นำออก) keeps มะม่วงสุก inside Choice Pool as ยังไม่ผูกกลุ่ม
    fireEvent.click(
      within(toppingGroupCard).getByRole("button", {
        name: "นำ มะม่วงสุก ออกจาก ท็อปปิ้ง",
      }),
    );
    await waitFor(() =>
      expect(
        within(toppingGroupCard).queryByRole("button", {
          name: "นำ มะม่วงสุก ออกจาก ท็อปปิ้ง",
        }),
      ).toBeNull(),
    );
    expect(screen.getByText("มะม่วงสุก")).toBeTruthy();
  }, 15000);

  it("adds a dynamic category in เมนูหลัก and syncs it to POS OrderPage", async () => {
    const view = renderApp(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    fireEvent.click(screen.getByRole("button", { name: /จัดการหมวดหมู่/ }));

    fireEvent.change(screen.getByLabelText("ชื่อหมวดหมู่ใหม่"), {
      target: { value: "เมนูเทศกาล" },
    });
    fireEvent.click(screen.getByRole("button", { name: /เพิ่มหมวดหมู่/ }));
    fireEvent.click(screen.getByRole("button", { name: /บันทึกหมวดหมู่/ }));

    view.unmount();
    renderApp(<OrderPage />, ["/order"]);
    expect(screen.getByRole("button", { name: "เมนูเทศกาล" })).toBeTruthy();
  });

  it("opens on เช็คของหมด by default with .switch toggles for toppings and syncs Settings counter prefs", () => {
    renderApp(<ProductsPage />);
    expect(
      screen.getByRole("tab", { name: "เช็คของหมด" }).getAttribute("aria-selected"),
    ).toBe("true");
    const toppingSwitch = screen.getByLabelText("เปิดขาย กล้วย");
    expect(toppingSwitch.tagName).toBe("INPUT");
    expect((toppingSwitch as HTMLInputElement).type).toBe("checkbox");

    cleanup();
    renderApp(<SettingsPage />, ["/settings"]);
    const soundSwitch = screen.getByLabelText("เสียงแจ้งเตือนออเดอร์");
    const resetSwitch = screen.getByLabelText("รีเซ็ตช่องทางกลับหน้าร้านอัตโนมัติ");
    fireEvent.click(soundSwitch);
    fireEvent.click(resetSwitch);
    expect(localStorage.getItem("gym-sound")).toBe("on");
    expect(localStorage.getItem("gym-pos-auto-reset-channel-v1")).toBe("on");
  });

  it("renders separate Option Group boxes with independent Many-to-Many selection in ProductModal", () => {
    const groups: OptionGroup[] = [
      {
        ...fallbackOptionGroups[0],
        id: "g-a",
        displayName: "กลุ่ม A",
        minSelections: 0,
        maxSelections: 2,
        allowDuplicates: true,
        pricingMode: "choice-surcharge",
        choices: [
          {
            id: "g-a-banana",
            availabilityId: "banana",
            name: "กล้วย",
            active: true,
            displayOrder: 0,
            classification: "normal",
            surcharge: 0,
            everUsed: false,
          },
        ],
      },
      {
        ...fallbackOptionGroups[1],
        id: "g-b",
        displayName: "กลุ่ม B",
        minSelections: 0,
        maxSelections: 1,
        allowDuplicates: false,
        pricingMode: "choice-surcharge",
        choices: [
          {
            id: "g-b-banana",
            availabilityId: "banana",
            name: "กล้วย",
            active: true,
            displayOrder: 0,
            classification: "normal",
            surcharge: 5,
            everUsed: false,
          },
        ],
      },
    ];
    const prod: Product = {
      ...defaultProducts[0],
      optionGroupAssignments: [{ groupId: "g-a" }, { groupId: "g-b" }],
    };
    const { container } = render(
      <ProductModal
        product={prod}
        channel="หน้าร้าน"
        optionGroups={groups}
        onClose={() => undefined}
        onSave={() => undefined}
      />,
    );
    const boxes = container.querySelectorAll(".v4-option-group-box");
    expect(boxes.length).toBe(3);
    fireEvent.click(within(boxes[0] as HTMLElement).getByRole("button", { name: "เพิ่ม กล้วย" }));
    expect(within(boxes[0] as HTMLElement).getByText(/เลือกแล้ว 1\/2/)).toBeTruthy();
    expect(within(boxes[1] as HTMLElement).getByText(/เลือกแล้ว 0\/1/)).toBeTruthy();
  });

  it("cleans ProductsPage header copy and separates Included vs Extra topping blocks on Size M", () => {
    renderApp(<ProductsPage />);
    expect(screen.getByRole("heading", { name: "จัดการสินค้า" })).toBeTruthy();
    expect(screen.queryByText(/เมนู ราคา ตัวเลือก และโปรโมชั่น/)).toBeNull();
    expect(screen.queryByText(/4 แท็บแยกชัด/)).toBeNull();

    cleanup();
    const sizeM = defaultProducts.find((p) => p.id === "size-m")!;
    const { container } = render(
      <ProductModal
        product={sizeM}
        channel="หน้าร้าน"
        onClose={() => undefined}
        onSave={() => undefined}
      />,
    );
    const incBlock = container.querySelector("[data-block='included']") as HTMLElement;
    const extBlock = container.querySelector("[data-block='extra']") as HTMLElement;
    expect(incBlock).toBeTruthy();
    expect(extBlock).toBeTruthy();

    // Fill 4 included toppings in Block 1
    const addBananaInc = within(incBlock).getByRole("button", { name: "เพิ่ม กล้วย" });
    for (let i = 0; i < 4; i += 1) fireEvent.click(addBananaInc);
    expect(within(incBlock).getByText("ครบโควตา")).toBeTruthy();
    expect(within(incBlock).getByText(/เลือกแล้ว 4\/4/)).toBeTruthy();

    // Add 1 extra topping in Block 2 (+10฿)
    fireEvent.click(within(extBlock).getByRole("button", { name: "เพิ่มพิเศษ ส้ม" }));
    expect(within(extBlock).getByText(/เพิ่มพิเศษ 1\/6/)).toBeTruthy();
    expect(screen.getByText(/เพิ่มพิเศษ \+฿10/)).toBeTruthy();
  });
});
