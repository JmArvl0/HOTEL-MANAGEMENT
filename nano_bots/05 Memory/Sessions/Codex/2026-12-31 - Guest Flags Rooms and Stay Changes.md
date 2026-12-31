# Guest flags, room assignment and stay changes

Local work on `codex/guest-flags-rooms-stay` from `b7d5a29f`.

- Guest Flags Desk pairs an instruction with the selected flag. Front Desk
  sees operational guidance. Manager and Owner can review restricted notes
  and handle flag or reservation exceptions through the existing endpoints.
- Floors and Compare keep one selection and filters through arrival, room
  assignment, transfers and approved moves. Transfer review includes the
  reason and destination. Request upgrade opens the existing approval form.
  The operational reservation read joins the room number for history and
  returns requested extension dates. Candidate rooms for an approved move
  use the original stay window. The server rechecks dates during execution.
- Calendar and the night stepper use one checkout date. Published extension
  quotes still come from the preview RPC. Linked time changes keep consent,
  fee, waiver and escalation rules. The guest request form and concierge
  collect room preferences and requested dates without assigning a room
  or extending a booking. The guest portal submits only service requests.
- Updated DESIGN and SYSTEM. No permission or database schema changes.
  Offline Edge used bundled components and fictional responses, including
  front desk, management and guest states, desktop and narrow screens,
  light and dark themes, dialogs, keyboard and selected axe checks. No
  authenticated staging or production transactions were run.

Typecheck, scoped ESLint and the production build passed. The full checkpoint
had 5,361 passes and one outdated source check for inline room labels.
Moved the label assertions to rendered Floors and Compare tests, keeping
the endpoint and SQL checks. The final focused run passed 216 tests across
20 files. The full suite was not rerun after this correction.

The offline browser matrix covered 108 states with additional focused checks
after scoping room styles separately from Maintenance. Removed the temporary
lab, screenshots, comparison boards and archive. No deployment.
