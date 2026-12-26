import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  setDoc,
  type Firestore,
} from "firebase/firestore";
import { useSyncExternalStore } from "react";
import { firebaseReady } from "./firebase";
import {
  MAX_DATA_URL_LENGTH,
  type CompressedImageMimeType,
  type CompressedProductImage,
} from "./utils/imageCompressor";

export const PRODUCT_IMAGES_COLLECTION = "product_images";
const LOCAL_STORAGE_KEY = "gym-product-images-v1";

export interface ProductImageRecord {
  dataUrl: string;
  mimeType: CompressedImageMimeType;
  width: number;
  height: number;
  updatedAt: string;
  updatedBy: string;
}

const listeners = new Set<() => void>();

function isValidRecord(value: unknown): value is ProductImageRecord {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.dataUrl === "string" &&
    candidate.dataUrl.length > 23 &&
    candidate.dataUrl.length <= 140_000 &&
    (candidate.mimeType === "image/webp" ||
      candidate.mimeType === "image/jpeg") &&
    typeof candidate.width === "number" &&
    typeof candidate.height === "number" &&
    typeof candidate.updatedAt === "string" &&
    typeof candidate.updatedBy === "string"
  );
}

function readLocalCache(): Record<string, ProductImageRecord> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const valid: Record<string, ProductImageRecord> = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (isValidRecord(entry)) valid[id] = entry;
    }
    return valid;
  } catch {
    return {};
  }
}

function writeLocalCache(records: Record<string, ProductImageRecord>): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota/access errors in demo mode.
  }
}

let cache: Record<string, ProductImageRecord> = firebaseReady
  ? {}
  : readLocalCache();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function setCache(next: Record<string, ProductImageRecord>): void {
  cache = next;
  emit();
}

function subscribeCache(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getCacheSnapshot(): Record<string, ProductImageRecord> {
  return cache;
}

const EMPTY_CACHE: Record<string, ProductImageRecord> = {};

export function useProductImages(): Record<string, ProductImageRecord> {
  return useSyncExternalStore(
    subscribeCache,
    getCacheSnapshot,
    () => EMPTY_CACHE,
  );
}

export function useProductImage(
  productId: string,
): ProductImageRecord | undefined {
  const images = useProductImages();
  return images[productId];
}

export function getCachedProductImage(
  productId: string,
): ProductImageRecord | undefined {
  return cache[productId];
}

export function resetProductImageCache(
  records: Record<string, ProductImageRecord> = {},
): void {
  setCache({ ...records });
}

export function subscribeProductImages(
  firestore: Firestore,
  onError?: (error: Error) => void,
): () => void {
  const stop = onSnapshot(
    query(collection(firestore, PRODUCT_IMAGES_COLLECTION), limit(100)),
    (snapshot) => {
      const next: Record<string, ProductImageRecord> = {};
      for (const entry of snapshot.docs) {
        const data = entry.data();
        if (isValidRecord(data)) {
          next[entry.id] = data;
        }
      }
      setCache(next);
    },
    (cause) => {
      onError?.(cause);
    },
  );
  return () => {
    stop();
    setCache({});
  };
}

export async function loadProductImage(
  firestore: Firestore | null,
  productId: string,
): Promise<ProductImageRecord | null> {
  if (cache[productId]) return cache[productId];
  if (!firestore) return null;
  const snapshot = await getDoc(
    doc(firestore, PRODUCT_IMAGES_COLLECTION, productId),
  );
  const data = snapshot.data();
  if (!snapshot.exists() || !isValidRecord(data)) return null;
  setCache({ ...cache, [productId]: data });
  return data;
}

export async function saveProductImage(
  firestore: Firestore | null,
  productId: string,
  image: CompressedProductImage,
  updatedBy: string,
): Promise<ProductImageRecord> {
  if (image.dataUrl.length > MAX_DATA_URL_LENGTH) {
    throw new Error(
      "รูปภาพมีขนาดใหญ่เกินไปหลังบีบอัด (เกินขีดจำกัด ~95 KB) กรุณาเลือกรูปอื่น",
    );
  }
  const record: ProductImageRecord = {
    dataUrl: image.dataUrl,
    mimeType: image.mimeType,
    width: image.width,
    height: image.height,
    updatedAt: new Date().toISOString(),
    updatedBy: updatedBy || "demo-user",
  };
  if (firestore) {
    await setDoc(doc(firestore, PRODUCT_IMAGES_COLLECTION, productId), record);
  }
  const next = { ...cache, [productId]: record };
  setCache(next);
  if (!firestore) {
    writeLocalCache(next);
  }
  return record;
}

export async function deleteProductImage(
  firestore: Firestore | null,
  productId: string,
): Promise<void> {
  if (firestore) {
    await deleteDoc(doc(firestore, PRODUCT_IMAGES_COLLECTION, productId));
  }
  if (!(productId in cache)) return;
  const next = { ...cache };
  delete next[productId];
  setCache(next);
  if (!firestore) {
    writeLocalCache(next);
  }
}
