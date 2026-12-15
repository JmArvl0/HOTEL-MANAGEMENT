# Cron and AI security

15 December 2026 · Local branch `codex/haven-security-cleanups` from `f7bf5e6c`.

Guest reminders and the recommendation worker share timing-safe cron authentication.
Only the server selects the guest's stay and attaches the ID to a service draft.
Brief generations and placement reads each have a per-user hourly budget.
Stored guidance reads use a separate tool marker in the existing Ask audit table.
Admin health and Front Desk errors return safe messages and known codes.

All 201 focused tests and 3,221 full-suite tests passed. Both TypeScript checks passed.
Lint reported zero errors and six existing warnings. The local production build passed.
No database migration, live database access, deployment or analytics change.
