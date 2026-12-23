# New screens

Branch `new-screens` in its own worktree, with main (`29ed4b65`) merged in. Not merged to main, not deployed, no live data changed.
The Owner approved the prototype "HAVEN: ngayon at bago" and asked for all of it.

## What changed
- **Maintenance and Housekeeping homes:** one job now, why, one button, Undo for 8 seconds. Shared parts are in `components/shift/`.
- **Session warning:** a band in the last five minutes instead of a permanent countdown.
- **Hotel Policies and Payment Settings:** rules on one sample stay; Admin and Owner share `components/policies/hotel-policies.tsx`.
- **Breakfast offers:** all room types on one calendar, with a warning about mornings left empty.
- **Concierge:** opens on the guest's stay and requests. New `GET /api/account/ai/concierge`, no AI call.
- **Public header and room results:** the chosen stay is kept for the browser tab; one room list for the public site and the portal, with bed filter, order and comparison.
- New `GET /api/housekeeping/arrivals`: room and time only, no guest names.
- Old components and their unused CSS were removed.

## Decisions made while merging main
- Main changed who checks a room ([[2026-12-23 - Manager Inspects After Repair]]). The Housekeeping home had "Pass" and "Needs another clean" and could finish with missing checks. Both are gone: all four items and the damage answer are required, and only the Manager inspects.
- The home cannot know before saving if the Manager must check the room, so it does not show Ready until the server answers.
- If the provisional rule is reverted, update `housekeeping-home.tsx` too.
- "Manager inspects after a serious repair" is listed in Hotel Policies under Other settings on record, read only there.

## Checks
- Full suite after merging main: 4319 of 4321 passed. The other two (`haven-activity`, `guest-reminders`) hit the 5 second limit under parallel load and passed when run alone.
- Typecheck, lint and the production build pass.
- Screens checked with sample data in headless Edge at 390 and 1280 px, light and dark where the page has both.

## Not checked
- Signed-in pages with real data, and a real phone.
- "Report damage, then finish" against a real database. Its two requests are tested in order.
- The small CHECK IN / CHECK OUT / GUESTS labels (9px) in the portal stay search are older and unchanged.
