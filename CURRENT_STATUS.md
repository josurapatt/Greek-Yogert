# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- Last verified: 2026-12-28 (Asia/Bangkok)
- Repository: `josurapatt/Greek-Yogert`
- Verified implementation baseline on `main`: `f562ba8` (`f562ba87f150c5ee6996f6d43502ba6bfb424be9` — `Merge pull request #43`; always verify actual current `HEAD` via Git/GitHub before starting new work)
- Pull Requests (prior to this docs refresh): `0` open PRs — PR #38 (`feat/promotional-discount-system`), PR #40 (V4-0 CSS Foundation), PR #41 (V4-1 Staff POS Core), PR #42 (V4-2 Catalogue/Settings/Dev), and PR #43 (V4-3 Isolated Customer QR + Parity + Polish + Typography) are all **Merged**; Draft PR #39 (`feat/v4-ui-redesign-mockup`) and Draft PR #14 (`feature/light-purple-ui-refresh`) are **Closed**
- Configurable Catalogue workstream: **Closed** (WP-CC-01, WP-CC-02, WP-CC-03, and WP-CC-05 complete / signed off; **WP-CC-04 dropped — won't do** per owner decision)

## Live Environment State

### Production (`greek-yogert`)

- Hosting: Live at `f562ba8` (`f562ba87f150c5ee6996f6d43502ba6bfb424be9`, `Deploy Greek & More to Firebase` run [52115118524](https://github.com/josurapatt/Greek-Yogert/actions/runs/52115118524), `success`) — includes V4 UI Redesign Phases V4-0 through V4-3 (PRs #40–#43), Promotional Discount System (PR #38), and Poster Menu Images (PR #35).
- Firestore Rules: Live at `f16e2ac` (`f16e2ac3f986d68630c5f7b35a3ef1531153f4b9`, `deploy-production-firestore-rules.yml` run [52059731586](https://github.com/josurapatt/Greek-Yogert/actions/runs/52059731586), `success`) — includes PR #38 rules promotion (`publicSettings/promotions`, `publicSettings/packagingPricing`, optional customer item promo snapshots); `firestore.production.rules` and `firebase.json` are unchanged between `f16e2ac` and `f562ba8`.
- Projection & Catalogue: Poster catalogue sync completed at `ee2f3f4` (`sync-production-poster-catalogue.yml` runs [51990647456](https://github.com/josurapatt/Greek-Yogert/actions/runs/51990647456), [51990781269](https://github.com/josurapatt/Greek-Yogert/actions/runs/51990781269), [51990865577](https://github.com/josurapatt/Greek-Yogert/actions/runs/51990865577) — 21 products total, preserving existing `Lineman`/`Grab` prices including `product-1797421881561` Grab `159`); Production Projection V3 refreshed at `f16e2ac` (`project-production-public-data.yml` runs [52059914497](https://github.com/josurapatt/Greek-Yogert/actions/runs/52059914497), [52060039627](https://github.com/josurapatt/Greek-Yogert/actions/runs/52060039627), [52060109052](https://github.com/josurapatt/Greek-Yogert/actions/runs/52060109052), all `success`).
- Rules, Indexes & Config: `firebase.json` pinned to `firestore.production.rules`; all 6 composite indexes `READY`; 2 exact Staff authorization documents active.
- Customer Ordering: Enabled via capable-Staff runtime control with linked audit evidence; Anonymous and Email/Password Authentication enabled.
- App Check: Disabled and unapproved for Production.

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- Customer Ordering: Enabled for isolated UAT testing.
- Latest V4 Consolidated Hosting Preview: `Deploy V4 Final Consolidated UAT preview` run [52112039457](https://github.com/josurapatt/Greek-Yogert/actions/runs/52112039457) (`success`, `fd3edf5`, channel `v4-final-consolidated-preview`).
- App Check (Path B): Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- Staff & Test Data: Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **V4 UI Redesign Rollout — Phases V4-0 through V4-3 (PRs #40, #41, #42, #43 — merged into `main` at `f562ba8`, Production Hosting live via run `52115118524`)**: CSS foundation & design tokens (`src/tokens.css`, PR #40); Staff POS Core split-pane POS, KDS queue, Cash Change modal, History & Reports GP/VAT payout card (PR #41); 4-tab Staff Catalogue, Choice Pool, drag/pointer reorder, Settings & Dev polish (PR #42); isolated Customer QR storefront redesign with static `.webp` poster images (`ProductImage`), all 13 Group A + Group B Blueprint parity gaps closed, 8-point ergonomics/visual polish pass, and unified `IBM Plex Sans Thai` typography overhaul (PR #43). Draft PR #39 (`feat/v4-ui-redesign-mockup`) closed after migration completed; `firestore.production.rules` and `firebase.json` untouched.
- **Promotional Discount System (PR #38 — merged into `main` at `f16e2ac`, live on Production Rules `52059731586`, Hosting `52059787967`, Projection V3 `52059914497`–`52060109052`)**: Pure pricing engine (`src/utils/discountPricing.ts`) with store-wide default & per-item/per-topping inheritance/opt-out/override, channel-specific rounding, `Asia/Bangkok` scheduling, configurable `แยกท็อปปิ้ง` per-channel pricing, sanitized `publicSettings/promotions` & `publicSettings/packagingPricing` projections (`walkInQr` only), iPadOS Safari forced long-polling & per-ID coalesced toggles (`src/utils/toggleCoalescer.ts`), and promoted Production rules delta.
- **Poster Menu Images & Production Catalogue Sync (PR #35 `dbfb1e3` & PR #37 `ee2f3f4` — merged & live)**: 13 cropped `400×400` WebP thumbnails (`src/menuImages.ts`), guarded `sync-production-poster-catalogue.yml` workflow preserving live & seeded `Lineman`/`Grab` prices (runs `51990647456`–`51990865577`, 21 products total), and Production Hosting/Projection refresh.

See [WORK_LOG.md](./WORK_LOG.md) for earlier milestones (PR #32–#36 and prior) and lessons learned.

## Pending & Deferred Items

- [ ] Browser-uploaded Staff menu images (`product_images/{productId}`) on Customer QR — remains Staff-only per Firestore rules unless separately approved (static `.webp` poster images are already rendered on Customer QR via PR #43)
- [ ] Production App Check monitoring registration / enforcement (unapproved, disabled)
- [ ] Cloud Functions, Blaze/billing, and IAM changes (out of scope unless separately approved)

## Immediate Next Steps

1. Review and approve/merge the status-documentation refresh PR (`docs/refresh-current-status`).
2. Await explicit owner prioritization for the next approved Work Package (see [ROADMAP.md](./ROADMAP.md); no candidate item is authorized for implementation without explicit approval).
