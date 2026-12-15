# Check database permissions after a migration

Run [the security report](../../scripts/sql/security-check.sql) from the repository root after each migration. It issues five SELECT statements. It does not change privileges, enable RLS or modify storage.

## Run with psql

Use an authorized read-only connection that can inspect the PostgreSQL catalogs and read all bucket metadata in `storage.buckets`. The database must have the `anon` and `authenticated` roles. If bucket visibility is restricted, a short or empty bucket list may be incomplete.

Have your environment or secret manager supply `HAVEN_DATABASE_URL` for the intended database. Keep the connection string out of files, logs and shell history. The examples pass it to psql as an argument, so use a trusted workstation and disable shell tracing. A passwordless connection string with a separate credential provider avoids exposing a password in process arguments.

### PowerShell

```powershell
if ([string]::IsNullOrWhiteSpace($env:HAVEN_DATABASE_URL)) { throw 'HAVEN_DATABASE_URL is missing' }
psql -X -w --set=ON_ERROR_STOP=on --pset=pager=off --dbname="$env:HAVEN_DATABASE_URL" --file=scripts/sql/security-check.sql
if ($LASTEXITCODE -ne 0) { throw 'The database check did not finish' }
```

### Bash

```bash
psql -X -w --set=ON_ERROR_STOP=on --pset=pager=off \
  --dbname="${HAVEN_DATABASE_URL:?HAVEN_DATABASE_URL is missing}" \
  --file=scripts/sql/security-check.sql
```

`-X` skips local psql startup scripts. A nonzero exit means the check did not complete successfully. **A successful psql exit alone does not mean permissions passed.** Inspect all five result sets.

## Read the results

Every result has a `problem` column. Empty results mean no findings for that check.

| Check | Expected result and action |
| --- | --- |
| 1. `unexpected_execute` | Zero rows. Each row identifies a routine signature and a role with effective EXECUTE. A grant to PUBLIC can also produce rows for both named roles. Extension members are excluded. |
| 2. `missing_search_path` | Zero rows. Review each SECURITY DEFINER function and set a trusted function-level search path. This checks for a setting, without judging whether every schema on that path is safe. |
| 3. `unexpected_table_privilege` | Zero rows. Investigate each role, relation and privilege even if RLS currently limits which rows are visible. |
| 4. `info_rls_disabled` | Review the listed public tables. HAVEN accesses data through its server-side service role. These rows are informational. |
| 5. `info_public_bucket` | Review every bucket name. The current standard replay lists only `room-photos`. Verify any other public bucket is intentional. Identity images, pickup photos and payment evidence must remain private. |

For any finding in checks 1–3, pause the release and identify the migration or inherited privilege responsible. Correct it in a new migration, preserve intended service-role access and run the report again. Migration `20261215010000_restrict_public_function_execute.sql` addresses the ten historical default EXECUTE grants found in the initial replay.

## Test locally and in CI

Use only a disposable PostgreSQL instance on `127.0.0.1:55432` with the repository's `backend_audit` test role. The replay script **recreates the local `backend_remediation_test` database**. Never point it at a shared database. Do not run concurrent replays.

```sh
node scripts/backend-remediation-db-test.mjs
node scripts/security-check-db-test.mjs
```

The database CI job runs these commands in order. The second script checks the migration ledger and executes the same report in a read-only transaction on a disposable clone. It fails on findings in checks 1–3 and prints checks 4–5. It then creates test-only violations in the clone, verifies all five reports detect them and drops the clone. A replay verifies the repository migrations. Run the report separately on each intended database to detect changes made outside migrations.
