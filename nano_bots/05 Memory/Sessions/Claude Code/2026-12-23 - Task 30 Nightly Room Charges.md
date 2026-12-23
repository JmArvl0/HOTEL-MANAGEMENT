# Task 30: nightly room charges

Branch `task-30-room-charge-posting`, cut from main `faa37cbc`. Not merged, not deployed, nothing applied to the hosted database.

## Work
- Migration `20261223010000_nightly_room_charges`: closing a day posts one permanent `room_charge_postings` row per booked room for that night, with net, service charge and VAT split.
- `hotel_room_nights(day)` is now the one source of nights and prices for the day total and the postings.
- Night audit panel lists the room charges before the close and says how many were posted. The Manager folio, the reservation folio and the guest's Charges & payments tab list posted nights.
- `lib/room-nights.ts` and `components/folios/room-nights.tsx` are shared by those screens.

## Decisions
- A posting dates revenue and never adds to the bill, because the folio owes the whole stay from booking (`docs/ENTERPRISE_BOUNDARIES.md`).
- An early departure keeps posting its contracted nights, the same rule the day total already used.
- Days closed earlier and nights before tracking starts are not backfilled.

## Release order
Apply the migration, then deploy the app, then do the first close.

## Not done
- Signed-in check with real data and a real phone.
- The Finance export file still carries the day total only, not the VAT split or the room lines.

## Verification
- Checked on the branch after merging main at `16cbe0ac` (Tasks 31 and 34) into it.
- Local PostgreSQL 18 only (port 55440). Full migration replay and backend regression SQL: 0 failures. All 26 database scripts checked passed: the protected workflow list in CI, plus security-check and night-audit-rehearsal.
- The outbox test inserted a handmade day close with no `roomAccrual`, which this migration rejects with `ROOM_CHARGES_MISMATCH`. The test row now has `roomAccrual: 0`; the rule was not loosened.
- Unit tests: 443 files, 4,127 tests, all passed. `tsc --noEmit` and `npm run build`: exit 0. eslint on the main touched files: exit 0.
- Looked at the night audit panel and Manager folio dialog with sample data at 1280 and 390 px, without the staff theme colors. The Front Desk folio and guest Charges tab were not checked in a browser.
- Not applied to the live database, not merged to main, not deployed.

## Follow-up
- Combined with Task 28 on branch `task-28-multi-room-booking`. Both migrations compared function text with their own line endings and stopped with `Unexpected definition` when the file was saved with Windows line endings. They now ignore carriage returns, checked with LF and CRLF copies.

## Release
- 2026-12-23: the migration was applied to the hosted database and the code merged to main, with the Owner's go-ahead. Earlier lines in this note that say it is not applied or not merged describe the time before that. Not deployed.
