# Admin history and occupancy week

Follow-up to [[2026-12-26 - HAVEN AI Production QA]] on `179d54e9`. The Owner requested fixes, deployment and live retests for AD-02 and OW-02.

- AD-02. Both Admin sign-out controls now wait for NextAuth, then replace the current history entry. A dashboard entering the back/forward cache hides the document and reloads on restoration to run the server session check. The original observation was intermittent. Continued server access was never established.
- OW-02. The graph and the data explaining it use tonight through night six. The shared occupancy forecast retains all eight rows. A year-end regression test reproduced the extra Jan 2 row before the change. It now checks the dates, scale, missing-forecast note and original data.
- Typecheck, ESLint on six changed TypeScript files and 44 focused tests passed. The full suite passed all 4,622 tests in 494 files with a 20-second test timeout. The Next.js webpack build passed with isolated CI settings. No database or policy changes.
