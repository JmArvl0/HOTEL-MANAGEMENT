# HAVEN AI production QA · 2026-12-26

## Baseline before the release

The Owner requested the merge of `haven-ai-booking` and a production check of all seven roles. GitHub and Vercel showed main `f8ff6c3d` in production and `57982c66` in preview. The branch adds no migration. The only merge conflict was in Current Status. Both release notes were retained.

At 08:27–08:30 Manila, two signed-in browser sessions showed these differences on the same records.

- Manager, MG-01. Room 101 was inspection pending. Production said it could go to a walk-in. Preview said it had to wait. The Owner got the correct answer on both builds in this round.
- Owner, OW-01. Production failed to find Garden Twin Deluxe. Preview matched the catalog on both zero rates, zero active rooms and unpublished status.
- Admin, AD-01. Both reported the successful 03:00 run. The production link opened People directory. The preview link opened System Health.

The preview source passed typecheck and 148 targeted tests. The sessions were signed out. No booking, room assignment, inspection, payment or rate decision was confirmed in this comparison.
