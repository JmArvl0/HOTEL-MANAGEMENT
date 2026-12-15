# Database security check

`codex/haven-security-check` branches from main at `f7bf5e6c`. No hosted database access or deployment.

- On the initial local replay, ten non-extension public functions had default PUBLIC EXECUTE, producing 30 effective grants across PUBLIC, anon and authenticated. Nine are triggers. The other is `catalog_photo_key(text)`. These are permission findings, not evidence of unauthorized calls.
- The separate migration `20261215010000_restrict_public_function_execute.sql` revokes the ten grants from PUBLIC, anon and authenticated. Verified all ten still grant EXECUTE to service_role.
- See `docs/runbooks/security-check.md` for the five SELECTs in `scripts/sql/security-check.sql`. A zero psql exit only means the report ran. Check the first three results for rows.
- PostgreSQL 18 normal and legacy room-ID replays both passed checks 1–3. Standard replay had no tables with RLS disabled. Legacy replay reported only the synthetic `legacy_room_links` fixture. Both listed only `room-photos` as public. Test-only permission and inventory changes in disposable clones fired all five reports. The runbook PowerShell invocation and 20 existing business-rule scenarios passed locally. The temporary cluster was removed.
- Node 22.22.2 passed the two focused tests, all 3,208 tests in 338 files (20-second timeout), both TypeScript checks and the production build. ESLint passed with six existing warnings in protected files. Both new test files passed with zero warnings allowed.
