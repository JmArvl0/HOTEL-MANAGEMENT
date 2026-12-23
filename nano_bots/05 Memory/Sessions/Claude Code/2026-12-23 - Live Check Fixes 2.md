# Live check fixes 2

Branch `fix-live-check-2`, cut from main `63d2ae83`. Not merged, not deployed, no migration, no live data changed.

## Work
- Manager dashboard: rows, ledgers and errors belong to the section that loaded them (`section-source.ts`). Before, Approvals rows reached Haven Repairs for one render and crashed it.
- One error screen for `app/error.tsx` and `app/global-error.tsx`, with neutral words and its own button colors.
- Request Types numbers: the security page's `.hs` styles leaked in, so its root class is now `.hsec`.
- Open guest requests and late requests use one rule (`countOpenRequests`). Accounts waiting for setup no longer count as Recovery required (`accountState`).
- Demo data shows only when the server says demo. Top bar: Owner shows the date, titles match the menu, Ctrl K on Windows.
- `/booking/several-rooms`: header, breadcrumb row and content share the same edges.
- Suggested assignments are read only on the Housekeeping queue, one call fewer on the Manager dashboard.

- Front Desk: phone top bar fits from 320 px, the AI button starts at the bottom on phones, Rooms ready agrees everywhere, a full reference is found on any date, actions refresh Bookings at once and messages show above an open booking, "Booked for N guests" replaces "Room capacity", cancel dialogs name the booking, and the one-time link has a second way to copy.

## Decisions
- A request with no due time is late after the hotel policy's limit (60 minutes by default) on every screen. The Guest Requests page used 2 hours, and only for unreviewed requests.
- A suspended account waiting for a new password counts as Suspended only.

- The real room limit for a stay is not in the guest register's data. Showing it needs a migration to `hotel_party_read`, so the label now says what the number means.

## Not checked
- Signed-in pages with real data. The several-rooms content was measured with a placed box, because online checkout is off without a database.
- HAVEN AI: the cause of the live failure needs the production logs. Its request figure still counts items, because AI code was out of scope.
