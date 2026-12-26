import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProductImage from "./components/ProductImage";
import ProductImageUploadField from "./components/ProductImageUploadField";
import ProductModal from "./components/ProductModal";
import { defaultProducts } from "./data";
import { MENU_IMAGES } from "./menuImages";
import { resetProductImageCache } from "./productImages";
import ProductsPage from "./pages/ProductsPage";

const compressMock = vi.hoisted(() => vi.fn());

vi.mock("./firebase", () => ({
  auth: { currentUser: { uid: "staff-uid-1" } },
  db: null,
  firebaseReady: false,
}));

vi.mock("./utils/imageCompressor", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./utils/imageCompressor")>();
  return {
    ...actual,
    compressProductImage: compressMock,
  };
});

vi.mock("./store", () => ({
  useData: () => ({
    products: defaultProducts,
    optionGroups: [],
    toppingAvailability: {},
    saveProduct: vi.fn(async () => undefined),
    setToppingAvailability: vi.fn(async () => undefined),
  }),
}));

const apple = defaultProducts.find((entry) => entry.id === "apple-ohlala")!;
const uploadedDataUrl = `data:image/webp;base64,${"U".repeat(2000)}`;
const staticWebpUrl = "/images/menu/apple-ohlala.webp?v=2";

beforeEach(() => {
  localStorage.clear();
  resetProductImageCache();
  delete MENU_IMAGES["apple-ohlala"];
  compressMock.mockReset();
});

afterEach(() => {
  cleanup();
  delete MENU_IMAGES["apple-ohlala"];
  resetProductImageCache();
});

describe("ProductImage 3-tier resolution priority", () => {
  it("prefers uploaded image > static .webp > emoji and cascades on error", () => {
    MENU_IMAGES["apple-ohlala"] = staticWebpUrl;
    resetProductImageCache({
      "apple-ohlala": {
        dataUrl: uploadedDataUrl,
        mimeType: "image/webp",
        width: 400,
        height: 400,
        updatedAt: "2026-12-26T10:00:00.000Z",
        updatedBy: "staff-uid-1",
      },
    });

    const { container } = render(
      <ProductImage product={apple} emojiClassName="product-emoji" />,
    );
    const uploadedImg = container.querySelector("img") as HTMLImageElement;
    expect(uploadedImg.getAttribute("src")).toBe(uploadedDataUrl);

    // Uploaded fails -> falls back to static .webp
    fireEvent.error(uploadedImg);
    const staticImg = container.querySelector("img") as HTMLImageElement;
    expect(staticImg.getAttribute("src")).toBe(staticWebpUrl);

    // Static fails -> falls back to emoji
    fireEvent.error(staticImg);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".product-emoji")?.textContent).toBe(
      apple.emoji,
    );
  });

  it("ignores uploaded Staff image when useUploadedImage is false", () => {
    MENU_IMAGES["apple-ohlala"] = staticWebpUrl;
    resetProductImageCache({
      "apple-ohlala": {
        dataUrl: uploadedDataUrl,
        mimeType: "image/webp",
        width: 400,
        height: 400,
        updatedAt: "2026-12-26T10:00:00.000Z",
        updatedBy: "staff-uid-1",
      },
    });

    const { container } = render(
      <ProductImage
        product={apple}
        useUploadedImage={false}
        emojiClassName="product-emoji"
      />,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      staticWebpUrl,
    );
  });
});

describe("ProductImageUploadField upload, replace, and remove flow", () => {
  it("uploads a compressed image, shows size info, replaces, and removes it", async () => {
    compressMock.mockResolvedValueOnce({
      dataUrl: uploadedDataUrl,
      mimeType: "image/webp",
      width: 400,
      height: 400,
      sizeBytes: 12 * 1024,
    });

    const { container } = render(<ProductImageUploadField product={apple} />);
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    expect(input.getAttribute("accept")).toBe("image/*");
    expect(screen.getByRole("button", { name: "อัปโหลดรูปภาพ" })).toBeTruthy();

    const file = new File(["img"], "apple.jpg", { type: "image/jpeg" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() =>
      expect(screen.getByText(/อัปโหลดรูปภาพแล้ว \(WEBP, 12 KB\)/)).toBeTruthy(),
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      uploadedDataUrl,
    );
    expect(screen.getByRole("button", { name: "เปลี่ยนรูปภาพ" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "ลบรูปภาพ" }));
    await waitFor(() =>
      expect(screen.getByText("ลบรูปภาพที่อัปโหลดแล้ว")).toBeTruthy(),
    );
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByRole("button", { name: "อัปโหลดรูปภาพ" })).toBeTruthy();
  });

  it("shows a Thai validation error when compression rejects an oversized image", async () => {
    compressMock.mockRejectedValueOnce(
      new Error(
        "รูปภาพมีขนาดใหญ่เกินไปหลังบีบอัด (เกินขีดจำกัด ~95 KB) กรุณาเลือกรูปอื่น",
      ),
    );
    const { container } = render(<ProductImageUploadField product={apple} />);
    const input = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(["big"], "big.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "รูปภาพมีขนาดใหญ่เกินไปหลังบีบอัด",
      ),
    );
  });
});

describe("ProductModal & ProductsPage Staff image integration", () => {
  it("shows uploaded image in Staff ProductModal and hides it when customerLimits is true", () => {
    resetProductImageCache({
      "apple-ohlala": {
        dataUrl: uploadedDataUrl,
        mimeType: "image/webp",
        width: 400,
        height: 400,
        updatedAt: "2026-12-26T10:00:00.000Z",
        updatedBy: "staff-uid-1",
      },
    });

    const staffView = render(
      <ProductModal
        product={apple}
        channel="หน้าร้าน"
        customerLimits={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(staffView.container.querySelector("img")?.getAttribute("src")).toBe(
      uploadedDataUrl,
    );
    staffView.unmount();

    const customerView = render(
      <ProductModal
        product={apple}
        channel="หน้าร้าน"
        customerLimits={true}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(customerView.container.querySelector("img")).toBeNull();
  });

  it("mounts the image uploader inside ProductsPage editor modal", () => {
    const { container } = render(
      <MemoryRouter>
        <ProductsPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "เมนูหลัก" }));
    fireEvent.click(container.querySelector(".manage-card .secondary")!);
    expect(screen.getByText("รูปภาพเมนู (เฉพาะฝั่งร้าน)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "อัปโหลดรูปภาพ" })).toBeTruthy();
  });
});
