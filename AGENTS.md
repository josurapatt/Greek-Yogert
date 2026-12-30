# AGENTS.md — GreekYogurtOrderApp

## 1. 3-Tier Max-Savings Delegation Workflow (Neon -> Free Workers -> Helium)
1. **Plan (Gemini Neon):** Follow minimal startup reads (Section 2). If exploring `>3` files or large files (`>400` lines), delegate read-only scanning first via `node .agents/run-worker.mjs --mode research "<questions>"` (`opencode --agent plan`, `$0`). Define exact file allowlist (`--allow`) and risk level before coding.
2. **Implement (Free-Worker-First Routing):**
   - **Micro-Edit ONLY (`1 file & ≤15 changed lines`, non-security, e.g., typo/copy/1-line CSS):** Gemini Helium may edit directly.
   - **Firestore Security Rules (`*.rules`):** Always delegate to `@firestore-rules-author` subagent (never Free Worker).
   - **Everything else (`>15 lines` or `>1 file`, features, bugfixes, refactors, unit/component tests, `WORK_LOG.md`/`CURRENT_STATUS.md` updates):** Delegate via:
     `node .agents/run-worker.mjs --mode code --allow "<files>" "<plan & verification>"`
     (Zero-retention fallback chain: `opencode/deepseek-v4.1-flash-free` -> `opencode/hy4-flash-free` -> `openrouter/z-ai/glm-5.3:free`). The worker must run `tsc -b`, `oxlint`, and targeted `vitest` and self-fix up to 2 times before exiting; verbose logs go to `.agents/logs/` and exact tokens auto-record to `.agents/run-trace.json`.
3. **Deterministic Gate (0 Tokens):** Run `node .agents/check-gate.mjs --allow "<files>"` (verifies `0 CRLF`, protected files untouched, scope, zero secret leaks, zero test weakening, `tsc -b`, `oxlint`, `vitest`, Production `vite build`, App Check & Customer QR bundle isolation). If it fails, send the concise error summary back to the Free Worker.
4. **Review (Gemini Helium):** Call `@helium-reviewer` **once** after the 0-token gate passes (fresh read-only context; skip only for non-logic/non-security Micro-Edits `≤15 lines`). If `Critical:` or `Warning:` findings need `>5 lines` to fix, pass the bullets back to the **Free Worker** to fix, then re-run `check-gate.mjs` and re-verify.
5. **Circuit Breaker:** Stop and report if Gate or Reviewer fails `>3` cycles. Never weaken/skip/delete tests to pass.
6. **Trace & Draft PR (Risk-Based Escalation):** Run `node .agents/render-trace.mjs`. For standard tasks, **Gemini Helium** commits, pushes the branch, and opens the Draft PR directly. Escalate to **Gemini Neon** for final diff sign-off ONLY when touching `docs/INVARIANTS.md` boundaries (Auth, Customer QR, Staff Confirmation, Firestore Rules, UAT Seed, CI/CD secrets) or when the Circuit Breaker triggers.

## 2. Reading Order & Context Hygiene
- **Precedence:** User prompt → `AGENTS.md` → `CURRENT_STATUS.md` → `WORK_LOG.md` → `ROADMAP.md` → `README.md` & code.
- **Before work:** Do NOT re-read `AGENTS.md` (already auto-loaded). Read `CURRENT_STATUS.md`, read **ONLY lines `1–20`** of `WORK_LOG.md` unless investigating older history, read `ROADMAP.md` only for new feature scoping or release gates, and verify live Git/GitHub state in one combined command (`git status -sb && git log -n 5 --oneline`). Stop and report if docs and repo/GitHub conflict materially.
- **Domain & Security Specs:** If the task touches Auth, Customer QR, Staff Confirmation, Firestore Rules, UAT Seed, or CI/CD secrets, **you MUST read `docs/INVARIANTS.md` first**.
- **On-Demand Project Skills (`.agents/skills/`):** Load only when relevant — `guarded-production-release` (approved Production deploys), `playwright-ipad-audit` (4-viewport UI/ergonomics audit), `pos-ipad-guardrails` (iPadOS Safari toggles, AudioContext, Customer QR bundle & CSS isolation).
- **Before concluding any task/PR:** Append a concise entry (`What was done`, `Outcome`, `Lesson / Note`) to `WORK_LOG.md` and update `CURRENT_STATUS.md` (drafting may be delegated to Free Worker). Edit `ROADMAP.md` only when explicitly authorized.

## 3. Environments & Production Protection
- **Production (`greek-yogert`):** PROTECTED. Without explicit release approval, NEVER deploy to Production, modify `main`, alter Production Auth/rules/indexes, or read/write/copy Production data. Never infer release permission from passed UAT.
- **Customer QR UAT (`greek-yogert-customer-uat-2026`):** Spark (free tier) only—no Blaze or Cloud Functions without explicit scope change. Must explicitly target `greek-yogert-customer-uat-2026` and fail if missing or equals `greek-yogert`. Uses `firebase.customer-uat.json` + `firestore.production.rules`.

## 4. Development & Git/PR Discipline
- **Code Strategy:** Extend existing code → Integrate → Refactor only if required → Replace only if justified. Do only the approved task; no speculative features or unrelated refactoring.
- **Branching:** One fresh feature branch + one Draft PR per Work Package. Never commit directly to `main`, never force-push, never rewrite pushed history, and never merge Draft PRs or before explicit UAT approval. Verify exact approved head SHA before any release.
- **Isolation:** Keep Customer QR changes separate from unrelated staff-side work. Never commit `.env.local`, secrets, service-account JSON, `node_modules`, `dist`, or local caches.
