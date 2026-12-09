# 2026-12-09 - Audit Fixes and Finance Handoff

Branch `audit-fixes-finance-handoff` (worktree `.worktrees/audit-fixes`, from `origin/main`).
User approved the audit fix list on 2026-12-09 and excluded the Xendit sandbox-only item.

## Work completed (local; migrations NOT applied to any database)

- A. `finance_handoffs` + `finance_handoff_decisions` (migration `20261209010000`): trigger-written
  rows for refund requests, drawer closes and night-audit closes; `finance_record_handoff_outcome`
  RPC; Owner routes `/api/owner/finance-handoffs[...]`; token-guarded inbound placeholder
  `/api/integrations/finance/handoffs/[id]/outcome` (`FINANCE_HANDOFF_TOKEN`, 503 unset); Owner
  panel in the night-audit view; "Sent to Finance" staff badge; guest "Refund in process".
- B. Owner may manage the operating day; unreconciled drawers are a warning; `OPEN_CASH_SHIFT`
  limited to drawers opened on/before the business date; duplicate Accounting close route removed
  (`20261209020000`).
- C. Extension + preview take the room-type advisory lock and need `hotel_available_units > 0`
  (`20261209030000`).
- D. After-midnight check-in window, staff and express (`20261209040000`).
- E. `room_is_sellable` ignores housekeeping state; TS mirror updated (`20261209050000`).
- F. `FOLIO_TOTAL_REVIEW` warning (not blocker): formula is ambiguous for amendments,
  room-type differences and transport.
- G. Pre-arrival ID review removed (`20261209060000`); `guest-ids` bucket kept.
- H/I/J. Windowed Front Desk and Owner reads; hotel-timezone today in rack and room modal;
  `@tanstack/react-table` and the 10 retired 410 stub routes removed.

## Decisions

- Finance channel may only accept/reject; a refund payout needs the Owner (folio posting needs an
  accountable hotel user).
- Handoffs are written by triggers so all existing RPC writers are covered without rewriting them.
- The ETA early check-in rule and the Xendit test-key restriction were left untouched.

## Verification

See the PR body for exact counts. The only failing test is the pre-existing
`lib/front-office-booking-fallback.test.ts` (also the only typecheck error).
SQL was not executed (no local PostgreSQL); migrations were checked by static tests only.

## Next

Review and apply the six migrations on a preview database, then signed-in QA of the Owner
Finance panel, night audit as Owner, extension inventory refusal and an after-midnight arrival.

## Follow-up (same day): pre-merge checks
- Fixed the build: `accountingBookingPage` restored in `lib/front-office-booking-fallback.ts` and used by `/api/staff/bookings`. typecheck and build pass; vitest 2,977/2,977.
- The machine has PostgreSQL 18 (`C:\Program Files\PostgreSQL\18\bin`). A disposable loopback cluster on port 55432 (`initdb -U backend_audit --auth=trust`) runs `scripts/backend-remediation-db-test.mjs` (replays every migration and builds the template) and then `scripts/audit-fixes-db-test.mjs` (9 checks for the 20261209 migrations, all passing).
- Bug found and fixed: a hotel `process_refund` on a refund Finance had already accepted now records `decided_via = hotel_refund` with the hotel reference and staff member.
- `housekeeping-workflow` and `enterprise-boundaries` DB tests updated for the same-day sellable rule.
- Still open: the read-only `guest_id_documents` count on the hosted database, opening the PR (no `gh`), and applying migrations on a preview database (Supabase CLI not logged in).
