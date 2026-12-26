# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- Last verified: 2026-12-26 (Asia/Bangkok)
- Repository: `josurapatt/Greek-Yogert`
- Integrated branch: `main` (`8e636eb4bf4cfaf5f9e72bf852f4f351156c07a7` — verify actual live `HEAD` before starting new work)
- Active PR: `feat/staff-browser-image-upload` (cross-device Staff browser menu image upload on Spark free tier; `src/pages/CustomerOrderPage.tsx` untouched)
- Closed Draft PR #14: `feature/light-purple-ui-refresh` (`b36f8a8`) — **Closed** (superseded by PR #31)
- Configurable Catalogue workstream: **Closed** (WP-CC-01, WP-CC-02, WP-CC-03, and WP-CC-05 complete / signed off; **WP-CC-04 dropped — won't do** per owner decision)

## Live Environment State

### Production (`greek-yogert`)

- Hosting & Firestore Rules: Deploying PR #31 (Staff UX refresh, `DevToolsPage`) and `feat/staff-browser-image-upload` (Staff-only `product_images/{productId}` browser upload) after merge to `main`. Prior live baseline: PR #28 (`1d7662fe66a274a8413967508040582ca9f892c5`, Rules run [51746765060](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746765060), Hosting run [51746848580](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746848580)).
- Projection & Catalogue: Projection V3 (`cc3-e618bd0ff3b28490`) active with canonical `optionGroups` (`granola-flavour`: 12 choices, `toppings`: 14 choices).
- Rules, Indexes & Config: `firebase.json` pinned to `firestore.production.rules`; all 6 composite indexes `READY`; 2 exact Staff authorization documents active.
- Customer Ordering: Enabled via capable-Staff runtime control with linked audit evidence; Anonymous and Email/Password Authentication enabled.
- App Check: Disabled and unapproved for Production.

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- Customer Ordering: Enabled for isolated UAT testing.
- App Check (Path B): Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- Staff & Test Data: Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **Cross-device Staff image upload (`feat/staff-browser-image-upload`)**: Client-side 400×400 WebP/JPEG compression (`src/utils/imageCompressor.ts`), Staff-only `product_images/{productId}` Firestore layer (`src/productImages.ts`), `ProductImageUploadField` in `ProductsPage`, 3-tier `ProductImage` resolution, and `firestore.production.rules` validation (`CustomerOrderPage.tsx` untouched).
- **PR #31 (`8e636eb`, merged)**: Staff UX refresh, PIN-gated `DevToolsPage` (`/dev`), and Staff-only static menu images (`CustomerOrderPage.tsx` untouched).
- **Draft PR #14 closed**: Closed `feature/light-purple-ui-refresh` as superseded by PR #31.
- **PR #30 (`b28c6f1`, merged)**: Docs-as-Code reorganization (`AGENTS.md`, `README.md`, `CURRENT_STATUS.md`, `ROADMAP.md`, `WORK_LOG.md`) and React `act(...)` test warning cleanup.
- **PR #29 (`45dc5e4`)**: Upgraded all 9 GitHub Actions workflows to Node 24-native versions (CI-only).
- **PR #28 (`1d7662f`)**: Post-launch catalogue hardening (JSON backup/restore v2 with `optionGroups`/`choices`, availability race fix, pricing resilience, UI hints, public rules hardening) deployed to Production.

See [WORK_LOG.md](./WORK_LOG.md) for earlier milestones and lessons learned.

## Pending & Deferred Items

- [ ] Customer QR menu images (`src/pages/CustomerOrderPage.tsx`) — deferred to a separate PR
- [ ] Production App Check monitoring registration / enforcement (unapproved, disabled)
- [ ] Cloud Functions, Blaze/billing, and IAM changes (out of scope unless separately approved)

## Immediate Next Steps

1. Verify live Staff menu photo upload on PC, iPad, or Android after Production Rules & Hosting deploy finishes.
2. Decide whether to open a separate PR for Customer QR menu images or prioritize Production App Check monitoring / another [ROADMAP.md](./ROADMAP.md) workstream.
