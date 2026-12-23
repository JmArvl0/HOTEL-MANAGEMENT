# Live check fixes 3

Branch `fix-live-check-3`, cut from main `6099c793`. Merged to main (`e58770e3`, CI passed) with the Owner's go-ahead. Migration `20261223030000_group_request_follows_booking` is applied to the hosted database. Not deployed yet.

## Work
- Awaiting inspection: the dashboard counted rooms in the `inspection` state, the Tasks page counted pending inspections. Both now count tasks and say how many rooms are still occupied or reserved. Overdue cleaning moved beside the open cleaning tasks, and cancelled tasks no longer count as open.
- Ready to assign: the Rooms page counted every room with the stored status `available`. It now uses the room board state, on the cards and the badges.
- Housekeeping's "maintenance blocks" hint was always 0 for that role. It now shows the blocked rooms.
- Operational Handover accepts an exact `HVN-` number, typed or pasted, in the form and on the server.
- `/breakfast-service` uses the staff palette, boxes and buttons (`breakfast-service.css`). Same behaviour.
- Phones: header button labels need their own `<span>`, or the button shrinks to a 44px square. The page header no longer leaves an empty gap.
- The AI button remembered its first position after the screen changed size. An unmoved button now follows the stylesheet.
- Dark captions under the dashboard numbers went from 3.32:1 to above 4.5:1, with the Room status names (1.31:1 before).

## Second batch: guest findings
- Several rooms: requests are kept on the first room on purpose, so they are filed once. Nothing handled a cancelled first room. The new trigger moves unreviewed checkout requests and the notes to the next booked room, and withdraws them when no room is left. Booking HVG-261223-76D6FF is not repaired by it.
- My Stay shows 3:00 PM and 12:00 PM (`displayTime`).
- Guest dropdowns were light in dark mode at every width, on every guest page: `.customer-shell:not(.dark)` always matched, because dark mode is the absence of `.theme-light`.
- "View stay" is separated from the room names on the review, payment and guest details pages.

## Ride to Fleet, findings only (RSV-C8F24FE1)
- Signature `REQUESTED:1|OUTBOUND::0:false`: request version 1, one outbound leg, no status from Fleet yet, nothing flagged for review.
- "Needs attention" there means a send was tried and failed for now (outbox `FAILED`). A 401 or 404 from Fleet would have set the review flag to true. Read later: `FLEET_DELIVERY_UNCERTAIN`, one attempt. HAVEN got no readable answer (timeout, connection, redirect or unreadable reply), not a refusal.
- Sending runs right after the request, then again only when the guest opens the ride or confirmation page, on the daily 01:05 UTC cron, or when Front Desk sends it. The GitHub schedule only sends reminders. Up to 8 attempts.
- There is no time limit behind "Needs attention". One failed send shows it, even 34 days ahead.
- The map pin is `website_hotel_location` (seeded as Rizal Park, a demo pin). The address text is `hotel_operational_policies.transfer_hotel_label` (seeded as Ayala Avenue, Makati), and that text is what Fleet receives.

## Open policy choices
- One housekeeper can clean and pass the same room. `housekeeping_inspect_task` does not compare `completed_by` with the inspector.
- A reported issue starts as `serviceable`, so passing the inspection makes the room assignable until Maintenance records a blocking diagnosis.

## Checks
- Full test suite: 455 files, 4233 tests passed. A small header style and one hint text changed after it started, so the 54 related files (499 tests) were run again and passed.
- Typecheck and production build pass. Lint has no errors.

- Second batch: the several-room database test (25 checks) and the other database tests pass on a throwaway local PostgreSQL 18. Guest pages were checked with sample data at 375 and 1280 px.
- Full suite after the second batch: 458 files, 4236 tests passed. Typecheck and build pass.
- CI on 5c5c09e8 failed on one older test, promo-code-field: it checked focus before the page had moved it. It failed 1 of 9 runs locally. The test now waits; 24 of 24 runs passed.

## Not checked
- Signed-in pages with real data. Screens were checked with sample data in headless Edge at 375 and 1280 px, light and dark.
- The session countdown in the dark top bar is hard to read on desktop (1.80:1). Not changed.
