# Holidays, cancellations and revenue forecast (2026-12-13 to 14)

Task 10. Branch `task-10-forecast-holidays-cancel-revenue`, merged into main on 2026-12-14 and deployed by the Owner on 2026-12-15 (`f7bf5e6c`).
Migration `20261213070000_hotel_events` was applied to the hosted database on 2026-12-15. See D-045.

- Holidays and events list with markers, hotel-wide cancellation and no-show rates, and a Revenue Forecast view.
- Fixed here, already on main: the Owner could not switch forecast views on a desktop with the sidebar open.
- Fixed here: the accuracy check could lose its database connection while calculating, so it was not saved. The daily job now
  finishes the check in under half the time with the same results.
- The forecast versions changed, so saved accuracy results start again after release.

Checks: Owner, Manager and Front Desk on phone and desktop, light and dark, with sample data. The Owner was also checked
with one month of history and with none. All figures came from invented bookings.

Not checked: the hosted database, Vercel, and how accurate the revenue estimate is. Long weekends are not pre-filled.
The 2027 Eid dates need their proclamations.

Next: check the forecast screens on the live site while signed in.
