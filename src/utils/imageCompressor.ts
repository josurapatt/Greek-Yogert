export const MAX_IMAGE_DIMENSION = 400;
export const TARGET_IMAGE_BYTES = 50 * 1024;
export const MAX_DATA_URL_LENGTH = 130_000;
export const QUALITY_STEPS = [0.8, 0.72, 0.62, 0.52, 0.42, 0.34, 0.26] as const;

export type CompressedImageMimeType = "image/webp" | "image/jpeg";

export interface CompressedProductImage {
  dataUrl: string;
  mimeType: CompressedImageMimeType;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface CropRect {
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
  targetWidth: number;
  targetHeight: number;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIndex = dataUrl.indexOf(",");
  if (commaIndex < 0) return 0;
  const base64 = dataUrl.slice(commaIndex + 1);
  if (!base64) return 0;
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function computeCenterCropRect(
  sourceWidth: number,
  sourceHeight: number,
  maxDimension = MAX_IMAGE_DIMENSION,
): CropRect {
  const safeWidth = Math.max(1, Math.round(sourceWidth));
  const safeHeight = Math.max(1, Math.round(sourceHeight));
  const side = Math.min(safeWidth, safeHeight);
  const sx = Math.floor((safeWidth - side) / 2);
  const sy = Math.floor((safeHeight - side) / 2);
  const target = Math.max(1, Math.min(maxDimension, side));
  return {
    sx,
    sy,
    sWidth: side,
    sHeight: side,
    targetWidth: target,
    targetHeight: target,
  };
}

export function supportsCanvasWebp(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    return canvas.toDataURL("image/webp").startsWith("data:image/webp");
  } catch {
    return false;
  }
}

interface LoadedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup(): void;
}

function loadViaImageElement(file: Blob): Promise<LoadedImageSource> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) {
        URL.revokeObjectURL(objectUrl);
        reject(
          new Error("ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองเลือกรูปอื่น"),
        );
        return;
      }
      resolve({
        source: img,
        width,
        height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองเลือกรูปอื่น"));
    };
    img.src = objectUrl;
  });
}

async function loadImageSource(file: Blob): Promise<LoadedImageSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close?.(),
        };
      }
      bitmap.close?.();
    } catch {
      // Fall back to HTMLImageElement for browsers/formats where createImageBitmap fails (e.g., some iPadOS Safari inputs).
    }
  }
  return loadViaImageElement(file);
}

export async function compressProductImage(
  file: Blob | File,
  options?: {
    maxDimension?: number;
    targetBytes?: number;
    maxDataUrlLength?: number;
  },
): Promise<CompressedProductImage> {
  const maxDimension = options?.maxDimension ?? MAX_IMAGE_DIMENSION;
  const targetBytes = options?.targetBytes ?? TARGET_IMAGE_BYTES;
  const maxDataUrlLength = options?.maxDataUrlLength ?? MAX_DATA_URL_LENGTH;

  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG หรือ WebP)");
  }
  if (file.size === 0) {
    throw new Error("ไฟล์รูปภาพว่างเปล่า กรุณาเลือกไฟล์ใหม่");
  }

  const loaded = await loadImageSource(file);
  try {
    const crop = computeCenterCropRect(
      loaded.width,
      loaded.height,
      maxDimension,
    );
    const canvas = document.createElement("canvas");
    canvas.width = crop.targetWidth;
    canvas.height = crop.targetHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ");
    }

    // Fill white background so transparent PNGs do not turn black on JPEG fallback.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, crop.targetWidth, crop.targetHeight);
    context.drawImage(
      loaded.source,
      crop.sx,
      crop.sy,
      crop.sWidth,
      crop.sHeight,
      0,
      0,
      crop.targetWidth,
      crop.targetHeight,
    );

    let activeMime: CompressedImageMimeType = supportsCanvasWebp()
      ? "image/webp"
      : "image/jpeg";
    let best: CompressedProductImage | null = null;

    for (const quality of QUALITY_STEPS) {
      let dataUrl = canvas.toDataURL(activeMime, quality);
      if (
        activeMime === "image/webp" &&
        !dataUrl.startsWith("data:image/webp;base64,")
      ) {
        activeMime = "image/jpeg";
        dataUrl = canvas.toDataURL(activeMime, quality);
      }
      const sizeBytes = estimateDataUrlBytes(dataUrl);
      const candidate: CompressedProductImage = {
        dataUrl,
        mimeType: activeMime,
        width: crop.targetWidth,
        height: crop.targetHeight,
        sizeBytes,
      };
      if (!best || candidate.dataUrl.length < best.dataUrl.length) {
        best = candidate;
      }
      if (sizeBytes <= targetBytes && dataUrl.length <= maxDataUrlLength) {
        return candidate;
      }
    }

    if (!best || best.dataUrl.length > maxDataUrlLength) {
      throw new Error(
        "รูปภาพมีขนาดใหญ่เกินไปหลังบีบอัด (เกินขีดจำกัด ~95 KB) กรุณาเลือกรูปอื่น",
      );
    }

    return best;
  } finally {
    loaded.cleanup();
  }
}
