# Check-in and Check-out Split

The user chose Split with Board's searchable queue. Front Desk opens Arrivals
or Departures from the current stay and can filter today's and overdue stays
by name, room, reference or the first issue. Queue hints use the existing
staff board. The selected reservation still supplies the actionable checks.

- Check-in pairs registration, identity, timing and payment with room selection.
  Checkout pairs guest and room with the itemized folio. The mobile footer
  keeps an outstanding amount visible. Collecting payment and releasing a room
  are separate. Both standard release and executing a checkout exception ask
  Front Desk to confirm departure.
- Extended the layout to reservation review, guest register, stay timing,
  extensions, payment and receipt dialogs, guest pass and kiosk, housekeeping
  and repair handoffs. Manager and Owner keep existing review and approval
  permissions. No new API, schema or permission changes.
- Updated SYSTEM.md, DESIGN.md and the local Premium UI/UX preference.
  Deleted the temporary study, review pages, screenshots and browser fixtures.

## Verification

The workspace suite passed 4,768 tests across 504 files, excluding nested
worktrees. Production build passed with homepage cache refresh warnings.
After mobile and contrast polish, typecheck and scoped ESLint passed.
After cleanup, 151 tests passed in 14 related files. Edge and axe used
isolated sample data with production components. Checked desktop, phone
widths down to 320px, staff light and dark themes, keyboard focus return,
guest selection, and checkout confirmation. No live camera, real payment or
signed-in production transaction was tested.

## Integration (2026-12-28)

Isolated the stay changes on `codex/check-in-out-split` from `origin/main`
at `cdad9589`. Preserved main's age verification, guest-list confirmation
and tests. Scoped the approval changes to checkout exception execution.
The isolated branch passed typecheck, scoped ESLint, 198 targeted tests,
the full suite (4,753 tests in 506 files) and the production build with
isolated CI settings. Vercel Git deployment for main is disabled.
