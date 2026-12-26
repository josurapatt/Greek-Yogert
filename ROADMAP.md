# GreekYogurtOrderApp — Roadmap

Future plans, upcoming candidate workstreams, and open release gates only. For the live operational snapshot, see [CURRENT_STATUS.md](./CURRENT_STATUS.md). For completed milestones and engineering history, see [WORK_LOG.md](./WORK_LOG.md).

## 1. Guiding Approach & Permanent Boundaries

Development follows this incremental order:

```text
Extend
→ Integrate
→ Refactor
→ Replace only when technically justified
```

Permanent boundaries:

- Do not modify `main` without explicit instruction.
- Do not deploy to Production or modify Production Authentication, Firestore rules, indexes, or data without explicit approval.
- Do not enable Production Anonymous Authentication or App Check enforcement automatically.
- Keep Customer QR UAT (`greek-yogert-customer-uat-2026`) and Production (`greek-yogert`) strictly isolated; never copy Production user/order/history data into UAT.
- Remain on Firebase Spark (free tier); do not introduce Cloud Functions, Blaze billing, or paid plans without explicit approval.
- Do not commit secrets or perform unrelated refactoring.
- Continue following [AGENTS.md](./AGENTS.md).

## 2. Candidate Upcoming Workstreams

These items are deferred or awaiting explicit owner prioritization and approval. None are authorized for implementation yet:

- **UI Refresh (Draft PR #14 — `feature/light-purple-ui-refresh`)**: **Closed** — superseded by the Staff UX refresh on `feat/staff-dev-ux-menu-images`.
- **Production App Check Monitoring & Staged Enforcement**: Evaluate registering Production monitoring-only App Check (following the isolated-UAT Path B approach) and decide whether/when to progress to staged Firestore or Auth enforcement.
- **Product Images**: Spark-free browser-based Staff menu photo upload (client-side 400×400 WebP/JPEG compression stored in Staff-only `product_images/{productId}`) and static `.webp` fallback are implemented for **Staff pages first** via `feat/staff-browser-image-upload` (following PR #31). Extending menu images to Customer QR (`CustomerOrderPage.tsx`) remains deferred to a separate explicitly approved PR.

## 3. Planned Future Capability Areas

Broad areas for future prioritization (not approved implementation tasks):

- Reporting and analytics enhancements
- Store operations, queue, and fulfillment improvements
- Customer ordering experience improvements
- Product and availability management enhancements
- Promotions and pricing features
- Data export, backup, and management improvements
- Security, audit, and production hardening

## 4. Open Future Release Gates

- [ ] Production App Check monitoring registration and client release approved
- [ ] Production Cloud Firestore App Check enforcement approved
- [ ] Production Firebase Authentication App Check enforcement approved
- [ ] Separate owner approval for any future Production feature scope, billing/Blaze, or Cloud Functions change

## 5. Roadmap Governance

- Items listed here are not automatically approved for implementation.
- The user remains the authority for prioritization, phase approval, and release approval.
- Update `ROADMAP.md` only when planned direction, candidate workstreams, or open release gates change.
- Record completed work in [WORK_LOG.md](./WORK_LOG.md) and live operational state in [CURRENT_STATUS.md](./CURRENT_STATUS.md).
