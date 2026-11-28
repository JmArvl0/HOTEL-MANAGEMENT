# 2026-11-27 — Housekeeping post-audit implementation

- Fixed the task queue at the REST cap. Current work and pending inspections
  are read with stable task ID paging. Recent completed work is scoped to the
  Manila date, and older history remains in the room dossier. Three capped
  reads each returned all 1,038 eligible rows in the scale fixture.
- Added a Housekeeping shift home, bottom navigation and stable section links.
  Browser Back, Forward and reload restored room search. At 320×568 the
  first owned action started at y=429 and met the 44 px touch floor.
- Fixed blocked-room navigation and assistant overlap. Inspection requires an
  explicit result. Same-role inspection remains the current policy.
- Edge verified one Maintenance order after a lost response and exact retry,
  and one stock deduction after mobile guest fulfillment and a duplicate
  request. A fresh read after a failed inspection, corrective clean and final
  pass confirmed both the failed history and the clean result. Focused tests,
  typecheck, isolated build and six PostgreSQL suites passed. The final full
  Vitest run passed all 2,844 tests and all six signed-in HTTP handoffs passed.
- See [implementation report](../../../../docs/audits/housekeeping/HOUSEKEEPING-POST-AUDIT-IMPLEMENTATION.md)
  for evidence and limits. Device, staging and property acceptance remain pending.

Mobile visual follow-up after review

- Rebuilt Home around the supplied reference using a compact HAVEN header,
  live workload progress, and two priority room cards. Room readiness expands
  on demand on phones. Simplified task cards and moved workspace search to More.
- Edge verified 320, 360, 390, and 430 px, dark mode at 390 px, and 1366 px
  compatibility. Typecheck and 45 affected tests passed. Updated captures are
  linked in the implementation report.
