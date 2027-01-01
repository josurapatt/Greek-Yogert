# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- **Last verified:** 2027-01-01 (Asia/Bangkok)
- **Repository:** `josurapatt/Greek-Yogert`
- **Integrated branch:** `main` (`d9039dc` — PR #61 / PR-H3b merged & live on Production; PR #60–#54 merged; PR #52 closed; always verify live `HEAD` via Git)
- **Active PRs:**
  - **PR-H4 P2 Cleanup & CI Guardrails Draft PR (`chore/retire-cartpage-dead-css-and-ci-blindspots`):** Hosting/Repo-only cleanup, retired obsolete scripts/workflows, CI/gate/tsconfig blindspot closure, and added unit tests (0 diff on all 5 protected files: `firestore.production.rules`, `firebase.json`, `firebase.production-rules.json`, `ROADMAP.md`, `src/types.ts`) covering `CartPage.tsx` retirement (`/cart` → `/order`) + dead CSS removal (`styles.css`, `channel.css`, `expenses.css`), obsolete WP3–WP4 script/workflow retirement (`wp3BrowserUat.mjs`, 9 obsolete npm scripts: `uat:wp3:diagnose`, `uat:wp3:browser`, `uat:wp3`, `uat:wp4:browser`, `uat:wp4`, `uat:wp4:human-diagnostics`, `uat:wp4:designate-staff`, `uat:wp4:set-ordinary-password`, `uat:wp5:browser` — keeping `uat:wp4:ordinary-staff-browser` active — plus `deploy-customer-qr-uat.yml`, `app-check-monitoring-uat.yml`, updated workflow tests), CI `rules` emulator job + expanded transitive `checkBundleIsolation()` in `.agents/check-gate.mjs` & `ci.yml` + `tsconfig.scripts.json` covering `scripts/*.ts` and `firestore.production.test.ts`, and unit tests for `toggleCoalescer.ts`, `crossTabLock.ts`, and `OrderDetailPage.tsx`. *(Draft PR only; zero live Production changes yet.)*
- **Expenses & Purchase Tracking Module + Customer QR Hotfixes (`feat/expenses-module`, merged via PR #53 at `80c3f0e`):** Isolated lazy-loaded `/expenses` 3-tab module + `ReportsPage` `รายจ่าย & เทียบยอด` tab, `publicOptionGroups` read limit fix (`20` vs private `21`), Customer QR `pendingSubmission` pre-write deadlock fix, anonymous auth error/retry UI, `rejection-rate` calculation fix, `firestore.promotional-uat.rules` `<= 21` parity sync, and non-weakening 1,000-expression rules refactor.
- **Configurable Catalogue workstream:** Closed (WP-CC-01, 02, 03, 05 complete; WP-CC-04 dropped).
- **Package B (Bundle Split & Performance):** Integrated via PR #48 (`index-*.js` 637.90 kB → 346.96 kB, `index-*.css` 113.93 kB → 39.49 kB for `/order`).
- **Package C (Safe Cleanliness & Dead Code):** Integrated via PR #49 (removed unused deps/assets/dead CSS/code and extracted `src/utils/crossTabLock.ts`).

## Live Environment State

### Production (`greek-yogert`)

- **Hosting:** Deployed and live on `d9039dc` (`Deploy Greek & More to Firebase` run `53144104786`, `success`, `2027-01-01T13:19:24Z` → `13:20:45Z`), including PR #61 (PR-H3b), PR #60 (PR-H3a), PR #59 (PR-H2), PR #58 (PR-H1), PR #57 (PR-R1), PR #54, PR #53, PR #38, and V4 UI Redesign Phases V4-0 to V4-3. Draft PR `chore/retire-cartpage-dead-css-and-ci-blindspots` (PR-H4) has **zero live Production impact** until explicitly approved and merged (zero rules/projection changes).
- **Rules, Indexes & Config:** `firebase.json` pinned to `firestore.production.rules`, remains deployed on `74a56e9` (`Deploy Production Firestore Rules` run `52889446504`, `success`, zero rules changes in PR #60 or PR #59; includes two-tier `validProductAssignments`, schema parity, `expense_*` rules, and `optionGroups` `list <= 21`); all 6 composite indexes `READY`; 2 explicit Staff authorization documents active.
- **Projection & Catalogue:** Projection V3 applied on `107398b` (`fingerprint: cc3-75bd3333868b2173`; dry-run `52922010702` `writeCount: 3`, `publicOptionGroupUpdates: ["group-1aj39l3"]` → apply `52922127552` `writesPerformed: 3`, `updatedCount: 1`, `projectionControlUpdated: true`, `atomicCommit: committed` → post-apply verify dry-run `52922235224` `writeCount: 0`; zero projection changes in PR #60 or PR #59); 21 products and 4 option groups (`granola-flavour`, `group-1aj39l3`, `group-yzj3pf`, `toppings`).
- **Auth & Ordering:** Customer Ordering enabled via capable-Staff runtime control; Anonymous + Email/Password Auth enabled.
- **App Check:** Disabled and unapproved for Production.

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- **Customer Ordering:** Enabled for isolated UAT testing.
- **Hosting Preview:** Automated Hosting-only preview via `.github/workflows/deploy-uat-preview.yml` (zero Firestore rules/data writes; `pr-<N>-preview` channels).
- **App Check (Path B):** Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- **Staff & Test Data:** Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **PR #61 (merged & live at `d9039dc`):** PR-H3b ProductModal, Promotions & Reports Accuracy Hardening (head `2b70e7d`, merged `d9039dcbe9c2ab51ea3cf7a86f30a137d4206659` at `2027-01-01T13:19:11Z`). PR checks: CI `53141271552`, UAT Preview `53141271815`. Hosting-only Production release (zero Firestore rules or projection changes): `Deploy Greek & More to Firebase` run `53144104786` (`success`, `2027-01-01T13:19:24Z` → `13:20:45Z`).
- **PR #60 (merged & live at `7e83489`):** PR-H3a iPad Toggles, Customer QR Recovery, Audio & Listener Hardening (head `cd428ba`, merged `7e834893a3040a3c5dc336ccffca3599cb4faf5a`). PR checks: CI `53115708358`, UAT Preview `53115708331`. Hosting-only Production release (zero Firestore rules or projection changes): `Deploy Greek & More to Firebase` run `53116357098` (`success`, `2027-01-01T08:59:56Z` → `09:01:16Z`), HTTP 200 verified on `https://greek-yogert.web.app/`, `https://greek-yogert.web.app/order`, and `https://greek-yogert.firebaseapp.com/`.
- **PR #59 (merged & live at `0382e4e`):** PR-H2 POS & Expenses Hardening (head `0929fef`, merged `2026-12-31T21:24:38Z`). PR checks: CI `53026480786`, UAT Preview `53026480751`. Hosting-only Production release (zero Firestore rules or projection changes): `Deploy Greek & More to Firebase` run `53040828425` (`success`, `2026-12-31T21:25:34Z`).
- **PR #58 (merged & live at `107398b`):** PR-H1 Catalogue, Projection & Backup Safety (head `4b16307`, merged `2026-12-31T07:12:59Z`). PR checks: CI `52897228264`, UAT Preview `52897228299`. Hosting-only Production release + Projection V3 (zero Firestore rules changes): Hosting `52921686100`, Projection V3 dry-run `52922010702` (`fingerprint: cc3-75bd3333868b2173`, `writeCount: 3`, `publicOptionGroupUpdates: ["group-1aj39l3"]`) → apply `52922127552` (`writesPerformed: 3`, `updatedCount: 1`, `projectionControlUpdated: true`, `atomicCommit: committed`) → post-apply verify `52922235224` (`writeCount: 0`).
- **PR #57 (merged & live at `74a56e9`):** PR-R1 Rules Expression Headroom, Schema Parity & UAT Sync (head `b198d60`, merged `2026-12-31T02:51:22Z`). PR checks: CI `52888922730`, UAT Preview `52888922735`. Production release (`Rules → Hosting → Projection V3`): Rules `52889446504`, Hosting `52889542060`, Projection V3 dry-run `52889796108` (`fingerprint: cc3-a6090e6ef74b5738`, `writeCount: 4`) → apply `52889932866` (`writesPerformed: 4`, `atomicCommit: committed`) → post-apply verify `52890044662` (`writeCount: 0`).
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

1. Owner reviews the PR-H4 Draft PR (`chore/retire-cartpage-dead-css-and-ci-blindspots`); upon explicit approval, merge (no Production deploy needed unless hosting cleanup build is desired; zero Firestore rules or projection changes).
2. Confirm remaining deferred items (Production App Check, `xlsx` swap) as separate future work packages.
