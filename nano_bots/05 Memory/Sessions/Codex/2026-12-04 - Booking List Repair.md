# Booking List Repair

December 4, 2026. Local code repair for the manager/Front Desk Bookings list.

## Cause

The screenshot's error comes from `/api/staff/bookings`. A read-only service-role
probe found 41 reservations, but the configured database returned `PGRST202`
for `hotel_front_office_booking_page`. The function is defined in local migration
`20261124020000`; the linked CLI migration ledger could not be read because
the current account received 403. The December 4–10 window has one stay.

## Repair

The authorized route now uses a complete read-only compatibility path only
when that RPC is missing. It pages all reservation/invoice rows without the
PostgREST row cap, then reproduces the RPC's window, queue, closed-outcome,
search, counts, daily work, stable ordering, folio balance and ten-row page
behavior. Other RPC failures still return the existing error. The intended
database-side paging migration remains pending; the compatibility read costs
more as history grows.

## Verification and boundary

- New regression tests failed before implementation, then passed (2 page
  behavior tests and 1 missing-RPC helper test).
- Read-only live integration test of the compatibility loader passed against
  the configured database; reservation and invoice projections returned 200.
- `npm run typecheck`, scoped ESLint and all 2,889 tests across 299 files passed.
- An isolated elevated Webpack build passed. The standard shared `.next` build
  first hit a Windows `EPERM` creating a generated route directory. Generated
  TypeScript include paths from this isolated build were removed afterward.
- No signed-in browser QA, database write, migration push, app deployment,
  guest-data export or credential exposure was performed.

Unrelated concurrent staff UI edits in the working tree were left untouched.
