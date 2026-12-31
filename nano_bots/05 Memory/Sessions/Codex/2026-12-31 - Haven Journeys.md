# Group bookings, holds and reservation change requests

Local work on `codex/haven-journeys` from `f9a42e83` in
`.worktrees/haven-approvals-brief`. The primary checkout contains separate work.

- Linked rooms use Board, searchable by room, type, guest and status, with
  illustrative Floor plan grouped by assigned floor. A filter does not change
  the group total or payment scope. Guest passes, room selection, staff booking,
  reservation details and per-room payment allocation use the same room data.
- Holds use Ticket and Journey, with resume, release confirmation, expiry,
  verification and payment recovery. The staff Desk uses the reservation folio.
  Only the Owner can resolve a gateway review. Findings require confirmation.
  Show the posted amount for each receipt and the inclusive checkout separately.
- Guest, staff and approval details share Compare, Calendar and the decision
  history. Use stored quotes where available. Approval is distinct from execution.
  Replacement suggestions use original dates. The server checks the new dates
  when applying the change.

Offline Edge exercised the production components with synthetic bookings and
local navigation and image adapters. All 125 checks passed at 320, 390, 768
and 1250 px, including dark desktop. Axe found no violations on the sampled
phone and desktop states. Keyboard checks passed for hold details and return
focus, room search, date comparison, Manager review, wallet choice and Owner
review editing. These checks did not exercise live sessions, provider redirects,
webhooks or database writes. No schema, access or deployment changes.

The final full run passed 5,419 tests in 550 files. Typecheck, ESLint on
54 changed TypeScript files, production build and diff checks passed.
The nine offline prototypes, archive, review media and temporary test harness
were removed after verification. All 96 post-cleanup tests passed.
