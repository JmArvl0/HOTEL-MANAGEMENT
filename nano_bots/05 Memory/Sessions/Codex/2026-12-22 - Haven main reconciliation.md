# Haven main reconciliation

- Combined 6f585066 (through Studio and Explore) with GitHub main e56fa48e, including promo codes and stay rules. Replayed the incoming dashboard additions for Admin, Manager and Owner. Kept one compact calendar for homepage and booking, with keyboard-accessible reasons for closed arrivals and early departures.
- Local verification on the merge tree passed 92 focused tests, all 3,836 tests in 416 files, production build, standalone typecheck and diff checks against both parents. ESLint had 10 unused-code warnings and no errors. Regenerating Next route types cleared stale references to retired endpoints.
- No additional migration files relative to GitHub main. The project records already report the two incoming versions applied. No live ledger query, migration, manual browser run or deployment in this reconciliation. Separate worktrees and pending transportation work remained outside the merge.
