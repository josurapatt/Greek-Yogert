# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- **Last verified:** 2026-12-29 (Asia/Bangkok)
- **Repository:** `josurapatt/Greek-Yogert`
- **Integrated branch:** `main` (App/Production baseline `f562ba8` + PR #45–#51; always verify live `HEAD` via Git)
- **Active PRs:** Draft PR #52 (`chore/uat-baseline-sync` — UAT baseline synced 1:1 with Production V4.1) and PR #53 (`feat/expenses-module` — Expenses & Purchase Tracking + Customer QR P0/P1/P2 hotfixes + 1,000-expression rules refactor; all gates green and ready for merge + guarded Production Rules → Hosting release).
- **Expenses & Purchase Tracking Module + Customer QR Hotfixes (`feat/expenses-module`):** Isolated lazy-loaded `/expenses` 3-tab module + `ReportsPage` `รายจ่าย & เทียบยอด` tab (`useExpenses-*.css` 15.52 kB lazy, lazy 3-sheet `.xlsx`, append-only staff-only rules, zero leaks into `index-*.js`/`CustomerOrderingApp-*.js`) combined with `publicOptionGroups` read limit fix (`20` vs private `21`), Customer QR `pendingSubmission` pre-write deadlock fix, anonymous auth error/retry UI, `rejection-rate` calculation fix, `firestore.promotional-uat.rules` `<= 21` parity sync, and non-weakening 1,000-expression rules refactor (`pnpm test`: `72/72` files, `626 passed | 1 skipped`; `pnpm test:rules`: `42/42` passed).
- **Configurable Catalogue workstream:** Closed (WP-CC-01, 02, 03, 05 complete; WP-CC-04 dropped).
- **Package B (Bundle Split & Performance):** Integrated via PR #48 (`index-*.js` 637.90 kB → 346.96 kB, `index-*.css` 113.93 kB → 39.49 kB for `/order`).
- **Package C (Safe Cleanliness & Dead Code):** Integrated via PR #49 (removed unused deps/assets/dead CSS/code and extracted `src/utils/crossTabLock.ts`).

## Live Environment State

### Production (`greek-yogert`)

- **Hosting:** Deployed and live on `f562ba8` (run `52115118524`), including Promotional Discount System (PR #38) and V4 UI Redesign Phases V4-0 to V4-3 (PR #40–#43, including Customer QR menu images via `<ProductImage>` in `CustomerOrderPage.tsx`). Pending PR #53 merge + guarded Rules → Hosting release.
- **Rules, Indexes & Config:** `firebase.json` pinned to `firestore.production.rules` (PR #38 rules + `optionGroups` `list <= 21` synced via PR #50; PR #53 adds `expense_*` rules and non-weakening expression-count refactor pending Rules deploy); all 6 composite indexes `READY`; 2 explicit Staff authorization documents active.
- **Projection & Catalogue:** Projection V3 active (`granola-flavour`: 12 choices, `toppings`: 14 choices); 21 products synced with WebP poster menu images while preserving existing LINE MAN / Grab prices.
- **Auth & Ordering:** Customer Ordering enabled via capable-Staff runtime control; Anonymous + Email/Password Auth enabled.
- **App Check:** Disabled and unapproved for Production.

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- **Customer Ordering:** Enabled for isolated UAT testing.
- **App Check (Path B):** Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- **Staff & Test Data:** Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **PR #50 & PR #51 (merged):** Synced staff `optionGroups` `list <= 21` rule (`fix/option-groups-rules-limit-21`) and added optional per-model token tracking to `.agents/render-trace.mjs` (`chore/trace-token-tracking`).
- **3-Tier Cloud Agentic Workflow (PR #45, PR #46 & Docs Refactor):** Configured Neon (Orchestrator) → DeepSeek free via `opencode` CLI (`opencode/deepseek-v4.1-flash-free`) → `@helium-reviewer` (read-only subagent). Streamlined `AGENTS.md`, extracted domain/security specs to `docs/INVARIANTS.md`, and added zero-token HTML trace visualizer (`.agents/render-trace.mjs`).
- **V4 UI Redesign (PR #40–#43, merged & live):** V4-0 CSS Foundation (`src/tokens.css`), V4-1 Staff POS Core, V4-2 4-tab Catalogue/Choice Pool/Settings/Dev, and V4-3 Isolated Customer QR redesign + 13 Blueprint parity fixes + 8-point UX polish + `IBM Plex Sans Thai` typography overhaul.
- **Promotional Discount System (PR #38, merged & live):** Pure pricing engine (`src/utils/discountPricing.ts`), configurable `แยกท็อปปิ้ง` pricing, iPadOS Safari forced long-polling & coalesced toggles, sanitized public projections, and promoted `firestore.production.rules`.

See [WORK_LOG.md](./WORK_LOG.md) for earlier milestones (PR #32–#37 and prior).

## Pending & Deferred Items

- [ ] Production App Check monitoring registration / enforcement (unapproved, disabled)
- [ ] Cloud Functions, Blaze/billing, and IAM changes (out of scope unless separately approved)
- [ ] Follow-up: add `.catch(() => {})` on `void` write calls in `src/expenses/ExpensesPage.tsx:390,856,1000,1116,1176` (non-blocking `@helium-reviewer` warning)

## Immediate Next Steps

1. Merge PR #53 (`feat/expenses-module`) and execute guarded Production release in strict order: `deploy-production-firestore-rules.yml` → `deploy-firebase.yml` (Hosting-only) + verify `HTTP 200` on `/` and `/order`.
2. Review/close or update Draft PR #52 (`chore/uat-baseline-sync`) as needed (PR #44 is already closed).
