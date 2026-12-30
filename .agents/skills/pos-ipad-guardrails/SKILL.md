---
name: pos-ipad-guardrails
description: >-
  Enforces GreekYogurtOrderApp POS and iPadOS Safari reliability guardrails
  covering toggle coalescing, Firestore long polling, AudioContext reuse,
  Customer QR bundle isolation, and CSS cascade/z-index rules. Use when editing
  store, ProductsPage, ProductModal, POS preferences, Firebase init, or shared
  stylesheets.
---

# POS iPad Guardrails

## Scope

Any change touching `src/store.tsx`, `src/pages/ProductsPage.tsx`,
`src/components/ProductModal.tsx`, `src/utils/posPreferences.ts`,
`src/firebase.ts`, or stylesheets (`src/tokens.css`, `src/styles.css`,
`src/product-modal.css`, `src/customer.css`, `src/staff-*.css`).

## iPadOS Safari Toggle Reliability

- Never re-introduce per-group `transaction.get` loops in toggle writes.
- Preserve `createToggleCoalescer` (`src/utils/toggleCoalescer.ts`, used as
  `coalescerRef` in `src/pages/ProductsPage.tsx`).
- Preserve `catalogueWriteQueueRef` (`createSerialQueue()` in `src/store.tsx`).
- Preserve `experimentalForceLongPolling: true` in `createFirestore()`
  (`src/firebase.ts`), gated by `isAppleTouchSafari()` detecting
  `Macintosh` + `maxTouchPoints > 1`; other platforms use
  `experimentalAutoDetectLongPolling: true`.
- Preserve `.switch` CSS in `src/staff-ux.css` (`min-width: 48px`,
  `min-height: 44px`, `touch-action: manipulation`, `input` at `z-index: 2`
  with `opacity: 0` over visual `span` at `z-index: 1` with
  `pointer-events: none`).
- Never re-add `.switch` into `src/styles.css`; this is enforced by
  `scripts/cssFoundationGuardrails.test.ts`.

## AudioContext Reuse

- Keep a single module-level `notificationAudioContext` in
  `src/utils/posPreferences.ts` inside `playNotificationBeep()`.
- Resume it if suspended and recreate only when missing or closed; this prevents
  iPadOS Safari audio cutoff mid-shift.

## Customer QR (`/order`) Bundle Isolation

- `src/components/ProductModal.tsx` is shared with
  `src/pages/CustomerOrderPage.tsx` and `src/pages/OrderPage.tsx`.
- NEVER import Staff-only modules directly into `ProductModal.tsx` or
  `CustomerOrderPage.tsx`:
  - `src/store.tsx`
  - `src/utils/posPreferences.ts`
  - staff subscriptions/uploads from `src/productImages.ts` such as
    `subscribeProductImages` or `ProductImageUploadField`
  - `src/pages/DevToolsPage.tsx`
  - `src/expenses/*`
  - `xlsx`
- Read-only image display stays isolated in `src/components/ProductImage.tsx`
  (uses `useProductImage` from `src/productImages.ts`).
- Bundle leak checks are enforced by `.agents/check-gate.mjs` on
  `CustomerOrderingApp-*.js` and `index-*.js`.

## CSS Safety

- Keep `src/tokens.css` -> `src/styles.css` -> `src/product-modal.css` ->
  `src/customer.css` loaded globally in `src/main.tsx` in that exact cascade
  order so `/order` retains design tokens and shared `ProductModal`
  (`.v4-backdrop`, `.v4-modal*`) styles.
- Keep Staff-only CSS lazy-loaded exclusively in `src/StaffApp.tsx`
  (`channel.css`, `catalogue.css`, `staff-ux.css`, `report.css`,
  `staff-pos-v4.css`, `staff-catalogue-v4.css`).
- `CustomerOrderingApp.tsx` imports no CSS.
- Preserve z-index hierarchy: `--z-sticky: 10`,
  `.v4-cart-backdrop: 80` < `.v4-pos-cart-pane: 81` < `--z-modal: 100` <
  `--z-toast: 200`.
- Use existing `src/tokens.css` variables and avoid duplicate `:root` in
  `src/styles.css`.

## Verification Commands

```bash
pnpm test -- src/availabilityToggleReliability.test.tsx src/utils/posPreferences.beep.test.ts scripts/cssFoundationGuardrails.test.ts
node .agents/check-gate.mjs --allow "<files>"
```
