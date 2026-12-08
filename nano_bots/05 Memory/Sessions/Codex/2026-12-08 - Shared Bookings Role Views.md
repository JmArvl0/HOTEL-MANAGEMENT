# Shared Bookings role views — 2026-12-08

The Front Desk Bookings entry used `FrontOfficeRack`, while Manager normally
opened `ManagerReservationsPanel`; Manager saw the shared list/calendar only
through selected shortcuts. Accounting used the generic resource table. This
separate rendering, rather than separate booking data, caused Front Desk UI
changes to be absent from the other Bookings entries.

Manager now opens the shared list/calendar by default and can switch to the
existing oversight and exception queue. Accounting opens the shared booking
list and filters without loading `/api/rack`. Its booking page route uses a
read-only service-role compatibility query and an explicit field allowlist;
room assignment and identity-review fields do not leave the server for that
role. Front Desk creation, walk-in, assignment, check-in and checkout controls
remain gated to Front Desk. Server and database mutation guards were not changed.

Verification: 41 focused tests, all 2,957 tests across 312 files, standard
`npm run typecheck`, touched-file ESLint (zero errors), and an isolated
elevated production build passed. Edge fixture checks passed for Manager,
Front Desk and Accounting Bookings navigation, the Manager oversight switch,
role controls, Accounting's denied rack route, and its restricted booking
response. The fixture uses synthetic records; no hosted deployment or live
database QA was performed. Two sandboxed build attempts failed at Windows
`EPERM` creating generated output, before the elevated build succeeded.

The shared checkout had concurrent dashboard/prototype edits. During this
session another merge captured the initial Bookings component changes in
`main`; later refinements and this note remain local. Task-owned isolated
build output was removed after verification.
