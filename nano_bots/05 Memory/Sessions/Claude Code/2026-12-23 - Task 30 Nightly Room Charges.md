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
- Local PostgreSQL 18 only (port 55440). Full migration replay including the new migration, plus the backend regression SQL: 0 failures.
- `room-charge-posting-db-test` 10/10. Also passed: night-audit-rehearsal, operating-day-coverage, hotel-operations, promo-codes, retire-accounting, audit-fixes, security-check, stay-time-limits, reservation-amendment, rbac, stay-rules, refund-drawer, enterprise-boundaries. Other database scripts were not run locally.
- Unit tests, 439 files in three parts: 4,047 of 4,050 passed on the full run. `owner-money-route` failed because its fake database lacked `room_charge_postings`; the row was added and it passes. Two `haven-activity` tests failed in the loaded full run and pass when run alone. The full suite was not run again after that one test-data fix.
- `tsc --noEmit`, eslint on the main touched files, and `npm run build`: exit 0.
- Looked at the night audit panel and Manager folio dialog with sample data at 1280 and 390 px, without the staff theme colors. The Front Desk folio and guest Charges tab were not checked in a browser.
- Not applied to the live database, not merged, not deployed.
