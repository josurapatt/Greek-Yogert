import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  customerPublicProductToProduct,
  toCustomerPublicProduct,
} from "./customerOrder";
import { defaultProducts } from "./data";
import { POSTER_IMAGE_URLS } from "./menuImages";
import CustomerOrderPage from "./pages/CustomerOrderPage";
import CustomerUnavailablePage from "./pages/CustomerUnavailablePage";
import type { Product, PromotionsSettings } from "./types";

const activePromo: PromotionsSettings = {
  storePromotion: {
    enabled: true,
    applyToToppings: false,
    schedule: { mode: "manual" },
    channels: {
      walkInQr: { enabled: true, type: "percent", value: 10 },
    },
  },
  choicePromotions: {},
};

let mockedProducts: Product[] = defaultProducts;

vi.mock("./customerFirebase", () => ({
  useCustomer: () => ({
    products: mockedProducts,
    optionGroups: undefined,
    availability: {},
    promotions: activePromo,
    packagingPricing: undefined,
    loading: false,
    orderingControl: { status: "enabled", enabled: true, message: "" },
    pendingSubmission: null,
    activeRequestId: null,
    submit: vi.fn(),
    retryPending: vi.fn(),
  }),
}));

beforeEach(() => {
  mockedProducts = defaultProducts;
});

afterEach(cleanup);

describe("Phase V4-3 isolated Customer QR storefront", () => {
  it("renders category filter pills, poster images, strikethrough promo prices, and zero Staff/channel/payment leaks", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/order"]}>
        <CustomerOrderPage />
      </MemoryRouter>,
    );

    // Walk-in price banner present
    expect(
      screen.getByText(/ราคาหน้าร้านเท่านั้น · ชำระเงินเมื่อรับออเดอร์ที่เคาน์เตอร์/),
    ).toBeTruthy();

    // Category filter pills filter visible products cleanly
    expect(screen.getByRole("button", { name: "ทั้งหมด" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "เมนูแนะนำ" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "กรีกเปล่า / D.I.Y." }));
    expect(screen.getByRole("heading", { name: "Plain Greek" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Apple Ohlala" })).toBeNull();

    // Switch back to all and verify ProductImage renders poster webp
    fireEvent.click(screen.getByRole("button", { name: "ทั้งหมด" }));
    const imgs = Array.from(container.querySelectorAll("img"));
    expect(imgs.some((img) => img.getAttribute("src") === POSTER_IMAGE_URLS.appleOhlala)).toBe(true);

    // Promo strikethrough & badge
    expect(screen.getByText("฿69").tagName).toBe("S");
    expect(screen.getByText("฿62")).toBeTruthy();
    expect(screen.getAllByText("-10%").length).toBeGreaterThan(0);

    // Zero Staff/Dev/channel/payment controls
    expect(screen.queryByText("LINE MAN")).toBeNull();
    expect(screen.queryByText("Grab")).toBeNull();
    expect(screen.queryByText("OpenChat")).toBeNull();
    expect(screen.queryByText("สด")).toBeNull();
    expect(screen.queryByText("โอน")).toBeNull();
    expect(screen.queryByText(/จัดลำดับ/)).toBeNull();
  });

  it("hides menu-discontinued products after public projection round-trip while showing availability-disabled products as sold out", () => {
    const base = defaultProducts.find((product) => product.id === "plain-greek")!;
    const second = defaultProducts.find((product) => product.id === "apple-ohlala")!;
    const discontinued = customerPublicProductToProduct(
      toCustomerPublicProduct({
        ...base,
        id: "menu-discontinued",
        name: "Menu Discontinued",
        active: false,
        disabledSource: "menu",
      }),
    );
    const soldOut = customerPublicProductToProduct(
      toCustomerPublicProduct({
        ...second,
        id: "temp-soldout",
        name: "Temp Sold Out",
        active: false,
        disabledSource: "availability",
      }),
    );
    mockedProducts = [discontinued, soldOut];

    render(
      <MemoryRouter initialEntries={["/order"]}>
        <CustomerOrderPage />
      </MemoryRouter>,
    );

    expect(screen.queryByRole("heading", { name: "Menu Discontinued" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Temp Sold Out" })).toBeTruthy();
    const soldOutCard = screen
      .getByRole("heading", { name: "Temp Sold Out" })
      .closest("button");
    expect(soldOutCard?.disabled).toBe(true);
    expect(screen.getByText("หมด")).toBeTruthy();
  });

  it("renders V4 CustomerUnavailablePage cleanly with zero login controls", () => {
    render(<CustomerUnavailablePage />);
    expect(
      screen.getByRole("heading", {
        name: "ยังไม่เปิดรับคำสั่งซื้อออนไลน์",
      }),
    ).toBeTruthy();
    expect(screen.queryByText(/เข้าสู่ระบบ/)).toBeNull();
  });
});
