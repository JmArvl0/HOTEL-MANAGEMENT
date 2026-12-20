# Front Desk 2D · Room calendar and room rack

The shared FrontOfficeRack connects Room Management and the Bookings calendar.
Both use the current rack for conditions. A different booking window is read
separately to keep current conditions independent of the chosen nights.
Room move segments are indexed once per calendar window. The rack limits
assignment to matching arrivals and checks the latest snapshot before posting.
Existing write routes, role checks and server validations remain in place.

The calendar supports a daily agenda, quick ranges and native date inputs.
The rack remembers density. Both expose arrival issues, focused sheets and
keyboard or touch access to previews and actions.

Typecheck, touched-file ESLint, production build and 3,438 tests in 366 files
passed. Vitest used --exclude '.worktrees/**' to avoid sibling checkouts with
their own React installations. Edge rendered the actual components in memory
with sample data, including 320px and 390px viewports, a 96-room interaction
check, filters and date retention, reduced motion, keyboard preview, touch,
room detail error recovery and assignment confirmation up to cancellation.
No live changes or authenticated end-to-end checks. No migration, commit or
deployment. See SYSTEM.md and DESIGN.md for the new behavior.

## Departure-day checkout and room action previews

The former strict window filter dropped checked-in guests and invoice
balances on the first day when checkout was due. Both queries now include
that case. Assignment windows still exclude checkout. Tests cover the
Supabase request filters, invalid calendar dates and the checkout target
when another guest is due in the same room. Typecheck, touched-file lint,
58 focused tests, all 3,441 tests in 367 files and the production build
passed with the same Vitest exclusion. No authenticated database test.

Compared pre-2D components from `7e4bfe5f` and current components in Edge.
The user dislikes repeated diagonal arrows on room actions. Room buttons
with status dots and underlined room names were sample-data previews only.
Verified keyboard opening, filtering, checkout handoff and touch opening
at 320, 390, 768 and 1280 px. No live action or visual change applied.

## Approved Room Rack controls

Both Option A designs are now in the shared rack. Attention buttons pair
status dots with reasons. Card actions use existing permission and readiness
checks to emphasize check-in and checkout. Routine actions stay neutral.
Restored the themed room type text on cards. Updated DESIGN.md and the
installed premium-ui-ux preference record. Skill validation passed.

Typecheck, touched-file lint, production build, 60 focused tests and 3,443
tests in 367 files passed with the same worktree exclusion. Edge used the
updated components with sample stays. Tested light and dark, both densities,
all six card actions, keyboard focus, filtering and simulated touch at 320,
390, 768 and 1280 px. No authenticated staff transactions or deployment.
