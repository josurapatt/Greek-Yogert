import type { Product, ProductDisabledSource } from "../types";

export interface OptimisticProductState {
  active: boolean;
  disabledSource?: ProductDisabledSource | null;
  rev?: number;
}

export interface PartitionedProducts {
  primary: Product[];
  menuDisabled: Product[];
}

/**
 * Partitions products into:
 * - `primary`: active items, items turned OFF from Stock Check (`availability`),
 *   and legacy disabled items with no `disabledSource`.
 * - `menuDisabled`: strictly items turned OFF from Main Menu (`menu`).
 * Relative order within each group is alphabetical by Thai/English name.
 */
export function partitionProductsForManagement(
  products: Product[],
  optimistic?: Record<string, OptimisticProductState>,
): PartitionedProducts {
  const primary: Product[] = [];
  const menuDisabled: Product[] = [];

  for (const product of products) {
    const override = optimistic?.[product.id];
    const effectiveActive = override ? override.active : product.active;
    const effectiveSource = override
      ? override.disabledSource
      : product.disabledSource;
    const moveToBottom = !effectiveActive && effectiveSource === "menu";
    if (moveToBottom) menuDisabled.push(product);
    else primary.push(product);
  }

  const byName = (left: Product, right: Product) =>
    left.name.localeCompare(right.name);
  return {
    primary: primary.sort(byName),
    menuDisabled: menuDisabled.sort(byName),
  };
}

/**
 * Sorts products consistently across both Main Menu (`เมนูหลัก`) and Stock Check (`เช็คของหมด`).
 */
export function sortProductsForManagement(
  products: Product[],
  optimistic?: Record<string, OptimisticProductState>,
): Product[] {
  const { primary, menuDisabled } = partitionProductsForManagement(
    products,
    optimistic,
  );
  return [...primary, ...menuDisabled];
}
