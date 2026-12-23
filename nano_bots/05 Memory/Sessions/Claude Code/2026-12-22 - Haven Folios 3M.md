# Haven Folios (3M)

The user approved Option A of `public/prototypes/manager-folios-preview.html` with the lighter colors, and Option B as the List tab.

## Work
- `components/folios/` holds the screen, dialog, styles and tests. `lib/folios.ts` holds the rules and `lib/folios-read.ts` the read. New route: `GET /api/manager/folios`.
- The Manager no longer loads the full ledger for Guest Folios. The Owner table is unchanged.
- Fixed two messages in the dashboard. Adjust folio read `balance` instead of `folioBalance`, and Reverse charge read `amount` instead of `reversedAmount`, so both showed a wrong amount. Stored data was correct.

## Decisions
- No database change. Existing correction routes and functions stay the authority.
- A future booking's balance is not counted as due.
- Only a designated day-close Manager sees Correct this folio.

## Not done
- Signed-in or live-data check and real phone. Not deployed.

## Verification
- Typecheck, lint and production build passed. Full suite passed: 3,872 tests in 420 files.
- The real component was checked with sample data at 320, 390, 640, 900 and 1180 px, in light and dark across those sizes, including empty, failed, view-only and very large amounts. Lowest text contrast was 5.3.
