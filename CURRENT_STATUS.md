# GreekYogurtOrderApp — Current Status

This is the current operational snapshot. Git history is authoritative for earlier work-package history.

## Status metadata

- Last verified: 2026-12-26 (Asia/Bangkok)
- Repository: `josurapatt/Greek-Yogert`
- Integrated branch: `main`
- Verified `main` / `origin/main`: `45dc5e4e562dfb56f5c46cf42a477be9f55659fa` (verify actual current `HEAD` before starting new work)
- Configurable Catalogue workstream: **Closed** — Production V3 cutover complete on `greek-yogert` (`cc3-e618bd0ff3b28490`); WP-CC-01, WP-CC-02, WP-CC-03, and WP-CC-05 complete / signed off; **WP-CC-04 dropped (won't do)** per owner decision
- PR [#27 — chore: close out configurable catalogue workstream and fix firebase.json rules path](https://github.com/josurapatt/Greek-Yogert/pull/27) — squash-merged as `a254ee65befda8fefd5fbb3d463b8b1d9a337202` (`firebase.json` pinned to `firestore.production.rules`)
- PR [#28 — fix: post-launch catalogue hardening](https://github.com/josurapatt/Greek-Yogert/pull/28) — squash-merged as `1d7662fe66a274a8413967508040582ca9f892c5` (JSON backup v2 with `optionGroups`/`choices`, availability race, pricing resilience, hints, public rules); deployed to Production `greek-yogert` via `Deploy Production Firestore Rules` run [51746765060](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746765060) (`success`) and `Deploy Greek & More to Firebase` run [51746848580](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746848580) (`success`)
- PR [#29 — chore: upgrade GitHub Actions to Node 24-native versions](https://github.com/josurapatt/Greek-Yogert/pull/29) — squash-merged as `45dc5e4e562dfb56f5c46cf42a477be9f55659fa` (CI-only upgrade across `.github/workflows/*.yml`)
- WP-CC-01 correction PR [#22 — Fix configurable catalogue projection foundation](https://github.com/josurapatt/Greek-Yogert/pull/22) — independently QA-passed and squash-merged into `main` as `59d96e6473d977b01e14db4468d91327aa6904e4`
- Configurable-catalogue planning branch: `feature/configurable-catalogue-workstream-plan`
- Configurable-catalogue planning worktree: `C:\Users\surapat.c\Documents\Our Shop\GreekYogurtOrderApp-configurable-catalogue-plan`
- Other open work: Draft PR #14 remains paused and unchanged at `b36f8a88728115228f8363b4ab7185e1e1ace1a8`
- WP-CC-02 descope validation: 432 tests passed and 1 emulator-only test
  skipped across 44 application files; the skipped proof passed in the dedicated
  26/26 overflow-recovery Emulator run
- WP-CC-02 overflow-correction baseline before this commit: `b2e8be803a74fef99add09de0d94ab08139b6a88`
- Approved WP-CC-02 head before product-image descope: `5efbb7998d0745495d8bd763114617750f4ebda3`
- App Check monitoring work-package base: `15b19caff7a864f7727bfd27466b2f92000648f1`
- App Check implementation commit: `13f78e7558b740eeb641bdb30451574887e08fe5`
- App Check final isolated-UAT implementation baseline: `5ece81786f7f5c8834cf5615627e24b45f30480a`
- App Check approved PR head: `19dc480c8dfbb5ac65d11b61c5a2381cd51e9746`
- App Check squash-merge commit: `eac7e2243a1f485f25987b2fd386d91df683c14e`
- App Check PR: [#10 — Add isolated UAT App Check monitoring](https://github.com/josurapatt/Greek-Yogert/pull/10) — approved, squash-merged, and closed
- App Check decision: Path B approved and complete in isolated UAT; Production registration/release and enforcement remain unapproved and disabled
- WP5 base `main` SHA: `bcac47999734d2dfbb887401908b5423dae8e9b1`
- WP5 approved PR head: `b6825948d63faeee8e67d61bbaf759cfe0461330`
- WP5 squash-merge commit: `f85b7f25f483888e48bc019ab982ee774207f128`
- WP5 PR: [#9 — Full isolated Production release rehearsal](https://github.com/josurapatt/Greek-Yogert/pull/9) — approved, squash-merged, and closed
- WP5 exact-head workflow: [29517251575](https://github.com/josurapatt/Greek-Yogert/actions/runs/29517251575) — successful at the approved PR head
- WP4 final Human-UAT implementation head: `78cfffe524025c4a32ff5dfabdbfdca1d1056e5d`
- WP4 approved PR head: `b69c220b973d537b15dbb05bbd6317e83d192eba`
- WP4 squash-merge commit: `a41cba9cbed8ba9827db5366764fad0df66d8313`
- PR: [#8 — Harden anonymous ordering abuse controls](https://github.com/josurapatt/Greek-Yogert/pull/8) — approved, squash-merged, and closed
- PR state gate: complete
- Production Customer QR status: **Complete and live**; corrected Hosting, Anonymous Authentication, and capable-Staff-enabled Customer Ordering are active

## Configurable catalogue workstream state (2026-07-29)

- Approved architecture and five dependency-ordered Work Packages are recorded
  in `docs/CONFIGURABLE_CATALOGUE_WORKSTREAM.md`.
- Team routing and rotation are recorded in `docs/AI_TEAM_PROTOCOL.md`.
- WP-CC-01 and its F-01/F-02/F-03 correction are merged into `main`. PR #22
  passed independent exact-head QA and was squash-merged as
  `59d96e6473d977b01e14db4468d91327aa6904e4`.
- The additive foundation now contains bounded private/public option-group
  models and repositories, deterministic toppings and granola-flavour
  compatibility groups, legacy Product adapters, selection/label/availability/
  duplicate/limit/pricing helpers, Projection and policy V3 with V2 read
  compatibility and downgrade prevention, private-catalogue trusted
  confirmation, Rules coverage, and a guarded dry-run-default projection
  migration mode.
- WP-CC-02 local implementation adds bounded Staff CRUD and lifecycle controls
  for groups and choices, deterministic stable IDs, archive-only removal, sale
  availability, Product assignments, atomic catalogue/Product/public projection
  writes, and optimistic concurrency rejection. Private group documents contain
  metadata only; each Choice is canonically stored at
  `optionGroups/{groupId}/choices/{choiceId}`, with the path as its immutable
  identity. Existing legacy Product modes and pricing remain supported without
  a destructive migration.
- Product-image upload, metadata, display changes, and Firebase Storage are
  explicitly deferred from WP-CC-02 and PR #23. Existing Product Emoji
  presentation is restored. Product images may be reconsidered later only
  through a separate explicitly approved work package.
- WP-CC-02 per-choice correction validation passed 41 baseline focused tests;
  the final focused catalogue/projection/compatibility run passed 107 tests with
  1 emulator-only skip across 10 files. The complete application run passed 432
  tests with that same skip across 44 files; the dedicated overflow-recovery
  Firestore Emulator run passed 26/26, and the canonical Firestore Rules suite
  passed 26/26 on portable JDK 21. TypeScript, lint, Production build, cumulative
  23-file Prettier 3.6.2 check, 25-file LF check, `git diff --check`, and the
  25-file credential scan passed. The real nested Firestore Rules passed an
  atomic one-group-plus-50-Choice create and a 50-Choice reorder/update proof,
  allowed the 51-document sentinel read, and allowed a direct Staff 51st-Choice
  write for application-side overflow detection. Canonical reads, subscriptions,
  trusted reconstruction, and projection tooling reject 51 Choices with a
  stable error while preserving the last valid subscription catalogue.
- Offline dry-run review fingerprint `cc3-62a7a5c1ee582c6a` was identical
  twice. The empty baseline planned 31 writes, including 18 canonical Choice
  documents, and performed 0; the simulated current baseline planned 0 writes
  and performed 0.
- The pre-merge formatting-only QA correction pins the changed Prettier-supported files
  to LF in `.gitattributes`, preventing Windows `core.autocrlf` from changing a
  clean checkout before Prettier 3.6.2 validation. No application, Rules,
  migration, pricing, projection, authorization, or dependency semantics
  changed.
- Blaze, bucket setup, Storage IAM, service-agent permission, and remote
  Storage UAT are no longer gates for WP-CC-02 or PR #23.
- The optional member-code field is deferred.
- No Firebase project, remote Firebase data, Production, UAT, migration apply,
  deployment, billing, IAM, Cloud Functions, or PR #14 change occurred during
  WP-CC-02 implementation.

## WP-CC-02 Human UAT corrective round (2026-07-31)

- Task `WP-CC-02-UAT-ROUND-2-BLOCKERS-01` continues on Draft PR #23 from
  verified parent `e8740865777a2bbdca054e894150d73aed6d011f`.
- Choice pricing retains the singular `surcharge` as the migration-free
  fallback and adds optional, bounded canonical overrides for the existing
  Staff channels plus the Customer QR pricing context. The public projection
  resolves only the Customer QR effective value into the existing public
  `surcharge` field, keeping legacy public records compatible and the
  50-Choice Rules path below the 1,000-expression limit.
- Assigning Catalogue groups no longer treats the sum of every group maximum
  as Choices already selected. Per-group limits remain enforced, while actual
  Customer selections retain the global maximum of 10.
- Choice status cards now provide direct Thai open/sold-out controls. The
  authoritative Rules policy remains any non-anonymous active Staff account;
  the isolated UAT workflow verifies the two guarded Staff designations
  without adding unrelated capabilities.
- A transient Product/option-group subscription mismatch is contained in the
  Product modal and Customer basket instead of throwing during render. An
  application-level Thai error boundary provides secondary recovery and logs
  developer diagnostics.
- The final focused run passed 172/172 across 14 files; the full application
  run passed 468 tests with the existing overflow-recovery emulator-only test
  skipped across 47 files. Canonical Firestore Rules passed 31/31 on portable
  JDK 21. TypeScript, lint, Production build, 22-file Prettier 3.6.2, 24-file
  LF and credential checks, `git diff --check`, and the runtime
  Product-Image/Storage scan passed.
- Product Image and Firebase Storage remain absent. PR #23 remains Draft,
  WP-CC-03 remains paused, and PR #14 remains untouched.

## WP-CC-02 Human UAT order-submission fix (2026-12-24)

- Manual UAT on the Hosting preview of `595d9bd899180c14e121550c54dc574ff0f0dee8`:
  the owner reported 18 of 19 checks passed; test 17 was blocked because a cart
  using a newly created option group could not be submitted.
- Cause: Staff order submit and edit did not pass the loaded option groups to
  `prepareOrderItems`. Both paths now do, covered by
  `src/catalogueOrderSubmit.test.tsx`.
- Pending: preview rebuild and Manual UAT retest of tests 11, 12, 17 and order
  edit. PR #23 is not approved; no merge or Production action.

## Configurable Catalogue Production cutover (2026-12-24)

- Merged PRs:
  - PR [#23 — Add configurable catalogue administration](https://github.com/josurapatt/Greek-Yogert/pull/23) → squash-merged as `061e903b5a6d2178f97489d4edc4e0846b9dcc8e`
  - PR [#24 — chore: unblock production rollout for wp-cc-02](https://github.com/josurapatt/Greek-Yogert/pull/24) → squash-merged as `9e590783bf80c95aed7569d82a97b175cad32a9a`
  - PR [#25 — chore: report all product catalogue mismatches in dry-run](https://github.com/josurapatt/Greek-Yogert/pull/25) → squash-merged as `05912992571bfe2398ce22c323252bd6a34f5831`
  - PR [#26 — fix: support live plain-granola choices in fallback granola catalogue](https://github.com/josurapatt/Greek-Yogert/pull/26) → squash-merged as `66893c9fc4c8a0d62ed1fc55f498467ad63d7cd8`
- Production `greek-yogert` cutover sequence (all `success`):
  - Step 1 (`rules`): run [51576585409](https://github.com/josurapatt/Greek-Yogert/actions/runs/51576585409) (`9e590783bf80c95aed7569d82a97b175cad32a9a`)
  - Step 2a (`dry-run`): run [51579664322](https://github.com/josurapatt/Greek-Yogert/actions/runs/51579664322) (`66893c9fc4c8a0d62ed1fc55f498467ad63d7cd8`, fingerprint `cc3-e618bd0ff3b28490`, 32 planned writes, 0 stale IDs, `writesPerformed: 0`)
  - Step 2b (`apply`): run [51580104046](https://github.com/josurapatt/Greek-Yogert/actions/runs/51580104046) (`applied: true`, `atomicCommit: "committed"`, `appliedFingerprint: "cc3-e618bd0ff3b28490"`, `writesPerformed: 32`)
  - Step 2c (`idempotency dry-run`): run [51580203768](https://github.com/josurapatt/Greek-Yogert/actions/runs/51580203768) (`writeCount: 0`, `writesPerformed: 0`, `fingerprintMatchesExpected: true`)
  - Step 3 (`Hosting`): run [51580308647](https://github.com/josurapatt/Greek-Yogert/actions/runs/51580308647) (`VITE_CUSTOMER_QR_ENABLED: true`, `--only hosting`)
- Workstream closeout:
  - **WP-CC-01** & **WP-CC-02**: Complete and live in Production.
  - **WP-CC-03** & **WP-CC-05**: Complete / signed off.
  - **WP-CC-04** (Queue quick action & bottom baskets): **Dropped (won't do)** per owner decision.
  - Configurable Catalogue workstream is formally **closed**.
- Security hardening: `firebase.json` now pins `firestore.rules` to `firestore.production.rules` instead of the legacy open `firestore.rules` file.

## Post-launch hardening and CI maintenance (2026-12-25)

- Merged PRs after the Configurable Catalogue V3 cutover:
  - PR [#27 — chore: close out configurable catalogue workstream and fix firebase.json rules path](https://github.com/josurapatt/Greek-Yogert/pull/27) → squash-merged as `a254ee65befda8fefd5fbb3d463b8b1d9a337202` (`firebase.json` pinned to `firestore.production.rules` and workstream closeout docs)
  - PR [#28 — fix: post-launch catalogue hardening](https://github.com/josurapatt/Greek-Yogert/pull/28) → squash-merged as `1d7662fe66a274a8413967508040582ca9f892c5` (JSON backup v2 with `optionGroups` and `choices`, availability race handling, pricing resilience, UI hints, and public rules hardening)
  - PR [#29 — chore: upgrade GitHub Actions to Node 24-native versions](https://github.com/josurapatt/Greek-Yogert/pull/29) → squash-merged as `45dc5e4e562dfb56f5c46cf42a477be9f55659fa` (CI-only upgrade across all 9 workflows in `.github/workflows/`)
- Production `greek-yogert` deployments from `1d7662fe66a274a8413967508040582ca9f892c5` (all `success`):
  - `Deploy Production Firestore Rules`: run [51746765060](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746765060)
  - `Deploy Greek & More to Firebase` (Hosting-only, Customer QR enabled): run [51746848580](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746848580)
- Test hygiene on `docs/sync-status-and-cleanup`: awaited mount refresh and post-action settlement in `src/customerOrderingOperationsPanel.test.tsx` to silence React `act(...)` warnings on `stderr`.

## Production rollout state (2026-07-20)

- Hardened Firestore Rules are active with SHA-256 `331eabc38e385c8a03c3ca9643c01b7b5cf6cf3d1c6e663a50eb6d2ee2d22579`.
- All six approved composite indexes are `READY`.
- Projection V2 was initially migrated at fingerprint `wp4-37375c730dcfa076`. The current operational fingerprint is `wp4-8b0ef465982a3b46` after normal Staff-managed product synchronization. The unchanged schema-v2 algorithm deterministically rebuilt the current private sources, matched all public targets and control state, and planned and performed zero writes.
- Both approved Production Staff authorization documents are exact. Email/Password Authentication remains enabled.
- PR [#18 — Isolate Production bundle environment code](https://github.com/josurapatt/Greek-Yogert/pull/18) was squash-merged as `25c0193a63bb26f019819ec404da1894e4f1c7cd`. The corrected Customer-QR-enabled Production bundle passed strict inspection with zero UAT, rehearsal, Demo/UAT, credential, seed, or App Check SDK markers.
- The prior `users/{uid}` smoke assertion was an ephemeral protected-process helper, not tracked repository code. Its correction passed 4/4 focused cases: own missing authorization `404` accepted as non-Staff, own existing authorization rejected, protected denial accepted, and protected readability rejected.
- Retained corrected Hosting version `edef93d356cbacea` is active as release `1784536718877000`. Its served main asset matches SHA-256 `91090b7a2b3cc59f68e8d7c1b7d3125ed4a6be130fa53e2c4a8df8ec032e0163` with zero prohibited markers. Rollback version `99bd52bcb09ba8e9` remains retained.
- Anonymous Authentication and Email/Password are enabled. Their unrelated configuration remained unchanged during the exact one-field Anonymous update.
- The final telemetry-specific smoke created exactly one temporary Anonymous identity. The minimum public/private/non-Staff checks passed, including five public menu documents, a representative Anonymous denial, a representative non-Staff denial, and the identity's own missing `users/{uid}` returning `404`. Exact deletion was independently verified as user-not-found.
- All 18 individually named telemetry assertions passed with zero failures and zero missing results. Browser console errors, uncaught page errors, and Firebase initialization failures were each zero.
- Authoritative Firestore metadata was identical before and after the final automated telemetry check: Customer requests `0` to `0`, Orders `31` to `31`, counters `2` to `2`, all eight protected namespaces unchanged, and all eleven reviewed namespaces unchanged.
- Customer Ordering is enabled through the reviewed capable-Staff control. The private control, public control, and activation audit have exact linked schemas; the activation reason is present. The user attested that the Production Staff application, activation, and customer `/order` experience were tested successfully. Final human verification: **PASS**.
- The current Projection fingerprint review found two sanitized private product update times paired exactly with public-menu synchronization times. No prior canonical input snapshot was available, but the unchanged algorithm, exact current private/public/control match, zero-write dry run, and committed atomic Staff synchronization path support the accepted content-derived lineage. No Projection write was required during closeout.
- App Check remains disabled and unenforced. No Rules/index redeployment, Projection apply, business-data write, Customer request, Order, counter change, IAM change, or UI-branch action occurred during the final release.

## App Check monitoring work-package state

Path B is approved for implementation and testing only in
`greek-yogert-customer-uat-2026`. The focused branch integrates the Firebase Web
App Check SDK with `ReCaptchaEnterpriseProvider` only when the environment,
project, explicit enable flag, provider, and public Website key all match the
isolated UAT boundary.

The enabled bootstrap runs after Firebase app creation and before
Authentication or Firestore. Runtime diagnostics expose only configured state,
provider, monitoring-only mode, token success/failure, environment, and project
identity. Production-disabled and release-rehearsal builds resolve to a no-SDK
bootstrap. The Production workflow is unchanged.

Local and exact-head workflow validation passed with 268 application tests
across 34 files, including 32 focused App Check and cleanup-policy tests across 7 files, plus 22
canonical Firestore Emulator tests. TypeScript, lint, formatting, JavaScript syntax, workflow actionlint,
Production-disabled, isolated-UAT, and release-rehearsal builds, bundle
inspection, Production-project rejection, diff checks, and repository/changed-
file secret scans passed.

The exact isolated-UAT reCAPTCHA Enterprise Website key and CI debug token
loaded successfully from the `customer-qr-uat` GitHub environment without
being logged or stored in Git. [Final implementation-head workflow 29570356619](https://github.com/josurapatt/Greek-Yogert/actions/runs/29570356619)
passed at implementation baseline `5ece81786f7f5c8834cf5615627e24b45f30480a`.
It validated all three bundle modes, deployed Hosting only to
`greek-yogert-customer-uat-2026`, obtained an App Check token in
monitoring-only mode, completed Customer-to-Staff and ordinary-Staff browser
UAT, uploaded sanitized evidence, and verified automated cleanup. A guarded
two-phase inspection then identified the single Human-UAT request
`2761f714-df68-4e12-b291-ef4ad2cd084f`, item `00`, summary `0`, Order
`20260717-009`, queue `Q009`, and its exact Anonymous identity. Exact cleanup
removed only those temporary records and identity, preserved one bounded request
audit event, left the queue counter untouched, and reverified both designated
Staff. Because the service account intentionally lacks Auth-admin deletion,
the exact hash-bound Anonymous identity was removed through the existing
custom-token/self-delete path after verifying its ID token UID and UAT audience;
no IAM or secret change was made. The final isolated-UAT state is Customer Ordering enabled with zero
unintended temporary Customer requests or Orders.

The failed runs exposed and corrected a shared-harness coupling between
designated Staff and the WP5-only `release-rehearsal` display identity. The
browser harness now requires an explicit isolated artifact identity, keeps the
normal App Check artifact bound to `customer-qr-uat`, keeps WP5 bound to
`release-rehearsal`, restores the isolated intake baseline before a retry, and
accepts only the exact headless reCAPTCHA storage-access and report-only CSP
console messages inside the exact CI debug boundary. All other environment,
project, console, and fail-closed checks remain strict.

Final Human UAT passed all nine reported areas, visible App Check metrics passed,
and no defects are known. Exact-head merge approval remains pending. App Check
remains monitoring-only and every Firebase service remains Unenforced. No
Production resource was accessed or changed.

## WP5 implementation and automated rehearsal state

Production Hardening Work Package 5 implementation, exact-head full isolated Production release rehearsal, rollback rehearsal, final Human UAT, exact-head approval, and squash merge are complete with no known defects. Trusted-mismatch no-write protection and control-audit evidence were accepted from the automated evidence. PR #9 is merged and closed; this does not approve any Production rollout gate.

Implemented and verified:

- A dedicated `release-rehearsal` runtime mode uses the exact isolated-UAT Firebase Web App with Customer QR enabled and Production-like display behavior. The runtime interlock fails Customer QR closed for any project other than `greek-yogert-customer-uat-2026`.
- The dedicated workflow is exact-SHA-, branch-, environment-, credential-project-, Vite-project-, and Firebase-project-bound; it uses only the `customer-qr-uat` GitHub environment and explicitly rejects `greek-yogert`.
- The safeguarded Production workflow remains Hosting-only, manual, and Customer-QR-disabled. WP5 did not invoke it.
- The workflow captures sanitized pre-state; validates designated capable/ordinary Staff accounts without changing passwords or authorization; runs the complete tests and three builds; deploys candidate Rules, six indexes, Projection V2, and Hosting only to isolated UAT; exercises browser/security/authorization controls; rehearses Customer-disabled rollback; restores the byte-identical enabled candidate; and verifies cleanup.
- A deterministic non-secret release manifest records the exact SHA, project, mode, feature state, Rules/index hashes, Projection V2 fingerprint/counts, workflow identity, test summary, deployment scope, rollback bundle hash, and manifest hash.
- The App Check decision is documented in `WP5_RELEASE_REHEARSAL.md`: no enforcement in WP5; Production requires either explicit residual-risk acceptance with staffed shutdown authority or a separately approved staged App Check task. A trusted backend/rate limiter remains the strongest future option but requires a separate architecture/billing decision.

## WP4 implementation state

Production Hardening Work Package 4 implementation, automated isolated UAT, final Human UAT, Customer Requests search-icon recheck, exact-head approval, and squash merge are complete on `main`. No known WP4 defects remain. WP5 automated and Human-UAT evidence is recorded above.

Implemented:

- Balanced Customer-request caps are enforced consistently in the Customer UI, shared TypeScript validation, Firestore Rules, and trusted Staff confirmation. Product-specific limits may be lower; the stricter limit wins.
- Customer payloads reject unknown fields, unsupported values, excessive nesting, oversized arrays, invalid currency precision, and values over the approved limits. Values are rejected rather than truncated or corrected.
- New requests use a bounded normalized parent/child model with exact child reads, while legacy and confirmed requests remain readable and are not rewritten.
- Customer submission uses a stable persisted active-request envelope, same request UUID, ambiguous-result recovery, cross-tab locking, and a five-second cooldown. Cooldown expiry never permits a second normal-UI request while the owned request remains pending.
- Limit attempts now show nearby Thai feedback without removing selections or silently truncating nickname/note input. The Customer can return to the stable owned status route across refresh and same-profile tabs.
- The Customer Ordering control and Operations indicators use a dedicated responsive layout that remains readable at desktop, tablet, and mobile widths.
- Runtime ordering control fails closed for new Customer intake when missing or malformed. Existing Customer status pages and Staff processing remain available.
- Any active non-anonymous Staff user can disable intake. Re-enable requires the server-controlled `canManageCustomerOrdering` capability, explicit confirmation, and a reason. Clients cannot grant or edit that capability.
- Disable and re-enable actions record previous state, new state, acting Staff UID, server timestamp, required reason, and control schema version.
- Balanced operational indicators use bounded queries and Staff dashboard/manual-review evidence. Thresholds do not automatically block Customers and are not represented as guaranteed real-time alerts.
- Staff request views, Queue, History, Reports, backup/export, and monitoring paths are bounded and paginated. Six required Firestore indexes are defined and were deployed only to isolated UAT.
- Projection V2 includes the request policy and operational control in the deterministic fingerprint and preserves atomic dry-run/apply/idempotency behavior.
- Customer QR operational controls now live only at the bottom of Settings under `การควบคุม Customer QR`. The section is collapsed by default, expands and receives focus for `/settings#customer-ordering`, and retains the existing authorization, audit, atomic-write, operational-indicator, and Projection V2 behavior.
- Customer Requests is request-processing only: it provides bounded pending-request status, search, filters, 12-row client pagination over the bounded subscription, details, confirmation, and rejection. It contains no ordering-control or UAT projection-seed action, and existing requests remain processable while intake is disabled.
- Products is the sole Staff UI for product, topping, and separated-packaging availability. The private `settings/toppingAvailability.availability` map is retained as active canonical runtime data, not as a hidden compatibility override: Products writes it transactionally with the public projection and trusted confirmation re-reads it. Historical order snapshots remain unchanged and require no migration.

## Validation evidence

Local validation for the exact implementation content:

- Application tests: 213 passed across 25 files
- Canonical Firestore Emulator tests: 22 passed
- TypeScript: passed
- Lint: passed
- Production-disabled build: passed
- UAT-enabled build: passed
- Prettier 3.6.2: passed for all changed supported files
- Workflow YAML/JSON parsing, Node syntax checks, UAT bundle checks, diff checks, and changed-file secret scan: passed
- Production workflows: unchanged

Projection V2 isolated-UAT evidence:

- [Initial dry run 29382197721](https://github.com/josurapatt/Greek-Yogert/actions/runs/29382197721): fingerprint `wp4-5c4fce122e7d5d4f`, 8 planned writes, 0 performed
- [Reviewed apply 29382254874](https://github.com/josurapatt/Greek-Yogert/actions/runs/29382254874): 8 allowed writes applied atomically
- [Idempotency run 29382293555](https://github.com/josurapatt/Greek-Yogert/actions/runs/29382293555): 0 planned and 0 performed writes
- [Final exact-head dry run 29384022168](https://github.com/josurapatt/Greek-Yogert/actions/runs/29384022168): same fingerprint, all six menus plus availability, policy, and control current; 0 planned and 0 performed writes

Latest final automated isolated UAT:

- [Workflow 29505898681](https://github.com/josurapatt/Greek-Yogert/actions/runs/29505898681) succeeded for the approved final PR head `b69c220b973d537b15dbb05bbd6317e83d192eba`, including exact-source checkout verification, application and Rules tests, isolated-UAT build/deploy, security/control validation, responsive browser rehearsal, and cleanup.
- Desktop, tablet, and mobile browser checks verified the Customer Requests search icon remains centered inside the input, with correct padding, alignment, focus/hover behavior, keyboard navigation, accessible naming, and no overflow.
- Settings collapsed/anchor behavior and desktop/tablet/mobile layouts passed; Customer Requests contained no Operations or projection-seed controls; Products exposed exactly one global packaging control; capable disable/re-enable, maintenance messaging, disabled-intake status access, and Staff processing while disabled passed.
- Security/control rehearsal passed ordinary-Staff disable, ordinary-Staff re-enable denial, capable-Staff re-enable, capability self-grant denial, and missing/malformed-control fail-closed behavior while preserving Customer status and Staff processing.
- Browser rehearsal opened both pages before Anonymous Auth initialization, created one anonymous identity, synchronized both submit handlers at the actual write boundary, waited beyond cooldown, invoked the blocked second submit handler, and kept exactly one request parent, one item document, and one summary document. Both tabs converged on request `26d42c21-864d-4349-9ba7-93fa60a5a04b`, refreshed successfully, and cleared the profile-wide pointer only after terminal confirmation.
- The two preserved failed Human-UAT requests `e93cf4ae-ae6f-4918-8819-c1a26239b0ca` and `8a2e8805-218b-42a5-96d4-8bf443b5dae0` remain pending and have different safe owner references, confirming the concurrent Anonymous-UID initialization race. Each has matching retry ID, item `00`, summary `0`, and consistent ownership metadata. The older preserved-link test is N/A without its original anonymous browser identity; that does not reduce the confirmed same-profile blocker.
- Projection integrity remained fingerprint `wp4-5c4fce122e7d5d4f`. Temporary UAT requests, normalized children, identities, authorization records, and mismatch controls were removed. UAT intake was restored to enabled.
- Read-only UAT diagnostics verified Email/Password enabled and both designated Authentication users remain enabled with the approved capable/ordinary authorization split. No password update was requested, no ephemeral password secret was present, and no password or UID was logged or stored in Git.

Defects found and corrected during rehearsal:

- Fresh submissions no longer perform an ownership-protected read of a nonexistent request before creation; ambiguous recovery still uses exact owned reads without weakening Rules.
- The trusted-mismatch negative control is now temporary and isolated instead of depending on a permanent WP3 request.
- Report export waits for bounded-query readiness before download assertions.
- Human limit tests were silent because disabled boundary controls and input length attributes prevented any explanatory path. Boundary attempts now preserve values and show Thai line/total/option/character feedback and counters.
- The Operations panel inherited a three-column settings-card grid despite having no icon, collapsing content into a narrow column. It now uses a dedicated one-column responsive card/metric layout.
- Successful submission cleared the retry envelope without retaining an active request pointer. The stable request ID now persists through pending status, refresh, same-profile tabs, and transient load failures, and clears only at terminal status.
- The five-second cooldown was the only post-success duplicate guard, and initial Anonymous sign-in could race before local persistence completed, producing different UIDs in two tabs. Auth persistence/bootstrap and submission locks are now browser-profile scoped; an identity change fails closed; the active pointer cannot be replaced; and the pointer plus exact owned request is revalidated while holding the lock immediately before `writeBatch.commit()`.
- Re-enable authorization worked but the capable account and visible proof were unclear. The panel now shows explicit capable/ordinary Thai labels, and the exact isolated-UAT account is designated through guarded admin tooling.
- The final browser failure was a test-harness race against the Operations panel's initial fail-closed render. The rehearsal now waits for the authoritative runtime state and uses non-checkbox action selectors.
- The Customer Requests search icon floated above the input because undefined `sr-only` styling left redundant label spans in normal grid flow. The spans were removed, the existing accessible names were retained, and the icon is now centered deterministically inside the input. Final Human recheck passed.

## WP5 automated release-rehearsal evidence

- [Exact-head workflow 29517251575](https://github.com/josurapatt/Greek-Yogert/actions/runs/29517251575) succeeded at approved PR head `b6825948d63faeee8e67d61bbaf759cfe0461330` and uploaded the sanitized artifact `wp5-isolated-release-rehearsal-b6825948d63faeee8e67d61bbaf759cfe0461330`.
- Application tests: 235 passed across 27 files. Canonical Firestore Emulator tests: 22 passed. Lint, TypeScript, Production-disabled build, ordinary UAT-enabled build, production-like release-rehearsal build, formatting, workflow validation, diff checks, and credential scans passed.
- Canonical Rules SHA-256: `331eabc38e385c8a03c3ca9643c01b7b5cf6cf3d1c6e663a50eb6d2ee2d22579`. Canonical indexes SHA-256: `90e5075281d826511a99bc42433f8c86753455284bfd8eba143f0e242e32e991`. All six required composite indexes were Ready.
- Projection V2 fingerprint remained `wp4-5c4fce122e7d5d4f`. Dry-run planned 0 writes, reviewed apply performed 0 writes because UAT was already current, and the idempotency dry-run planned 0 writes. No forbidden namespace was included.
- The production-like browser rehearsal passed Customer boundary feedback, same-profile two-tab convergence, one normalized request, trusted mismatch no-write, Staff confirmation with mixed payment, Queue, History, Reports, Excel, pagination, responsive Operations/search layouts, and the direct legacy Staff Order flow.
- Existing designated accounts passed capable/ordinary authorization checks. Ordinary Staff disable passed; ordinary re-enable and client self-grant were denied; capable restore passed. Their passwords, designated identities, and authorization documents were not mutated.
- Rollback deployed a Customer-disabled Hosting build while keeping hardened Rules and six indexes active, then restored the exact saved enabled bundle. Rollback bundle SHA-256: `4827d9e36710c99315a9590d4a1781a826d310e08bb88f98c056d77975490c25`.
- Post-restore security passed: public menu readable; private collections, request listing, and another owner's request denied. Final cleanup passed with zero temporary WP5 requests and Orders, Customer Ordering enabled, designated Staff unchanged, both Auth providers ready, and bounded control-audit evidence retained.
- Deterministic release manifest SHA-256: `f76ff2999a12640b6210d7d28866c9b314e1f25d2a7d47edfcb4536c177bd9f0`; downloaded manifest artifact SHA-256: `85ec8774dd61582b486b301fd415a2d794d6629cb3267e92b91f4e00f8ce5cf0`.
- No Production Authentication, IAM, Firestore, Hosting, workflow, API, billing, or business data was accessed or changed.

## WP5 final Human UAT evidence

- Production-like Staff UI/routes, Settings collapse/anchor/Customer QR controls, Products-only availability, and Customer menu consistency: passed.
- Customer request, refresh, same-profile two-tab convergence, mixed-payment confirmation, single Order/queue allocation, Customer status, Queue, History, Reports, Excel, and legacy direct Staff Order: passed.
- Ordinary Staff disable/re-enable denial, capable Staff restore, Thai limits, duplicate prevention, terminal clearing, final enabled state, and cleanup: passed.
- Trusted mismatch no-write protection and audit evidence: automated evidence accepted; additional manual repetition was not required.
- Reported defects: none.

## Environment status

### Isolated Customer QR UAT

- Firebase project: `greek-yogert-customer-uat-2026`
- Customer ordering: enabled
- Projection fingerprint: `wp4-5c4fce122e7d5d4f`
- WP5 production-like automated release rehearsal: passed at approved PR head `b6825948d63faeee8e67d61bbaf759cfe0461330`
- Rollback and exact enabled-candidate restoration: passed
- Final temporary WP5 request/Order counts: 0/0
- WP5 Human UAT: passed with no known defects
- Automated WP4 implementation/security/browser rehearsal: passed
- Corrected automated UAT: passed
- Final Human UAT: passed all 10 functional items
- Customer Requests search-icon Human recheck: passed
- Known defects: none
- App Check monitoring automated isolated UAT: passed at final implementation baseline `5ece81786f7f5c8834cf5615627e24b45f30480a`
- App Check runtime evidence: monitoring-only, token obtained, no token value reported
- App Check metrics: visible and verified
- App Check temporary Customer requests/Orders: 0/0 after exact Human-UAT cleanup; one bounded request audit event preserved
- App Check Human UAT: passed with no known defects

### Production

- Firebase project: `greek-yogert`
- Customer QR Ordering and Configurable Catalogue (Projection V3, `cc3-e618bd0ff3b28490`) are live. Production Rules (run [51746765060](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746765060)) and Customer-QR-enabled Hosting (run [51746848580](https://github.com/josurapatt/Greek-Yogert/actions/runs/51746848580)) run PR #28 post-launch hardening from `1d7662fe66a274a8413967508040582ca9f892c5`.
- Repository `main` baseline is `45dc5e4e562dfb56f5c46cf42a477be9f55659fa` (CI-only Node 24 workflow upgrades in PR #29).
- Hardened canonical Rules, six `READY` indexes, Projection V3 (`cc3-e618bd0ff3b28490`), canonical `optionGroups` (`granola-flavour` with 12 choices and `toppings` with 14 choices), and two exact Staff authorization documents are active.
- Customer Ordering is enabled through the capable-Staff runtime control with linked audit evidence.
- `firebase.json` now points `firestore.rules` to `firestore.production.rules`.
- Customer QR Production rollout, Configurable Catalogue V3 cutover, and post-launch hardening are **complete**. Production App Check registration and enforcement remain unapproved and disabled.

## Remaining deferred scope

- [x] WP-CC-01-CORR-01 independent QA, approval, and merge through PR #22
- [x] WP-CC-01 foundation merged through PR #21 at
      `c692d7388c6e80ac8b644e5aad181d2cab22d313`
- [x] WP-CC-02 catalogue-only descope correction, merge (PR #23), and Production rollout fixes (PRs #24–#26)
- [x] WP-CC-03 ordering integration and QR edit pricing complete / signed off
- [-] WP-CC-04 (Queue quick action & bottom baskets) — **dropped (won't do)** per owner decision
- [x] WP-CC-05 Production V3 cutover complete / signed off (`66893c9fc4c8a0d62ed1fc55f498467ad63d7cd8`, fingerprint `cc3-e618bd0ff3b28490`)
- [x] `firebase.json` updated to point to `firestore.production.rules`
- [x] PR #27 closeout and `firebase.json` rules pin merged (`a254ee65befda8fefd5fbb3d463b8b1d9a337202`)
- [x] PR #28 post-launch catalogue hardening merged (`1d7662fe66a274a8413967508040582ca9f892c5`) and deployed to Production (Rules `51746765060`, Hosting `51746848580`)
- [x] PR #29 GitHub Actions Node 24-native workflow upgrade merged (`45dc5e4e562dfb56f5c46cf42a477be9f55659fa`)
- [ ] Product images deferred to a separate explicitly approved work package

- [x] WP5 implementation and exact-head automated isolated Production release rehearsal complete
- [x] WP5 Human UAT complete with no known defects; trusted mismatch and audit evidence accepted from automation
- [x] PR #9 final documentation head passed all validation and was changed to Ready for Review
- [x] PR #9 received explicit exact-head approval and was squash-merged as `f85b7f25f483888e48bc019ab982ee774207f128`
- [x] App Check Path B implementation, automated isolated UAT, final Human UAT, visible metrics review, and exact temporary-data cleanup complete
- [x] PR #10 received explicit approval at exact head `19dc480c8dfbb5ac65d11b61c5a2381cd51e9746` and was squash-merged as `eac7e2243a1f485f25987b2fd386d91df683c14e`
- [x] Customer QR Production rollout approvals, activation, telemetry, and final manual verification complete
- [ ] Production App Check registration or enforcement remains separately deferred
- [ ] Cloud Functions and billing changes remain unapproved
- [ ] UI Draft PR #14 remains a separate future workstream

## Immediate next action

Configurable Catalogue and post-launch hardening (PRs #27–#29) are complete on
`main` (`45dc5e4e562dfb56f5c46cf42a477be9f55659fa`). Awaiting explicit owner
selection and approval for the next work package (for example, rebasing UI Draft
PR #14, planning Production App Check monitoring, or selecting a planned
`ROADMAP.md` capability), while keeping Cloud Functions, billing, IAM, product
images, and unapproved Production actions out of scope.
