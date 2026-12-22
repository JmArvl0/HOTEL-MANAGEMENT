# Guest ride tracker

The user dropped the 3J Transfer Vehicles redesign because Fleet runs rides. They approved the map version of `public/prototypes/guest-ride-tracker-preview.html`, with notices and a reminder before pickup. A drawn scene was rejected as AI-looking, and the page must not lag.

## Work
- `lib/ride-progress.ts` (client-safe rules and wording), `lib/ride-progress-server.ts` (step times and confirmed pickup from applied Fleet events).
- `lib/ride-notices.ts`: notices and reminders. `app/api/ride-reminders`, `.github/workflows/ride-reminders.yml`.
- `lib/ride-map.ts`, `components/customer/ride-map.tsx`, `public/ride-maps`: stored map pictures and pin geometry.
- `components/customer/ride-tracker.tsx`, `use-ride-safety.ts`, `transportation-request-list.tsx`. The old `fleet-ride-safety` component is replaced.
- Small edits: Fleet callback, `fleet-delivery.ts`, ride-safety route, Transportation page, bell refresh in `customer-shell.tsx`.

## Decisions
- No database change. Notices reuse `transportation_scheduled` and `transportation_cancelled`; a fixed id per event stops duplicates.
- Fleet goes straight to a driver, so the tracker has no "Accepted" step. "Booked" shows only when a ride was scheduled first.
- `IN_TRANSIT` is shown as "Ride started". "Picked up" and ratings wait for Fleet to agree.
- The Fleet quote stays hidden from guests until Front Desk confirms the fare, as before.
- Vercel cron here is daily only, so reminders need the GitHub workflow variable and secret, or another scheduler. An open ride page also triggers them.
- First scheduled run can announce the current stage of rides already open for yesterday to tomorrow, once each.

## Verification
- Full suite: 3,818 of 3,821 passed; three Haven Activity tests failed under load and passed on a separate rerun. Typecheck (without stale `.next` route types), scoped lint and production build passed.
- Real component with sample data at 320, 390, 768, 1000 and 1280 px in light and dark. Under 50 ms per tap and about 100 fps at 4x CPU slowdown.

## Not done
- Signed-in or live-data check, real phone, live Fleet callback. Not pushed or deployed.
- Transfer Vehicles stays until no hotel-run rides are open.
