# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- **Last verified:** 2026-12-29 (Asia/Bangkok)
- **Repository:** `josurapatt/Greek-Yogert`
- **Integrated branch:** `main` (App/Production baseline `f562ba8` + PR #45–#51; always verify live `HEAD` via Git)
- **Active PRs:** Draft PR #52 (`chore/uat-baseline-sync` — UAT baseline synced 1:1 with Production V4.1) and Draft PR for Expenses & Purchase Tracking Module (`feat/expenses-module` — pending review; UAT Preview + UAT-only rules deploy, zero Production impact).
- **Expenses & Purchase Tracking Module (`feat/expenses-module`):** Isolated lazy-loaded `/expenses` 3-tab module + `ReportsPage` `รายจ่าย & เทียบยอด` tab with strictly `.v4-exp-*` CSS (`useExpenses-*.css` 15.52 kB lazy), soft-delete-only Firestore repository (single-field queries `<= 100/500/1000`), append-only staff-only rules in `firestore.production.rules` (3/3 emulator expense rules tests pass), lazy 3-sheet `.xlsx` export, zero leaks into `index-*.js`/`CustomerOrderingApp-*.js`, and Playwright clean across `1440×900`, `1024×768`, `390×844`. Note: full `pnpm test:rules` has 3 pre-existing `main` failures (from PR #38) deferred to a separate follow-up PR.
- **Configurable Catalogue workstream:** Closed (WP-CC-01, 02, 03, 05 complete; WP-CC-04 dropped).
- **Package B (Bundle Split & Performance):** `perf/package-b-bundle-split-and-performance` reduced `index-*.js` from 637.90 kB → 346.96 kB and `index-*.css` from 113.93 kB → 39.49 kB for `/order`; integrated via PR #48.
- **Package C (Safe Cleanliness & Dead Code):** `chore/package-c-safe-cleanliness-dead-code` removes unused deps (`date-fns`, `@testing-library/jest-dom`), 4 Vite starter assets, dead/duplicate CSS (`index-*.css` 39.49 kB → 33.04 kB, `StaffApp-*.css` 74.53 kB → 65.61 kB), dead code/exports, and extracts `src/utils/crossTabLock.ts` (keeping `firestore.promotional-uat.rules` and `scripts/cropPosterMenuImages.mjs` untouched); `tsc -b`, `oxlint`, `vitest` (66/66 files, 600 passed | 1 skipped), `vite build`, and `validateAppCheckBundle.mjs --mode production-disabled` pass.

## Live Environment State

### Production (`greek-yogert`)

- **Hosting:** Deployed and live on `f562ba8` (run `52115118524`), including Promotional Discount System (PR #38) and V4 UI Redesign Phases V4-0 to V4-3 (PR #40–#43).
- **Rules, Indexes & Config:** `firebase.json` pinned to `firestore.production.rules` (includes PR #38 approved rules delta + synced staff `optionGroups` `list` `limit <= 21` hotfix); all 6 composite indexes `READY`; 2 explicit Staff authorization documents active.
- **Projection & Catalogue:** Projection V3 active (`granola-flavour`: 12 choices, `toppings`: 14 choices); 21 products synced with WebP poster menu images while preserving existing LINE MAN / Grab prices.
- **Auth & Ordering:** Customer Ordering enabled via capable-Staff runtime control; Anonymous + Email/Password Auth enabled.
- **App Check:** Disabled and unapproved for Production.

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- **Customer Ordering:** Enabled for isolated UAT testing.
- **App Check (Path B):** Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- **Staff & Test Data:** Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **3-Tier Cloud Agentic Workflow (PR #45, PR #46 & Docs Refactor):** Configured Neon (Orchestrator) → DeepSeek free via `opencode` CLI (`opencode/deepseek-v4.1-flash-free`) → `@helium-reviewer` (read-only subagent). Streamlined `AGENTS.md`, extracted domain/security specs to `docs/INVARIANTS.md`, and added zero-token HTML trace visualizer (`.agents/render-trace.mjs`).
- **V4 UI Redesign (PR #40–#43, merged & live):** V4-0 CSS Foundation (`src/tokens.css`), V4-1 Staff POS Core, V4-2 4-tab Catalogue/Choice Pool/Settings/Dev, and V4-3 Isolated Customer QR redesign + 13 Blueprint parity fixes + 8-point UX polish + `IBM Plex Sans Thai` typography overhaul.
- **Promotional Discount System (PR #38, merged & live):** Pure pricing engine (`src/utils/discountPricing.ts`), configurable `แยกท็อปปิ้ง` pricing, iPadOS Safari forced long-polling & coalesced toggles, sanitized public projections, and promoted `firestore.production.rules`.

See [WORK_LOG.md](./WORK_LOG.md) for earlier milestones (PR #32–#37 and prior).

## Pending & Deferred Items

- [ ] Customer QR menu images (`src/pages/CustomerOrderPage.tsx`) — deferred to a separate PR
- [ ] Production App Check monitoring registration / enforcement (unapproved, disabled)
- [ ] Cloud Functions, Blaze/billing, and IAM changes (out of scope unless separately approved)

## Immediate Next Steps

1. Close obsolete Draft PR #44 (`docs/refresh-current-status`) if still open.
2. Ready for the next approved feature or bugfix using the 3-Tier Delegation Workflow in `AGENTS.md`.
