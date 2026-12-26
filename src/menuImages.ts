/**
 * Central mapping from Product ID (and legacy/canonical poster names)
 * to static 400x400 `.webp` images under `public/images/menu/`.
 *
 * Generated from `raw-images/posters/` via `node scripts/cropPosterMenuImages.mjs`.
 * Cache busting: bump `?v=...` when replacing an existing file with the same name.
 *
 * Any product not matched here (or whose image fails to load) automatically
 * falls back to `product.emoji`.
 */
export const POSTER_IMAGE_URLS = {
  oreoGreek: "/images/menu/oreo-greek.webp?v=1",
  biscoffGreek: "/images/menu/biscoff-greek.webp?v=1",
  strawberryBiscoff: "/images/menu/strawberry-biscoff.webp?v=1",
  appleOhlala: "/images/menu/apple-ohlala.webp?v=1",
  healthyBanana: "/images/menu/healthy-banana.webp?v=1",
  berryShine: "/images/menu/berry-shine.webp?v=1",
  bananaCreamPie: "/images/menu/banana-cream-pie.webp?v=1",
  strawberryCreamPie: "/images/menu/strawberry-cream-pie.webp?v=1",
  veryBerry: "/images/menu/very-berry.webp?v=1",
  strawberryYogurt: "/images/menu/strawberry-yogurt.webp?v=1",
  plainGreek1Scoop: "/images/menu/plain-greek-1-scoop.webp?v=1",
  plainGreek2Scoops: "/images/menu/plain-greek-2-scoops.webp?v=1",
  plainGreek250g: "/images/menu/plain-greek-250g.webp?v=1",
} as const;

export const MENU_IMAGES: Record<string, string> = {
  "oreo-greek": POSTER_IMAGE_URLS.oreoGreek,
  "biscoff-greek": POSTER_IMAGE_URLS.biscoffGreek,
  "strawberry-biscoff": POSTER_IMAGE_URLS.strawberryBiscoff,
  "apple-ohlala": POSTER_IMAGE_URLS.appleOhlala,
  "healthy-banana": POSTER_IMAGE_URLS.healthyBanana,
  "berry-shine": POSTER_IMAGE_URLS.berryShine,
  "banana-cream-pie": POSTER_IMAGE_URLS.bananaCreamPie,
  "strawberry-cream-pie": POSTER_IMAGE_URLS.strawberryCreamPie,
  "very-berry": POSTER_IMAGE_URLS.veryBerry,
  "strawberry-yogurt": POSTER_IMAGE_URLS.strawberryYogurt,
  "plain-greek": POSTER_IMAGE_URLS.plainGreek1Scoop,
  "plain-greek-1-scoop": POSTER_IMAGE_URLS.plainGreek1Scoop,
  "size-s": POSTER_IMAGE_URLS.plainGreek1Scoop,
  "plain-greek-2-scoops": POSTER_IMAGE_URLS.plainGreek2Scoops,
  "size-m": POSTER_IMAGE_URLS.plainGreek2Scoops,
  "plain-greek-250g": POSTER_IMAGE_URLS.plainGreek250g,
};

export function normalizeMenuImageKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Normalized canonical poster names and legacy aliases/typos for seamless resolution before & after sync. */
export const MENU_IMAGE_ALIASES: Record<string, string> = {
  // Recommended menu (9 items)
  "oreo greek": POSTER_IMAGE_URLS.oreoGreek,
  "biscoff greek": POSTER_IMAGE_URLS.biscoffGreek,
  "strawberry biscoff": POSTER_IMAGE_URLS.strawberryBiscoff,
  "apple ohlala": POSTER_IMAGE_URLS.appleOhlala,
  "healthy banana": POSTER_IMAGE_URLS.healthyBanana,
  "berry shine": POSTER_IMAGE_URLS.berryShine,
  "banana cream pie": POSTER_IMAGE_URLS.bananaCreamPie,
  "strawberry cream pie": POSTER_IMAGE_URLS.strawberryCreamPie,
  "very berry (3 ใบเถา)": POSTER_IMAGE_URLS.veryBerry,
  "very berry": POSTER_IMAGE_URLS.veryBerry,
  "3 ใบเถา": POSTER_IMAGE_URLS.veryBerry,

  // Strawberry yogurt (including known legacy typo & 3-bottle set)
  "strawberry yogurt": POSTER_IMAGE_URLS.strawberryYogurt,
  "srawberry yogurt": POSTER_IMAGE_URLS.strawberryYogurt,
  "srawberry-yogurt": POSTER_IMAGE_URLS.strawberryYogurt,
  "set strawberry yogurt (3 ขวด)": POSTER_IMAGE_URLS.strawberryYogurt,

  // Plain Greek yogurt (1 scoop / Size S, 2 scoops / Size M, 250g. / legacy 200g. Original & Vanilla)
  "greek 1 scoop": POSTER_IMAGE_URLS.plainGreek1Scoop,
  "plain greek": POSTER_IMAGE_URLS.plainGreek1Scoop,
  "size s": POSTER_IMAGE_URLS.plainGreek1Scoop,
  "size s (1 scoop)": POSTER_IMAGE_URLS.plainGreek1Scoop,
  "greek 2 scoops": POSTER_IMAGE_URLS.plainGreek2Scoops,
  "greek 2 scoop": POSTER_IMAGE_URLS.plainGreek2Scoops,
  "size m": POSTER_IMAGE_URLS.plainGreek2Scoops,
  "greek 250g.": POSTER_IMAGE_URLS.plainGreek250g,
  "greek 250g": POSTER_IMAGE_URLS.plainGreek250g,
  "greek 250g. - original": POSTER_IMAGE_URLS.plainGreek250g,
  "greek 250g.-original": POSTER_IMAGE_URLS.plainGreek250g,
  "greek 250g. - vanilla": POSTER_IMAGE_URLS.plainGreek250g,
  "greek 250g.-vanilla": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 200g.": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 200g": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 200g.-original": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 200g. - original": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 200g. - vanila": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 200g.-vanila": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 200g. - vanilla": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 250g.": POSTER_IMAGE_URLS.plainGreek250g,
  "กรีกเปล่า 250g": POSTER_IMAGE_URLS.plainGreek250g,
};

export function getMenuImage(
  productId: string,
  productName?: string,
): string | undefined {
  if (MENU_IMAGES[productId]) return MENU_IMAGES[productId];
  const byIdAlias = MENU_IMAGE_ALIASES[normalizeMenuImageKey(productId)];
  if (byIdAlias) return byIdAlias;
  if (productName) {
    return MENU_IMAGE_ALIASES[normalizeMenuImageKey(productName)];
  }
  return undefined;
}
