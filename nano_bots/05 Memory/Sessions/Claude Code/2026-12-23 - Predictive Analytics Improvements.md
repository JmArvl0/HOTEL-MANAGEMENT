# Predictive Analytics improvements

Branch `predictive-improvements`, cut from `haven-ai-per-role`. Merged to main with the Owner's go-ahead, not deployed, no migration, no live data changed.
The Owner asked for these before any merge.

## Work
- Weekend and weekday nights learn separately in the 7-night forecast (`occupancy-v4`, `lib/analytics/nights.ts`).
- Revenue forecasts are scored on past periods (`revenue-backtest.ts`), saved with the daily check.
- Approved rates are compared with similar nights (`price-changes.ts`, `rate-history.ts`); weak results halve that kind of suggestion.
- Explain with Gemini on all eight views, with holidays and accuracy, and a number check (`lib/ai/number-check.ts`).
- Smaller screens: one title, short tabs, one line of figures, long tables on request. New cards: Revenue accuracy, Did past rate changes help?

## Decisions
- [[Decisions]] D-048.

## Checked
- Full suite 4,306 tests on the code merged with main, typecheck, lint on touched files, production build.
- All eight views with sample data at 375, 1024 and 1360 px, dark at 375 and 1360, long names and failed requests.

## Not checked
- Real records, a real Gemini answer, a signed-in session, a real phone.

## Notes
- Accuracy reads "Not enough past nights yet" after a deploy until the next daily run, because the check has a new version.
- Limits of the revenue check: today's base rates are used for past periods, and periods overlap.

## Next
- Deploy with the Owner's go-ahead, then a signed-in check after one daily run.
