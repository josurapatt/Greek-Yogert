# GreekYogurtOrderApp — Work Log

Chronological (newest-first) log of completed milestones, pull requests, and engineering lessons learned. For the live operational snapshot, see [CURRENT_STATUS.md](./CURRENT_STATUS.md); for future plans, see [ROADMAP.md](./ROADMAP.md).

## 2026-12-27 | Store-wide & Per-Item Promotional Discount System (Draft PR #38 — feat/promotional-discount-system)
- **What was done:** Built pure pricing engine (`src/utils/discountPricing.ts`) supporting two-level inheritance (store-wide default + per-item/per-choice opt-out or custom override), topping exclusion by default (`applyToToppings: false`), seeded `channelPrices` hydration (preventing the `apple-ohlala` fallback bug), `Openchat` mapped explicitly to `walkInQr`, channel rounding (`Math.ceil` for LINE MAN, `Math.round` for Grab & Walk-in/QR), `discountAmount` computed strictly after rounding, `Asia/Bangkok` (UTC+7) `manual`/`date_range` scheduling, and strict form validation. Wired immutable snapshots into `src/lib.ts`, `src/customerOrder.ts`, `src/trustedCustomerConfirmation.ts`, `src/customerRequestActions.ts`, `src/reporting.ts`, and `src/pages/ReportsPage.tsx`; extended `src/publicProjection.ts` & `scripts/projectPublicData.ts` with sanitized `publicSettings/promotions` (`walkInQr` only); added `StorePromotionModal.tsx`, `PromotionOverrideModal.tsx`, Staff UI controls in `ProductsPage.tsx`/`OptionGroupManager.tsx`, and strikethrough + promo pricing on `CustomerOrderPage.tsx`. Staged `firestore.promotional-uat.rules`, `firebase.promotional-uat.json`, and UAT-only preview workflow `.github/workflows/deploy-promotional-discount-uat-preview.yml` without modifying `firestore.production.rules` or Production.
- **Outcome:** `tsc -b`, `oxlint` (0 warnings/errors, 177 files), full `vitest` suite (59/59 files, 559 passed, 1 skipped), Production build, `validateAppCheckBundle.mjs`, and offline projection dry-runs (`empty`: `writeCount: 40`, `current`: `writeCount: 0`) all passed.
- **Lesson / Note:** Keeping promo snapshot fields optional in `CustomerOrderRequest` and populating them on `CartItem` only when `discountAmount > 0` (while always persisting them on `ShopOrder` in `createOrder`) preserves 100% compatibility with existing `firestore.production.rules` and legacy tests until the owner approves Production rules promotion.

## 2026-12-27 | Preserve Seeded Platform Prices When channelPrices Is Absent (fix/poster-sync-preserve-seeded-channel-prices)
- **What was done:** Added `SEEDED_PLATFORM_PRICES` (mirroring `src/data.ts` `defaultProducts`) to `scripts/syncPosterCatalogue.mjs` so products without an explicit `channelPrices` map in live Firestore (caught on `apple-ohlala` during Production dry-run `51990191648`) are never rewritten with `Lineman`/`Grab` downgraded to the base walk-in price; skipped emitting `channelPrices` when `name` and `price` already match, updated `platformPricesPreserved` to check seeded defaults as well, and added regression tests in `scripts/syncPosterCatalogue.test.ts`.
- **Outcome:** `apple-ohlala` stays in `unchanged` with runtime `Lineman: 89, Grab: 89` intact; clean dry-run plans strictly 5 updates + 3 Recommended Menu creates (`writesPlanned: 8`, `platformPricesPreserved: true`).
- **Lesson / Note:** Backup JSON exports hydrate missing Firestore `channelPrices` from `src/data.ts` defaults — always inspect the real Production dry-run output before `--apply` and match app hydration fallbacks in migration scripts.

## 2026-12-27 | Poster Menu Images & Guarded Production Sync Promotion (PR #35 — feat/poster-menu-sync-preview)
- **What was done:** Added a runtime `platformPricesPreserved` safety check and abort guard to `scripts/syncPosterCatalogue.mjs`, created the guarded manual-only `.github/workflows/sync-production-poster-catalogue.yml` workflow (exact 40-char SHA checkout, `environment: production`, exact `greek-yogert` project check, UAT exclusion, credential `project_id` assertion, credential cleanup, dry-run default, typed `APPLY_POSTER_CATALOGUE_SYNC_PRODUCTION` + `--allow-production` apply gate), and added workflow boundary & snapshot preservation tests in `scripts/syncPosterCatalogue.test.ts` to promote PR #35's 13 cropped `400×400` WebP poster images and 5-update / 3-create sync to Production without touching `CustomerOrderPage.tsx` or `firestore.production.rules`.
- **Outcome:** Guarded Production sync workflow ready for PR #35 merge, Production Hosting deploy, dry-run → apply → idempotency dry-run against `greek-yogert`, and Production Projection V3 refresh.
- **Lesson / Note:** Because Production service-account credentials reside exclusively in the GitHub Actions `production` environment, wrap one-off Firestore sync scripts in a manual-only `workflow_dispatch` workflow with exact-SHA pinning, dry-run default, runtime price-preservation assertions, and temp credential cleanup.

## 2026-12-27 | Fix Intermittent Unresponsive Availability Toggle on iPadOS Safari (PR #36 — fix/ipad-availability-toggle-reliability)
- **What was done:** Applied a 3-part reliability fix without touching `CustomerOrderPage.tsx`, `firestore.production.rules`, or Draft PR #35: (1) hardened `.switch` CSS for iPadOS Safari (`position: relative`, `min-width: 48px`, `min-height: 44px`, `cursor: pointer`, `touch-action: manipulation`, full-area pinned input, `.switch input:disabled + span` feedback) and removed conflicting `.switch input { width: auto; }` from `src/catalogue.css`; (2) initialized Firestore with `experimentalAutoDetectLongPolling: true` (safe `getFirestore` fallback) in `src/firebase.ts`, added `src/utils/asyncQueue.ts` (`createSerialQueue` + 15s `withTimeout`), and added `try/catch/finally`, disabled state, and inline Thai error UI to `GlobalPackagingAvailabilityToggle.tsx`; (3) serialized `saveProduct` and `setToppingAvailability` writes in `src/store.tsx`, added `onError` callbacks to `stopProducts`/`stopAvailability` listeners (`syncError`), switched `ProductsPage.tsx` to per-ID pending `Set` + optimistic state with rollback on error, and surfaced toggle/sync errors in a sticky `.availability-error-toast`.
- **Outcome:** Merged to `main` (`d828281`) and deployed to Production Hosting (run `51983307762`, `HTTP 200`); `tsc -b`, `oxlint` (0 warnings/errors, 167 files), full `vitest` suite (55/55 files, 517 passed, 1 skipped, zero `act(...)` warnings), Production-mode build, and `validateAppCheckBundle.mjs` passed with zero diff on `CustomerOrderPage.tsx` and `firestore.production.rules`.
- **Lesson / Note:** Always serialize Firestore transaction writes against a shared control document (`publicProjectionControl/current`) and wrap iPadOS Safari Firestore writes with long-polling auto-detection and a bounded timeout so suspended connections unlock cleanly with visible error feedback.

## 2026-12-26 | Poster Menu Images & Safe Walk-in/QR Catalogue Sync Preview (Draft PR #35 — feat/poster-menu-sync-preview)
- **What was done:** Extracted and visually verified 13 `400×400` `.webp` menu thumbnails from the 4 shop posters (`scripts/cropPosterMenuImages.mjs`), wired canonical IDs and real Production aliases (`Srawberry Yogurt`, `3 ใบเถา`, `กรีกเปล่า 200g.-Original`, `กรีกเปล่า 200g. - Vanila`, `Size S (1 scoop)`, `Set Strawberry Yogurt (3 ขวด)`) in `src/menuImages.ts`, refined `scripts/syncPosterCatalogue.mjs` against the owner's read-only Production backup (preventing collisions with bundled `size-s`/`size-m`, splitting 250g Original/Vanilla, and idempotently creating the 3 missing Recommended Menu items: `Oreo Greek`, `Biscoff Greek`, `Strawberry cream pie` with Production schema & default `+20` platform pricing), updated the catalogue-only UAT mirror/sync pipeline (`scripts/fixtures/uat-prod-catalogue-snapshot.json` — strictly zero orders/users — and `scripts/refreshUatCatalogueFromSnapshot.mjs` to apply both updates and creates to 21 products), and wired UAT wipe → clone → poster sync → Projection V3 refresh → Hosting preview into `.github/workflows/deploy-poster-menu-uat-preview.yml`.
- **Outcome:** `tsc -b`, `oxlint` (0 warnings/errors, 169 files), full `vitest` suite (55/55 files, 522 passed, 1 skipped), Production-mode build, and `validateAppCheckBundle.mjs` passed; offline dry-run plans 5 updates + 3 creates = 8 writes (21 products total, idempotent 0 writes on re-run, preserving `Greek 250g. - Original` Grab `159` and all existing `Lineman`/`Grab` prices) with zero Production writes, zero merges, and zero diff on `CustomerOrderPage.tsx` and `firestore.production.rules`.
- **Lesson / Note:** Always verify poster alias mappings and missing items against the real Production backup before applying — Production's `size-s`/`size-m` are distinct bundled-topping items, `กรีกเปล่า 200g.` is split into separate Original and Vanilla documents, and matching created Recommended Menu items by both canonical ID and name prevents duplicates.

## 2026-12-26 | Fix Availability Card Cramped Layout & Text Overlap on iPad (fix/availability-card-layout)
- **What was done:** Changed `.availability-grid` from fixed 3 columns to `repeat(auto-fill, minmax(min(100%, 320px), 1fr))` (2 spacious columns on iPad landscape), constrained `.availability-emoji` to a fixed 44×44px box (`flex-shrink: 0`), removed conflicting `display` rules on `.availability-choice-info`, added `flex: 1 1 0; min-width: 0; overflow-wrap: break-word` to card text containers, pinned `.availability-product-action` and its `.status` pill with `flex-shrink: 0; white-space: nowrap`, added `@media (max-width: 430px)` wrapping, and added a CSS regression test in `scripts/optionGroupCardLayout.test.ts`.
- **Outcome:** `tsc -b`, `oxlint`, full `vitest` suite, Production-mode build, and `validateAppCheckBundle.mjs` passed with zero diff on `CustomerOrderPage.tsx` and `firestore.production.rules`.
- **Lesson / Note:** Always pair `flex: 1 1 0; min-width: 0` on text containers with fixed-width `flex-shrink: 0` icon and action slots inside responsive cards so multi-emoji strings and long Thai product names never overlap status pills.

## 2026-12-26 | Fix Option Group Card Layout Overlap on iPad/Desktop (fix/option-group-card-layout)
- **What was done:** Fixed the CSS cascade bug where `src/catalogue.css` (imported after `staff-ux.css` via `ProductsPage.tsx`) applied a 3-column grid (`grid-template-columns: minmax(0, 1fr) auto auto`) to `.catalogue-group-card`, crushing the header next to choice chips. Switched `.catalogue-group-card` and `.catalogue-group-card.catalogue-group-card-expanded` to a vertical flex stack, grouped status badge and actions cleanly on the right in `OptionGroupManager.tsx`, removed the obsolete mobile grid rule, and added a CSS regression test in `scripts/optionGroupCardLayout.test.ts`.
- **Outcome:** `tsc -b`, `oxlint`, full `vitest` suite, Production-mode build, and `validateAppCheckBundle.mjs` passed with zero diff on `CustomerOrderPage.tsx` and `firestore.production.rules`.
- **Lesson / Note:** Keep container layout rules consistent across `catalogue.css` and `staff-ux.css` because lazy/page-level CSS imports override global CSS rules of equal specificity.

## 2026-12-26 | Cross-Device Staff Browser Image Upload on Spark (feat/staff-browser-image-upload)
- **What was done:** Added client-side 400×400 center-crop WebP/JPEG compression (`src/utils/imageCompressor.ts`), Staff-only `product_images/{productId}` Firestore storage layer with in-memory cache (`src/productImages.ts`), touch-friendly `ProductImageUploadField` in `ProductsPage`, 3-tier `ProductImage` fallback (uploaded → static `.webp` → emoji), and Staff-only Firestore security rules (`validProductImage` ≤ 140,000 chars, O(1) MIME prefix check). Kept `src/pages/CustomerOrderPage.tsx` untouched.
- **Outcome:** `tsc -b`, `oxlint` (0 warnings/errors, 164 files), 53/53 test files (507 passed, 1 skipped), Production-mode build, and bundle isolation checks passed with zero prohibited marker hits and zero hits in the Customer QR chunk.
- **Lesson / Note:** Storing compressed data URLs in a dedicated `product_images` collection keeps `products` and `publicProjection` fast and stays 100% on the Firebase Spark free tier; white-filling the canvas before draw prevents transparent PNGs from turning black on Safari JPEG fallback.

## 2026-12-26 | Staff UX Refresh, DevToolsPage & Staff Static Menu Images (Draft PR — feat/staff-dev-ux-menu-images)
- **What was done:** Closed superseded Draft PR #14, reverted `src/pages/CustomerOrderPage.tsx` to keep Customer QR isolated, merged `main` (`b28c6f1`, preserving PR #30's `act(...)` test fixes), and prepared a Staff-only Draft PR with refreshed Staff UX, PIN-gated `DevToolsPage` (`/dev`), and static Spark-compatible menu images for Staff pages.
- **Outcome:** Full `tsc -b`, `oxlint` (0 warnings/errors), 51/51 test files (494 passed, 1 skipped), Production-mode build, and bundle isolation checks passed with zero diff on `CustomerOrderPage.tsx` and Firebase configs.
- **Lesson / Note:** Keep Customer QR changes strictly isolated from Staff UX PRs and verify Production bundle markers whenever adding new admin/maintenance routes.

## 2026-12-26 | Docs-as-Code Reorganization & Test Hygiene (PR #30)
- **What was done:** Synced docs with `main` (`45dc5e4`), silenced React `act(...)` warnings in `src/customerOrderingOperationsPanel.test.tsx`, and reorganized documentation into `AGENTS.md`, `README.md`, `CURRENT_STATUS.md`, `ROADMAP.md`, and `WORK_LOG.md`.
- **Outcome:** 50/50 test files (485 passed, 1 skipped — emulator-only overflow recovery), `tsc -b`, `oxlint`, and build passed with zero `stderr` warnings; clear Docs-as-Code separation established.
- **Lesson / Note:** Await async mount/settlement updates in React tests and keep historical narratives in `WORK_LOG.md` so `CURRENT_STATUS.md` stays crisp.

## 2026-12-25 | Upgrade GitHub Actions Workflows to Node 24-Native Versions (PR #29)
- **What was done:** Upgraded all 9 workflows in `.github/workflows/` to Node 24-native action versions (`45dc5e4`).
- **Outcome:** Merged cleanly into `main` with zero application or Firebase impact.
- **Lesson / Note:** Keep CI upgrades isolated from feature/deployment PRs for clean Production baseline tracking.

## 2026-12-25 | Post-Launch Configurable Catalogue Hardening (PR #28)
- **What was done:** Added JSON backup/restore v2 (with `optionGroups`/`choices`), fixed availability race conditions, strengthened channel pricing resilience, added UI hints, and tightened public Firestore rules (`1d7662f`).
- **Outcome:** Squash-merged to `main` and deployed to Production `greek-yogert` (Rules run `51746765060`, Hosting run `51746848580`, both `success`).
- **Lesson / Note:** Backup/restore schemas must be updated whenever new Firestore collections are added.

## 2026-12-25 | Configurable Catalogue Workstream Closeout & Rules Path Pin (PR #27)
- **What was done:** Closed the Configurable Catalogue workstream (recording WP-CC-04 dropped per owner decision) and pinned `firebase.json` `firestore.rules` to `firestore.production.rules` (`a254ee6`).
- **Outcome:** Removed risk of falling back to legacy open `firestore.rules`; workstream closed.
- **Lesson / Note:** Pin canonical rules in `firebase.json` immediately upon Production cutover.

## 2026-12-24 | Configurable Catalogue V3 Admin & Production Cutover (PRs #23–#26)
- **What was done:** Delivered Staff CRUD/archive-only lifecycle for `optionGroups` and nested `choices`, channel/Customer-QR surcharge overrides, dry-run mismatch diagnostics, and `plain-granola` fallback compatibility, then executed Production V3 cutover (`061e903`–`66893c9`).
- **Outcome:** Deployed Production Rules (`51576585409`), Projection V3 (`cc3-e618bd0ff3b28490`, 32 atomic writes in `51580104046`, verified idempotent in `51580203768`), and Hosting (`51580308647`); product images/Storage kept out of scope.
- **Lesson / Note:** Pass loaded `optionGroups` through every Staff submit/edit path, run dry-run → apply → idempotency checks, and pin Prettier files to LF in `.gitattributes` on Windows.

## 2026-07-29 | Configurable Catalogue Foundation — WP-CC-01 (PRs #21–#22)
- **What was done:** Built additive option-group models/repositories, legacy Product adapters, Projection/policy V3 with V2 read compatibility and downgrade prevention, trusted confirmation integration, and dry-run migration (`c692d73`, `59d96e6`).
- **Outcome:** Independent exact-head QA and Firestore Emulator Rules tests passed; squash-merged to `main`.
- **Lesson / Note:** Store choices under `optionGroups/{groupId}/choices/{choiceId}` with bounded reads to stay safely under Firestore Rules expression limits.

## 2026-07-20 | Customer QR Production Rollout & Bundle Isolation (PRs #12–#20)
- **What was done:** Added idempotent Production Staff authorization tooling, structurally isolated UAT/rehearsal code from Production bundles (PR #18), configured pnpm Rules deploy, and activated Customer QR on `greek-yogert` (`6334c78`–`6e28459`).
- **Outcome:** Hardened Rules, 6 `READY` composite indexes, Projection V2 (`wp4-8b0ef465982a3b46`), Hosting release `1784536718877000`, 18/18 telemetry assertions, and final manual Production verification passed.
- **Lesson / Note:** Strip UAT/rehearsal modules at build time and verify zero prohibited markers in Production bundles before enabling public intake.

## 2026-07-17 | Isolated UAT App Check Monitoring — Path B (PRs #10–#11)
- **What was done:** Integrated monitoring-only Firebase Web App Check (`ReCaptchaEnterpriseProvider`) strictly bounded to `greek-yogert-customer-uat-2026` and fixed workflow test line endings (`eac7e22`, `e642941`).
- **Outcome:** Automated UAT (`29570356619`), Human UAT (9/9 areas), metrics verification, and exact cleanup passed; Production App Check remains disabled.
- **Lesson / Note:** Gate App Check behind strict environment/project checks so Production-disabled builds remain no-SDK.

## 2026-07-17 | Production Hardening WP4 & WP5 — Abuse Controls & Release Rehearsal (PRs #8–#9)
- **What was done:** Implemented normalized V2 request caps, same-profile cross-tab locking, asymmetric disable/re-enable (`canManageCustomerOrdering`), bounded pagination, 6 indexes (WP4), and isolated `release-rehearsal` + rollback rehearsal (WP5) (`a41cba9`, `f85b7f2`).
- **Outcome:** Full automated/Emulator/browser UAT (`29505898681`, `29517251575`) and Human UAT passed with zero defects; both PRs squash-merged.
- **Lesson / Note:** Coordinate Anonymous Auth bootstrap and submission locks across browser tabs before `writeBatch.commit()` to prevent duplicate concurrent requests.

## 2026-07-14 | Customer QR Foundation & Production Hardening WP1–WP3 (PRs #4–#7)
- **What was done:** Built Customer QR ordering and separated-topping packaging (PR #4), fail-closed Production release isolation (WP1, PR #5), canonical Production security rules and explicit `users/{uid}` Staff authorization (WP2, PR #6), and trusted private-source Staff confirmation with public projection (WP3, PR #7) (`4bd879e`–`851ae86`).
- **Outcome:** All four work packages passed automated, Emulator Rules, and Human UAT gates and were squash-merged to `main`.
- **Lesson / Note:** Recompute pricing, availability, and queue numbers atomically from private Staff-owned data rather than trusting client payloads.
