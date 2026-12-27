# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- Last verified: 2026-12-27 (Asia/Bangkok)
- Repository: `josurapatt/Greek-Yogert`
- Integrated branch: `main` (`e36e686b` — PR #40 V4-0 CSS Foundation, PR #41 V4-1 Staff POS Core, & PR #42 V4-2 Catalogue/Settings/Dev merged into `main`, no Production deploy yet; PR #35 & PR #37 promoted and live; PR #38 `feat/promotional-discount-system` rules promoted)
- Active Phase V4-3 (`feat/v4-3-customer-qr`): Isolated Customer QR storefront redesign + **all 13 Group A + Group B V4 Blueprint parity gaps closed** (V4 `ProductModal` with `selectionsByGroup` & Many-to-Many ID fix, LINE MAN/Grab extra toppings unlocked, V4 `คำขอ QR` with inline reject, mobile POS sticky cart bar + drawer, KDS per-cup check-off & `.v4-btn-success`, horizontal hourly chart + persisted exclusions, topping `.switch` on default `เช็คของหมด` tab, zero `window.prompt`/`window.confirm`, Settings counter prefs card, Customer QR walk-in banner + FAB + Cart Sheet). Draft PR #39 (`feat/v4-ui-redesign-mockup`) remains open strictly as V4 blueprint. Final Consolidated UAT Preview targets `greek-yogert-customer-uat-2026` (Hosting-only, channel `v4-final-consolidated-preview`).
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

- **Promotional Discount System (PR #38 — `feat/promotional-discount-system`, Production promotion ready)**: Pure pricing engine (`src/utils/discountPricing.ts`) with store-wide default & per-item/per-topping inheritance/opt-out/override, channel-specific rounding (`Math.ceil` for LINE MAN, `Math.round` for Grab & Walk-in/QR/OpenChat), `Asia/Bangkok` (UTC+7) scheduling, seeded `channelPrices` fallback, strict form validation, immutable order & line-item snapshots, reporting/Excel snapshot integrity, sanitized `publicSettings/promotions` & `publicSettings/packagingPricing` projections (`walkInQr` only), Customer QR strikethrough + promo pricing, iPad-first Staff UI with configurable `แยกท็อปปิ้ง` pricing, iPadOS Safari `experimentalForceLongPolling`, accurate online-timeout vs offline error classification, live-ref projection + single-retry `aborted` handling + targeted product reconciliation, per-product latest-intent toggle coalescer (`src/utils/toggleCoalescer.ts`), source-aware disabled-item sorting (`disabledSource: 'menu' | 'availability'`) with `ปิดการขายจากเมนูหลัก (X รายการ)` divider in both tabs. Approved rules delta (`publicSettings/promotions`, `publicSettings/packagingPricing`, optional customer item promo snapshots) promoted into `firestore.production.rules` (byte-identical to `firestore.promotional-uat.rules`, `firebase.json` pinned to `firestore.production.rules`).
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

1. Merge PR #38 to `main`, then deploy Production strictly in order: Firestore Rules (`deploy-production-firestore-rules.yml`) → Hosting (`deploy-firebase.yml`) → Projection V3 (`project-production-public-data.yml`: `dry-run` → inspect → `apply` → idempotency `dry-run`).
2. Confirm live Production HTTP 200 on `/`, `/order`, and `greek-yogert.firebaseapp.com/`.
