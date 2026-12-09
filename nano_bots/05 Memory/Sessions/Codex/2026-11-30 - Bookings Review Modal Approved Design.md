# Bookings review modal — approved design

**Date:** 2026-11-30
**State:** Implemented locally; authenticated browser visual QA completed.

The user approved the generated Bookings review concept and requested live
integration. `ReservationDetailModal` in `manager-dashboard-client.tsx` now
uses the existing shared `Modal` frame with a status beside the reservation
number, a real-data stay strip, Overview/Payments/Requests/History tabs, and
paired fact cards. The footer keeps Close, Cancel reservation and the main
check-in/checkout action visible. Its Reservation tools disclosure contains
the other existing actions, including Mark no-show. Role guards and callbacks
are unchanged. Financial, request, transportation, lifecycle and room records
remain available in their tabs. No API, database, or hotel record changed.

The shared modal gained an optional title suffix and its focus trap skips
hidden tab panels and closed disclosures. CSS stays scoped to the Bookings
review dialog, using the system ink, white, cool gray and semantic status
colors. Neutral card shadows are more visible; the cards stack on narrow
screens. The stay strip shortens recorded date ranges for readability. The
HAVEN AI peek remains hidden while a shared modal is open.

Verification: targeted Vitest 12/12; full Vitest 256 files and 2,586 tests;
`npm run typecheck`; touched ESLint with zero errors (six existing warnings);
CSS parsed with PostCSS; `git diff --check`; elevated
`npx next build --webpack` compiled and generated 117 static pages. Standard
`npm run build` still fails on the Windows Turbopack sharp junction permission;
ordinary webpack could not write `.next` under the sandbox. The running,
authenticated Bookings page was visually checked at desktop, 390px and 320px.
Overview, Payments, Requests, History and Reservation tools were opened. A
mobile footer order issue was found and fixed; the final 320px check showed
all four tabs and a compact footer. No destructive booking action was clicked.
