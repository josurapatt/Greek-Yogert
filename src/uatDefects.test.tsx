import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultProducts } from "./data";
import { separatedPackagingAvailabilityId } from "./lib";
import CustomerOrderPage from "./pages/CustomerOrderPage";
import ProductsPage from "./pages/ProductsPage";
import SettingsPage from "./pages/SettingsPage";
import type { OptionGroup, Product } from "./types";

const mocks = vi.hoisted(() => ({
  useCustomer: vi.fn(),
  useData: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock("./customerFirebase", () => ({ useCustomer: mocks.useCustomer }));
vi.mock("./store", () => ({
  useData: mocks.useData,
  useAuth: mocks.useAuth,
}));

afterEach(cleanup);

const product = defaultProducts.find((entry) => entry.id === "plain-greek")!;
const configurableProduct = defaultProducts.find(
  (entry) => entry.id === "apple-ohlala",
)!;
const customGroup: OptionGroup = {
  id: "group-uat-3",
  displayName: "ทดสอบ UAT 3",
  active: true,
  displayOrder: 100,
  required: true,
  minSelections: 1,
  maxSelections: 1,
  allowDuplicates: false,
  pricingMode: "choice-surcharge",
  choices: [
    {
      id: "choice-mzin37",
      name: "ทดสอบ",
      active: true,
      displayOrder: 1,
      classification: "normal",
      surcharge: 5,
      everUsed: false,
    },
  ],
};
const customProduct: Product = {
  ...product,
  id: "product-uat-3",
  name: "สินค้า UAT 3",
  optionMode: "none",
  optionGroupAssignments: [{ groupId: customGroup.id }],
};

describe("manual UAT defect regressions", () => {
  beforeEach(() => {
    mocks.useAuth.mockReturnValue({ user: { email: "staff@example.test" } });
  });

  it("keeps the product editor open on failure and closes it after a successful save", async () => {
    const products: Product[] = [{ ...product }];
    const saveProduct = vi
      .fn()
      .mockRejectedValueOnce(new Error("public projection failed"))
      .mockImplementationOnce(async (saved: Product) => {
        products[0] = saved;
      });
    mocks.useData.mockReturnValue({
      products,
      toppingAvailability: {},
      saveProduct,
      setToppingAvailability: vi.fn(),
    });

    const { container } = render(
      <MemoryRouter>
        <ProductsPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    fireEvent.click(container.querySelector(".manage-card .secondary")!);
    const support = screen.getByLabelText(
      "รองรับแยกท็อปปิ้ง",
    ) as HTMLInputElement;
    fireEvent.click(support);
    fireEvent.click(container.querySelector(".product-editor .primary")!);

    expect(
      await screen.findByText("ไม่สามารถบันทึกสินค้าได้ กรุณาลองใหม่"),
    ).toBeTruthy();
    expect(container.querySelector(".product-editor")).toBeTruthy();

    fireEvent.click(container.querySelector(".product-editor .primary")!);
    await waitFor(() =>
      expect(container.querySelector(".product-editor")).toBeNull(),
    );
    expect(saveProduct).toHaveBeenLastCalledWith(
      expect.objectContaining({ supportsSeparatedToppingPackaging: false }),
    );

    fireEvent.click(container.querySelector(".manage-card .secondary")!);
    expect(
      (screen.getByLabelText("รองรับแยกท็อปปิ้ง") as HTMLInputElement).checked,
    ).toBe(false);
  });

  it("keeps the separated-packaging control out of Settings", () => {
    const setToppingAvailability = vi.fn();
    mocks.useData.mockReturnValue({
      products: [],
      orders: [],
      toppingAvailability: {},
      setToppingAvailability,
      importBackup: vi.fn(),
    });

    const view = render(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsPage />
      </MemoryRouter>,
    );
    expect(
      view.container.querySelector(".global-packaging-control"),
    ).toBeNull();
    expect(screen.queryByLabelText("แยกท็อปปิ้งพร้อมขาย")).toBeNull();
    expect(setToppingAvailability).not.toHaveBeenCalled();
  });

  it("uses the shared global packaging toggle directly on Products", async () => {
    const products: Product[] = [
      { ...product, supportsSeparatedToppingPackaging: false },
    ];
    const saveProduct = vi.fn();
    const setToppingAvailability = vi.fn();
    const state = {
      products,
      toppingAvailability: {} as Record<string, boolean>,
      saveProduct,
      setToppingAvailability,
    };
    mocks.useData.mockImplementation(() => state);

    const view = render(
      <MemoryRouter>
        <ProductsPage />
      </MemoryRouter>,
    );
    let toggle = screen.getByLabelText(
      "แยกท็อปปิ้งพร้อมขาย",
    ) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(
      view.container.querySelector(".global-packaging-summary a"),
    ).toBeNull();

    fireEvent.click(toggle);
    expect(setToppingAvailability).toHaveBeenLastCalledWith(
      separatedPackagingAvailabilityId,
      false,
    );
    await waitFor(() => expect(toggle.disabled).toBe(false));

    state.toppingAvailability[separatedPackagingAvailabilityId] = false;
    view.rerender(
      <MemoryRouter>
        <ProductsPage />
      </MemoryRouter>,
    );
    toggle = screen.getByLabelText("แยกท็อปปิ้งพร้อมขาย") as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(
      view.container.querySelector(".global-packaging-summary .sold-out")
        ?.textContent,
    ).toBe("หมด");

    fireEvent.click(toggle);
    expect(setToppingAvailability).toHaveBeenLastCalledWith(
      separatedPackagingAvailabilityId,
      true,
    );
    await waitFor(() => expect(toggle.disabled).toBe(false));
    expect(saveProduct).not.toHaveBeenCalled();
    expect(products[0].supportsSeparatedToppingPackaging).toBe(false);
  });

  it("lets a customer change quantity, edit packaging, and remove a cart line without submitting", () => {
    const submit = vi.fn();
    mocks.useCustomer.mockReturnValue({
      products: [product],
      availability: {},
      loading: false,
      submit,
    });

    const { container } = render(
      <MemoryRouter>
        <CustomerOrderPage />
      </MemoryRouter>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(product.name) }),
    );
    fireEvent.click(container.querySelector(".modal-card .primary")!);
    expect(submit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /เพิ่มจำนวน/ }));
    expect(
      container.querySelector(".customer-cart-quantity b")?.textContent,
    ).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: /ลดจำนวน/ }));
    expect(
      container.querySelector(".customer-cart-quantity b")?.textContent,
    ).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: /แก้ไข/ }));
    const packaging = container.querySelectorAll(
      ".packaging-choice input[type='radio']",
    );
    fireEvent.click(packaging[1]);
    fireEvent.click(container.querySelector(".modal-card .primary")!);

    expect(container.querySelectorAll(".customer-cart-line")).toHaveLength(1);
    expect(container.querySelector(".packaging-detail")?.textContent).toContain(
      "แยกท็อปปิ้ง",
    );
    expect(submit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /ลบ/ }));
    expect(container.querySelectorAll(".customer-cart-line")).toHaveLength(0);
    expect(submit).not.toHaveBeenCalled();
  });

  it("edits customer topping options in place and renders the updated configuration", () => {
    const submit = vi.fn();
    mocks.useCustomer.mockReturnValue({
      products: [configurableProduct],
      availability: {},
      loading: false,
      submit,
    });

    const { container } = render(
      <MemoryRouter>
        <CustomerOrderPage />
      </MemoryRouter>,
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(configurableProduct.name),
      }),
    );
    const initialFlavor = configurableProduct.granolaOptions[0];
    const replacementFlavor = configurableProduct.granolaOptions[1];
    fireEvent.click(screen.getByRole("button", { name: initialFlavor }));
    fireEvent.click(container.querySelector(".modal-card .primary")!);
    expect(
      container.querySelector(".customer-cart-options")?.textContent,
    ).toContain(initialFlavor);

    fireEvent.click(screen.getByRole("button", { name: /แก้ไข/ }));
    fireEvent.click(screen.getByRole("button", { name: replacementFlavor }));
    fireEvent.click(container.querySelector(".modal-card .primary")!);

    expect(container.querySelectorAll(".customer-cart-line")).toHaveLength(1);
    expect(
      container.querySelector(".customer-cart-options")?.textContent,
    ).toContain(replacementFlavor);
    expect(
      container.querySelector(".customer-cart-options")?.textContent,
    ).not.toContain(initialFlavor);
    expect(submit).not.toHaveBeenCalled();
  });

  it("adds a newly created product with an assigned Catalogue group to the customer basket", () => {
    const submit = vi.fn();
    mocks.useCustomer.mockReturnValue({
      products: [customProduct],
      optionGroups: [customGroup],
      availability: {},
      loading: false,
      submit,
    });

    const { container } = render(
      <MemoryRouter>
        <CustomerOrderPage />
      </MemoryRouter>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(customProduct.name) }),
    );
    const addChoice = screen.getByRole("button", { name: "เพิ่ม ทดสอบ" });
    expect(
      (
        screen.getByRole("button", {
          name: /เพิ่มลงตะกร้า/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(addChoice);
    expect((addChoice as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /เพิ่มลงตะกร้า/ }));

    expect(container.querySelectorAll(".customer-cart-line")).toHaveLength(1);
    expect(
      container.querySelector(".customer-cart-options")?.textContent,
    ).toContain("ทดสอบ UAT 3: ทดสอบ");
    expect(submit).not.toHaveBeenCalled();
  });
});
