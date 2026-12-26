# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- Last verified: 2026-12-26 (Asia/Bangkok)
- Repository: `josurapatt/Greek-Yogert`
- Integrated branch: `main` (`dbfc4fd56993d403f67c47dec60224035381878e` — verify actual live `HEAD` before starting new work)
- Active PR: `fix/availability-card-layout` (widens `.availability-grid` and eliminates `.availability-card` text overlap on iPad landscape; `CustomerOrderPage.tsx` and `firestore.production.rules` untouched)
- Closed Draft PR #14: `feature/light-purple-ui-refresh` (`b36f8a8`) — **Closed** (superseded by PR #31)
- Configurable Catalogue workstream: **Closed** (WP-CC-01, WP-CC-02, WP-CC-03, and WP-CC-05 complete / signed off; **WP-CC-04 dropped — won't do** per owner decision)

## Live Environment State

### Production (`greek-yogert`)

- Hosting & Firestore Rules: Live at PR #33 (`dbfc4fd56993d403f67c47dec60224035381878e`, Hosting run [51946261832](https://github.com/josurapatt/Greek-Yogert/actions/runs/51946261832)) with PR #32 Rules ([51943225754](https://github.com/josurapatt/Greek-Yogert/actions/runs/51943225754)). Includes PR #31 Staff UX refresh & `DevToolsPage`, PR #32 cross-device Staff browser menu image upload (`product_images/{productId}`), and PR #33 option group card layout fix.
- Pending Hosting redeploy: `fix/availability-card-layout` Hosting-only deploy right after merge to `main`.
- Projection & Catalogue: Projection V3 (`cc3-e618bd0ff3b28490`) active with canonical `optionGroups` (`granola-flavour`: 12 choices, `toppings`: 14 choices).
- Rules, Indexes & Config: `firebase.json` pinned to `firestore.production.rules`; all 6 composite indexes `READY`; 2 exact Staff authorization documents active.
- Customer Ordering: Enabled via capable-Staff runtime control with linked audit evidence; Anonymous and Email/Password Authentication enabled.
- App Check: Disabled and unapproved for Production.

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- Customer Ordering: Enabled for isolated UAT testing.
- App Check (Path B): Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- Staff & Test Data: Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **Availability card layout fix (`fix/availability-card-layout`)**: Widened `.availability-grid` to `repeat(auto-fill, minmax(min(100%, 320px), 1fr))`, fixed `.availability-emoji` at 44×44px, and prevented text overlap behind status pills in `.availability-card`.
- **PR #33 (`dbfc4fd`, merged & live)**: Fixed CSS cascade override between `catalogue.css` and `staff-ux.css` on `.catalogue-group-card` (Hosting run `51946261832`).
- **PR #32 (`667219c`, merged & live)**: Spark-free cross-device Staff browser menu image upload (`product_images/{productId}`, 400×400 WebP/JPEG compression, `ProductImageUploadField`, 3-tier `ProductImage`, Staff-only Rules) deployed to Production (Rules `51943225754`, Hosting `51943327427`).
- **PR #31 (`8e636eb`, merged & live)**: Staff UX refresh, PIN-gated `DevToolsPage` (`/dev`), and Staff-only static menu images (`CustomerOrderPage.tsx` untouched).

See [WORK_LOG.md](./WORK_LOG.md) for earlier milestones and lessons learned.

## Pending & Deferred Items

- [ ] Customer QR menu images (`src/pages/CustomerOrderPage.tsx`) — deferred to a separate PR
- [ ] Production App Check monitoring registration / enforcement (unapproved, disabled)
- [ ] Cloud Functions, Blaze/billing, and IAM changes (out of scope unless separately approved)

## Immediate Next Steps

1. Verify the **เปิด/ปิดขาย** tab layout on iPad landscape at `https://greek-yogert.firebaseapp.com/` after Hosting deploy completes.
2. Decide whether to open a separate PR for Customer QR menu images or prioritize Production App Check monitoring / another [ROADMAP.md](./ROADMAP.md) workstream.
