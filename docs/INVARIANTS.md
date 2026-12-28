# Project Invariants & Security Boundaries

Read this file whenever a task touches Authentication, Staff Authorization, Customer QR Ordering, Staff Confirmation, Firestore Security Rules, UAT Seed, or CI/CD Secrets.

## 1. Authentication & Staff Authorization
- **Production:** Do not change Production Auth without explicit release approval.
- **Providers:** Anonymous Auth for customer `/order` and status access; Email/Password for staff login.
- **Staff Authorization Schema:** `users/<Firebase Auth UID>` must exist with `role: "staff"` (string) and `active: true` (boolean).
- **Strict Conditions:** Authorized staff must be (1) authenticated, (2) non-anonymous, (3) have `users/{request.auth.uid}`, (4) `role == "staff"`, and (5) `active == true`.
- **Forbidden:** Never authorize staff by email, provider type, or mere authentication. Clients and UAT seed actions must never create, update, or delete `users/{uid}` authorization documents.

## 2. Customer QR Ordering Invariants
- **Routes:** `/order` and `/order/status/:requestId`.
- **UI & Rules:** Direct Thai mobile-first entry without staff login; clearly marked `โหมดทดลอง` in UAT; Storefront pricing/rules only; no channel or payment selector; duplicate toppings follow Storefront rules; sold-out items stay visible, show `หมด`, and are disabled; missing availability keys default to available; revalidate stale unavailable selections before submission without silently deleting/replacing them.
- **Privacy:** Collect only optional nickname and optional note (no phone, email, address, payment proof, or marketing consent).
- **Collection (`customerOrderRequests`):** Starts as `รอร้านยืนยัน` with no queue number, payment method, active order, or confirmed order ID. Snapshots must remain readable if menu/pricing changes later. Status access is limited to the owning anonymous UID.
- **WP4 Invariants:**
  - Schema-V2 requests use one atomic parent/item/summary batch with a stable request ID; never accept partial creation.
  - Legacy/confirmed/historical requests remain readable and must never be rewritten or repriced.
  - Missing/malformed runtime ordering control fails closed only for new Customer intake (status & Staff processing remain available).
  - Any active Staff may disable intake; re-enable requires server-controlled `canManageCustomerOrdering: true` (clients cannot grant it).
  - Bounded/paginated Staff reads must show incompleteness; exports must not present partial data as complete.

## 3. Staff Confirmation Invariants
- **Allowed payment methods:** `สด`, `โอน`, `โครงการ`.
- **Disallowed for Customer QR:** `Platform`, `LINE MAN`, `Grab`.
- **Atomic Confirmation:** Must (1) re-read latest request, (2) verify still pending, (3) require valid staff payment method, (4) assign next daily queue number, (5) create one active queue order, (6) link & update request, and (7) prevent duplicate orders/queues under retries/reloads.
- **Rejection:** Only while pending; creates no active order or queue number; updates customer-visible status; optional short reason.
- **Boundaries:** Never move queue assignment to customer client. No Cloud Functions unless explicitly approved.

## 4. Firestore Security Rules (`firestore.production.rules`)
- Never weaken rules merely to pass a test.
- Unauthenticated users cannot submit requests. Anonymous users access only minimum public menu/availability data.
- Customers can create/read only their own UID's request, cannot list `customerOrderRequests`, cannot modify immutable snapshots or staff fields, and cannot touch counters, active orders, history, reports, users, or private settings.
- Unauthorized Email/Password users have zero staff privileges.

## 5. UAT Data, Seed & CI/CD Secrets
- **UAT Data (`greek-yogert-customer-uat-2026`):** Only minimum non-sensitive config (products, Storefront prices, toppings, granola flavors, availability, public projection, explicit UAT staff auth). Never copy Production users, requests, orders, history, reports, or credentials.
- **Seed Action (`Seed เมนู UAT`):** Explicitly authorized UAT staff only, idempotent, cannot touch `users/{uid}`.
- **GitHub Environment (`customer-qr-uat`):** Uses `CUSTOMER_UAT_FIREBASE_API_KEY`, `CUSTOMER_UAT_FIREBASE_AUTH_DOMAIN`, `CUSTOMER_UAT_FIREBASE_PROJECT_ID`, `CUSTOMER_UAT_FIREBASE_STORAGE_BUCKET`, `CUSTOMER_UAT_FIREBASE_MESSAGING_SENDER_ID`, `CUSTOMER_UAT_FIREBASE_APP_ID`, `CUSTOMER_UAT_FIREBASE_SERVICE_ACCOUNT_JSON`.
- **Workflows:** Never print/commit secrets. Production Hosting workflow remains Hosting-only. Manual Production rules workflow (if used) requires exact approved SHA and `greek-yogert` project only.
