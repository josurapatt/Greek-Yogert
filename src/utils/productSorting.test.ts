import { describe, expect, it } from "vitest";
import { defaultProducts, normalizeProduct } from "../data";
import {
  partitionProductsForManagement,
  sortProductsForManagement,
} from "./productSorting";
import type { Product } from "../types";

const makeProduct = (
  id: string,
  name: string,
  overrides: Partial<Product> = {},
): Product =>
  normalizeProduct({
    ...defaultProducts[0],
    id,
    name,
    active: true,
    ...overrides,
  });

describe("sortProductsForManagement (source-aware card sorting)", () => {
  it("moves products turned OFF from Main Menu (`menu`) to the bottom while keeping active & Stock Check (`availability`) items in place", () => {
    const products = [
      makeProduct("a", "Apple Ohlala", {
        active: false,
        disabledSource: "menu",
      }),
      makeProduct("b", "Banana Bowl", {
        active: false,
        disabledSource: "availability",
      }),
      makeProduct("c", "Classic Greek", { active: true }),
      makeProduct("d", "Dragon Bowl", { active: false }), // legacy disabled without disabledSource
      makeProduct("e", "Extra Berry", {
        active: false,
        disabledSource: "menu",
      }),
    ];

    const sorted = sortProductsForManagement(products);
    expect(sorted.map((p) => p.id)).toEqual(["b", "c", "d", "a", "e"]);

    const { primary, menuDisabled } = partitionProductsForManagement(products);
    expect(primary.map((p) => p.id)).toEqual(["b", "c", "d"]);
    expect(menuDisabled.map((p) => p.id)).toEqual(["a", "e"]);
  });

  it("moves a product to the bottom immediately when optimistically turned OFF from Main Menu and clears it on re-enable", () => {
    const base = [
      makeProduct("a", "Apple Ohlala"),
      makeProduct("b", "Banana Bowl"),
      makeProduct("c", "Classic Greek"),
    ];

    // Optimistic OFF from Main Menu -> jumps to bottom immediately
    const offFromMenu = sortProductsForManagement(base, {
      a: { active: false, disabledSource: "menu" },
    });
    expect(offFromMenu.map((p) => p.id)).toEqual(["b", "c", "a"]);

    // Optimistic OFF from Stock Check -> stays in exact original position
    const offFromAvailability = sortProductsForManagement(base, {
      a: { active: false, disabledSource: "availability" },
    });
    expect(offFromAvailability.map((p) => p.id)).toEqual(["a", "b", "c"]);

    // Re-enabled from either tab -> back in normal alphabetical position
    const disabledInMenu = [
      makeProduct("a", "Apple Ohlala", {
        active: false,
        disabledSource: "menu",
      }),
      base[1],
      base[2],
    ];
    const reEnabled = sortProductsForManagement(disabledInMenu, {
      a: { active: true, disabledSource: null },
    });
    expect(reEnabled.map((p) => p.id)).toEqual(["a", "b", "c"]);
  });

  it("normalizeProduct strips disabledSource when a product is active", () => {
    const cleaned = normalizeProduct({
      ...defaultProducts[0],
      active: true,
      disabledSource: "menu",
    });
    expect(cleaned.disabledSource).toBeUndefined();
    expect("disabledSource" in cleaned).toBe(false);
  });
});
