# 2026-12-21 - Task 31 Integration Outbox

Branch `task-31-integration-outbox` (from `origin/main` `15c25596`), committed locally, NOT pushed.
Migration NOT applied to any database and NOT executed (no local Postgres or Docker).

## Built

- `supabase/migrations/20261221030000_integration_outbox.sql`: `integration_outbox` (envelope, status
  `pending/delivering/delivered/failed/dead`, attempts, `max_attempts` 8, `next_attempt_at`, lease) and the
  append-only `integration_delivery_attempts`. RPCs `integration_outbox_enqueue` (idempotent per
  partner/event type/source table/id/version; changed content or a reused event ID conflicts),
  `_claim` (expired leases logged as `DELIVERY_UNCONFIRMED`, then `FOR UPDATE SKIP LOCKED` with an ordering
  key gate), `_finish` (current lease only; dead is audited), `_requeue` (active Admin/Owner with a reason).
  RLS on, no browser access, service_role select-only on tables, functions service_role only.
  Numbered `030000` because the co-programmer's uncommitted `20261221010000_transportation_follow_up_log` exists.
- Producer: an added `after insert` trigger on `finance_handoffs` queues `finance_handoff.<kind>` with the
  handoff's existing fields. No backfill. Finance routes, contract and tests unchanged.
- `lib/integration-outbox-rules.ts` (envelope schema, backoff with jitter 30 s doubling to 1 h, state rule,
  error codes, log redaction), `lib/integration-outbox.ts` (enqueue, mock transport registry, worker),
  `app/api/admin/integration-outbox/route.ts` (Admin/Owner GET counts without payloads; POST one mock pass,
  only with `INTEGRATION_OUTBOX_WORKER=mock` outside production; audited).
- `scripts/integration-outbox-db-test.mjs` added to CI; never run.

## Checks

- Typecheck and eslint on touched files clean.
- Vitest new files: 24 tests. Full suite in two shards: 398 files, 3,724 tests passed.
- `npm run build` passed (exit 0; includes `/api/admin/integration-outbox`).

## Open for the owner

- Fleet keeps its own `fleet_transport_outbox` (real HTTP when configured); moving it onto the shared
  outbox changes its delivery path: needs a decision.
- Finance payload copies `staffUserId`/`closedBy`/confirmation number from the handoff: confirm the field
  list and the retry limits with Finance before any real transport.
- Backfill of existing open handoffs into the outbox: not done; needs a decision.
- A dead message holds back later messages with the same ordering key until requeued (no route yet;
  Task 34 panel).

Next: apply nothing until reviewed; CI run of the DB test is the first real execution of the SQL.

## Review fixes (same day)

Independent review findings validated and fixed; the migration was edited in place (never applied).
- H1 confirmed: `delivery_mode` live/mock. A mock worker claims only `mock` rows and the database refuses
  a mock transport finishing a live row (and the reverse). Finance rows are always live.
- H2 confirmed: claim is now one message, right before sending; the send is aborted 15 s before the
  lease ends (measured on the app clock); a lost lease stops the pass.
- H3 confirmed: finish is idempotent per lease (stored on each attempt), retried up to 3 times; an
  unsaved result stops the pass; unsent rows spend no attempts; `uncertain` outcome added. The mock
  transport deduplicates by event ID with a fingerprint that excludes `attempt`.
- M1 confirmed: per-key advisory lock on enqueue; a late older version is saved `superseded` and never sent.
- M2 confirmed: requeue refuses at 100 attempts; a check constraint keeps waiting rows claimable.
- M3 confirmed: final lease expiry audits the parking; the route audits before (no audit, no run) and
  after (500 `AUDIT_NOT_SAVED`).
- M4 confirmed: DB checks in octet_length; TS validates UTF-8 bytes and sizes payloads as `jsonb::text`.
- M5 confirmed: error-code allowlist (same list in SQL and TS), detail keys `httpStatus`/`retryAfterSeconds`
  only, partner references pattern-checked (unsafe ones dropped as `REFERENCE_NOT_SAFE`).

Execution: a throwaway PostgreSQL 18 cluster (`initdb` from the existing local install, trust auth,
127.0.0.1:55432, scratchpad folder, stopped afterwards) replayed every migration; all 23 CI DB scripts plus
audit-fixes and night-audit-rehearsal passed, including the 13 outbox tests (producer rollback for refund,
drawer close and day close; concurrent reclaim; roles). Not executed in CI.
Vitest: 3,739 tests in 398 files passed; build passed.
