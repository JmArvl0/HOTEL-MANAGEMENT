# Housekeeping Room Handoff Integration — reverted after clarification

The user clarified that the approved image was to be implemented in the
prototype first. The local live Housekeeping changes described below were
removed by targeted patches in this continuation. The live queue and role
access are back to their previous state; the approved detail was kept in the
now-retired development preview for review. The original record is retained as
history, not as current implementation status.

The user approved the Room Handoff detail image and asked to implement it in the system. The live Housekeeping queue now has a selectable room detail panel alongside the existing task groups. It shows the recorded room readiness, arrival date, turnover progress, responsible team, assignee, notes and available activity timestamps. The same component is visible to Housekeeping, Front Desk and Manager, the accounts that reach this live queue. Owner has a separate executive dashboard with its existing department risk summary; Maintenance keeps its current Rooms and work-order access. No new Housekeeping permission was granted.

The selected panel uses the existing audited task actions. Pass inspection and Fail / reclean open the current inspection form with the result preselected; a failure still requires a reason before the server creates reclean work. Manager can prioritize, Front Desk remains view-only. Readiness is only displayed when a turnover is completed, inspection is passed or not required, the room is recorded clean and available, and no maintenance block exists. The live reservations query exposes an arrival date, not a check-in time, so the panel does not show the prototype's sample countdown. The live task query now includes `inspected_at` for activity.

Verification: typecheck and focused Housekeeping tests passed (19 component tests; 35 tests including workflow after the final query change). Scoped ESLint passed. Full `npm test` passed 2,905/2,905 in 302 files before the final timestamp query/text adjustment; an isolated elevated production build also passed before that adjustment. A concurrent full-test/build run had three unrelated failures that passed on their own and on the subsequent standalone full suite. The first sandboxed build hit Windows `EPERM`; the elevated retry passed. Temporary build output and Next-generated config edits were removed. Signed-in browser review was attempted but the staff page stayed in a loading state and the Brave tab then timed out, so the final visual layout has not been verified manually. No migration, deployment or permission change was made. Preserve concurrent Cash & Shifts work.
