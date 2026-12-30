---
name: playwright-ipad-audit
description: >-
  Runs the visual and ergonomics audit SOP for UI pull requests in
  GreekYogurtOrderApp using Playwright across four mandatory viewports, checking
  console errors, overflow, clipping, z-index stacking, tap targets, and bottom
  navigation. Use for any UI or responsive-layout change before opening a PR.
---

# Playwright iPad Audit

## Purpose

Visual and ergonomics audit SOP for UI PRs using `playwright`
(`devDependency` `1.61.1`). Automated checks alone are insufficient; screenshots
must be visually inspected.

## Mandatory Viewports

| Viewport | Context | Expected nav |
| --- | --- | --- |
| `1024x768` | iPad landscape (`768px-1199px` rail) | rail |
| `1180x820` | iPad Air landscape | rail |
| `390x844` | Mobile portrait (`<=767px`) | bottom nav |
| `1440x900` | Desktop (`>=1200px`) | rail |

- Optional spot-check at `768x1024` (iPad portrait) when changing nav
  breakpoints; verify dual nav never appears.

## Pass Criteria

- `0` `console.error` and `0` `pageerror` events.
- `0` horizontal overflow:
  `document.documentElement.scrollWidth <= window.innerWidth`.
- `0` text/control clipping and intact modal/drawer z-index stacking across
  `src/tokens.css`, `src/staff-pos-v4.css`, `src/product-modal.css`, and
  `src/customer.css`:
  - Mobile cart drawer: `.v4-backdrop.v4-cart-backdrop` (`80`) <
    `.v4-pos-cart-pane` (`81`) < `.v4-backdrop` / `--z-modal` (`100`) <
    `--z-toast` (`200`).
  - Customer sheet: `.customer-sheet-backdrop` (`60`) < `--z-modal` (`100`).
- All interactive tap targets `>= 44px` on touch viewports.
- `.v4-bottom-nav` check:
  - Visible and fixed at `390x844` (`<=767px`) with clean pill spacing
    (e.g., `'รับออเดอร์'` not colliding with the rounded active-pill border) and
    `min-height: 50px` links.
  - Hidden (`display: none`) at `>=768px` (`1024x768`, `1180x820`, `1440x900`).
- Capture and visually inspect screenshots at every viewport before opening a PR;
  automated `scrollWidth` checks alone miss cramped pills and clipping.

## How to Run

- Local Vite dev: `pnpm dev` (default port `5173`).
- Built preview: `pnpm preview` (default port `4173`).
- Isolated UAT preview: `greek-yogert-customer-uat-2026`.
- Existing UAT scripts (`scripts/wp3BrowserUat.mjs`,
  `scripts/wp4OrdinaryStaffBrowserUat.mjs`, `scripts/wp5HostingProbe.mjs`)
  target UAT only.
- There is no `playwright.config.*`; drive Playwright directly with a temporary
  script and explicit viewport sizes.
- Never mutate Production data.

## Cleanup Rule

- Store all temporary audit scripts and screenshots strictly inside
  `.agents/scratch/` (gitignored in `.gitignore`).
- Before committing, verify `git status --short` shows zero scratch/PNG
  artifacts (`*.png`, `.agents/scratch/*`).
