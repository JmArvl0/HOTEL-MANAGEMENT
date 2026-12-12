# 2026-12-12 - Housekeeper Home

Branch `task-6-housekeeper-home`, cut from `task-5-room-card-price-clarity`. No migration, no
production change, not merged.

## Work completed

- `lib/housekeeping-home.ts`: rules for priority reasons, my requests, Do Not Disturb rooms,
  failed-inspection re-cleans and low supplies.
- `components/manager/housekeeping-shift.tsx` and `app/housekeeping-theme.css`: the new sections.
- `lib/staff-data.ts`: request `completed_at`; task `dnd_set_at` and `next_arrival_early`.
- Tests: `components/manager/housekeeping-shift.test.tsx` (13).

## Decisions

- A request is "mine" when its linked room task is assigned to the worker; requests have no
  assignee that the app sets.
- A failed inspection creates an unassigned re-clean, so unclaimed ones are shown too.
- VIP flags and early check-in approvals stay hidden because Housekeeping cannot read them.

## Unresolved

- `staff_progress_guest_request` does not close the linked `housekeeping_tasks` row. This also
  happens from the Requests page. Fixing it needs a migration.
- Verified with mocked data at 390px and 1440px in both themes, not with a real Housekeeping login.
