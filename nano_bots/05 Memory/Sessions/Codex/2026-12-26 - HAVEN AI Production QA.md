# HAVEN AI production QA · 2026-12-26

## Baseline before the release

The Owner requested the merge of `haven-ai-booking` and a production check of all seven roles. GitHub and Vercel showed main `f8ff6c3d` in production and `57982c66` in preview. The branch adds no migration. The only merge conflict was in Current Status. Both release notes were retained.

At 08:27–08:30 Manila, two signed-in browser sessions showed these differences on the same records.

- Manager, MG-01. Room 101 was inspection pending. Production said it could go to a walk-in. Preview said it had to wait. The Owner got the correct answer on both builds in this round.
- Owner, OW-01. Production failed to find Garden Twin Deluxe. Preview matched the catalog on both zero rates, zero active rooms and unpublished status.
- Admin, AD-01. Both reported the successful 03:00 run. The production link opened People directory. The preview link opened System Health.

The preview source passed typecheck and 148 targeted tests. The sessions were signed out. No booking, room assignment, inspection, payment or rate decision was confirmed in this comparison.

## Production result

Merged as `179d54e9` on GitHub main. Vercel deployment `7U8y2UG2Bx9WxkHa7672ruF81RxW` was Ready and Current in Production. No automatic deployment on main. Vercel used the project's 22.x Node requirement. No settings or migrations changed.

Typecheck, ESLint on 39 changed TS/TSX files and the isolated webpack build passed. One file scan timed out at 5 seconds in the first run. It passed alone and the full rerun passed 4,619 tests in 493 files with a 20-second test timeout. No test source changes.

Production, 08:48–09:00 Manila, 26 Dec 2026. All seven accounts signed in. Manager and Owner both declined immediate assignment of Room 101. Owner answered all four Garden Twin Deluxe fields correctly. The Admin shortcut opened System Health twice and matched the successful 03:00 run. Front Desk could not confirm the draft for 101. Selecting ready room 123 kept the one-night rate, then Cancel returned “Not booked.” Housekeeping showed one finished cleanup. Maintenance showed four closed and no open jobs. Both refused cash totals. Guest saw one upcoming stay and the Rewards booking link. Guest could not open the staff dashboard, and Housekeeping could not open the cash ledger.

Two follow-ups are in [[Known Issues]]. The occupancy graph has eight points for a seven-night question. After one Admin sign-out, Back restored dashboard text in Chrome's accessibility tree. Reload and a repeat test required login. No proof of continuing server access. All test accounts were signed out. No physical ID, financial step, booking, inspection or new service request was confirmed.
