# Pre-Merge Staff Design Recovery — 2026-12-02

User asked to retain the designs before the 58-conflict reconciliation merge
and confirmed that the live local screens should also use them. The source
commit is `5d42340`; merge `f439932` preferred current-main designs for several
conflicted modules and removed several feature workspace components.

## Verified work

- Created `design-archive/pre-merge-58-conflicts-5d42340.zip` from `git
  archive`; .NET ZipFile opened it and counted 1,958 entries (45,561,476 bytes).
- Restored the earlier room group/card presentation in the current Front Office
  Room Management board. After browser inspection exposed narrow text wrapping,
  adjusted the grid minimum width and compact card heading placement.
- Restored Guest Requests and Transportation queue/detail selection on their
  current review and Fleet action flows. Added meaningful selected-item tests.
- Applied the old Cash & Shifts stylesheet to the current component. Added
  scoped visual treatments for Housekeeping, Manager Overview, Approvals,
  Accounting and guest tables/profile, and Manager Reports. Lost & Found was
  already close to the archived presentation.
- Typecheck passed. Ten focused test files passed 113 tests; the full suite
  passed 297 files and 2,881 tests. ESLint on touched TS/TSX exited with zero
  errors and 16 warnings. An isolated `npm run build` using Node 22 and webpack
  compiled and generated 145 pages. The first sandboxed build hit `EPERM` on a
  generated directory; the elevated rerun succeeded. A second isolated build
  after the room-card CSS correction also passed and generated 145 pages.
- Signed-in Front Desk browser QA at 964px showed the local Room Management
  cards after the width correction, Guest Requests queue/detail, and
  Transportation queue/detail with real records. No operational action was
  submitted. Other role-specific screens and print layouts were not inspected.

## Current limits

The archived Billing and Guest Management components reference removed root
API endpoints. The archived Manager Overview expects dashboard fields absent
from the current contract. Their visual patterns were applied to supported
live counterparts without restoring retired behavior.
