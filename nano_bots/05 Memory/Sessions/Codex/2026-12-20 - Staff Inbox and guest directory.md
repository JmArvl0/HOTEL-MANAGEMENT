# Staff Inbox and guest directory

Lost & Found and Housekeeping now share StaffInbox, a five-row queue
with the selected record alongside it, and phone Focus with bounded
jump options. One page scroll, persistent selection on resize and the
existing role permissions apply. Housekeeping keeps owned tasks first.
Room checkboxes are temporary drafts keyed by task. They prefill the
existing completion form. Inspection choices prefill its result field.
Staff must still confirm. No schema or API change.

Guest Management now uses a compact directory beside a wider profile,
with room search, a Requests tab and mobile Back to directory. Search
and loyalty narrow guest counts. Lost & Found and Housekeeping KPI
totals describe the loaded records while filters narrow the inbox.
Transportation remains unchanged.

Touched-file ESLint, typecheck, 69 focused tests, 3,485 tests across
369 files and the 168-page production build passed. The initial run
picked up separate nested worktrees. Verification excluded those copies.
Edge used the real components with isolated sample records, including
1,014 housekeeping tasks and 1,016 guests. Tested resize, both themes,
selection, paging, jump, custody dialogs, checklist isolation, KPI
filters and mobile profile focus return. No authenticated live writes,
production performance measurement, migration or deployment.
See DESIGN.md, SYSTEM.md and [[2026-12-20 - Guest Requests Inbox and staff KPIs]].
