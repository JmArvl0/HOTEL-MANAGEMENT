# Bookings readiness card alignment

**Date:** 2026-11-30
**State:** Implemented locally and visually checked in the authenticated app.

The user showed that Arrival readiness in the Bookings review dialog still
looked like a small gray inset with a blank lower half, unlike the approved
generated image. The grid stretched an outer card beside Guest contact while
the shared readiness component rendered its own natural-height inner panel.

The review dialog now renders a single readiness card from the shared
`ReservationReadinessPanel` review variant. A live blocker count, pale amber
header, checklist rows, and assessment date/Refresh line follow the approved
concept. The clear state uses the success color. The default panel used by the
front desk arrival dialog keeps its existing layout and behavior. No readiness
API, booking callback, database object, or hotel record changed.

Verified in the running authenticated Bookings page at desktop and 390px. The
card fills its grid cell, aligns with Guest contact, and the heading/count and
Refresh remain readable on a phone. `npm run typecheck`, touched ESLint, CSS
parse, `git diff --check`, targeted Vitest (18 tests), and full Vitest (256 files,
2,586 tests) passed. Standard Turbopack build hit the existing Windows `sharp`
junction access denial; the elevated webpack production build passed and
generated 117 static pages. No booking action was clicked in browser QA.
