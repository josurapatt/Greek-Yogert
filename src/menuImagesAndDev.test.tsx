import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProductImage from "./components/ProductImage";
import { defaultProducts } from "./data";
import { DEV_PIN, getShowLegacyFields } from "./devMode";
import { MENU_IMAGES } from "./menuImages";
import DevToolsPage from "./pages/DevToolsPage";

vi.mock("./firebase", () => ({
  db: null,
  firebaseReady: false,
}));

vi.mock("./store", () => ({
  useAuth: () => ({ user: { email: "admin@example.com" } }),
  useData: () => ({
    products: defaultProducts,
    optionGroups: [],
    catalogueError: "",
    orders: [],
    importBackup: vi.fn(),
  }),
}));

vi.mock("./components/CustomerOrderingOperationsPanel", () => ({
  default: ({ mode }: { mode?: string }) => (
    <div data-testid="dev-indicators" data-mode={mode}>
      indicators
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  delete MENU_IMAGES["apple-ohlala"];
});

beforeEach(() => {
  sessionStorage.clear();
});

describe("ProductImage fallback behavior", () => {
  const apple = defaultProducts.find((entry) => entry.id === "apple-ohlala")!;

  it("renders emoji fallback when product ID is not mapped", () => {
    const { container } = render(
      <ProductImage product={apple} emojiClassName="product-emoji" />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".product-emoji")?.textContent).toBe(
      apple.emoji,
    );
  });

  it("renders lazy-loaded webp image when mapped and falls back to emoji on error", () => {
    MENU_IMAGES["apple-ohlala"] = "/images/menu/apple-ohlala.webp?v=2";
    const { container } = render(
      <ProductImage product={apple} emojiClassName="product-emoji" />,
    );
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toBe("/images/menu/apple-ohlala.webp?v=2");
    expect(img.getAttribute("loading")).toBe("lazy");
    expect(img.getAttribute("decoding")).toBe("async");

    fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".product-emoji")?.textContent).toBe(
      apple.emoji,
    );
  });
});

describe("DevToolsPage PIN gate and tabs", () => {
  it("rejects an invalid PIN and unlocks with the configured PIN", async () => {
    MENU_IMAGES["apple-ohlala"] = "/images/menu/apple-ohlala.webp?v=1";
    render(
      <MemoryRouter initialEntries={["/dev"]}>
        <DevToolsPage />
      </MemoryRouter>,
    );

    const pinInput = screen.getByLabelText("รหัส PIN 4 หลัก");
    fireEvent.change(pinInput, { target: { value: "0000" } });
    fireEvent.click(screen.getByRole("button", { name: /ปลดล็อก/ }));
    expect(screen.getByRole("alert").textContent).toBe("รหัส PIN ไม่ถูกต้อง");

    fireEvent.change(pinInput, { target: { value: DEV_PIN } });
    fireEvent.click(screen.getByRole("button", { name: /ปลดล็อก/ }));

    expect(screen.getByText("apple-ohlala")).toBeTruthy();
    expect(screen.getByText("มีรูปภาพ")).toBeTruthy();
    expect(screen.getAllByText("ยังไม่ผูก (ใช้อีโมจิ)").length).toBe(
      defaultProducts.length - 1,
    );

    fireEvent.click(screen.getAllByRole("button", { name: /คัดลอก ID/ })[0]);
    expect(
      await screen.findByRole("button", { name: /คัดลอกแล้ว/ }),
    ).toBeTruthy();
  });

  it("toggles legacy fields visibility for the session from the health tab", () => {
    render(
      <MemoryRouter initialEntries={["/dev"]}>
        <DevToolsPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText("รหัส PIN 4 หลัก"), {
      target: { value: DEV_PIN },
    });
    fireEvent.click(screen.getByRole("button", { name: /ปลดล็อก/ }));
    fireEvent.click(
      screen.getByRole("tab", { name: "สุขภาพระบบ & Legacy" }),
    );

    expect(screen.getByTestId("dev-indicators").getAttribute("data-mode")).toBe(
      "indicators-only",
    );
    expect(screen.getByTestId("app-check-diagnostics")).toBeTruthy();
    expect(getShowLegacyFields()).toBe(false);

    fireEvent.click(screen.getByLabelText("แสดงฟิลด์ Legacy และเทคนิค"));
    expect(getShowLegacyFields()).toBe(true);
  });
});
