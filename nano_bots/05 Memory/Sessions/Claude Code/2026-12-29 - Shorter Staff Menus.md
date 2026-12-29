---
type: session
date: 2026-12-29
---
# Shorter Staff Menus

Branch `claude/menu-97-to-71`, cut from main `1f696404`. Merged to main with the project owner's go-ahead, not deployed, no migration.

The project owner found the menus too crowded and approved one menu entry for pages that belong together, with tabs above the page. They asked that nothing important be hidden and that the look follow the premium-ui-ux skill.

## Changed
- Menu entries went from 97 to 71: Manager 22 to 17, Front Desk 14 to 12, Housekeeping 10 to 8, Maintenance 7 to 5, Owner 19 to 13, Admin 17 to 8. Guest stays at 8.
- `config/menu-families.ts` lets one entry hold several pages, and `components/ui/page-tabs.tsx` is the tab strip. The list per role is in `SYSTEM.md` section 7.9 and the look is in `DESIGN.md` under "Page tabs".
- Front Desk opens the cleaning tasks from a Housekeeping button in Room Management.

## Unchanged
Every page, its section key, saved addresses, alerts, HAVEN AI links, Ctrl K, permissions and the database. Never remove an item from `NAV_ITEMS`: staff access is worked out from it.

## Verified
- Typecheck, lint on touched files, all 5,060 tests and the production build, on the same files that were merged.
- Sample-data screens for the six staff roles at laptop and phone sizes, light and dark, and the tabs by keyboard.
- `scripts/hotel-browser-smoke.mjs` stops at "Room type badge text contrast 1.00:1", because the room status label has no background of its own. Main `28b6c7f3` stops at the same place without this change. With that one check printed instead of failing, every other step passed.

## Open
- Not checked with a real login.
- Maintenance opens Approvals & Escalations only from search and alerts.
- The staff walkthrough video scripts still name the old menu entries.
- In dark mode the room titles in the Maintenance work order list are hard to read. They were before this change too.
