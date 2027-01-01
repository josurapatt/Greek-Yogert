import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultProducts, toppings } from "./data";
import { setShowLegacyFields } from "./devMode";
import { businessDate } from "./lib";
import { fallbackOptionGroups } from "./optionCatalogue";
import type {
  CartItem,
  OptionChoice,
  OptionGroup,
  Product,
  PromotionsSettings,
  ShopOrder,
  StorePromotionConfig,
  ToppingAvailability,
} from "./types";
import {
  DEFAULT_PROMOTIONS_SETTINGS,
  validateChannelDiscount,
  validateChoicePromotion,
  validateProductPromotion,
} from "./utils/discountPricing";

const mocks = vi.hoisted(() => ({
  catalogueError: "",
  syncError: "",
  optionGroups: [] as OptionGroup[],
  products: [] as Product[],
  toppingAvailability: {} as ToppingAvailability,
  promotions: undefined as PromotionsSettings | undefined,
  orders: [] as ShopOrder[],
  saveOptionGroup: vi.fn(async () => undefined),
  saveProduct: vi.fn(async () => undefined),
  savePromotions: vi.fn(async () => undefined),
  setToppingAvailability: vi.fn(async () => undefined),
}));

vi.mock("./store", () => ({
  useData: () => ({
    optionGroups: mocks.optionGroups,
    catalogueError: mocks.catalogueError,
    syncError: mocks.syncError,
    products: mocks.products,
    toppingAvailability: mocks.toppingAvailability,
    promotions: mocks.promotions,
    orders: mocks.orders,
    saveOptionGroup: mocks.saveOptionGroup,
    saveProduct: mocks.saveProduct,
    savePromotions: mocks.savePromotions,
    setToppingAvailability: mocks.setToppingAvailability,
  }),
}));

vi.mock("./firebase", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./firebase")>();
  return { ...actual, db: null, firebaseReady: false };
});

import ProductModal from "./components/ProductModal";
import PromotionOverrideModal from "./components/PromotionOverrideModal";
import StorePromotionModal from "./components/StorePromotionModal";
import ProductsPage from "./pages/ProductsPage";
import ReportsPage from "./pages/ReportsPage";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makePromoConfig(
  overrides: Partial<StorePromotionConfig> = {},
): StorePromotionConfig {
  return {
    enabled: true,
    applyToToppings: false,
    schedule: { mode: "manual" },
    channels: {
      walkInQr: { enabled: true, type: "percent", value: 10 },
      lineman: { enabled: false, type: "percent", value: 10 },
      grab: { enabled: false, type: "percent", value: 10 },
    },
    ...overrides,
  };
}

function makeMultiGroupFixture(): {
  product: Product;
  groups: OptionGroup[];
} {
  const sauceGroup: OptionGroup = {
    id: "grp-sauce",
    displayName: "ซอส",
    pricingMode: "choice-surcharge",
    displayOrder: 1,
    required: true,
    minSelections: 1,
    maxSelections: 2,
    allowDuplicates: false,
    active: true,
    choices: [
      {
        id: "sauce-honey",
        name: "น้ำผึ้ง",
        displayOrder: 0,
        classification: "normal",
        surcharge: 0,
        everUsed: false,
        active: true,
      },
      {
        id: "sauce-berry",
        name: "เบอร์รี่",
        displayOrder: 1,
        classification: "normal",
        surcharge: 10,
        everUsed: false,
        active: true,
      },
    ],
  };
  const optionalGroup: OptionGroup = {
    id: "grp-optional",
    displayName: "ท็อปเสริม",
    pricingMode: "choice-surcharge",
    displayOrder: 2,
    required: false,
    minSelections: 0,
    maxSelections: 1,
    allowDuplicates: false,
    active: true,
    choices: [
      {
        id: "opt-chia",
        name: "เมล็ดเจีย",
        displayOrder: 0,
        classification: "normal",
        surcharge: 5,
        everUsed: false,
        active: true,
      },
      {
        id: "opt-flax",
        name: "เมล็ดแฟลกซ์",
        displayOrder: 1,
        classification: "normal",
        surcharge: 5,
        everUsed: false,
        active: true,
      },
    ],
  };
  const toppingsGroup: OptionGroup = {
    id: "toppings",
    displayName: "ท็อปปิ้ง",
    pricingMode: "legacy-topping",
    displayOrder: 0,
    required: true,
    minSelections: 2,
    maxSelections: 4,
    allowDuplicates: true,
    active: true,
    choices: [
      {
        id: "t-a",
        name: "สตรอว์เบอร์รี่",
        displayOrder: 0,
        classification: "normal",
        surcharge: 0,
        everUsed: false,
        active: true,
      },
      {
        id: "t-b",
        name: "บลูเบอร์รี่",
        displayOrder: 1,
        classification: "normal",
        surcharge: 0,
        everUsed: false,
        active: true,
      },
      {
        id: "t-c",
        name: "กล้วย",
        displayOrder: 2,
        classification: "normal",
        surcharge: 0,
        everUsed: false,
        active: true,
      },
    ],
  };
  const product: Product = {
    ...defaultProducts.find((entry) => entry.id === "plain-greek")!,
    id: "multi-cup",
    name: "Multi Cup",
    optionMode: "toppings",
    includedToppings: 2,
    maxSelectedOptions: 6,
    optionGroupAssignments: [
      { groupId: toppingsGroup.id, minSelections: 2, maxSelections: 4 },
      { groupId: sauceGroup.id, minSelections: 1, maxSelections: 2 },
      { groupId: optionalGroup.id, minSelections: 0, maxSelections: 1 },
    ],
  };
  return { product, groups: [toppingsGroup, sauceGroup, optionalGroup] };
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  mocks.catalogueError = "";
  mocks.syncError = "";
  mocks.optionGroups = structuredClone(fallbackOptionGroups);
  mocks.products = structuredClone(defaultProducts).slice(0, 2);
  mocks.toppingAvailability = {};
  mocks.promotions = structuredClone(DEFAULT_PROMOTIONS_SETTINGS);
  mocks.orders = [];
});

afterEach(() => {
  setShowLegacyFields(false);
  cleanup();
});

describe("discountPricing validation hardening", () => {
  it("rejects store-wide fixed_baht > 5000, percent outside 1..99, and NaN", () => {
    expect(
      validateChannelDiscount({
        enabled: true,
        type: "fixed_baht",
        value: 5001,
      }),
    ).toContain("5,000");
    expect(
      validateChannelDiscount({
        enabled: true,
        type: "fixed_baht",
        value: 5000,
      }),
    ).toBeNull();
    expect(
      validateChannelDiscount({
        enabled: true,
        type: "percent",
        value: 0,
      }),
    ).toContain("1%");
    expect(
      validateChannelDiscount({
        enabled: true,
        type: "percent",
        value: 100,
      }),
    ).toContain("99%");
    expect(
      validateChannelDiscount({
        enabled: true,
        type: "percent",
        value: Number.NaN,
      }),
    ).toContain("ตัวเลข");
  });

  it("rejects custom product and choice promotions with 0 enabled channels", () => {
    const product = defaultProducts[0];
    const choice: OptionChoice = {
      id: "choice-1",
      name: "ซอสพิเศษ",
      displayOrder: 0,
      classification: "normal",
      surcharge: 20,
      everUsed: false,
      active: true,
    };
    const emptyCustom = {
      inheritStoreDiscount: false as const,
      overrideMode: "custom" as const,
      schedule: { mode: "manual" as const },
      channels: {
        walkInQr: { enabled: false, type: "percent" as const, value: 10 },
        lineman: { enabled: false, type: "percent" as const, value: 10 },
        grab: { enabled: false, type: "percent" as const, value: 10 },
      },
    };
    expect(validateProductPromotion(emptyCustom, product)).toContain(
      "กรุณาเปิดใช้งานส่วนลดอย่างน้อย 1 ช่องทาง",
    );
    expect(validateChoicePromotion(emptyCustom, choice, () => 20)).toContain(
      "กรุณาเปิดใช้งานส่วนลดอย่างน้อย 1 ช่องทาง",
    );
  });
});

describe("StorePromotionModal validation and submit lock", () => {
  it("blocks invalid date ranges, missing dates, out-of-range/blank discounts, and 0 enabled channels", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <StorePromotionModal
        initial={makePromoConfig({
          schedule: {
            mode: "date_range",
            startDate: "2027-02-10",
            endDate: "2027-02-01",
          },
        })}
        products={mocks.products}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    expect(screen.getByRole("alert").textContent).toContain("วันที่เริ่มต้น");
    expect(onSave).not.toHaveBeenCalled();

    // Missing dates in date_range
    rerender(
      <StorePromotionModal
        initial={makePromoConfig({
          schedule: { mode: "date_range", startDate: "", endDate: "" },
        })}
        products={mocks.products}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    fireEvent.click(screen.getByLabelText("วันที่เริ่มต้นโปรโมชั่นทั้งร้าน"), {
      target: { value: "" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    expect(screen.getByRole("alert").textContent).toContain("วันที่เริ่มต้น");
    expect(onSave).not.toHaveBeenCalled();

    // Blank, negative, > 99% values
    const valueInput = screen.getByLabelText(
      /มูลค่าส่วนลด.*หน้าร้าน/,
    ) as HTMLInputElement;
    fireEvent.change(
      screen.getByLabelText("วันที่เริ่มต้นโปรโมชั่นทั้งร้าน"),
      { target: { value: "2027-02-01" } },
    );
    fireEvent.change(
      screen.getByLabelText("วันที่สิ้นสุดโปรโมชั่นทั้งร้าน"),
      { target: { value: "2027-02-10" } },
    );
    fireEvent.change(valueInput, { target: { value: "" } });
    expect(valueInput.value).toBe("");
    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    expect(screen.getByRole("alert").textContent).toContain("ตัวเลข");
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(valueInput, { target: { value: "-5" } });
    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    expect(screen.getByRole("alert").textContent).toContain("1% ถึง 99%");
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.change(valueInput, { target: { value: "100" } });
    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    expect(screen.getByRole("alert").textContent).toContain("1% ถึง 99%");
    expect(onSave).not.toHaveBeenCalled();

    // Fixed baht > 5000
    fireEvent.change(screen.getByLabelText(/ประเภทส่วนลด.*หน้าร้าน/), {
      target: { value: "fixed_baht" },
    });
    fireEvent.change(valueInput, { target: { value: "5001" } });
    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    expect(screen.getByRole("alert").textContent).toContain("5,000");
    expect(onSave).not.toHaveBeenCalled();

    // 0 enabled channels
    fireEvent.click(screen.getByLabelText(/เปิดลดราคา.*หน้าร้าน/));
    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "อย่างน้อย 1 ช่องทาง",
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  it("allows saving when enabled=false even with invalid date_range dates", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <StorePromotionModal
        initial={makePromoConfig({
          enabled: false,
          schedule: {
            mode: "date_range",
            startDate: "2027-03-10",
            endDate: "2027-03-01",
          },
        })}
        products={mocks.products}
        onClose={onClose}
        onSave={onSave}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "บันทึกโปรโมชั่นทั้งร้าน" }),
    );
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("enforces synchronous double-submit lock, disables controls while saving, and shows alert on rejection", async () => {
    const deferred = createDeferred<void>();
    const onSave = vi.fn(() => deferred.promise);
    const onClose = vi.fn();
    render(
      <StorePromotionModal
        initial={makePromoConfig()}
        products={mocks.products}
        onClose={onClose}
        onSave={onSave}
        onManageToppingPromos={vi.fn()}
      />,
    );
    const saveBtn = screen.getByRole("button", {
      name: "บันทึกโปรโมชั่นทั้งร้าน",
    }) as HTMLButtonElement;
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByLabelText("เปิดใช้งานโปรโมชั่นทั้งร้าน") as HTMLInputElement)
        .disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: "ตั้งค่าส่วนลดรายท็อปปิ้ง →",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    deferred.reject(new Error("บันทึกโปรโมชั่นล้มเหลว"));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "บันทึกโปรโมชั่นล้มเหลว",
      ),
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("blocks custom PromotionOverrideModal with 0 enabled channels locally and clears alert on edit", () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <PromotionOverrideModal
        title="ทดสอบ override"
        basePrices={{ walkInQr: 100, lineman: 120, grab: 120 }}
        initial={{
          inheritStoreDiscount: false,
          overrideMode: "custom",
          schedule: { mode: "manual" },
          channels: {
            walkInQr: { enabled: false, type: "percent", value: 10 },
            lineman: { enabled: false, type: "percent", value: 10 },
            grab: { enabled: false, type: "percent", value: 10 },
          },
        }}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /ใช้การตั้งค่านี้/ }));
    expect(screen.getByRole("alert").textContent).toContain(
      "อย่างน้อย 1 ช่องทาง",
    );
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("ไม่ร่วมโปรโมชั่น"));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("ProductsPage form validation and double-submit lock", () => {
  it("validates blank name, blank/negative/excessive prices before calling saveProduct", async () => {
    render(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    fireEvent.click(screen.getByRole("button", { name: "เพิ่มสินค้า" }));
    const dialog = screen.getByRole("dialog");

    const nameInput = within(dialog).getByLabelText("ชื่อสินค้า");
    const walkInPriceInput = within(dialog).getByLabelText("ราคาหน้าร้าน");
    const saveBtn = within(dialog).getByRole("button", { name: "บันทึกสินค้า" });

    fireEvent.change(nameInput, { target: { value: "   " } });
    fireEvent.click(saveBtn);
    expect(within(dialog).getByRole("alert").textContent).toContain(
      "กรุณากรอกชื่อสินค้า",
    );
    expect(mocks.saveProduct).not.toHaveBeenCalled();

    fireEvent.change(nameInput, { target: { value: "เมนูทดสอบ" } });
    fireEvent.change(walkInPriceInput, { target: { value: "" } });
    fireEvent.click(saveBtn);
    expect(within(dialog).getByRole("alert").textContent).toContain("ราคา");
    expect(mocks.saveProduct).not.toHaveBeenCalled();

    fireEvent.change(walkInPriceInput, { target: { value: "-10" } });
    fireEvent.click(saveBtn);
    expect(within(dialog).getByRole("alert").textContent).toContain("ราคา");
    expect(mocks.saveProduct).not.toHaveBeenCalled();

    fireEvent.change(walkInPriceInput, { target: { value: "100001" } });
    fireEvent.click(saveBtn);
    expect(within(dialog).getByRole("alert").textContent).toContain("100,000");
    expect(mocks.saveProduct).not.toHaveBeenCalled();
  });

  it("rejects empty legacy granola options and invalid legacy topping quotas", async () => {
    setShowLegacyFields(true);
    mocks.products = [
      {
        ...defaultProducts[0],
        id: "legacy-granola",
        name: "Legacy Granola",
        optionMode: "granola",
        optionGroupAssignments: undefined,
        granolaOptions: ["น้ำผึ้ง"],
      },
    ];
    render(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    fireEvent.click(screen.getByRole("button", { name: "แก้ไข" }));
    const dialog = screen.getByRole("dialog");

    const granolaInput = within(dialog).getByLabelText(
      "รสกราโนล่า (คั่นด้วยจุลภาค)",
    );
    fireEvent.change(granolaInput, { target: { value: " , , " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึกสินค้า" }));
    expect(within(dialog).getByRole("alert").textContent).toContain(
      "รสกราโนล่าอย่างน้อย 1 รส",
    );
    expect(mocks.saveProduct).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByLabelText("รูปแบบตัวเลือกเดิม"), {
      target: { value: "toppings" },
    });
    fireEvent.change(within(dialog).getByLabelText("จำนวนท็อปปิ้งที่รวม"), {
      target: { value: "5" },
    });
    fireEvent.change(within(dialog).getByLabelText("จำนวนท็อปปิ้งสูงสุด"), {
      target: { value: "3" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "บันทึกสินค้า" }));
    expect(within(dialog).getByRole("alert").textContent).toContain(
      "ต้องไม่น้อยกว่าจำนวนท็อปปิ้งที่รวม",
    );
    expect(mocks.saveProduct).not.toHaveBeenCalled();
  });

  it("prevents double-submit on save(), disables inputs while saving, and surfaces rejection alert", async () => {
    const deferred = createDeferred<undefined>();
    mocks.saveProduct.mockImplementationOnce(() => deferred.promise);

    render(<ProductsPage />);
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    fireEvent.click(screen.getAllByRole("button", { name: "แก้ไข" })[0]);
    const dialog = screen.getByRole("dialog");

    const nameInput = within(dialog).getByLabelText(
      "ชื่อสินค้า",
    ) as HTMLInputElement;
    const saveBtn = within(dialog).getByRole("button", { name: "บันทึกสินค้า" });

    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(mocks.saveProduct).toHaveBeenCalledTimes(1);
    expect(nameInput.disabled).toBe(true);

    deferred.reject(new Error("เขียนฐานข้อมูลไม่สำเร็จ"));
    await waitFor(() =>
      expect(within(dialog).getByRole("alert").textContent).toContain(
        "ไม่สามารถบันทึกสินค้าได้ กรุณาลองใหม่",
      ),
    );
  });
});

describe("ProductModal multi-group and edge-case hardening", () => {
  it("enforces required quotas across multiple groups and reports extraCap limit before global maximum", () => {
    const { product, groups } = makeMultiGroupFixture();
    const onSave = vi.fn();
    render(
      <ProductModal
        product={product}
        channel="หน้าร้าน"
        optionGroups={groups}
        availability={{}}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    const submit = screen.getByRole("button", {
      name: /เพิ่มลงตะกร้า/,
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    // Meet toppings included quota (2)
    fireEvent.click(screen.getByRole("button", { name: "เพิ่ม สตรอว์เบอร์รี่" }));
    fireEvent.click(screen.getByRole("button", { name: "เพิ่ม บลูเบอร์รี่" }));
    // Still blocked until sauce minSelections (1) is satisfied
    expect(submit.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "เพิ่ม น้ำผึ้ง" }));
    expect(submit.disabled).toBe(false);

    // Hit toppings extraCap (2) while total (5) < optionMaximum (6)
    fireEvent.click(
      screen.getByRole("button", { name: "เพิ่มพิเศษ สตรอว์เบอร์รี่" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "เพิ่มพิเศษ บลูเบอร์รี่" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "เพิ่มพิเศษ กล้วย" }),
    );
    expect(
      screen
        .getAllByRole("alert")
        .some((el) => el.textContent?.includes("สูงสุด 2")),
    ).toBe(true);
  });

  it("resets selections, quantity, and packaging when product or initial changes while mounted", () => {
    const first = defaultProducts.find((entry) => entry.id === "plain-greek")!;
    const second = defaultProducts.find((entry) => entry.id === "apple-ohlala")!;
    const firstInitial: CartItem = {
      id: "line-1",
      productId: first.id,
      productName: first.name,
      basePrice: first.price,
      selectedOptions: [],
      selectedOptionIds: [],
      quantity: 3,
      unitPrice: first.price,
      toppingPackaging: "separated",
    };
    const { container, rerender } = render(
      <ProductModal
        product={first}
        channel="หน้าร้าน"
        initial={firstInitial}
        availability={{}}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(
      container.querySelector(".v4-modal-foot .v4-qty-val")?.textContent,
    ).toBe("3");

    rerender(
      <ProductModal
        product={second}
        channel="หน้าร้าน"
        initial={undefined}
        availability={{}}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(
      container.querySelector(".v4-modal-foot .v4-qty-val")?.textContent,
    ).toBe("1");
    const separatedBtn = screen.getByRole("button", { name: /แยกท็อปปิ้ง/ });
    expect(separatedBtn.getAttribute("aria-pressed")).toBe("false");
  });

  it("flags duplicate toppings when switching channel from หน้าร้าน to Lineman until removed", () => {
    const product = defaultProducts.find(
      (entry) => entry.optionMode === "toppings",
    )!;
    const duplicateInitial: CartItem = {
      id: "dup-1",
      productId: product.id,
      productName: product.name,
      basePrice: product.price,
      selectedOptions: [toppings[0].name, toppings[0].name, toppings[1].name],
      selectedOptionIds: [toppings[0].id, toppings[0].id, toppings[1].id],
      quantity: 1,
      unitPrice: product.price,
    };
    const { rerender } = render(
      <ProductModal
        product={product}
        channel="หน้าร้าน"
        initial={duplicateInitial}
        availability={{}}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(
      (screen.getByRole("button", { name: /บันทึกการแก้ไข/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    rerender(
      <ProductModal
        product={product}
        channel="Lineman"
        initial={duplicateInitial}
        availability={{}}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(
      (screen.getByRole("button", { name: /บันทึกการแก้ไข/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("ซ้ำ");
  });

  it("allows deselecting a sold-out choice in an optional single-select group so user can save", () => {
    const { product, groups } = makeMultiGroupFixture();
    const onSave = vi.fn();
    const initial: CartItem = {
      id: "opt-1",
      productId: product.id,
      productName: product.name,
      basePrice: product.price,
      selectedOptions: ["สตรอว์เบอร์รี่", "บลูเบอร์รี่", "น้ำผึ้ง", "เมล็ดเจีย"],
      selectedOptionIds: ["t-a", "t-b", "sauce-honey", "opt-chia"],
      quantity: 1,
      unitPrice: product.price,
    };
    render(
      <ProductModal
        product={product}
        channel="หน้าร้าน"
        optionGroups={groups}
        availability={{ "opt-chia": false }}
        initial={initial}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    const submit = screen.getByRole("button", {
      name: /บันทึกการแก้ไข/,
    }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    const chiaBtn = screen.getByRole("button", {
      name: /เมล็ดเจีย/,
    }) as HTMLButtonElement;
    expect(chiaBtn.disabled).toBe(false);
    fireEvent.click(chiaBtn);

    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0].selectedOptionIds).not.toContain("opt-chia");
  });

  it("disables submit and blocks onSave for inactive products and invalid initial quantities", () => {
    const base = defaultProducts.find((entry) => entry.id === "plain-greek")!;
    const onSave = vi.fn();
    const { rerender } = render(
      <ProductModal
        product={{ ...base, active: false }}
        channel="หน้าร้าน"
        availability={{}}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    const inactiveSubmit = screen.getByRole("button", {
      name: /เพิ่มลงตะกร้า/,
    }) as HTMLButtonElement;
    expect(inactiveSubmit.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("หมดชั่วคราว");

    rerender(
      <ProductModal
        product={base}
        channel="หน้าร้าน"
        customerLimits
        initial={{
          id: "bad-qty",
          productId: base.id,
          productName: base.name,
          basePrice: base.price,
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 11,
          unitPrice: base.price,
        }}
        availability={{}}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    const qtySubmit = screen.getByRole("button", {
      name: /บันทึกการแก้ไข/,
    }) as HTMLButtonElement;
    expect(qtySubmit.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("สูงสุด 10 ถ้วย");
    fireEvent.click(qtySubmit);
    expect(onSave).not.toHaveBeenCalled();

    rerender(
      <ProductModal
        product={base}
        channel="หน้าร้าน"
        initial={{
          id: "zero-qty",
          productId: base.id,
          productName: base.name,
          basePrice: base.price,
          selectedOptions: [],
          selectedOptionIds: [],
          quantity: 0,
          unitPrice: base.price,
        }}
        availability={{}}
        onClose={vi.fn()}
        onSave={onSave}
      />,
    );
    expect(
      (screen.getByRole("button", { name: /บันทึกการแก้ไข/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByRole("alert").textContent).toContain("อย่างน้อย 1 ถ้วย");
  });
});

describe("ReportsPage empty and malformed order safety", () => {
  it("renders empty orders cleanly with ฿0.00 and no NaN or Infinity", () => {
    mocks.orders = [];
    render(
      <MemoryRouter initialEntries={["/reports"]}>
        <ReportsPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent ?? "";
    expect(text).toContain("฿0.00");
    expect(text).not.toMatch(/NaN|Infinity/);
  });

  it("handles malformed quantities/totals and excludes cancelled/pending orders without crashing", () => {
    const today = businessDate();
    const nowIso = new Date().toISOString();
    mocks.orders = [
      {
        id: "ok-1",
        queueNumber: "Q001",
        businessDate: today,
        customerName: "ลูกค้าดี",
        channel: "หน้าร้าน",
        paymentMethod: "สด",
        status: "completed",
        items: [
          {
            id: "i1",
            productId: "plain-greek",
            productName: "Plain Greek",
            basePrice: 100,
            selectedOptions: ["สตรอว์เบอร์รี่"],
            selectedOptionIds: [],
            quantity: 2,
            unitPrice: 100,
            lineTotal: 200,
          },
        ],
        subtotal: 200,
        discount: 0,
        total: 200,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: "bad-1",
        queueNumber: "Q002",
        businessDate: today,
        customerName: "ข้อมูลเพี้ยน",
        channel: "Lineman",
        paymentMethod: "Platform",
        status: "completed",
        items: [
          {
            id: "i2",
            productId: "plain-greek",
            productName: "Plain Greek",
            basePrice: 50,
            selectedOptions: ["กล้วย"],
            selectedOptionIds: [],
            quantity: -1,
            unitPrice: 50,
            lineTotal: Number.NaN,
          },
          {
            id: "i3",
            productId: "plain-greek",
            productName: "Plain Greek",
            basePrice: 50,
            selectedOptions: [],
            selectedOptionIds: [],
            quantity: Number.NaN,
            unitPrice: 50,
            lineTotal: 50,
          },
        ],
        subtotal: Number.NaN,
        discount: Number.NaN,
        total: Number.NaN,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: "cancel-1",
        queueNumber: "Q003",
        businessDate: today,
        customerName: "ยกเลิก",
        channel: "Grab",
        paymentMethod: "Platform",
        status: "cancelled",
        items: [
          {
            id: "i4",
            productId: "plain-greek",
            productName: "Plain Greek",
            basePrice: 999,
            selectedOptions: [],
            selectedOptionIds: [],
            quantity: 1,
            unitPrice: 999,
            lineTotal: 999,
          },
        ],
        subtotal: 999,
        discount: 0,
        total: 999,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: "pend-1",
        queueNumber: "Q004",
        businessDate: today,
        customerName: "รอดำเนินการ",
        channel: "Lineman",
        paymentMethod: "Platform",
        status: "pending",
        items: [
          {
            id: "i5",
            productId: "plain-greek",
            productName: "Plain Greek",
            basePrice: 500,
            selectedOptions: [],
            selectedOptionIds: [],
            quantity: 1,
            unitPrice: 500,
            lineTotal: 500,
          },
        ],
        subtotal: 500,
        discount: 0,
        total: 500,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ];
    render(
      <MemoryRouter initialEntries={["/reports"]}>
        <ReportsPage />
      </MemoryRouter>,
    );
    const text = document.body.textContent ?? "";
    expect(text).toContain("฿200.00");
    expect(text).not.toContain("999");
    expect(text).not.toContain("500");
    expect(text).not.toMatch(/NaN|Infinity/);
  });
});
