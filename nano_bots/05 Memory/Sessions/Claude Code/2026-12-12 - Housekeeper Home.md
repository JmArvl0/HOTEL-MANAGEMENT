# 2026-12-12 - Housekeeper Home

Branch `task-6-housekeeper-home`, cut from `task-5-room-card-price-clarity`. One
migration, `20261212020000_guest_request_closes_room_task.sql`, not applied to the hosted database.
Not merged.

## Work completed

- `lib/housekeeping-home.ts`: rules for priority reasons, my requests, Do Not Disturb rooms,
  failed-inspection re-cleans and low supplies.
- `components/manager/housekeeping-shift.tsx` and `app/housekeeping-theme.css`: the new sections.
- `lib/staff-data.ts`: request `completed_at`; task `dnd_set_at` and `next_arrival_early`.
- Tests: `components/manager/housekeeping-shift.test.tsx` (13).
- Follow-up approved by the Owner: `staff_progress_guest_request` starts and completes the linked
  room task too. Checked by `scripts/guest-request-task-sync-db-test.mjs` (7).

## Decisions

- A request is "mine" when its linked room task is assigned to the worker; requests have no
  assignee that the app sets.
- A failed inspection creates an unassigned re-clean, so unclaimed ones are shown too.
- VIP flags and early check-in approvals stay hidden because Housekeeping cannot read them.

## Unresolved

- Room tasks left open before the migration are not closed by it.
- Maintenance has the same one-way link: completing a Maintenance request does not resolve its work
  order. Left alone because resolving needs repair details.
- Verified with mocked data at 390px and 1440px in both themes, not with a real Housekeeping login.
