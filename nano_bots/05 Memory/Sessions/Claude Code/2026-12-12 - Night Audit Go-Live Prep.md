# 2026-12-12 - Night Audit Go-Live Prep

Branch `task-2-night-audit-ready` (worktree `.worktrees/task-2-night-audit-ready`), cut from
`task-1-remove-accounting`. Task 2 of the HAVEN plan, preparation only: no change to the hosted
database, not merged into main. Go-live target is about 5 January 2027, before the capstone
defense in the second or third week of January.

## Work completed

- `scripts/night-audit-rehearsal-db-test.mjs`: end-to-end local rehearsal (9 steps). The Owner
  assigns main and backup day-close Managers; tracking starts; an overdue departure blocks the
  close (`UNRESOLVED_DEPARTURE`, no Finance row); Front Desk sees it but cannot close; Front Desk
  checks out normally; the Manager closes; the date moves by one; one `finance_handoffs`
  `operating_day` row and one audit entry exist.
- `docs/runbooks/night-audit-go-live.md`: go-live checklist (deploy Task 1 with its migration,
  suspend the one Accounting account, read-only backlog count query, clear stuck stays through
  Front Desk, assign Managers, activate, first close), the daily routine with a blocker table,
  and a 3-minute defense demo script.
- `components/manager/night-audit-panel.tsx`: close checks are shown in plain words with who fixes
  them, the booking button reads "Open booking", and an unassigned Manager is told to ask the
  Owner. Test added in `components/manager/hotel-operations.test.tsx`.

## Decisions

- The Owner chose to suspend (not convert) the one production Accounting account. It goes in the
  go-live checklist; nothing in production was changed in this session.

## Findings

- The UI for coverage (Owner → Executive Operations → Operating day & close → Close Day
  coverage), activation and close already worked after Task 1.
- Building an overdue departure in a test must insert the room assignment before marking the stay
  checked in, because `hotel_assignment_period` moves a checked-in stay's new assignment to today.
- Tracking has no off switch in the app once activated.

## Larger gaps (not fixed)

- No reminder or notification when the day is not closed (only the "remains open" banner).
- A Manager's "Open booking" view cannot check a guest out; Front Desk must do it.
- No way to see or close several missed days at once; they close one by one.

## Next action

Owner reviews branches `task-1-remove-accounting` and `task-2-night-audit-ready`, then follows
the runbook around 5 January 2027.
