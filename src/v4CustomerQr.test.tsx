import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultProducts } from "./data";
import { POSTER_IMAGE_URLS } from "./menuImages";
import CustomerOrderPage from "./pages/CustomerOrderPage";
import CustomerUnavailablePage from "./pages/CustomerUnavailablePage";
import type { PromotionsSettings } from "./types";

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

vi.mock("./customerFirebase", () => ({
  useCustomer: () => ({
    products: defaultProducts,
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
