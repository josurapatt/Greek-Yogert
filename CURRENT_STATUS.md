# GreekYogurtOrderApp — Current Status

Current operational snapshot only. For completed milestones and lessons learned, see [WORK_LOG.md](./WORK_LOG.md). For future plans and open release gates, see [ROADMAP.md](./ROADMAP.md).

## Operational Snapshot

- Last verified: 2026-12-26 (Asia/Bangkok)
- Repository: `josurapatt/Greek-Yogert`
- Integrated branch: `main` (`45dc5e4e562dfb56f5c46cf42a477be9f55659fa` — verify actual live `HEAD` before starting new work)
- Active Draft PR: [#30 — docs: ปรับเอกสารสถานะ/Roadmap/README ให้ตรงกับ main และแก้ act() warning](https://github.com/josurapatt/Greek-Yogert/pull/30) on `docs/sync-status-and-cleanup`
- Paused Draft PR: UI PR #14 (`feature/light-purple-ui-refresh`, unchanged at `b36f8a88728115228f8363b4ab7185e1e1ace1a8`)
- Configurable Catalogue workstream: **Closed** (WP-CC-01, WP-CC-02, WP-CC-03, and WP-CC-05 complete / signed off; **WP-CC-04 dropped — won't do** per owner decision)

## Live Environment State

### Production (`greek-yogert`)

- Hosting & Firestore Rules: Running PR #28 post-launch hardening from `1d7662fe66a274a8413967508040582ca9f892c5` (`Deploy Production Firestore Rules` run [51746765060](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746765060), `Deploy Greek & More to Firebase` run [51746848580](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746848580)).
- Projection & Catalogue: Projection V3 (`cc3-e618bd0ff3b28490`) active with canonical `optionGroups` (`granola-flavour`: 12 choices, `toppings`: 14 choices).
- Rules, Indexes & Config: `firebase.json` pinned to `firestore.production.rules`; all 6 composite indexes `READY`; 2 exact Staff authorization documents active.
- Customer Ordering: Enabled via capable-Staff runtime control with linked audit evidence; Anonymous and Email/Password Authentication enabled.
- App Check: Disabled and unapproved for Production.
- Repository `main` baseline: `45dc5e4e562dfb56f5c46cf42a477be9f55659fa` (CI-only Node 24 workflow upgrades from PR #29).

### Isolated Customer QR UAT (`greek-yogert-customer-uat-2026`)

- Customer Ordering: Enabled for isolated UAT testing.
- App Check (Path B): Monitoring-only (`ReCaptchaEnterpriseProvider`, unenforced).
- Staff & Test Data: Designated capable/ordinary Staff accounts active; zero unintended temporary test requests or orders.

## Recently Completed

- **PR #30 (Draft, `docs/sync-status-and-cleanup`)**: Synced documentation with `main`, silenced React `act(...)` warnings in `src/customerOrderingOperationsPanel.test.tsx`, and reorganized documentation into Docs-as-Code structure (`AGENTS.md`, `README.md`, `CURRENT_STATUS.md`, `ROADMAP.md`, `WORK_LOG.md`).
- **PR #29 (`45dc5e4`)**: Upgraded all 9 GitHub Actions workflows to Node 24-native versions (CI-only).
- **PR #28 (`1d7662f`)**: Post-launch catalogue hardening (JSON backup/restore v2 with `optionGroups`/`choices`, availability race fix, pricing resilience, UI hints, public rules hardening) deployed to Production.
- **PR #27 (`a254ee6`)**: Closed out Configurable Catalogue workstream and pinned `firebase.json` to `firestore.production.rules`.
- **PRs #23–#26 (`061e903`–`66893c9`)**: Delivered Configurable Catalogue V3 admin UI and completed Production V3 cutover (`cc3-e618bd0ff3b28490`).

See [WORK_LOG.md](./WORK_LOG.md) for earlier milestones and lessons learned.

## Pending & Deferred Items

- [ ] Draft PR #30 (`docs/sync-status-and-cleanup`) owner review and merge approval
- [ ] UI Draft PR #14 (`feature/light-purple-ui-refresh`, paused at `b36f8a88728115228f8363b4ab7185e1e1ace1a8`) rebase/review decision
- [ ] Production App Check monitoring registration / enforcement (unapproved, disabled)
- [ ] Product images work package (deferred; requires separate approval)
- [ ] Cloud Functions, Blaze/billing, and IAM changes (out of scope unless separately approved)

## Immediate Next Steps

1. Review and approve/merge Draft PR #30 (`docs/sync-status-and-cleanup`).
2. Await explicit owner selection and approval for the next work package (for example, rebasing UI Draft PR #14, planning Production App Check monitoring, or selecting a candidate item from [ROADMAP.md](./ROADMAP.md)).
