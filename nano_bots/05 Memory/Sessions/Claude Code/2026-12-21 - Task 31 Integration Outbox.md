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
