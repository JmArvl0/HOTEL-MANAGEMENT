# Forecast check and longer outlook (2026-12-13)

Tasks 8 and 9. Branches `task-8-forecast-backtest` and `task-9-forecast-horizon` (stacked). Not merged or deployed.

- Task 8: re-runs the occupancy forecast on the last 90 nights and saves average error, percentage error and
  bias. Migration `20261213060000_analytics_backtests`. "Forecast accuracy" card for Manager and Owner. See D-043.
- Task 9: 30, 60 and 90-day outlook with a likely range and certainty labels. No migration. See D-044.
- `scripts/sample-history.mjs` makes invented bookings for a local demo or test database only.

Sample accuracy says the code works; it says nothing about the real hotel. The sample repeats the same pattern
every year, so its long-range results with two years of history are better than real ones will be.

Not checked: the new reads through the real Supabase API, and the daily job on Vercel.

Next: Owner decides on merging. Apply the Task 8 migration before deploying.
