# Manager inspects after a serious repair

Branch `room-safety-rules`, a separate commit after [[2026-12-23 - Serious Problems Block Rooms]]. PROVISIONAL: the Owner has not chosen this yet. To drop it, revert the commit; its migration `20261223050000_manager_inspects_after_repair` is NOT applied. Not merged, not deployed, no live data changed.

## Rule
- A housekeeper must finish the checklist (bed and linen, bathroom, trash, towels and amenities) and answer the damage question. The room is then Ready directly, with who and when.
- "Yes" to damage opens the problem report. The cleaning cannot finish without it.
- The Manager inspects only a room that comes back from a high, urgent or critical repair block.
- The Manager can send any Ready room without a guest back for cleaning, with a reason.
- Housekeeping, Owner and Admin cannot record an inspection, in the API or the database.

## Decisions made while building
- "Usable" on a report Maintenance never confirmed is a false alarm: no inspection. "Usable" after a confirmed block still needs one.
- The priority at the time of the fix counts.
- A repair during a stay leaves the guest alone. The cleaning after checkout is inspected.
- A room fixed with "No cleaning needed" waits for the Manager too.
- The existing policy setting now switches this rule and is called "Manager inspects after a serious repair".
- The daily cleaning during a stay uses the same checklist. Guest deliveries have none.
- The workload forecast no longer plans one inspection per checkout.

## Release
- The app and the migration depend on each other. Deploy the app, then apply both migrations right after. In between, finished rooms wait for inspection. The other order stops the old app from finishing any cleaning.
- Rooms already waiting for inspection keep waiting, and the Manager passes or fails them. The migration changes no existing row.

## Checks
- New `scripts/manager-inspection-db-test.mjs`: 12 checks on a throwaway local PostgreSQL 18, added to CI. The four older scripts that finish or inspect a cleaning were updated and pass.
- Full suite: 458 files, 4249 tests passed. Typecheck and build pass, lint has no errors.
- Screens checked with sample data in headless Edge at 375 and 1280 px.

## Not checked
- Signed-in pages with real data, a real phone, and how many live rooms are waiting for inspection.
- The "report the damage, then finish" sequence in a browser against a real database. Its parts are tested separately.
