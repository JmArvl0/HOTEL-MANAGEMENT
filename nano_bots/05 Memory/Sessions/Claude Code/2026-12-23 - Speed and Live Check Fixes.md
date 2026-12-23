# Speed and live check fixes

Branch `fix-speed-and-live-check`, cut from main `ad7aec08`. Not merged, not deployed, no migration, no live data changed.

## Work
- `vercel.json` runs functions in `hnd1` (Tokyo). The database is in `ap-northeast-1`.
- Database waits in a row, before to after: session 2 to 1, Haven Money 9 to 3, Owner operations 6 to 3, Owner exceptions 4 to 2, transportation 3 to 2, night audit 3 to 2, AI placement 4 to 3, Manager dashboard 7 to 2, Front Desk dashboard 9 to 3, Guest Folios 4 to 2. `lib/request-round-trips.test.ts` holds these limits and the login safety checks.
- `lib/folios.ts` is the one rule for what a cancelled booking still owes, used by Haven Money, Guest Folios and Owner Departments.
- Passed arrivals say "Arrival date passed, not checked in".
- The HAVEN AI card shows only with a recommendation, and the minute refresh runs only while the drawer is open (it used up the 20 reads an hour).
- Transfer Vehicles page removed for Owner, Admin and Manager. Rates, guest reads and fares stay.
- The booking form links to `/booking/several-rooms` with the chosen dates.

## Decisions
- Fix the cancelled balance when reading, not in live data. See Known Issues for the cause.
- Every request still checks the account, policy and activity in the database. Nothing is cached between requests.

## Not checked
- Live times after the change, which need a deploy. Signed-in pages with real data.
- Changing transfer rates now needs the API or the database, because there is no page.
