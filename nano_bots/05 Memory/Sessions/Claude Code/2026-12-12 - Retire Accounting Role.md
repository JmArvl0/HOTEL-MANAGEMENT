# 2026-12-12 - Retire Accounting Role

Branch `task-1-remove-accounting` (worktree `.worktrees/task-1-remove-accounting`, from
`origin/main`). Task 1 of the HAVEN plan; the decisions below were approved by the user in the
project thread. Not merged into main. Migration NOT applied to hosted Supabase.

## Work completed

- Migration `20261212010000_retire_accounting_role.sql` (full `create or replace` bodies):
  - `hotel_operational_policies.manager_correction_limit` (default 5000) and its version.
  - Helpers `hotel_financial_actor`, `hotel_assert_correction_limit`,
    `hotel_manager_correction_limit`, `hotel_set_manager_correction_limit` (Owner only, audited).
  - 39 RPCs re-guarded: corrections, reversals and financial approvals → Owner or designated
    Manager within the limit; overpayment → Owner or designated Manager; Front Desk keeps
    payments, receipts, folios and its own drawer; Manager/Owner review and close any drawer;
    operating day → Owner or designated Manager; fees, Xendit review, payment reconciliation,
    refunds and deposit verification → Owner only;
    `accounting` removed from role assignment, handovers, workforce and approval filing.
- App: `lib/permissions.ts` capability split; navigation (Manager gets Guest Folios, Cash & Shifts,
  Drawer & Refund Review; Accounting sections removed); `/role-retired` page; Owner correction
  limit form in Night Audit (`/api/owner/correction-limit`); route guards and error messages
  (`MANAGER_CORRECTION_LIMIT_EXCEEDED`, `FINANCIAL_MANAGER_NOT_DESIGNATED`); AI module
  "Finance Review Summary" for the Manager; prototypes and copy updated. Hotel refund payout
  routes refuse every role (Finance pays; the Owner records outcomes via finance handoffs).
- Cash follow-up route now also serves Manager/Owner (needed after they close a drawer).
- `accountingBookingPage` and its test removed (fixes the old typecheck error noted on
  2026-12-08).

## Decisions

- See [[Decisions#D-037 — Accounting role retired; duties move to the day-close Manager and Owner]].
- Correction, overpayment and drawer-reconciliation RPCs require the *designated* day-close
  Manager, not any Manager.
- Follow-up approved the same day: System Admin has no hotel financial authority. The migration
  also drops Admin from corrections, reversals, financial approvals, charge posting
  (`post_folio_charge`), drawer and payment reconciliation, and refund processing/failure. Admin
  keeps accounts, security, system health, the operational policy editor and the deposit-method
  switch. DB test now 13/13, including an Admin refusal check.

## Verification

- `npm run typecheck`: clean. `npx eslint` on changed files: 0 errors, 2 old warnings in
  `owner-dashboard-client.tsx`.
- `npm test`: 316 files, 2996 tests passed. The 33 files changed here all passed on origin/main
  before the change, so every updated expectation was a deliberate role-model change.
- Local PostgreSQL 18 replay of all migrations, then every `scripts/*-db-test.mjs`. New
  `retire-accounting-db-test.mjs` passes 12/12. No DB test regressed against the main
  baseline. Already failing on main: cancellation-folio, exact-room-booking, hotel-availability,
  landing-content, location-content, room-amenities, room-configuration-concurrency,
  staff-migration-conflicts, website-audit, workforce-http.

## Unresolved

- Migration unapplied; hosted Supabase keeps the old rules until it is applied.
- Existing `accounting` accounts must be moved to another role by the Owner/Admin.
- The Manager UI does not display the current correction limit (only the refusal message does).
- Static prototype HTML/JS under `public/prototypes` and some historical copy still say Accounting.
- The new Manager sections have no AI placement entries (they use the module card instead).

## Next action

Owner review of the branch, then a decision on applying the migration and reassigning any
existing Accounting accounts.
