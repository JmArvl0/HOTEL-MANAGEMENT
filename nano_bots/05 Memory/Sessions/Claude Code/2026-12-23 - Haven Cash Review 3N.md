# Haven Cash Review (3N)

The user approved Option A of `public/prototypes/manager-cash-review-preview.html`, with Option B as the List tab.

## Work
- `components/cash-review/` holds the screen, dialog, styles and tests. `lib/cash-review.ts` holds the rules and `lib/cash-review-read.ts` the read. New route: `GET /api/manager/cash-review`.
- The Manager no longer loads the reconciliation ledger or the old cash exceptions panel for this section. The Owner dashboard has no drawer review yet (3O).
- The day-close message that points to Drawer & Refund Review now leads to the drawers themselves.

## Decisions
- No database change. Saving uses the existing cash-shift reconcile and cash exception routes.
- Refunds are view only because Finance pays them.
- A paid hotel refund record wins over the Finance step. A refund with no Finance record shows as Not sent yet.
- Reviewed drawers go back 60 days here. Older ones stay in Cash & Shifts.

## Not done
- Signed-in or live-data check and real phone. Not deployed.

## Verification
- Typecheck, lint of the changed files and production build passed.
- Full suite of 4,010 tests: 3,984 passed while the machine was busy with other checks. The 26 failures were in 20 files, 22 of them 5-second timeouts. All 20 files passed when rerun with four workers (236 tests with the new ones).
- The real component was checked with sample data at 320, 390, 640, 900 and 1180 px, in light and dark across those sizes, including empty, failed, view-only and very large amounts. Lowest text contrast was 5.45.
