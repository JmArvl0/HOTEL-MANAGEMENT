# 2026-12-20 - Task 24 Promo Codes

Branch `task-24-promo-codes`. Not merged, not deployed. Migration `20261220010000_promo_codes` is NOT applied.

## Done
- Manager creates a code, Owner or Admin approves or rejects it, and any of them can stop it.
- Guests apply a code on Guest details and see the saving, new total and deposit before the room is held.
- The promo line shows on review, payment, confirmation, the guest reservation, receipts, emails and staff views.
- Rules, files and the money design are in `SYSTEM.md` section 6, "Promo codes".

## Decisions
- Nightly rates and subtotal stay gross, total is net, and the discount is frozen on the hold and reservation.
- Uses are counted from holds and reservations. A confirmed booking cancelled later keeps its use.
- A date or room change never raises the discount, and is refused when it breaks the code's terms.
- Nights added in house are full price.

## Also fixed (already failing on main)
- `scripts/schema-snapshot.mjs` did not create the migration ledger that newer migrations read.
- Two database tests still called functions removed by `20261219010000`.

## Checked
- Typecheck, lint on changed files, production build, unit tests, and the database tests on CI's Postgres.
- Guest field and staff screen in Edge at 375 and 1366 px, light and dark, with sample data.

## Not checked
- No signed-in run against a real database, and no real Xendit payment with a discounted deposit.

## Next
1. Apply the migration with the Owner's go-ahead, then merge and deploy.
2. Create one small test code and make a booking with it.
