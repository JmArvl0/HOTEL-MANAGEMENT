# Serious problems block rooms

Branch `room-safety-rules`, cut from main `e58770e3`. Not merged, not deployed, no live data changed. Migration `20261223040000_serious_problem_blocks_room` is written and NOT applied.

## Rule
The Owner decided that a room with a serious reported problem goes to Maintenance by itself. `high`, `urgent` and `critical` block; `low` and `normal` only open the work order.

## Work
- Two triggers on `maintenance_orders` cover every way a report is filed, so the five functions that insert one stay as they are. They use the existing `serviceability_impact='blocked'`, which assignment, check-in and sale already respect.
- `housekeeping_inspect_task` refuses a pass on a blocked room. A fail is still allowed.
- A report that blocks a room cannot be cancelled.
- Front Desk (Haven Today) and the Manager (Haven Brief) get a "Rooms to replace" list: bookings from today on whose assigned room is blocked. The Manager's reservation badge says "Room needs replacing", also for later arrivals.
- Report forms say that high and urgent block the room. Marking a blocking repair fixed now starts on "Yes, send Housekeeping".

## Decisions made while building
- Raising a report again blocks the room even if Maintenance had said it was usable.
- Planned equipment service and reports without a room never block.
- "No cleaning needed" is still allowed after a repair. A room that was already clean is then ready at once.
- Reports already open are not changed. Raising one later applies the rule.

## Open
- Who inspects cleaned rooms: see [[2026-12-23 - Manager Inspects After Repair]], built as a separate commit and waiting for the Owner's choice.
- Found, not fixed: reporting a problem with no room always fails, because `maintenance_orders.room_number` cannot be empty and `maintenance_create_work_order` leaves it empty.

## Checks
- New `scripts/serious-problem-room-db-test.mjs`: 12 checks on a throwaway local PostgreSQL 18, with a room being assigned at the same moment. 41 database test scripts pass.
- 10 older database scripts fail: 7 fail the same way on main, 3 need a server on another port. CI does not depend on them.
- Full suite: 458 files, 4240 of 4241 passed. `request-round-trips` timed out under load and passes alone (17 of 17). Typecheck and build pass, lint has no errors.
- Screens checked with sample data in headless Edge at 375 and 1280 px, light and dark.

## Not checked
- Signed-in pages with real data, and how many open live reports are already high or urgent.
