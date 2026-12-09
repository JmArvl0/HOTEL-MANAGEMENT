# Bookings Staying guests panel

**Date:** 2026-11-30
**State:** Implemented locally and visually checked in the authenticated app.

The user requested improvement from Staying guests through the bottom of that
section in the Bookings review modal. The previous content was loose prose, a
guest row and form controls without a clear visual hierarchy. The review
variant of `ReservationPartyPanel` now uses one cool-paper surface: heading
and live count/capacity, an amber incomplete-register notice, guest roster
with readable age/attendance labels and ID status, companion form, and a
separated action area. Edit fields move below the guest summary and stack on
phones. The default arrival-dialog presentation retains its existing layout.
Guest counts, capacity limits, ID actions, save payload and role gates are
unchanged. No booking or database record was modified in browser QA.

Authenticated desktop and 390px browser checks covered the read and edit
states. `npm run typecheck`, touched ESLint, CSS parse, Impeccable detector,
targeted Vitest (12), `git diff --check`, full Vitest (256 files / 2,586 tests),
and elevated webpack production build (117 static pages) passed. Standard
Turbopack still fails on the known Windows `sharp` junction permission issue.

## Approved compact register revision

The user approved a compact register image for this section only. The review
variant now puts the saved-member tally and room capacity on one line, uses a
short amber or green register status, and shows numbered primary and companion
rows. When the register is empty, Add primary guest creates a prefilled draft;
the companion action remains unavailable until that primary is saved. Once
saved, Add companion reveals inline entry fields on demand. Draft members show
Pending save and do not increase the registered tally. The lower line carries
the companion explanation and Refresh; edit, ID, and presence actions remain
available for recorded members. The rest of the Bookings review modal was not
revised for this follow-up.

The approved empty and populated states were checked in the authenticated
Bookings review on desktop and at 390px. The primary and companion draft flows
were opened and cancelled without writing a booking record. Two focused tests
cover the primary-first and on-demand companion behavior.

The revision passed 14 targeted tests, the full 256-file / 2,588-test suite
with two workers, typecheck, touched ESLint, CSS parse, and webpack production
build (117 static pages). Standard Turbopack still fails on the Windows
`sharp` junction permission issue; the webpack build required an elevated run
because the sandbox denied a `.next/server` directory write.
