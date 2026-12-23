# Live check fixes 3

Branch `fix-live-check-3`, cut from main `6099c793`. Not merged, not deployed, no migration, no live data changed.

## Work
- Awaiting inspection: the dashboard counted rooms in the `inspection` state, the Tasks page counted pending inspections. Both now count tasks and say how many rooms are still occupied or reserved. Overdue cleaning moved beside the open cleaning tasks, and cancelled tasks no longer count as open.
- Ready to assign: the Rooms page counted every room with the stored status `available`. It now uses the room board state, on the cards and the badges.
- Housekeeping's "maintenance blocks" hint was always 0 for that role. It now shows the blocked rooms.
- Operational Handover accepts an exact `HVN-` number, typed or pasted, in the form and on the server.
- `/breakfast-service` uses the staff palette, boxes and buttons (`breakfast-service.css`). Same behaviour.
- Phones: header button labels need their own `<span>`, or the button shrinks to a 44px square. The page header no longer leaves an empty gap.
- The AI button remembered its first position after the screen changed size. An unmoved button now follows the stylesheet.
- Dark captions under the dashboard numbers went from 3.32:1 to above 4.5:1, with the Room status names (1.31:1 before).

## Open policy choices
- One housekeeper can clean and pass the same room. `housekeeping_inspect_task` does not compare `completed_by` with the inspector.
- A reported issue starts as `serviceable`, so passing the inspection makes the room assignable until Maintenance records a blocking diagnosis.

## Checks
- Full test suite: 455 files, 4233 tests passed. A small header style and one hint text changed after it started, so the 54 related files (499 tests) were run again and passed.
- Typecheck and production build pass. Lint has no errors.

## Not checked
- Signed-in pages with real data. Screens were checked with sample data in headless Edge at 375 and 1280 px, light and dark.
- The session countdown in the dark top bar is hard to read on desktop (1.80:1). Not changed.
