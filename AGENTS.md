# AGENTS.md — GreekYogurtOrderApp

## 1. 3-Tier Delegation Workflow (Neon -> DeepSeek -> Helium)
1. **Plan (Gemini Neon):** Read context, verify Git/PR state, and define exact file scope before coding.
2. **Implement (Size-Based Routing):**
   - **Small tasks (≤2 files & ≤100 changed lines, e.g., hotfixes, minor CSS/copy, comments):** Handle directly with the native Executor (**Gemini Helium**) to avoid delegation overhead. Skip DeepSeek.
   - **Medium/Large tasks (>2 files or >100 changed lines, refactors, multi-file features):** Delegate coding to DeepSeek via OpenCode CLI:
     `opencode run --standalone --auto --model opencode/deepseek-v4.1-flash-free "<plan & file scope>" < /dev/null`
   - After either path, run `npm run build` and `npm run lint` to verify.
3. **Review (Gemini Helium):** Call `@helium-reviewer` subagent once after build passes.
4. **Circuit Breaker:** Stop and report if build fails or reviewer rejects >3 times. Never weaken/delete tests to pass.
5. **Trace Report (Zero-Token HTML):** Before opening/updating a Draft PR, write execution summary to `.agents/run-trace.json` (`{ branch, task, generatedAt, steps: [{ order, model, stage, status, durationSec, inputTokens?, outputTokens?, summary }] }`) and run `node .agents/render-trace.mjs`.
6. **Final Approval (Gemini Neon):** Review final diff and open a Draft PR.

## 2. Reading Order & Docs-as-Code
- **Precedence:** User prompt → `AGENTS.md` → `CURRENT_STATUS.md` → `WORK_LOG.md` → `ROADMAP.md` → `README.md` & code.
- **Before work:** Read `AGENTS.md`, `CURRENT_STATUS.md`, recent `WORK_LOG.md`, `ROADMAP.md`, and verify live Git/GitHub state. Stop and report if docs and repo/GitHub conflict materially.
- **Domain & Security Specs:** If the task touches Auth, Customer QR, Staff Confirmation, Firestore Rules, UAT Seed, or CI/CD secrets, **you MUST read `docs/INVARIANTS.md` first**.
- **Before concluding any task/PR:** Append a concise entry (`What was done`, `Outcome`, `Lesson / Note`) to `WORK_LOG.md` and update `CURRENT_STATUS.md`. Edit `ROADMAP.md` only when explicitly authorized.

## 3. Environments & Production Protection
- **Production (`greek-yogert`):** PROTECTED. Without explicit release approval, NEVER deploy to Production, modify `main`, alter Production Auth/rules/indexes, or read/write/copy Production data. Never infer release permission from passed UAT.
- **Customer QR UAT (`greek-yogert-customer-uat-2026`):** Spark (free tier) only—no Blaze or Cloud Functions without explicit scope change. Must explicitly target `greek-yogert-customer-uat-2026` and fail if missing or equals `greek-yogert`. Uses `firebase.customer-uat.json` + `firestore.production.rules`.

## 4. Development & Git/PR Discipline
- **Code Strategy:** Extend existing code → Integrate → Refactor only if required → Replace only if justified. Do only the approved task; no speculative features or unrelated refactoring.
- **Branching:** One fresh feature branch + one Draft PR per Work Package. Never commit directly to `main`, never force-push, never rewrite pushed history, and never merge Draft PRs or before explicit UAT approval. Verify exact approved head SHA before any release.
- **Isolation:** Keep Customer QR changes separate from unrelated staff-side work. Never commit `.env.local`, secrets, service-account JSON, `node_modules`, `dist`, or local caches.

##
