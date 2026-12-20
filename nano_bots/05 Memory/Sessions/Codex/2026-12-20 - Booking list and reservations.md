# Front Desk 2E · Booking List and Reservations

The shared FrontOfficeRack list keeps the guest, copyable reference, room,
stay nights, payment state, readiness and one next action together. Summary
counts and daily priorities retain their own scope while the search, date
window and filters remain in place. Desktop and mobile use the same rows.
Only Front Desk gets arrival checks and operational actions. Checkout opens
review. The existing confirmation flow still controls room release.

The guarded bookings endpoint applies the six additional filters before
pagination. Standard reads retain the booking page RPC. Composite filters
scan scoped candidates in batches and retain a single result page. Arrival
assessments reuse the server's 20-ID limit. No change to write routes or SQL.

Edge exercised real components with simulated booking and readiness data,
including blocker and action popovers, Escape and focus return, reduced
motion, empty-state recovery, queue changes, filtered List/Calendar return,
touch, light and dark themes at 320–1440 px. In a cold, throttled search
and clear run, the sum of non-input layout shifts fell from 0.455 to 0.001
at 390 px and from 0.007 to 0.003 at 1440 px. This was a component check.
No authenticated staff QA, live hotel traffic, physical devices or writes.

Typecheck, touched-file ESLint and the production build passed. Vitest
passed 3,453 tests across 369 files with 4 workers and a 15 s test timeout.
A focused 116-test run passed at default timeout, including the two tests
that initially timed out. Both runs excluded sibling .worktrees checkouts.
Updated DESIGN.md, SYSTEM.md and the installed premium-ui-ux reference.
The skill validator and local reference links passed. No migration, commit
or deployment.
