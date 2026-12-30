---
name: guarded-production-release
description: >-
  Guides approved Production releases for GreekYogurtOrderApp by enforcing
  explicit owner approval, pre-merge checks, guarded GitHub Actions deployment
  order (rules, hosting, projection), and post-deploy verification. Use only
  when the owner has explicitly approved a Production release of a specific SHA.
---

# Guarded Production Release

## Hard Gate

- Explicit owner release approval is required before any Production action.
- Passed UAT is NEVER release approval.
- Never deploy an unapproved SHA.
- Never mutate Production (`greek-yogert`) from local dev or UAT scripts.
- Customer QR UAT (`greek-yogert-customer-uat-2026`) is strictly separate and Spark-only.

## Pre-Merge Verification

- PR CI (`.github/workflows/ci.yml`, job `verify`) is green.
- UAT Preview (`.github/workflows/deploy-uat-preview.yml`) is green.
- `0` CRLF line endings in changed files.
- `0` secret leaks (never print or commit `.env*`, service-account JSON, or credentials).
- `0` diff on protected files unless explicitly approved:
  `firestore.production.rules`, `firebase.json`, `firebase.production-rules.json`,
  `ROADMAP.md`, `src/types.ts`.

## Merge and Sync `main`

```bash
gh pr ready <N>                                  # only if the PR is Draft
gh pr merge <N> --merge --delete-branch
git checkout main && git pull origin main && git fetch --prune
RELEASE_SHA=$(git rev-parse HEAD)                # must be 40 chars and match approved SHA
test "${#RELEASE_SHA}" -eq 40
```

Confirm `RELEASE_SHA` equals the owner-approved SHA before continuing.

## Strict Deploy Order (GitHub Actions `workflow_dispatch` on `main`)

Target project: `greek-yogert` only. Never target `greek-yogert-customer-uat-2026`.

1. **Firestore Rules FIRST** — only if `firestore.production.rules` changed:
   - Workflow: `.github/workflows/deploy-production-firestore-rules.yml`
   - Inputs: `approved_source_sha=<40-char RELEASE_SHA>`,
     `confirmation=DEPLOY_FIRESTORE_RULES_ONLY`
   - Validates `firebase.production-rules.json` targets `firestore.production.rules` only,
     then deploys with `firebase-tools@15.23.0 --config firebase.production-rules.json
     --only firestore:rules --non-interactive`.
   - Must succeed before Hosting.

2. **Production Hosting**:
   - Workflow: `.github/workflows/deploy-firebase.yml` (no `workflow_dispatch` inputs)
   - Runs `pnpm exec tsc -b && pnpm lint && pnpm test`, then Production build with
     `VITE_APP_ENVIRONMENT=production` and `VITE_CUSTOMER_QR_ENABLED=true`, then
     `firebase-tools@15.23.0 deploy --only hosting --non-interactive`.
   - Must succeed before Projection.

3. **Projection V3** — only if catalogue/schema changed:
   - Workflow: `.github/workflows/project-production-public-data.yml`
   - Dry-run: `approved_source_sha=<RELEASE_SHA>`, `mode=dry-run`,
     `confirmation=DRY_RUN`, `allow_stale_delete=false`.
     Inspect planned writes and copy `expected_fingerprint`.
   - Apply: `approved_source_sha=<RELEASE_SHA>`, `mode=apply`,
     `confirmation=APPLY_PUBLIC_PROJECTION`, `expected_fingerprint=<fingerprint>`,
     `allow_stale_delete=false` (pass `true` ONLY after explicit stale-ID review).
   - Idempotency dry-run: re-run `mode=dry-run`, `confirmation=DRY_RUN`,
     `allow_stale_delete=false`; confirm `0` planned creates/updates/deletes.

## Post-Deploy Verification

- Confirm HTTP 200 on:
  - `https://greek-yogert.web.app/`
  - `https://greek-yogert.web.app/order`
  - `https://greek-yogert.firebaseapp.com/`
- Record `RELEASE_SHA`, GitHub Actions run IDs, and HTTP check results in
  `CURRENT_STATUS.md` and `WORK_LOG.md`.

## Explicit STOP Conditions

Stop and report immediately on any of:

- Missing explicit owner approval.
- `HEAD != approved_source_sha`.
- Project mismatch (`!= greek-yogert` or `== greek-yogert-customer-uat-2026`).
- Firestore rules deploy failure (never proceed to Hosting).
- Unexpected writes/deletes or fingerprint mismatch in projection dry-run.
- Non-zero idempotency dry-run.
- Non-200 live HTTP response.
