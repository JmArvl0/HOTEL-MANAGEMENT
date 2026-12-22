# 2026-12-21 - Task 26 Early and Late Limits

Worktree `.worktrees/task-26-approval-limits`, from origin/main `15c25596`. Not committed, merged or deployed.
Migrations `20261221020000_stay_time_approval_limits` and `20261221050000_stay_time_policy` are NOT applied to the hosted database.

## Done
- Owner screen (Operating day & close): fee rule and approval limits for each kind, saved separately with a reason.
- Front Desk form: normal time, room check, fee, guest's answer, waiver, earlier requests.
- Requests above a limit go to the Manager or the Owner through the existing approvals inbox.
- The reminder email shows the approved early time.
- The rules are in `SYSTEM.md` section 7.8.

## Follow-up: last room of a type (same day)
- Cause: bookings by room type only counted booked nights, so a late checkout did not count on its checkout day.
- Fix: `stay_time_room_claims` feeds the one shared room count, the exact-room check and the website count.
- Also fixed: two late checkouts could leave one arrival with no room, an upgraded guest was counted under the
  booked type, and a late checkout could follow a guest into a room someone else needs that day.
- The cleaning time is saved with each approval, so a later rule change cannot cancel a booking in progress.

## Approved policy, built locally (same day)
- The Owner approved the plan with all five choices and three conflict answers. Commit, release and activation were not approved.
- One new migration, `20261221050000`: percentage fee, cleaning time per room type, past checkout list, sales hold, waivers.
- New: `/api/stay-time`, `components/front-desk/past-checkout-panel.tsx`, `early-delay.tsx`. Owner settings and the form were extended.
- Front Desk waivers were removed and the Manager's waiver limit is now a percentage.
- The overstay hold stops new sales only. It never refuses a deposit for a booking that already exists.
- Alerts depend on an open HAVEN page. There is no timed job, email or text.

## Decisions
- No hotel policy was chosen. Every limit and fee starts unset and bill posting starts off.
- Staff can no longer file these two through the generic approval form.

## Checked
- Migration replay, including both legacy layouts, and `scripts/stay-time-limits-db-test.mjs` (25 scenarios with concurrency).
- The other CI database scripts, typecheck, lint, unit tests and production build.
- Final rerun: 3,721 unit tests (one unrelated guest requests test failed once under load, passed alone), 23 database suites, all three replays, types and lint.
- With nothing set, in Edge: request, Manager approval or rejection, Front Desk applies, then the public search shows the type sold out.
- Owner, Front Desk and Manager screens in Edge on a disposable database. Owner and late checkout also at 375 px.

- Approved policy, final run: all 58 plan scenarios, 3,732 unit tests, 23 database suites, three replays, types, lint and build.
- Edge on the production build with sample data: 9 checks (Owner settings, alert, late checkout, waiver request, Manager
  decision and waiver, bill, website). Under the development server the page can reload in a loop; use the production build.

## Not covered
- In the browser this round: approving a waiver request in Approvals, early check-in, and the "Room was not ready" box.
  They have database or component tests only.
- Staying past checkout without a request is never charged by itself.

## Still needed
Go-ahead to commit, to release, and to enter the policy values. Housekeeping's confirmed suite cleaning times.

## Next
1. Review, then commit and merge with the Owner's go-ahead. Apply the migration before deploying the app:
   the new reminder query reads `early_check_in_from`, and room search calls `stay_time_room_claims`.
