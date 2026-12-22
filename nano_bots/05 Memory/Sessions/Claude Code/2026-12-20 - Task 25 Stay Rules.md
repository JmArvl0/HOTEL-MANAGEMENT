# 2026-12-20 - Task 25 Stay Rules

Branch `task-25-stay-rules`, built on `task-24-promo-codes`. Not merged, not deployed. Migration
`20261220020000_stay_rules` is NOT applied.

## Done
- Manager creates a minimum stay or a no check-in rule, Owner or Admin approves or rejects it, and any of them can stop it.
- Guests see closed dates and the minimum in the calendar before they choose, and the reason on rooms they can't book.
- The database refuses a hold or a guest date change that breaks a rule.
- The staff booking dialog warns and lets staff continue.
- Promo codes and Stay rules share one menu item, list and form.

## Decisions
- Rules read the arrival date only. The strictest active rule wins.
- The exact rule for each path is in `SYSTEM.md` section 6, "Stay rules".
- Extensions and staff bookings are never blocked.

## Checked
- Typecheck, lint, unit tests, production build, and the database tests on CI's Postgres.
- Both patched live functions still contain the expected text (read-only check on 2026-12-20).
- Calendar, planner, room cards, staff screen and booking dialog in Edge at 375 and 1280 px with sample data.

## Not checked
- No signed-in run against a real database.

## Next
1. Apply Task 24's migration, then this one, with the Owner's go-ahead. Then merge and deploy.
2. Create one short test rule and check it in the guest calendar.
