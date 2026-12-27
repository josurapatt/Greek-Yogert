# Greek & More POS — V4 UI Redesign Mockup Iteration Log

Persistent autonomous iteration memory for `feat/v4-ui-redesign-mockup`. Read before every new iteration to prevent repeating fixes or recycling observations.

---

## Iteration 1 — Full V4 Architecture, V3 Parity & Initial Empirical Audit (2026-12-27)
- **What was built / changed:**
  - Mounted isolated lazy route `/v4-mockup` and `/v4-mockup/*` in `src/App.tsx` (before Staff auth gate, zero Firebase initialization, zero impact on Production V3 routes or Customer QR bundle).
  - Created `src/v4-mockup/mockData.ts` mirroring all **21 Production V3 products** (PR #35 canonical names & Walk-in prices, strictly preserving `product-1797421881561` Grab `159` and `apple-ohlala` `69/89/89`), **2 Option Groups V3** (`granola-flavour` 12 choices, `toppings` 14 choices), active store-wide 10% promo + per-item override (`Berry Shine` -15฿) + opt-out (`Greek 1 Scoop`), configurable `แยกท็อปปิ้ง` pricing (`0/5/5`), 4 active KDS orders, 2 pending QR requests, and 10 completed/cancelled History snapshots.
  - Built `src/v4-mockup/mockContext.ts`, `src/v4-mockup/mockStore.tsx`, and scoped `src/v4-mockup/v4-mockup.css` (all rules under `.v4-root`, light-mode pastel-lavender café aesthetic `#f7f5fb` / `#7161ad` / `#57468f`, `>= 44px` tap targets, iPadOS-safe `.v4-switch` with `z-index: 2` input and `pointer-events: none` track).
  - Built all views with 100% V3 parity + 8 simplicity upgrades: `V4PosView` (Split-Pane POS, Channel Guardrail header + auto-reset toggle, 1-tap Duplicate Cup, Category Pills, Quick Cash Change Calculator), `V4OptionModal`, `V4QueueView` (KDS per-cup check-off, Wait-Time badges, 5s Undo Toast, QR Inbox), `V4CatalogueView` (3 tabs, source-aware disabled sorting & `ปิดการขายจากเมนูหลัก (X รายการ)` divider in both tabs, 5-channel option surcharges, packaging pricing), `V4PromoModals`, `V4ProductEditModal`, `V4HistoryView`, `V4ReportsView` (End-of-Day Net Payout GP% card, hourly stacked bar chart, Excel export), `V4SettingsView` (Customer QR kill switch with Thai presets), `V4DevView` (PIN `1234`, images/IDs, JSON v2 backup/restore, health & legacy toggle), and isolated `V4CustomerQrView` (`/v4-mockup/customer-qr` & `/status/:requestId`).
  - Added `src/v4-mockup/v4Mockup.test.tsx` (7/7 tests green). Fixed real-browser bug caught by Playwright: changed nested relative `<Routes>` inside `V4Shell` to explicit absolute `/v4-mockup/*` paths matching `src/App.tsx`, and shortened slim-rail footer label to `QR ลูกค้า` so it never clips at `1024×768`.
  - Audited 34 route/viewport combinations via Playwright (`1024×768`, `1180×820`, `390×844`, `1440×900`): `0` console/page errors, `0` horizontal overflow, `0` interactive targets `< 44px`.
- **Self-Audit Findings (Real Counter & iPad Perspective):**
  - **Tap-count / workflow bottlenecks found:**
    - Simple ready-to-serve items (`optionMode === "none"` without separated packaging, e.g., `Oh Brownie`, `Strawberry Yogurt`) still open `V4OptionModal`, requiring an extra tap per cup during rush hours.
    - On `1024×768`, the POS cart's 2-cup scroll area gets squeezed vertically when Cash Change Calculator is visible (`auto-reset` + inputs + payment pills + cash box + totals push cups into scroll).
    - On `1024×768`, `ค้นหาเมนู…` wraps onto a second toolbar row below the category pills, sacrificing ~52px of vertical menu space.
  - **Visual hierarchy / readability / clipping issues found (iPad landscape & mobile):**
    - Search icon overlaps `"ค"` in `"ค้นหาเมนู…"` on both `1024×768` and `390×844` due to CSS specificity (`input[type="text"]` overriding `.v4-pos-search input { padding-left: 2.2rem }`).
    - Cart `"ลดท้ายบิล"` placeholder clips to `"ลดท้ายเ"` inside the `90px` grid column.
    - Square `400×400` poster photos in `.v4-menu-card-media` use `aspect-ratio: 16 / 10` (`object-fit: cover`), cropping top/bottom edges of bowls.
    - KDS `Q013` card shows a bright green Grab top border right beside a **red** `รอ 16 นาที` badge — conflicting urgency signals — and tall cup rows push `Q014` & `Q011` below the fold on `1024×768`.
    - Centered bottom toast overlaps menu cards and sits awkwardly next to the cart footer on iPad landscape.
    - Mobile `390×844`: Category filter pills wrap (`โยเกิร์ตขวด` orphaned on line 2); Catalogue 3-tab bar wraps (`ตัวเลือก / ท็อปปิ้ง` orphaned); empty mobile floating cart bar covers bottom menu card prices.
    - Catalogue Options tab: `บันทึกราคาแยกท็อปปิ้ง` wraps awkwardly below the 3 inputs, and there are no quick jump pills between `ท็อปปิ้ง` and `รสกราโนล่า`.
  - **Error-prevention or V3 rule edge cases found:**
    - Storefront-only products (`คอร์นเฟลกส์`, `Size S (1 scoop)`) with `Lineman: 0, Grab: 0` need an explicit warning in the POS cart when a cashier switches channel from `หน้าร้าน` to `LINE MAN` / `Grab` with those items already in the cart (preventing accidental 0-baht platform orders).
    - Reports `วันนี้` vs `ทั้งหมด` toggle did not actually filter orders by `businessDate()` and lacked 1-tap GP% presets (`25% | 30% | 32%`).
- **Rejected / Already-Tried Ideas (Do Not Repeat):**
  - Relative nested `<Routes>` (`<Route index />`, `<Route path="queue" />`) inside `V4Shell` — fails when mounted directly by `src/App.tsx` without a parent `<Route path="/v4-mockup/*" />` wrapper; keep explicit absolute paths.
  - Wide `ตัวอย่าง QR ลูกค้า` label inside the `82px` iPad slim sidebar rail — clips horizontally; keep concise `QR ลูกค้า`.
  - `16/10` `object-fit: cover` crop on square `400×400` yogurt bowl thumbnails — cuts off bowls and looks cramped.
- **Next Cycle Improvement Plan (Iteration 2):**
  1. Fix search icon overlap specificity, `"ลดท้ายบิล"` clipping, toast placement (move to top-center under topbar so cart/menu stay clear), and square/4:3 non-cropped menu thumbnails.
  2. Compress POS toolbar onto 1 row (category pills + search) on `1024×768` AND add **1-tap Quick Add** for `optionMode === "none"` items (with inline quick `แยก` option toggle in cart if the item supports separated packaging).
  3. Tighten POS cart header/footer density so 3+ cups show without scrolling on `1024×768`, add an explicit inline **0฿ platform channel guardrail alert** when storefront-only items exist in cart on LINE MAN/Grab, and show compact discount button toggle instead of permanent narrow number input.
  4. Upgrade KDS Queue cards: replace channel top-border with **wait-time urgency left border** (green/amber/red matching the badge), add a compact **all-cups progress pill + 1-tap "เช็กทั้งหมด"**, and tighten card padding so all 4 active orders fit comfortably on `1024×768`.
  5. Upgrade mobile `390×844`: single-row horizontal-scroll category pills and catalogue tabs, and hide/slim the floating cart bar when `cart.length === 0`.
  6. Refine Catalogue Options tab (inline save button + quick jump pills + override count pill) and wire Reports `วันนี้` vs `ทั้งหมด` real filter + GP% quick preset buttons (`25% | 30% | 32%`).

---

## Iteration 2 — Counter Ergonomics, Quick-Add Flow, KDS Urgency & Layout Density (2026-12-27)
- **What was built / changed:**
  - **CSS Specificity & Framing:** Fixed `.v4-root .v4-pos-search input[type="text"]` `padding-left: 2.35rem` (search icon completely clear of `"ค้นหาเมนู…"` on all viewports); switched `.v4-menu-card-media` to `aspect-ratio: 4 / 3` with `object-fit: contain` inside a crisp white/lavender frame so `400×400` yogurt bowl photos show cleanly without top/bottom cropping.
  - **1-Tap Quick Add & Inline Packaging Toggle:** Ready-to-serve items (`optionMode === "none"`) now add to the cart in **1 tap** (zero unnecessary modal). Added an inline 1-tap **`ราดเลย` ↔ `แยกท็อปปิ้ง`** chip (`toggleCartItemPackaging`) directly inside each cart row with instant price recalculation.
  - **POS Cart Guardrails & Density:** Replaced narrow clipped `"ลดท้ายบิล"` input with an expandable **`+ ลดบิล`** toggle button; added explicit inline **0฿ platform channel guardrail** (`cartItemIsZeroPlatform`) blocking checkout if a storefront-only item exists on `LINE MAN` or `Grab`; tightened cart header/item/footer spacing; hid mobile floating cart bar when `cart.length === 0`.
  - **KDS Urgency & Progress:** Replaced channel top border with **wait-time urgency left border** (`urgency-green` / `urgency-amber` / `urgency-red` synced to wait-time badge), added slim completion progress bar + 1-tap **`ติ๊กครบ (X/Y)`** / `ล้างติ๊ก` action (`checkAllOrderCups`).
  - **Toast & Single-Row Bars:** Moved `.v4-toast` to `top: 70px` (never obscures bottom menu cards or cart checkout button); set `.v4-pill-group` and `.v4-tabs` to single-row horizontal scroll on narrow screens.
  - **Catalogue Options & Reports:** Added quick jump anchor pills (`ท็อปปิ้ง (14)`, `รสกราโนล่า (12)`), choice-override summary badge, and inline `บันทึกราคาแยกท็อปปิ้ง` button on Tab 3; wired Reports `วันนี้` vs `ทั้งหมด` real `businessDate()` filter and added 1-tap **`ตั้งคู่ 25% | 30% | 32%`** GP presets.
  - Re-ran Playwright audit across all 34 scans (`1024×768`, `1180×820`, `390×844`, `1440×900`): **`0` errors, `0` overflow, `0` `<44px` targets, `0` clipped cards**, clean exit code `0`.
- **Self-Audit Findings (Real Counter & iPad Perspective):**
  - **Tap-count / workflow bottlenecks found:**
    - On the POS menu grid, cashiers cannot visually distinguish **1-tap Quick Add** cards (`optionMode === "none"`) from cards that open the **option modal** (`granola` / `toppings`) before tapping.
    - Simple multi-cup KDS items (like `Strawberry Yogurt (แก้ว 1/2)` and `(แก้ว 2/2)` with no toppings) stack their `ราดเลย` badge onto a second line, still pushing `Q014` and `Q011` slightly below the fold on `1024×768`.
  - **Visual hierarchy / readability / clipping issues found (iPad landscape & mobile):**
    - `pos-1024x768.png`: The 4th category pill `"โยเกิร์ตขวด"` clips slightly to `"โยเกิร์ตขว"` because `.v4-pos-search` expands to `flex: 1 1 170px` on the same row.
    - `pos-390x844.png`: `"โยเกิร์ตขวด"` clips mid-word to `"โยเกิ"` on the horizontal scroll strip without giving all 4 pills breathing room.
    - `catalogue-390x844.png`: Tab `"ตัวเลือก / ท็อปปิ้ง (2)"` clips mid-word to `"ตัวเลือก / ท็อปปิ้"` at `390×844`.
    - `pos-cart-cash-1024x768.png`: The 2nd cup's action row sits right at the scroll edge under the cash box footer on `1024×768`.
    - `reports-1024x768.png`: GP% preset pills sit on a separate indented line below the GP inputs, loosening the payout header slightly.
  - **Error-prevention or V3 rule edge cases found:**
    - Need to audit `history`, `settings`, and `dev` screens visually at `1024×768` and `390×844` too (previously only numeric-checked) to verify zero subtle text collisions across 100% of routes.
- **Rejected / Already-Tried Ideas (Do Not Repeat):**
  - Fixed `100%` search input flexing beside unshrunk category pills on `1024×768` — clips the 4th pill.
  - Channel-colored card borders on KDS — conflicts with wait-time urgency red/amber badges.
  - Permanent narrow `90px` discount input inside cart footer — truncates Thai placeholder text.
  - Floating bottom-center toast — covers bottom menu cards on `1024×768` and fights mobile cart bar.
- **Next Cycle Improvement Plan (Iteration 3 — Final Polish):**
  1. Ensure **all 4 POS category pills** fit visibly without clipping on both `1024×768` (fixed compact search width `156px`) AND `390×844` (compact single-row labels on mobile).
  2. Make **all 3 Catalogue tabs** fit cleanly side-by-side without clipping on `390×844` (concise responsive labels).
  3. Differentiate **1-tap Quick Add** cards (solid lavender `+` pill) vs **Option Picker** cards (soft lavender `ตัวเลือก` sliders badge) on the POS menu grid for instant visual affordance.
  4. Inline-align KDS packaging badge (`แยกท็อปปิ้ง` / `ราดเลย`) on the **right side** of topping-free cup rows to fit more active orders above the fold on `1024×768`.
  5. Polish POS cart item height (tighter spacing so 2 full cups + Cash Change Calculator fit cleanly on `1024×768`), tighten Reports GP header row, add `pointer-events: none` on `.v4-toast` wrapper, and visually verify `history`, `settings`, and `dev` screenshots!

---

## Iteration 3 — Barista-Speed Visual Affordances & Zero-Defect Polish (2026-12-27)
- **What was built / changed:**
  - **Zero-Clipping Single-Row Controls:** Added `.v4-desktop-label` / `.v4-mobile-label` (with `aria-hidden="true"` on mobile duplicate span for clean accessibility/test names) and tightened `.v4-pos-search` width on `1024–1199px` (`flex: 0 0 144px`). Verified ALL 4 POS category pills + Search fit cleanly on 1 row at `1024×768` AND mobile pills (`ทั้งหมด | แนะนำ | กรีก/D.I.Y. | ขวด`) & all 3 Catalogue tabs (`เมนู (21) | ของหมด | ตัวเลือก (2)`) fit on 1 row at `390×844` with zero mid-word truncation.
  - **1-Tap vs Option-Modal Visual Affordance:** Distinguished instant-add menu cards (`optionMode === "none"`) with a solid `#7161ad` white `+` badge vs soft-lavender `SlidersHorizontal` icon badge for items requiring option selection (`Apple Ohlala`, `Healthy Banana`, `Size S`, `Size M`, `ทอปปิ้งเพิ่มเติม`).
  - **KDS High-Density Scanning:** Aligned `📦 แยก` / `🥣 ราดเลย` badges inline on the right side of topping-free cup rows, bringing all 4 active orders (`Q013`, `Q012`, `Q014`, `Q011`) cleanly into view on `1024×768`.
  - **Cart Density, Toast & Payout Polish:** Tightened `.v4-cart-item`, `.v4-cart-footer`, and `.v4-cash-box` padding; made `.v4-toast` wrapper `pointer-events: none` (only button clickable) with smooth `v4FadeDown` animation; aligned Reports GP% inputs and `25% | 30% | 32%` presets on a single compact flex row.
  - **100% Route Visual Verification:** Expanded Playwright audit to also capture and visually inspect `history`, `settings`, and `dev` screens. Verified **`0` errors, `0` horizontal overflow, `0` `<44px` tap targets, `0` clipped cards** across all 34 scans (`1024×768`, `1180×820`, `390×844`, `1440×900`).
- **Self-Audit Findings (Real Counter & iPad Perspective):**
  - **Tap-count / workflow bottlenecks found:** None remaining — simple items add in 1 tap, packaging toggles in 1 tap inside cart, cups duplicate in 1 tap, cash change calculates in 1 tap, KDS cups check off individually or all-at-once with 5s Undo Toast.
  - **Visual hierarchy / readability / clipping issues found (iPad landscape & mobile):** None remaining — verified across all 8 views on `1024×768` and `390×844`.
  - **Error-prevention or V3 rule edge cases found:** None remaining — `0฿` platform guardrail, Grab `159` preservation, `Math.ceil` vs `Math.round`, `แยกท็อปปิ้ง` exclusion from `%`, source-aware disabled sorting divider, Dev PIN `1234`, and Customer QR isolation all verified.
- **Rejected / Already-Tried Ideas (Do Not Repeat):**
  - Wrapping mobile category pills or catalogue tabs across 2 rows — creates orphaned single pills and burns vertical space above the fold.
  - Uniform `+` badge across both instant-add and option-modal menu cards — hides interaction cost before the barista taps.
  - Stacking `ราดเลย` below topping-free KDS item titles — needlessly doubles row height.
- **Next Cycle Improvement Plan:** Final Polish Complete

---

## Iteration 4 — Owner Real-iPad UAT Refinements (8 Targeted Upgrades) (2026-12-27)
- **What was built / changed:**
  1. **Reports GP + 7% VAT on GP Formula (`src/v4-mockup/reportCalc.ts`, `V4ReportsView.tsx`):** Removed `25% | 30% | 32%` preset buttons completely. Defaulted GP rate to `30%` (editable per channel for LINE MAN & Grab). Implemented exact Thai delivery payout formula (`gpFee = postPromoSales * gpRate/100`, `vatOnGp = gpFee * 0.07`, `netPayout = postPromoSales - gpFee - vatOnGp`, effective `32.1%` at `30%` GP) with full per-channel breakdown (`ยอดขายหลังโปรฯ` → `หัก GP` → `หัก VAT 7% ของ GP` → `ยอดรับสุทธิ` + `รวมหัก X%` badge).
  2. **4-Tab Catalogue Separation (`V4CatalogueView.tsx`):** Split `ตัวเลือก / ท็อปปิ้ง` and **`โปรโมชั่น`** into separate dedicated tabs (`เมนูหลัก`, `เช็คของหมด`, `ตัวเลือก / ท็อปปิ้ง`, `โปรโมชั่น`). Removed all promotion controls/badges from `เมนูหลัก` cards and `ตัวเลือก / ท็อปปิ้ง`. Consolidated store-wide promo toggles, per-product overrides (searchable), and per-choice overrides (grouped by option group) inside the new **`โปรโมชั่น`** tab. Verified all 4 tabs fit cleanly on 1 row on both `1024×768` and `390×844` (`เมนู (21) | ของหมด | ตัวเลือก | โปรฯ`).
  3. **Full Option Group & Choice CRUD Parity (`V4OptionCrudModals.tsx`, `V4CatalogueView.tsx`, `V4ProductEditModal.tsx`, `V4OptionModal.tsx`):** Restored `+ เพิ่มกลุ่มตัวเลือกใหม่`, `แก้ไขกลุ่ม`, `เก็บถาวร` / `กู้คืน` for option groups, and `+ เพิ่มรายการย่อย`, `แก้ไข`, `เก็บถาวร` / `กู้คืน` for choices (normal/premium, default + 5-channel surcharges). Newly created groups/choices immediately reflect in `ProductEditModal` assignments, `เช็คของหมด`, `โปรโมชั่น`, and POS/Customer QR `OptionModal`.
  4. **Reports Item & Category Exclusion Filter (`reportCalc.ts`, `V4ReportsView.tsx`):** Added expandable **"กรองรายการในรายงาน (ตัดรายการที่ไม่นับรวม)"** panel allowing Staff to exclude whole categories (e.g., `ท็อปปิ้ง / อื่นๆ`) or individual products. Dynamically recalculates cup/scoop counts, net sales, KPIs, channel summary, payment breakdown, hourly chart, and top sellers with active **`ไม่นับรวม X ตัวกรอง · รีเซ็ต`** banner.
  5. **Dynamic Staff-Manageable Categories (`mockData.ts`, `mockStore.tsx`, `V4OptionCrudModals.tsx`, `V4ProductEditModal.tsx`, `V4PosView.tsx`):** Replaced hardcoded POS category union with dynamic `categories` list (`เมนูแนะนำ`, `กรีกเปล่า / D.I.Y.`, `โยเกิร์ตขวด`, `ท็อปปิ้ง / อื่นๆ`). Added `จัดการหมวดหมู่` modal (add, rename, reorder up/down, delete unused with usage guard), required category selector inside `V4ProductEditModal`, and dynamic category pills in POS.
  6. **Clean Single-Line POS Channel Switcher (`V4PosView.tsx`):** Removed technical helper subtitles (`Walk-in / QR`, `ปัดขึ้น`, `ปัดมาตรฐาน`) — renders crisp single-line pills: `หน้าร้าน`, `Openchat`, `LINE MAN`, `Grab` while preserving color-coded active states and cart header guardrail.
  7. **Separate `คำขอ QR` and `คิวทำออเดอร์` Navigation (`V4RequestsView.tsx`, `V4QueueView.tsx`, `V4MockupApp.tsx`):** Split Customer QR Requests (`/v4-mockup/requests`, red badge) and Active Kitchen Queue (`/v4-mockup/queue`, purple badge) back into two separate top-level sidebar/rail and mobile bottom-nav items, removing the merged inner tab bar.
  8. **Cash Change Calculator Moved to Queue Completion Flow (`V4PosView.tsx`, `V4QueueView.tsx`, `V4HistoryView.tsx`):** Removed Cash Change Calculator from POS cart (`V4PosView`) so the cart stays lean. Added **Cash Change Confirmation Modal** when completing cash (`สด`, including mixed-cash) orders in `V4QueueView` (exact `ยอดเงินสดที่ต้องรับ`, `รับพอดี | 100 | 500 | 1,000` presets, large numeric input, high-contrast `เงินทอน`, insufficient-cash warning, `ยืนยันรับเงิน & ปิดคิว` saving settlement snapshot + 5s Undo Toast). Non-cash orders still complete immediately with 5s Undo Toast. Seeded `Q011` as cash (`สด`) for instant testing.
- **Self-Audit Findings (Real Counter & iPad Perspective):**
  - Playwright audited 41 route/viewport/modal scans (`1024×768`, `1180×820`, `390×844`, `1440×900`): **`0` errors, `0` horizontal overflow, `0` `<44px` tap targets, `0` clipped cards**.
  - Visual catch fixed before final push: adding the 4th dynamic category (`ท็อปปิ้ง / อื่นๆ`) caused the 5th pill to peek beside the search box on `1024×768` (`pos-1024x768.png`) and clip on `390×844` — switched `.v4-pill-group` / `.v4-filter-row` to clean `flex-wrap: wrap` so every dynamic category pill (including newly created custom categories) displays in full with zero truncation.
- **Rejected / Already-Tried Ideas (Do Not Repeat):**
  - Hardcoded single-row `nowrap` horizontal scroll on dynamic POS category pills — clips the 5th+ category pill mid-word beside the search input and hides custom categories added by Staff.
  - Keeping GP preset buttons (`25% | 30% | 32%`) or Cash Change Calculator inside POS cart — removed per owner's real-iPad counter UAT feedback.
- **Next Cycle Improvement Plan:** Ready for Owner UAT Re-Review on Draft PR #39 (`greek-yogert-customer-uat-2026` Hosting-only preview).

---

## Iteration 5 — Owner Real-iPad UAT Refinements (8 Targeted Upgrades) (2026-12-27)
- **What was built / changed:**
  1. **Queue Cards → Full Order Detail Modal (`V4OrderDetailModal.tsx`, `V4QueueView.tsx`):** Made every Queue card header/body clickable (plus clear `FileText` detail button, isolated from cup check-off & action buttons) to open a full V3 `OrderDetailPage`-parity modal showing Queue # (`Q011`), prominent **ยอดสุทธิ**, status badge, Order ID, Customer, Channel, Order Time (`เวลาสั่ง`), Completed Time (`เวลาเสร็จ`), Payment Method, Cash Settlement snapshot (if settled in cash), full itemized breakdown (`description` lines, selected options, packaging, original/discount/final prices), order totals footer (`ยอดสินค้ารวม`, `ยอดส่วนลดรวม`, `ยอดสุทธิรวม`), and actions (`แก้ไขออเดอร์`, `ยกเลิกออเดอร์`, `รายการพร้อมส่ง` triggering the Cash Change Confirmation Modal for cash orders).
  2. **History Full Detail, Edit & Restore to Queue (`V4HistoryView.tsx`, `V4PosView.tsx`, `mockContext.ts`, `mockStore.tsx`):** Clicking any history card opens the same `V4OrderDetailModal`. Added **`นำกลับเข้าคิว`** (restores status to `pending`, clears `completedAt`/`cancelledAt`/`cashSettlements`, 5s Undo Toast) and **`แก้ไขออเดอร์`** (loads order into POS edit mode with `"กำลังแก้ไขออเดอร์ QXXX"` banner, `"บันทึกการแก้ไขออเดอร์ QXXX"` / `"ยกเลิกการแก้ไข"`, updating the existing order in place while keeping its Queue # and Order ID).
  3. **Product `description` Lines Under Each Cup (`V4QueueView.tsx`, `V4OrderDetailModal.tsx`, `mockData.ts`):** Enriched seeded mock products (`Strawberry Biscoff`, `Berry Shine`, `Banana cream pie`, `Oh Brownie`, `Greek 250g. - Original`, `Size S`, `Size M`) with realistic freebie/component lines and rendered them directly under each cup on Queue cards and inside the Order Detail modal so prep staff never misses included items.
  4. **Reports Gross-Before-GP-and-VAT Sub-line (`V4ReportsView.tsx`):** Added `<small>รวมก่อนหัก GP ก่อนหัก VAT ฿XXX.XX</small>` directly below `หักค่า GP + VAT 7% รวม ฿XXX.XX` inside the green `รวมรับจริงประมาณการ` card using matching font size and visual hierarchy.
  5. **Reports 5 Time-Range Presets (`reportCalc.ts`, `V4ReportsView.tsx`, `mockData.ts`):** Expanded date-range selector to **`วันนี้`**, **`สัปดาห์นี้`** (Mon–today, `Asia/Bangkok`), **`เดือนนี้`**, **`ปีนี้`**, and **`ทั้งหมด`**, backed by `getReportDateBounds()` / `filterOrdersByDateRange()` and seeded historical mock orders spanning today, earlier this week, earlier this month, earlier this year, and previous year. Fixed `ทั้งหมด (N)` to show the true all-time (exclusion-filtered) completed count instead of the active range's count.
  6. **Availability Shortened Sold-Out Badge (`V4CatalogueView.tsx`):** Changed the temporary sold-out badge from `หมดชั่วคราว (คงตำแหน่งเดิม)` to concise **`หมด`**.
  7. **Availability Hides `เมนูหลัก`-Disabled Products (`V4CatalogueView.tsx`):** Completely hid `disabledSource === "menu"` products and removed the disabled divider inside **`เช็คของหมด`** (showing a minimal note `ซ่อนเมนูที่ปิดขายจากเมนูหลัก X รายการ`), while preserving the `ปิดการขายจากเมนูหลัก (X รายการ)` divider inside **`เมนูหลัก`**.
  8. **Options/Toppings Read-Only 5-Channel Prices (`V4CatalogueView.tsx`, `v4-mockup.css`):** Replaced all inline editable inputs/interactive channel controls on option choice cards with clean non-interactive read-only price chips (`หน้าร้าน`, `QR`, `Openchat`, `LINE MAN`, `Grab`); editing happens strictly inside `V4OptionChoiceModal` via **`แก้ไข`**.
- **Self-Audit Findings (Real Counter & iPad Perspective):**
  - Playwright audited **44 route/viewport/modal scans** (`1024×768`, `1180×820`, `390×844`, `1440×900`): **`0` errors, `0` horizontal overflow, `0` `<44px` tap targets, `0` clipped cards** (`audit-report.json`).
  - **Fixes caught & resolved before commit:**
    - `"ปีนี้"` pill button measured `w: 40–43px` (`<44px`) on all 4 viewports → added `min-width: 48px` and centered flex alignment on `.v4-pill-btn`.
    - `"ทั้งหมด (9)"` displayed the active `วันนี้` count instead of the all-time count → added memoized `allCompletedCount` displaying `ทั้งหมด (17)` (exclusion-filtered across all dates).
    - `V4OrderDetailModal` pushed `ยอดสุทธิรวม` slightly below the scroll fold on `1024×768` → tightened modal body/card padding (`0.7rem 1rem`, `gap: 0.6rem`, item card `0.55rem 0.72rem`) so the entire `Q011` order detail + footer fits cleanly without scrolling.
- **Rejected / Already-Tried Ideas (Do Not Repeat):**
  - Showing `disabledSource === "menu"` items + divider inside `เช็คของหมด` — creates unnecessary clutter for daily stock checks; keep hidden there and retain the divider solely inside `เมนูหลัก`.
  - Inline editable 5-channel surcharge inputs directly on `ตัวเลือก / ท็อปปิ้ง` cards — causes accidental taps on iPad; display read-only chips and edit strictly inside the modal.
  - Using `completed.length` (current date-range count) as the parenthetical label on the `ทั้งหมด` range pill — misleads staff into thinking total history equals today's count.
- **Next Cycle Improvement Plan:** Ready for Owner UAT Re-Review on Draft PR #39 (`greek-yogert-customer-uat-2026` Hosting-only preview).

---

## Iteration 6 — Owner Real-iPad UAT Refinements (2 Focused UX/Layout Upgrades) (2026-12-27)
- **What was built / changed:**
  1. **Main Menu (`เมนูหลัก`) Switch Removed → Discontinue / Restore Action Moved to Bottom of Edit Product Modal (`V4CatalogueView.tsx`, `V4ProductEditModal.tsx`, `mockStore.tsx`, `v4-mockup.css`):**
     - Completely removed the toggle switch from every product card in `เมนูหลัก` so Staff can never confuse permanent discontinuation with temporary out-of-stock switches in `เช็คของหมด`.
     - Added a clearly bordered bottom card directly below `รองรับ "แยกท็อปปิ้ง"` inside `V4ProductEditModal` (for existing products only, moving legacy/tech fields notice above `รองรับ "แยกท็อปปิ้ง"`):
       - **Active or temporarily sold-out product:** Title **`ยกเลิกขายเมนูนี้`** + 1-line helper explaining it will be hidden from POS, QR, and `เช็คของหมด`, and moved below the discontinued divider in `เมนูหลัก` + rectangular solid-red button **`ยกเลิก`** (`.v4-btn-danger-solid`, `>= 44px`).
       - **Discontinued product (`disabledSource === "menu"`):** Title **`เปิดขายเมนูนี้อีกครั้ง`** + 1-line helper + rectangular green button **`เปิดขายอีกครั้ง`** (`.v4-btn-success`).
     - Renamed the modal footer cancel button from `ยกเลิก` to **`ปิด`** to prevent duplicate `ยกเลิก` buttons.
     - Added 5-second **Undo Toast (`เลิกทำ`)** support to `toggleProductActive` restoring exact previous `{ active, disabledSource }` state.
  2. **Compact, Well-Proportioned Topping Sub-Cards (`V4CatalogueView.tsx`, `v4-mockup.css`):**
     - Tightened outer packaging pricing & Option Group cards (`.v4-option-group-card`, `0.75rem 0.85rem` padding, `0.55rem` header spacing).
     - Replaced single-column full-width choice rows with responsive `.v4-option-choice-grid` (`repeat(auto-fill, minmax(min(100%, 375px), 1fr))`, yielding 2 compact columns on iPad landscape `1024×768` / `1180×820`, 3 columns on desktop `1440×900`, and 1 clean column on mobile `390×844`).
     - Restructured each `.v4-option-choice-card` into a compact header row (name + optional `พรีเมียม` badge left, `>= 44px` `แก้ไข` + archive icon right) above a tight read-only 5-channel micro-chip strip (`หน้าร้าน`, `QR`, `Openchat`, `LINE MAN`, `Grab` — `font-size: 0.69rem`, `padding: 0.13rem 0.36rem`, `gap: 0.2rem`).
- **Self-Audit Findings (Real Counter & iPad Perspective):**
  - Playwright audited **47 route/viewport/modal scans** (`1024×768`, `1180×820`, `390×844`, `1440×900`), adding `.v4-option-choice-card` to clipping detection plus dedicated captures for `product-edit-modal-bottom-1024x768.png`, `catalogue-options-390x844.png`, and `catalogue-options-1440x900.png`: **`0` errors, `0` horizontal overflow, `0` `<44px` tap targets, `0` clipped cards** (`audit-report.json`).
  - Visually confirmed `เมนูหลัก` has zero switches, `V4ProductEditModal` bottom shows crisp red `ยกเลิก` directly under `รองรับ "แยกท็อปปิ้ง"`, and `ตัวเลือก / ท็อปปิ้ง` fits all 5 read-only channel chips on **1 clean row** inside 2-column iPad landscape cards (`1024×768`) and a clean 3+2 micro-strip on mobile (`390×844`).
  - Note: On `1440×900` 3-column desktop cards, the 5th chip (`Grab +฿0`) wraps neatly onto line 2 without shrinking below readable `0.69rem` counter size (zero clipping/overflow).
  - Note: On mobile `390×844`, the `ตัวเลือก` tab test selector in `audit-v4.mjs` uses `getByRole("tab").nth(2)` because `.v4-mobile-label` uses `aria-hidden="true"` to keep desktop accessible names concise.
- **Rejected / Already-Tried Ideas (Do Not Repeat):**
  - Keeping toggle switches on `เมนูหลัก` product cards — blurs the line between permanent menu discontinuation and daily temporary sold-out toggles in `เช็คของหมด`.
  - Leaving duplicate `ยกเลิก` button in `V4ProductEditModal` footer beside the red `ยกเลิก` discontinue button — creates dangerous visual and tap-target ambiguity; keep footer button labeled `ปิด`.
  - Full-width single-column topping choice cards after switching prices to read-only — creates excessive empty horizontal space on iPad landscape and desktop.
- **Next Cycle Improvement Plan:** Ready for Owner UAT Re-Review on Draft PR #39 (`greek-yogert-customer-uat-2026` Hosting-only preview).

---

## Iteration 7 — Real-iPad UAT Bug Fixes: Size M Rules, New Topping Selection & Separate Option Group Boxes (2026-12-27)
- **Root Causes Identified (vs. Authoritative Production V3 `ProductModal.tsx`, `lib.ts`, `data.ts`, `optionCatalogue.ts`, `uat-prod-catalogue-snapshot.json`):**
  1. **Bug 1 (`Size M` / Greek D.I.Y. `"เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ"` block & copy):** `mockData.ts` constrained `platformRules.allowedExtraToppingIds` to 5 items (`platformExtraIds`) and `storefrontRules.allowedExtraToppingIds` to the static 14 initial IDs, while `V4OptionModal.tsx` computed `extraBlocked` and rendered `"ช่องทางนี้เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ"` — blocking non-granola/biscoff extra toppings on `LINE MAN`/`Grab` and triggering `"channel-extra"` errors on newly added toppings even on `หน้าร้าน`.
  2. **Bug 2 (Newly added topping / option sub-item unselectable in POS):** Seeded products had `optionGroupAssignments: undefined`, causing V3's `legacyProductOptionGroupAssignments` to fall back to static `product.availableToppingIds` (14 IDs) / `product.granolaOptions` (4 names); clicking any newly added choice failed `validateSelection` (`Unknown or disallowed option choice`) and dropped its surcharge inside `priceCartItem`/`repriceCartItems`. In addition, `V4ProductEditModal` initialized `assignedGroupIds` to `[]` for legacy products, `V4PosView` skipped opening `V4OptionModal` for `optionMode === "none"` products bound to `toppings`/`granola-flavour`, and `addOptionChoice` didn't explicitly mark `toppingAvailability[availId] = true`.
  3. **Bug 3 (Bound Option Groups `ท็อปปิ้ง` & `รสกราโนล่า` merged / dropped in POS):** `V4OptionModal.tsx` branched exclusively on `product.optionMode === "granola"` or `"toppings"`, explicitly filtered `granola-flavour` and `toppings` out of `extraAssignedGroups`, and kept `extraSelections` separate from `selectedOptionIds` on save.
- **What was built / changed:**
  - Created single-source-of-truth helper [v4OptionHelpers.ts](file:///C:/Users/surapat.c/.gemini/antigravity/scratch/Greek-Yogert/src/v4-mockup/v4OptionHelpers.ts) (strictly inside `src/v4-mockup/**`, zero Production files modified):
    - `resolveV4ProductOptionGroups`: resolves all active bound groups dynamically from live `mockStore.optionGroups`; treats empty/omitted `choiceIds` as "bind whole group" (auto-including newly added active choices); preserves `group.minSelections` (keeping `ท็อปปิ้ง` optional `0` when bound onto `Apple Ohlala` while `รสกราโนล่า` stays required `1`).
    - `hydrateV4ProductForOptionEngine`: keeps `optionGroupAssignments`, `availableToppingIds`, `premiumToppingIds`, and both `storefront`/`platform` `allowedExtraToppingIds` strictly synced to live active toppings — eliminating `"channel-extra"` / `"เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ"` across all channels.
    - `v4CalculateDiscountedPriceBreakdown`, `v4ValidateSelection`, `v4FormatOptionLabels`, `v4PriceCartItem`, `v4RepriceCartItems`: wraps V3 pricing/validation cleanly and applies explicit non-zero custom 5-channel surcharges on choices inside `legacy-topping` groups (keeping all 14 seeded toppings with `surcharge: 0` identical to Production V3).
  - Updated `mockData.ts` (expanded `platformRules.allowedExtraToppingIds` to `allToppingIds`, removed unused `platformExtraIds`).
  - Updated `mockStore.tsx` (switched cart pricing to `v4PriceCartItem` / `v4RepriceCartItems`, set `toppingAvailability[availId] = true` on `addOptionChoice`).
  - Updated `V4ProductEditModal.tsx` (initializes `assignedGroupIds` via `resolveV4ProductOptionGroups`, auto-adds group pill on `optionMode` switch, saves whole-group bindings with `choiceIds` omitted).
  - Updated `V4PosView.tsx` (opens `V4OptionModal` whenever `resolveV4ProductOptionGroups().length > 0`, displays `ตัวเลือก X กลุ่ม` meta subtitle when multi-group bound) and `V4CustomerQrView.tsx` (`v4RepriceCartItems`).
  - Refactored `V4OptionModal.tsx` & `v4-mockup.css` (`.v4-option-group-box` with `flex-shrink: 0` for iOS Safari safety, `.v4-option-group-box-head`, `.v4-topping-list`): per-group selection state `selectionsByGroup`, every bound Option Group rendered in its own clearly separated bordered card with its own title, required/optional badge, quota/count badge, accurate Thai pricing helper copy, and zero `"เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ"` text.
  - Added 3 dedicated regression tests in `src/v4-mockup/v4Mockup.test.tsx` (total **13/13** passing): Bug 1 (`Size M` on `หน้าร้าน` & `LINE MAN`, non-granola extra `แอปเปิ้ล`, exact `฿123` w/ strawberry promo), Bug 2 (newly created `มะม่วงสุก` `+15฿` selectable in POS `Size S (1 scoop)`, exact `฿78`), Bug 3 (`Apple Ohlala` bound to both `ท็อปปิ้ง` and `รสกราโนล่า` rendering 2 distinct `role="region"` boxes with strictly isolated choices).
- **Self-Audit Findings (Real Counter & iPad Perspective):**
  - Playwright audited **49 route/viewport/modal scans** (`1024×768`, `1180×820`, `390×844`, `1440×900`), including `option-modal-size-m-1024x768.png` (explicit runtime assertion checking zero `"เพิ่มพิเศษได้เฉพาะกราโนล่าและบิสคอฟ"`) and `option-modal-multi-group-1024x768.png`: **`0` errors, `0` horizontal overflow, `0` `<44px` tap targets, `0` clipped cards** (`audit-report.json`).
  - Added `flex-shrink: 0` safeguard to `.v4-option-group-box` so stacked Option Group cards inside scrollable `.v4-modal-body` can never compress vertically on older iOS Safari flexbox engines.
- **Rejected / Already-Tried Ideas (Do Not Repeat):**
  - Filtering `granola-flavour` and `toppings` out of assigned-group rendering or branching exclusively on `product.optionMode` — silently drops or merges bound groups.
  - Falling back to static `product.availableToppingIds` / `product.granolaOptions` without hydrating against live `mockStore.optionGroups` — breaks selection and pricing for newly added toppings.
  - Computing `minSelections` as `required ? Math.max(1, group.minSelections) : group.minSelections` — mistakenly forces global `toppings` (`required: true, minSelections: 0`) to require 1 topping when bound as an optional add-on group onto `Apple Ohlala`.
- **Next Cycle Improvement Plan:** Ready for Owner UAT Re-Review on Draft PR #39 (`greek-yogert-customer-uat-2026` Hosting-only preview).

---

## Iteration 8 — Standalone Choice Pool, Many-to-Many Option Groups & iPad Card Reorder Mode (2026-12-27)
- **What was built / changed:**
  - **Part A — Standalone Choice Pool & Many-to-Many Option Groups (`mockData.ts`, `v4OptionHelpers.ts`, `mockContext.ts`, `mockStore.tsx`, `V4OptionCrudModals.tsx`, `V4CatalogueView.tsx`, `V4OptionModal.tsx`):**
    - Decoupled **Choices/Toppings** (`choiceLibrary`) from **Option Groups** (`optionGroupConfigs` with ordered `memberChoiceIds: string[]`), materialized cleanly into `optionGroups` for compatibility with V3/POS/QR.
    - Added scoped engine choice ID translation (`encodeScopedChoiceId` / `decodeScopedChoiceId` / `buildEngineOptionContext` using `groupId::choiceId` strictly for choices shared across 2+ active groups) so Production V3's globally-unique choice ID validator (`src/optionCatalogue.ts`, untouched) supports many-to-many shared choices seamlessly with shared `availabilityId` and shared `choicePromotions`.
    - Added store actions: `createLibraryChoice`, `updateLibraryChoice`, `toggleArchiveLibraryChoice`, `setGroupMembers`, and `unlinkChoiceFromGroup` (removing ONLY from that group, preserving the choice in `choiceLibrary` and other groups, with 5s Undo Toast).
    - Redesigned `ตัวเลือก / ท็อปปิ้ง` into **2 clear sections** below `แยกท็อปปิ้ง` pricing:
      1. **`คลังตัวเลือก / ท็อปปิ้งทั้งหมด`** (floating choice creation, filter pills `ทั้งหมด | ยังไม่ผูกกลุ่ม | เก็บถาวร`, compact multi-column cards showing membership pills or muted `ยังไม่ผูกกลุ่ม`, read-only 5-channel price strip, `แก้ไข`/`เก็บถาวร`/`กู้คืน`).
      2. **`กลุ่มตัวเลือก`** (each group card with **`เลือกสมาชิกในกลุ่ม`** primary button opening searchable **`V4GroupMemberPickerModal`**, `แก้ไขกลุ่ม`, `จัดลำดับ`, `เก็บถาวร`, and compact member cards with **`นำออก`**).
    - Deduplicated **`เช็คของหมด`** topping switches by canonical `availabilityId` so toggling a shared item OFF once marks it sold out across ALL groups containing it; consolidated **`โปรโมชั่น`** per-choice overrides directly from `choiceLibrary` with membership pills.
  - **Part B — iPad-Friendly Card Reorder Mode (`V4ReorderKit.tsx`, `v4-mockup.css`, `mockStore.tsx`, `V4PosView.tsx`, `V4CatalogueView.tsx`, `V4CustomerQrView.tsx`):**
    - Built reusable iPadOS-safe `useV4ReorderDraft`, `V4ReorderBanner`, and `V4ReorderCardControls` supporting **both** Pointer Events touch drag-and-drop (`touch-action: none`, `elementFromPoint`, drop-target highlight) **and** 1-tap `←`/`→` or `↑`/`↓` move buttons (`>= 44×44px`) with `#1`, `#2`, `#3` order badges.
    - Added reorder triggers (`↕ จัดลำดับ`) across **POS (`รับออเดอร์`)**, **`เมนูหลัก`**, **`เช็คของหมด`**, **`คลังตัวเลือก / ท็อปปิ้งทั้งหมด`**, **`กลุ่มตัวเลือก`** (`↕ จัดลำดับกลุ่ม`), and **inside each Option Group card** (`memberChoiceIds` order), all backed by **5-second Undo Toast (`เลิกทำ`)** and accidental-action locking while reordering.
    - Removed alphabetical overrides in `V4CatalogueView` (`เมนูหลัก` / `โปรโมชั่น`), `V4PosView`, and `V4CustomerQrView` (replacing `partitionProductsForManagement` in V4CatalogueView with order-preserving `primary`/`menuDisabled` filter) so saved product order propagates identically across POS, `เมนูหลัก`, `เช็คของหมด`, `โปรโมชั่น`, and `Customer QR`, while keeping `disabledSource === "menu"` items below the divider in `เมนูหลัก` and hidden elsewhere.
    - Implemented **category-filter-safe slot swapping** inside `reorderProducts`, `reorderLibraryChoices`, `reorderOptionGroups`, and `reorderGroupMembers` so hidden categories/items keep their exact positions.
- **Self-Audit Findings (Real Counter & iPad Perspective):**
  - Playwright audited **52 route/viewport/modal scans** (`1024×768`, `1180×820`, `390×844`, `1440×900`), explicitly capturing `pos-reorder-1024x768.png`, `catalogue-options-1024x768.png`, `catalogue-options-390x844.png`, `member-picker-modal-1024x768.png`, and `group-member-reorder-1024x768.png`: **`0` errors, `0` horizontal overflow, `0` `<44px` tap targets, `0` clipped cards** (`audit-report.json`).
  - **Real defect caught & fixed before commit:** `pos-reorder @ 1024x768` clipped `7px` horizontally (`scrollW: 187 / clientW: 180`) on POS menu cards in Reorder Mode → added `.v4-menu-grid.is-reordering` (`minmax(210px, 1fr)`) and compacted `.v4-order-badge` inside POS reorder cards (keeping all buttons `>= 44×44px`). Re-audit confirmed **0 clipping across all 52 scans**.
  - Updated `audit-v4.mjs` checkbox target check to treat full-width `52px+` `<label class="v4-member-picker-row">` as the real tap target (matching `.v4-switch`).
- **Rejected / Already-Tried Ideas (Do Not Repeat):**
  - Using Production V3's alphabetical `partitionProductsForManagement` inside V4 `เมนูหลัก` — overrides Staff's custom drag/arrow card order (`Biscoff Greek` got pushed behind `คอร์นเฟลกส์`).
  - Passing duplicate raw choice IDs across multiple Option Groups directly into V3 `normalizeOptionCatalogue` — fails V3's global uniqueness check; use `groupId::choiceId` scoping inside `v4OptionHelpers.ts` for shared choices only.
  - Packing 4 `>=44px` reorder buttons + wide order badge inside a `180px` wide POS menu card — clips horizontally on `1024×768`; expand the grid track to `minmax(210px, 1fr)` strictly while `reorder.active`.
- **Next Cycle Improvement Plan:** Ready for Owner UAT Re-Review on Draft PR #39 (`greek-yogert-customer-uat-2026` Hosting-only preview).
