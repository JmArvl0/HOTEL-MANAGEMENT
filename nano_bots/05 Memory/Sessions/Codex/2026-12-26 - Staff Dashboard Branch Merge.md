# Staff dashboard branch merge — 2026-12-26

The branch `feature/staff-dashboards-2026-12-08` was merged against
`origin/main` at `9eaf90dd` in an isolated worktree. The merge reported 14
content conflicts. Current main has newer Housekeeping and Maintenance homes,
shared Bookings behavior after Accounting retirement, parallel dashboard reads,
and a visibility-aware refresh hook. The conflicting older branch code was
superseded by those current implementations. The unused workspace overview and
polling hook were excluded from the merge result.

The retained additions are the development-only, sample-data Housekeeping
dashboard prototype, four archived December 8 session notes, and an ignore rule
for generated `.next-*` directories. No database migration or deployment was
part of this merge.

Verification on the resolved tree: `npm run typecheck` passed; 49 focused tests
passed; scoped ESLint passed; `npm test` passed all 4,628 tests in 495 files
when `NODE_OPTIONS=--localstorage-file=./.tmp-test-localstorage` was set for
Node 26 test workers; and `npm run build` passed. The first full run without
that Node option failed in unrelated tests because `localStorage` was
unavailable. The temporary storage files were removed after verification.
No signed-in browser QA was performed for the retained prototype.
