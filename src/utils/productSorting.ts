import type { Product, ProductDisabledSource } from "../types";

export interface OptimisticProductState {
  active: boolean;
  disabledSource?: ProductDisabledSource | null;
}

/**
 * Sorts products consistently across both Main Menu (`เมนูหลัก`) and Stock Check (`เช็คของหมด`):
 * - Rule A: Products turned OFF from Main Menu (`disabledSource === "menu"`) move to the bottom.
 * - Rule B: Products turned OFF from Stock Check (`disabledSource === "availability"`) stay in place.
 * - Rule C: Active products (or legacy disabled products with no `disabledSource`) stay in place.
 * Relative order within each group is alphabetical by Thai/English name.
 */
export function sortProductsForManagement(
  products: Product[],
  optimistic?: Record<string, OptimisticProductState>,
): Product[] {
  const top: Product[] = [];
  const bottom: Product[] = [];

  for (const product of products) {
    const override = optimistic?.[product.id];
    const effectiveActive = override ? override.active : product.active;
    const effectiveSource = override
      ? override.disabledSource
      : product.disabledSource;
    const moveToBottom = !effectiveActive && effectiveSource === "menu";
    if (moveToBottom) bottom.push(product);
    else top.push(product);
  }

  const byName = (left: Product, right: Product) =>
    left.name.localeCompare(right.name);
  return [...top.sort(byName), ...bottom.sort(byName)];
}
