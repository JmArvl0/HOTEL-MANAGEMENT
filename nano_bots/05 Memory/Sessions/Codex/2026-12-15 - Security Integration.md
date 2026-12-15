# Security integration and migration verification

15 December 2026 · Integration branch `codex/haven-security-integration`

Tasks 1–2 and lint cleanup were already in the shared base. The four remaining task branches merged at `774cc50d`. Three conflicts in the handoff were resolved by keeping each entry. No protected code changed relative to `f7bf5e6c`. The masked document audit stays outside Git.

## Verification

The integrated tree passed 221 focused tests and 3,234 full-suite tests across 346 files. Both TypeScript checks passed. Lint reported the six existing warnings in protected files. The local production build passed.

Fresh PostgreSQL 18 replays passed on normal and legacy room IDs, including concurrency, identity retention, permission checks and intentional regression fixtures. An isolated loopback port was used because the default test port was occupied.

## Database

After explicit approval, all 190 existing migration versions matched the hosted ledger and the hold definition matched the replay. A single transaction applied and recorded the following migrations.

- `20261214010000_guest_hold_limit.sql`
- `20261214020000_identity_media_retention.sql`
- `20261215010000_restrict_public_function_execute.sql`

A new read-only connection verified 193 matching ledger entries, the cap, both new tables with RLS, the definer function and service permissions. The purge was never invoked on the hosted database. No app deployment was performed.

## Resolved maintenance procedure finding

The hosted database and schema snapshot contain the invoker procedure `public.haven_replace_functions(text[], text, text, integer)`. Fresh migration replays omit it. The review found no application callers, database dependencies or calls in the available statistics.

Commit `698a79a6` added `20261215020000_restrict_haven_replace_functions.sql`. The migration skips absent procedures. Both local replay variants passed, including a fixture with grants to PUBLIC, anon and authenticated.

After the live transaction committed, an independent read-only connection confirmed all 194 migration versions, unchanged procedure code and EXECUTE only for its owner and service_role. Checks 1–4 returned zero rows and only the catalog bucket was public. The procedure was never invoked.
