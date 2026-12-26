import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  compressProductImage,
  computeCenterCropRect,
  estimateDataUrlBytes,
  MAX_DATA_URL_LENGTH,
} from "./imageCompressor";

const originalCreateImageBitmap = globalThis.createImageBitmap;
const originalCreateElement = document.createElement.bind(document);

function mockImageBitmap(width = 1200, height = 800) {
  return {
    width,
    height,
    close: vi.fn(),
  } as unknown as ImageBitmap;
}

function makeFakeCanvasContext() {
  return {
    fillStyle: "",
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  if (originalCreateImageBitmap) {
    globalThis.createImageBitmap = originalCreateImageBitmap;
  } else {
    // @ts-expect-error cleanup test stub
    delete globalThis.createImageBitmap;
  }
});

describe("imageCompressor helpers", () => {
  it("computes a center-cropped square capped at 400x400 without upscaling", () => {
    expect(computeCenterCropRect(1200, 800)).toEqual({
      sx: 200,
      sy: 0,
      sWidth: 800,
      sHeight: 800,
      targetWidth: 400,
      targetHeight: 400,
    });
    expect(computeCenterCropRect(600, 1000)).toEqual({
      sx: 0,
      sy: 200,
      sWidth: 600,
      sHeight: 600,
      targetWidth: 400,
      targetHeight: 400,
    });
    expect(computeCenterCropRect(200, 150)).toEqual({
      sx: 25,
      sy: 0,
      sWidth: 150,
      sHeight: 150,
      targetWidth: 150,
      targetHeight: 150,
    });
  });

  it("estimates decoded binary byte length from base64 data URLs", () => {
    expect(estimateDataUrlBytes("data:image/webp;base64,AAAA")).toBe(3);
    expect(estimateDataUrlBytes("data:image/webp;base64,AAA=")).toBe(2);
    expect(estimateDataUrlBytes("data:image/webp;base64,AA==")).toBe(1);
    expect(estimateDataUrlBytes("not-a-data-url")).toBe(0);
  });
});

describe("compressProductImage", () => {
  it("rejects non-image files and empty files with Thai error messages", async () => {
    const textFile = new File(["hello"], "note.txt", { type: "text/plain" });
    await expect(compressProductImage(textFile)).rejects.toThrow(
      "กรุณาเลือกไฟล์รูปภาพเท่านั้น",
    );

    const emptyFile = new File([], "empty.png", { type: "image/png" });
    await expect(compressProductImage(emptyFile)).rejects.toThrow(
      "ไฟล์รูปภาพว่างเปล่า",
    );
  });

  it("compresses using WebP when canvas supports WebP encoding", async () => {
    const bitmap = mockImageBitmap(1200, 800);
    globalThis.createImageBitmap = vi.fn(async () => bitmap);
    const ctx = makeFakeCanvasContext();
    const smallWebp = `data:image/webp;base64,${"A".repeat(4000)}`;

    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toDataURL: vi.fn(() => smallWebp),
        } as unknown as HTMLCanvasElement;
      }
      return originalCreateElement(tag);
    });

    const file = new File(["img"], "menu.jpg", { type: "image/jpeg" });
    const result = await compressProductImage(file);

    expect(result.mimeType).toBe("image/webp");
    expect(result.width).toBe(400);
    expect(result.height).toBe(400);
    expect(result.dataUrl).toBe(smallWebp);
    expect(result.sizeBytes).toBe(3000);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it("falls back to JPEG automatically when Safari/canvas lacks WebP encoding", async () => {
    const bitmap = mockImageBitmap(500, 500);
    globalThis.createImageBitmap = vi.fn(async () => bitmap);
    const ctx = makeFakeCanvasContext();
    const jpegUrl = `data:image/jpeg;base64,${"B".repeat(4000)}`;

    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toDataURL: vi.fn((mime?: string) =>
            mime === "image/webp" ? "data:image/png;base64,AAAA" : jpegUrl,
          ),
        } as unknown as HTMLCanvasElement;
      }
      return originalCreateElement(tag);
    });

    const file = new File(["img"], "menu.png", { type: "image/png" });
    const result = await compressProductImage(file);

    expect(result.mimeType).toBe("image/jpeg");
    expect(result.dataUrl).toBe(jpegUrl);
    expect(ctx.fillRect).toHaveBeenCalled();
  });

  it("steps down quality until meeting the ~50 KB target", async () => {
    const bitmap = mockImageBitmap(800, 800);
    globalThis.createImageBitmap = vi.fn(async () => bitmap);
    const ctx = makeFakeCanvasContext();
    const qualities: number[] = [];

    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toDataURL: vi.fn((mime?: string, quality?: number) => {
            if (typeof quality === "number") qualities.push(quality);
            if (mime === "image/webp" && quality === undefined) {
              return "data:image/webp;base64,AAAA";
            }
            const length =
              quality !== undefined && quality >= 0.7 ? 100_000 : 40_000;
            return `data:image/webp;base64,${"C".repeat(length)}`;
          }),
        } as unknown as HTMLCanvasElement;
      }
      return originalCreateElement(tag);
    });

    const file = new File(["img"], "large.jpg", { type: "image/jpeg" });
    const result = await compressProductImage(file);

    expect(qualities.length).toBeGreaterThanOrEqual(3);
    expect(result.dataUrl.length).toBeLessThan(MAX_DATA_URL_LENGTH);
    expect(result.sizeBytes).toBeLessThanOrEqual(50 * 1024);
  });

  it("hard-rejects images exceeding 130,000 data URL chars after compression", async () => {
    const bitmap = mockImageBitmap(800, 800);
    globalThis.createImageBitmap = vi.fn(async () => bitmap);
    const ctx = makeFakeCanvasContext();
    const hugeUrl = `data:image/webp;base64,${"D".repeat(MAX_DATA_URL_LENGTH + 100)}`;

    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toDataURL: vi.fn(() => hugeUrl),
        } as unknown as HTMLCanvasElement;
      }
      return originalCreateElement(tag);
    });

    const file = new File(["img"], "huge.jpg", { type: "image/jpeg" });
    await expect(compressProductImage(file)).rejects.toThrow(
      "รูปภาพมีขนาดใหญ่เกินไปหลังบีบอัด",
    );
  });
});
