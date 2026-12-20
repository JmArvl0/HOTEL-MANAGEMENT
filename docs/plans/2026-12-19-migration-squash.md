# Migration squash and fresh schema.sql (Task 40)

Status: prepared, not applied. Needs the project owner's go-ahead because the
last step changes the production migration ledger.

## What is ready on branch `task-40-schema-snapshot`

- `scripts/schema-snapshot.mjs` replays all repository migrations into the
  disposable CI PostgreSQL and writes a fresh `supabase/schema.sql` (public
  schema) with `pg_dump`. It never reads `.env` and never connects remotely.
- The CI `database` job now runs it after the replay tests and uploads the
  result as the `schema-sql` artifact (kept 14 days). Download it from the run,
  review the diff against the current `supabase/schema.sql` (last generated
  2026-09-06 from production), and commit it.

The current `supabase/schema.sql` is three months old and predates more than a
hundred migrations, so a fresh install from it would miss most of the system.

## Squash, step by step (owner approval needed for step 5)

1. Freeze migrations for the day; merge every open branch that adds one
   (Task 37 adds `20261219010000_retire_purchase_order_and_asset_writes.sql`).
2. Let CI produce the `schema-sql` artifact from the merged `main`.
3. Create `supabase/migrations/20261220000000_baseline.sql` from that snapshot,
   move the 196+ old files to `supabase/migrations-archive/` (kept for history,
   not replayed), and point the replay tests at the baseline plus later files.
4. Confirm CI: replay from empty, all database tests, then a Preview branch.
5. Production ledger: run `supabase migration repair --status applied 20261220000000`
   and `--status reverted` for each archived version, so `supabase db push`
   does not try to re-run the baseline against the live database. This writes
   only to `supabase_migrations.schema_migrations`, not to hotel tables, but it
   is a production change: take a backup first (`scripts/db-backup.mjs`,
   Task 36).

Rollback: restore the archived files and re-mark their versions as applied.
