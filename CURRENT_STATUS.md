# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- Last verified: 2026-12-27 (Asia/Bangkok)
- Repository: `josurapatt/Greek-Yogert`
- Integrated branch: `main` (`ee2f3f42` — PR #35 & PR #37 promoted and live; Draft PR #38 `feat/promotional-discount-system` staged for UAT preview only)
- Closed Draft PR #14: `feature/light-purple-ui-refresh` (`b36f8a8`) — **Closed** (superseded by PR #31)
- Configurable Catalogue workstream: **Closed** (WP-CC-01, WP-CC-02, WP-CC-03, and WP-CC-05 complete / signed off; **WP-CC-04 dropped — won't do** per owner decision)

## Live Environment State

### Production (`greek-yogert`)

- Hosting & Firestore Rules: PR #36 (`d8282817ab84cbcbb7e49b4851618f1c21016d21`, Hosting run [51983307762](https://github.com/josurapatt/Greek-Yogert/actions/runs/51983307762)) live with PR #32 Rules ([51943225754](https://github.com/josurapatt/Greek-Yogert/actions/runs/51943225754)). PR #35 promotion adds 13 cropped `400×400` WebP poster menu images, canonical + legacy alias lookup, guarded `sync-production-poster-catalogue.yml` workflow, and poster catalogue sync (5 Walk-in/QR updates + 3 Recommended Menu creates: `Oreo Greek`, `Biscoff Greek`, `Strawberry cream pie` for 21 products total, strictly preserving all existing `Lineman`/`Grab` prices including `product-1797421881561` Grab `159`).
- Projection & Catalogue: Projection V3 (`cc3-e618bd0ff3b28490`) active before PR #35 sync with canonical `optionGroups` (`granola-flavour`: 12 choices, `toppings`: 14 choices); refreshed via guarded `project-production-public-data.yml` after PR #35 sync.
- Rules, Indexes & Config: `firebase.json` pinned to `firestore.production.rules`; all 6 composite indexes `READY`; 2 exact Staff authorization documents active.
- Customer Ordering: Enabled via capable-Staff runtime control with linked audit evidence; Anonymous and Email/Password Authentication enabled.
- App Check: Disabled and unapproved for Production.

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- Customer Ordering: Enabled for isolated UAT testing.
- App Check (Path B): Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- Staff & Test Data: Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **Promotional Discount System (Draft PR #38 — `feat/promotional-discount-system`, UAT-only)**: Added pure pricing engine (`src/utils/discountPricing.ts`) with store-wide default & per-item/per-topping inheritance/opt-out/override, channel-specific rounding (`Math.ceil` for LINE MAN, `Math.round` for Grab & Walk-in/QR/OpenChat), `Asia/Bangkok` (UTC+7) schedule boundaries, seeded `channelPrices` fallback, strict form validation, immutable order & line-item discount snapshots (`originalUnitPrice`, `discountAmount`, `finalUnitPrice`, `appliedPromotion`, `originalSubtotal`, `promoDiscountTotal`), reporting/Excel snapshot integrity, sanitized `publicSettings/promotions` & `publicSettings/packagingPricing` projections (`walkInQr` only), Customer QR strikethrough + promo pricing, iPad-first Staff UI (`StorePromotionModal`, `PromotionOverrideModal`, per-card effective prices, topping promo shortcut, configurable `แยกท็อปปิ้ง` pricing card), `.switch` z-index + non-snap-back optimistic toggle fix (parallelized pre-tx reads & removed unused tx group reads), source-aware disabled-item sorting (`disabledSource: 'menu' | 'availability'`), staged `firestore.promotional-uat.rules` / `firebase.promotional-uat.json`, and UAT-only preview workflow (`.github/workflows/deploy-promotional-discount-uat-preview.yml`). `firestore.production.rules`, `firebase.json`, and Production remain untouched.
- **Poster menu images & Production promotion workflow (PR #35 — `feat/poster-menu-sync-preview`)**: 13 cropped `400×400` WebP images, canonical + legacy alias lookup in `src/menuImages.ts`, dry-run-first `scripts/syncPosterCatalogue.mjs` with runtime `platformPricesPreserved` safety guard (Walk-in/QR updates + 3 missing Recommended Menu creates: `Oreo Greek`, `Biscoff Greek`, `Strawberry cream pie`; preserves LINE MAN & Grab prices including `Greek 250g. - Original` Grab `159`), guarded manual-only `.github/workflows/sync-production-poster-catalogue.yml` workflow, unit tests, and UAT preview (21 products on UAT). `CustomerOrderPage.tsx` and `firestore.production.rules` untouched.
- **PR #36 (`d828281`, merged & live)**: Hardened iPadOS Safari availability toggle reliability (`.switch` touch target/CSS cascade, `experimentalAutoDetectLongPolling: true`, 15s timeout & `createSerialQueue`, per-ID pending `Set` + optimistic UI, sticky error toast, `GlobalPackagingAvailabilityToggle` error handling, `onSnapshot` `onError` callbacks; Hosting run `51983307762`).
- **PR #34 (`c0415df`, merged & live)**: Widened `.availability-grid` and prevented text overlap inside `.availability-card` on iPad landscape (Hosting run `51947555290`).
- **PR #33 (`dbfc4fd`, merged & live)**: Fixed CSS cascade override between `catalogue.css` and `staff-ux.css` on `.catalogue-group-card` (Hosting run `51946261832`).
- **PR #32 (`667219c`, merged & live)**: Spark-free cross-device Staff browser menu image upload (`product_images/{productId}`, Rules `51943225754`, Hosting `51943327427`).

See [WORK_LOG.md](./WORK_LOG.md) for earlier milestones and lessons learned.

## Pending & Deferred Items

- [ ] Customer QR menu images (`src/pages/CustomerOrderPage.tsx`) — deferred to a separate PR
- [ ] Production App Check monitoring registration / enforcement (unapproved, disabled)
- [ ] Cloud Functions, Blaze/billing, and IAM changes (out of scope unless separately approved)

## Immediate Next Steps

1. Verify PR #35 post-merge Production Hosting deploy, Production poster catalogue sync (`dry-run` → `apply` → `dry-run` with `writesPlanned: 0` and `platformPricesPreserved: true`), and Production Projection V3 refresh (`writeCount: 0`, 21 menu documents).
2. Confirm live Production Staff UI displays all 21 poster menu items with cropped images and preserved `Lineman`/`Grab` prices.
