# Dashboard Brief, Executive Floor Map and Guest Stay Pass

Implemented the user's selected combinations on `codex/brief-floor-map-stay-pass`
from `9014bda8` in the isolated `.worktrees/haven-approvals-brief` checkout.

- Manager, Front Desk, Housekeeping, Maintenance, Owner and Admin have Brief
  and Timeline. Work uses existing role data and navigation. Preserve alerts
  alongside room readiness. Untimed tasks and departures have no assumed hour.
- Executive Operations and Departments start in Floor map. Direct links to
  scoped queues open Watch. Kept read-only details, linked work and return
  navigation. Spaced the room rows and centered icons. Also centered bed
  diagrams in Room Configuration and checked Haven Money and Security.
- Guest My Reservations starts with Stay pass. Calendar handles overlapping
  dates, keyboard activation and cross-page selection. Keep payment summaries
  scoped to the current page. Other stays link to details and receipts.
  Replaced the old guest card and updated details, Express Pass and refunds.

Typecheck, touched-file ESLint, 525 suites with 5,160 tests, production build
and whitespace checks passed. Used Node 24.21.0 locally, project target 22.22.2.
Offline Edge rendered the components with synthetic test inputs at widths
320, 390, 1024 and 1360. Checked room and shift dialogs, booking details,
Express Pass, refund policy, keyboard selection, overflow and icon alignment.
Separate light and dark axe checks found no violations on the tested states.
Removed this study, ZIP, screenshots and temporary checks. All 228 focused
tests in 18 files passed after cleanup. No authenticated end-to-end run,
live changes, migrations or deployment.
