# Guest Requests inline detail prototype — 2026-12-06

## Scope

The user requested a design preview before changing the live Guest Requests module. The sketch supplied the broad two-state layout: the guest request list becomes selected detail while inventory stays in place. After reviewing the first literal prototype, the user authorized redesigning the full module presentation, including inventory, while retaining that layout idea.

## Current prototype after user feedback

- The user clarified that the sketch was only a layout guide. The development-only `/prototypes/guest-requests` was redesigned as a staff workspace. The left slot swaps between a scannable request queue and selected guest detail; the inventory panel stays mounted beside it on desktop and follows below on narrow screens. Back restores row focus.
- Queue rows show guest and stay, service summary, status and dated submission time. Detail separates review guidance, requested services, ownership, stock context and role-gated actions. Approval keeps the selected detail open. The first synthetic guest is Elena Cruz; sample data no longer copies the sketch's QA label.
- Inventory groups low/out-of-stock items ahead of available items, shows quantities and reorder points, and highlights stock linked to the selected request without moving the panel. Light and dark themes, role preview, filters and synthetic approval/fulfillment interactions remain.
- Browser review at the default viewport, 1280px and 390px covered the queue/detail swap, mobile composition, dark theme, no horizontal overflow and focus return. The inventory position stayed fixed during the swap.
- Follow-up: widened the desktop inventory column from 320px to 380px and the compact column from 245px to 300px. The panels now stack at 760px so the queue and detail do not become cramped. Browser review at 1579px, 900px, 760px and 390px showed no horizontal overflow; the selected detail retained the inventory beside it at 900px. Left the prototype showing the selected detail in light mode for review.
- Follow-up: the Request Queue now paginates four sample submissions at a time with the shared table-pagination component. Search, queue filters, role changes and sample reset return to page one; opening a row and returning retains its page. The footer shows the visible range and Previous/Next controls. Three focused interaction tests passed, along with typecheck, scoped ESLint and desktop/390px browser review without horizontal overflow.
- Pagination checkpoint: the full suite passed with four workers, 2,914/2,914 tests across 304 files. The isolated production build with `HAVEN_BUILD_DIR=.next-guest-requests-pagination` failed on Windows `EPERM` while creating a dynamic route chunk directory. No generated config files were left modified.
- `npm run typecheck`, scoped ESLint, `git diff --check`, and the Impeccable detector (`[]` findings) passed after the redesign.
- The full suite passed after the redesign with four workers: 2,909/2,909 tests across 303 files. A prior unconstrained run had three timeouts that passed in isolation. An isolated build was attempted after the redesign with `HAVEN_BUILD_DIR=.next-guest-requests-preview` and failed with Windows `EPERM` creating a route output directory; no successful build is claimed.

The live `guest-requests-panel.tsx` and its styles were not changed. Await the user's review of the prototype before integrating the layout into `grp-main`.
