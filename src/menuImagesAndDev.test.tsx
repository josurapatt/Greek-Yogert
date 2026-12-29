import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProductImage from "./components/ProductImage";
import { defaultProducts } from "./data";
import { DEV_PIN, getShowLegacyFields } from "./devMode";
import { getMenuImage, MENU_IMAGES, POSTER_IMAGE_URLS } from "./menuImages";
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
  delete MENU_IMAGES["plain-granola"];
});

beforeEach(() => {
  sessionStorage.clear();
});

describe("poster menu image mappings and aliases", () => {
  it("maps all 13 canonical poster images", () => {
    expect(Object.keys(POSTER_IMAGE_URLS)).toHaveLength(13);
    expect(getMenuImage("oreo-greek")).toBe(POSTER_IMAGE_URLS.oreoGreek);
    expect(getMenuImage("biscoff-greek")).toBe(POSTER_IMAGE_URLS.biscoffGreek);
    expect(getMenuImage("strawberry-biscoff")).toBe(
      POSTER_IMAGE_URLS.strawberryBiscoff,
    );
    expect(getMenuImage("apple-ohlala")).toBe(POSTER_IMAGE_URLS.appleOhlala);
    expect(getMenuImage("healthy-banana")).toBe(
      POSTER_IMAGE_URLS.healthyBanana,
    );
    expect(getMenuImage("berry-shine")).toBe(POSTER_IMAGE_URLS.berryShine);
    expect(getMenuImage("banana-cream-pie")).toBe(
      POSTER_IMAGE_URLS.bananaCreamPie,
    );
    expect(getMenuImage("strawberry-cream-pie")).toBe(
      POSTER_IMAGE_URLS.strawberryCreamPie,
    );
    expect(getMenuImage("very-berry")).toBe(POSTER_IMAGE_URLS.veryBerry);
    expect(getMenuImage("strawberry-yogurt")).toBe(
      POSTER_IMAGE_URLS.strawberryYogurt,
    );
    expect(getMenuImage("plain-greek-1-scoop")).toBe(
      POSTER_IMAGE_URLS.plainGreek1Scoop,
    );
    expect(getMenuImage("plain-greek-2-scoops")).toBe(
      POSTER_IMAGE_URLS.plainGreek2Scoops,
    );
    expect(getMenuImage("plain-greek-250g")).toBe(
      POSTER_IMAGE_URLS.plainGreek250g,
    );
  });

  it("resolves legacy aliases and typos seamlessly before and after catalogue sync", () => {
    expect(getMenuImage("custom-id-1", "Srawberry Yogurt")).toBe(
      POSTER_IMAGE_URLS.strawberryYogurt,
    );
    expect(getMenuImage("custom-id-2", "3 ใบเถา")).toBe(
      POSTER_IMAGE_URLS.veryBerry,
    );
    expect(getMenuImage("custom-id-3", "กรีกเปล่า 200g.")).toBe(
      POSTER_IMAGE_URLS.plainGreek250g,
    );
    expect(getMenuImage("custom-id-4", "Very Berry (3 ใบเถา)")).toBe(
      POSTER_IMAGE_URLS.veryBerry,
    );
    expect(getMenuImage("custom-id-5", "Greek 250g.")).toBe(
      POSTER_IMAGE_URLS.plainGreek250g,
    );
    expect(getMenuImage("custom-id-6", "กรีกเปล่า 200g.-Original")).toBe(
      POSTER_IMAGE_URLS.plainGreek250g,
    );
    expect(getMenuImage("custom-id-7", "กรีกเปล่า 200g. - Vanila")).toBe(
      POSTER_IMAGE_URLS.plainGreek250g,
    );
    expect(getMenuImage("custom-id-8", "Size S (1 scoop)")).toBe(
      POSTER_IMAGE_URLS.plainGreek1Scoop,
    );
    expect(getMenuImage("custom-id-9", "Set Strawberry Yogurt (3 ขวด)")).toBe(
      POSTER_IMAGE_URLS.strawberryYogurt,
    );
    expect(getMenuImage("plain-granola", "กราโนล่าเปล่า")).toBeUndefined();
  });
});

describe("ProductImage fallback behavior", () => {
  const granola = defaultProducts.find(
    (entry) => entry.id === "plain-granola",
  )!;

  it("renders emoji fallback when product ID and name are not mapped", () => {
    const { container } = render(
      <ProductImage product={granola} emojiClassName="product-emoji" />,
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".product-emoji")?.textContent).toBe(
      granola.emoji,
    );
  });

  it("renders lazy-loaded webp image when mapped and falls back to emoji on error", () => {
    const apple = defaultProducts.find((entry) => entry.id === "apple-ohlala")!;
    const { container } = render(
      <ProductImage product={apple} emojiClassName="product-emoji" />,
    );
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toBe(POSTER_IMAGE_URLS.appleOhlala);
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
    expect(screen.getAllByText("มีรูปภาพ").length).toBe(5);
    expect(screen.getAllByText("ยังไม่ผูก (ใช้อีโมจิ)").length).toBe(1);

    const prevClipboard = Object.getOwnPropertyDescriptor(
      navigator,
      "clipboard",
    );
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    try {
      fireEvent.click(screen.getAllByRole("button", { name: /คัดลอก ID/ })[0]);
      expect(
        await screen.findByRole("button", { name: /คัดลอกแล้ว/ }),
      ).toBeTruthy();
      expect(writeText).toHaveBeenCalledWith("apple-ohlala");
    } finally {
      if (prevClipboard) {
        Object.defineProperty(navigator, "clipboard", prevClipboard);
      } else {
        Reflect.deleteProperty(navigator, "clipboard");
      }
    }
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
