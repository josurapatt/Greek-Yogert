import { describe, expect, it } from "vitest";
import { defaultProducts, normalizeProduct } from "./data";
import type { OrderChannel, Product } from "./types";
import { getEffectiveBasePrice } from "./utils/discountPricing";

const apple = defaultProducts.find((product) => product.id === "apple-ohlala")!;

describe("normalizeProduct channel price agreement", () => {
  it.each<[string, Partial<Product>]>([
    ["seeded fallback", { price: 69, channelPrices: undefined }],
    [
      "explicit Lineman without Grab",
      { price: 69, channelPrices: { "หน้าร้าน": 69, Lineman: 95 } },
    ],
    [
      "explicit Grab and Lineman",
      {
        price: 69,
        channelPrices: { "หน้าร้าน": 69, Lineman: 95, Grab: 105 },
      },
    ],
  ])(
    "matches getEffectiveBasePrice for %s",
    (_label, overrides) => {
      const raw: Product = { ...apple, ...overrides };
      const normalized = normalizeProduct(raw);
      const channels: OrderChannel[] = ["หน้าร้าน", "Openchat", "Lineman", "Grab"];
      channels.forEach((channel) => {
        expect(normalized.channelPrices?.[channel]).toBe(
          getEffectiveBasePrice(raw, channel),
        );
      });
    },
  );
});
