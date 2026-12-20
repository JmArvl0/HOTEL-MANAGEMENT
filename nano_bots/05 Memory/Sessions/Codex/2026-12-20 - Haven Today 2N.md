# Haven Today 2N

Front Desk Overview now renders Haven Today with a hotel-time greeting,
linked workload cards and one priority row per reservation. The schedule
groups arrival and transfer times. Room coverage shows shortage by type.
The drawer uses shared collections and cash calculations in centavos.
The command palette finds today's stays, current in-house rooms and recent
bookings. Handover counts and approval steps are scoped to the staff member.
Stale data has a retry and disables priority actions. Manager keeps the
existing Today panel and redacted data. The accepted composition was saved
in the local premium-ui-ux design patterns.

Typecheck, changed-file ESLint, 3,536 tests in 373 files (excluding nested
worktrees) and a 168-page production build passed locally on Node 24.21.0.
The package declares Node 22. Offline Edge rendered the actual Overview
with sample records and production styles at nine widths from 320 to
1440 px. Verified both themes, filters, transfer details, schedule expansion,
reduced motion, stale and empty states. At 390 px the first priority action
began at 517 px in the isolated workspace. A local 305-stay filter exercise
recorded no tasks over 50 ms across 24 changes. This excludes network
latency and live user sessions. No authenticated transactions, migrations,
commits or deployments. Prior 2L changes remain in the working tree.
