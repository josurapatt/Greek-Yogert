# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- **Last verified:** 2026-12-30 (Asia/Bangkok)
- **Repository:** `josurapatt/Greek-Yogert`
- **Integrated branch:** `main` (`1b2212a` — PR #56 merged; PR #55 merged; PR #54 merged; PR #52 closed; always verify live `HEAD` via Git)
- **Active PRs:**
  - **PR-R1 Rules Expression Headroom & Schema Parity Draft PR (`fix/rules-expression-headroom-and-schema-parity`):** Refactors `validPublicMenu`/`validProductAssignments` to a two-tier validator (Tier 1 `<= 5` strict; Tier 2 `6..10` compact key allowlist, `groupId`, and min/max bounds) so 10/10 full `optionGroupAssignments` pass under Firestore's 1,000-expression ceiling, adds optional `disabledSource` (`'menu' | 'availability'`) in `src/types.ts` + `src/customerOrder.ts` + `validPublicMenu` to hide menu-discontinued items on `/order`, hardens `validPriceBreakdown`/`validCustomerItem`/`validPublicPromotions` (including `startDate <= endDate`)/`validStaffConfirmation`/`orders`/`counters`/`settings` rules with zero extra batch reads, and syncs `firestore.promotional-uat.rules` 100% byte-for-byte with `firestore.production.rules`. *(Protected files touched: requires explicit owner approval + `Rules → Hosting → Projection V3` deploy order; zero live Production changes yet.)*
- **Expenses & Purchase Tracking Module + Customer QR Hotfixes (`feat/expenses-module`, merged via PR #53 at `80c3f0e`):** Isolated lazy-loaded `/expenses` 3-tab module + `ReportsPage` `รายจ่าย & เทียบยอด` tab, `publicOptionGroups` read limit fix (`20` vs private `21`), Customer QR `pendingSubmission` pre-write deadlock fix, anonymous auth error/retry UI, `rejection-rate` calculation fix, `firestore.promotional-uat.rules` `<= 21` parity sync, and non-weakening 1,000-expression rules refactor.
- **Configurable Catalogue workstream:** Closed (WP-CC-01, 02, 03, 05 complete; WP-CC-04 dropped).
- **Package B (Bundle Split & Performance):** Integrated via PR #48 (`index-*.js` 637.90 kB → 346.96 kB, `index-*.css` 113.93 kB → 39.49 kB for `/order`).
- **Package C (Safe Cleanliness & Dead Code):** Integrated via PR #49 (removed unused deps/assets/dead CSS/code and extracted `src/utils/crossTabLock.ts`).

## Live Environment State

### Production (`greek-yogert`)

- **Hosting:** Deployed and live on `80c3f0e` (run `52470933831`, `HTTP 200` on `/` and `/order`), including Expenses & Purchase Tracking (PR #53), Customer QR hotfixes, Promotional Discount System (PR #38), and V4 UI Redesign Phases V4-0 to V4-3 (PR #40–#43). PR #54 (`a22ece2`) is merged on `main` (verify live Hosting deploy separately before assuming it is live), and PR #55 (`4f3279f`) / PR #56 (`1b2212a`) are merged on `main` (zero Production impact). Draft PR `fix/rules-expression-headroom-and-schema-parity` (PR-R1) has **zero live Production impact** until explicitly approved and deployed (`Rules → Hosting → Projection V3`).
- **Rules, Indexes & Config:** `firebase.json` pinned to `firestore.production.rules` (deployed via `deploy-production-firestore-rules.yml` run `52470805805`, `success`, including `expense_*` rules + `optionGroups` `list <= 21` + non-weakening expression-count refactor); all 6 composite indexes `READY`; 2 explicit Staff authorization documents active.
- **Projection & Catalogue:** Projection V3 active (`granola-flavour`: 12 choices, `toppings`: 14 choices); 21 products synced with WebP poster menu images while preserving existing LINE MAN / Grab prices.
- **Auth & Ordering:** Customer Ordering enabled via capable-Staff runtime control; Anonymous + Email/Password Auth enabled.
- **App Check:** Disabled and unapproved for Production.

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- **Customer Ordering:** Enabled for isolated UAT testing.
- **Hosting Preview:** Automated Hosting-only preview via `.github/workflows/deploy-uat-preview.yml` (zero Firestore rules/data writes; `pr-<N>-preview` channels).
- **App Check (Path B):** Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- **Staff & Test Data:** Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **PR #56 (merged at `1b2212a`):** Added 3 Tier-1 on-demand project skills under `.agents/skills/` (`guarded-production-release`, `playwright-ipad-audit`, `pos-ipad-guardrails`) plus a 1-bullet pointer in `AGENTS.md`. Zero app runtime or Production impact.
- **PR #55 (merged at `4f3279f`):** 3-Model v2 max-token-savings workflow upgrade (`AGENTS.md`, `helium-reviewer.md`, `.agents/run-worker.mjs`, `.agents/check-gate.mjs`, `.agents/render-trace.mjs`, `.gitignore`, `scripts/agentWorkflow.test.ts`). Zero app runtime or Production impact.
- **PR #54 (merged at `a22ece2`):** Post-PR #53 stabilization, hardening, CI/workflow consolidation, maintenance script fixes, and `react-router-dom` `7.18.8` security upgrade (`pnpm audit --prod`: `21 → 14` vulnerabilities).
- **PR #52 (closed):** `chore/uat-baseline-sync` closed without merge on 2026-12-29.
- **PR #53 (merged & live at `80c3f0e`):** Expenses & Purchase Tracking module + Customer QR P0/P1/P2 hotfixes + 1,000-expression rules refactor. Deployed strictly Rules (`52470805805`) → Hosting (`52470933831`), verified `HTTP 200` on `/` and `/order`.
- **PR #50 & PR #51 (merged):** Synced staff `optionGroups` `list <= 21` rule (`fix/option-groups-rules-limit-21`) and added optional per-model token tracking to `.agents/render-trace.mjs` (`chore/trace-token-tracking`).
- **3-Tier Cloud Agentic Workflow (PR #45, PR #46 & Docs Refactor):** Configured Neon (Orchestrator) → DeepSeek free via `opencode` CLI (`opencode/deepseek-v4.1-flash-free`) → `@helium-reviewer` (read-only subagent).
- **V4 UI Redesign (PR #40–#43, merged & live):** V4-0 CSS Foundation (`src/tokens.css`), V4-1 Staff POS Core, V4-2 4-tab Catalogue/Choice Pool/Settings/Dev, and V4-3 Isolated Customer QR redesign + typography overhaul.
- **Promotional Discount System (PR #38, merged & live):** Pure pricing engine (`src/utils/discountPricing.ts`), configurable `แยกท็อปปิ้ง` pricing, iPadOS Safari forced long-polling & coalesced toggles, sanitized public projections, and promoted `firestore.production.rules`.

See [WORK_LOG.md](./WORK_LOG.md) for earlier milestones (PR #32–#37 and prior).

## Pending & Deferred Items

- [ ] Production App Check monitoring registration / enforcement (unapproved, disabled)
- [ ] Cloud Functions, Blaze/billing, and IAM changes (out of scope unless separately approved)
- [ ] Remaining transitive `pnpm audit --prod` advisories (`14` in `firebase`/`xlsx`: `websocket-driver`, `@grpc/grpc-js`, `protobufjs`, `xlsx` — swapping `xlsx` deferred)

## Immediate Next Steps

1. Owner reviews the PR-R1 Draft PR (`fix/rules-expression-headroom-and-schema-parity`); upon explicit approval, merge and deploy strictly in `Rules → Hosting → Projection V3` order (no Production deploy executed yet).
2. Confirm whether PR #54 (`a22ece2`) should be deployed to Production Hosting (zero rules changes) separately or bundled after PR-R1 approval.
