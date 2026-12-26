/**
 * Central mapping from Product ID -> public `.webp` image URL.
 *
 * Put converted 400x400 `.webp` files in `public/images/menu/` (via `pnpm images:menu`),
 * then uncomment or add the entry below.
 *
 * Cache busting: when replacing an existing photo with the same filename,
 * append or bump a query parameter such as `?v=2` so browsers and CDNs fetch the new file:
 *   "apple-ohlala": "/images/menu/apple-ohlala.webp?v=2",
 *
 * Any product ID not listed here (or whose image fails to load) automatically
 * falls back to `product.emoji`.
 */
export const MENU_IMAGES: Record<string, string> = {
  // "apple-ohlala": "/images/menu/apple-ohlala.webp?v=1",
  // "healthy-banana": "/images/menu/healthy-banana.webp?v=1",
  // "plain-greek": "/images/menu/plain-greek.webp?v=1",
  // "size-s": "/images/menu/size-s.webp?v=1",
  // "size-m": "/images/menu/size-m.webp?v=1",
  // "plain-granola": "/images/menu/plain-granola.webp?v=1",
};

export function getMenuImage(productId: string): string | undefined {
  return MENU_IMAGES[productId];
}
