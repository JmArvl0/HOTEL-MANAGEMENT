# Haven Repairs (3L)

The user approved Option A of `public/prototypes/maintenance-repairs-preview.html`, then said the Option B floor map is better. The map (`repair-map.tsx`) is now the opening view and the Option A list is the List tab.

## Work
- `components/maintenance/haven-repairs.tsx` replaces the Maintenance orders table for Maintenance and Manager. `repair-dialog.tsx` holds the step track and the form for each step.
- `lib/repairs.ts` holds the client-safe rules: next step, other steps, sort order, guest impact.
- The old maintenance buttons and their separate dialogs are removed from the dashboard and `manager-resource-view.tsx`. The Owner keeps the read-only table.

## Decisions
- No database change. `/api/maintenance/home` also returns the active rooms and their floors. The database functions stay the authority.
- The order of open repairs comes from `/api/maintenance/home`. A failed check is named, never shown as "no guest affected".
- A repair on hold is resumed before it can be marked fixed.
- A Manager can raise a priority but is never offered a lower one.

## Not done
- Signed-in or live-data check and real phone. Not pushed or deployed.

## Verification
- Full suite with the floor map: 3,839 of 3,856 passed. The other 17 were unrelated, failed while the computer was under heavy load and passed when rerun. Scoped lint, typecheck and production build passed.
- Later color change (light tiles, solid red only for guest impact): lowest text contrast 5.56 light, 6.03 dark.
- Real component with sample data at 320, 390, 640, 900 and 1180 px, light and dark: claim to close, hold, Manager priority, failed arrivals check.
