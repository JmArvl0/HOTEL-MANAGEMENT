# Phase 1 hotel foundation
Staff API now separates delivery, published ride progress, reconciliation by leg and fare posting. Fleet attention focuses the affected leg. No changes to sending, booking, guest consent or billing writes.
Migration 20261221010000 adds a staff manual follow-up journal only. Standalone PostgreSQL 18 with synthetic dependencies verified insert, authenticated read denial and service update denial. No live push. Reconcile live ledger 20261220010000 and 20261220020000 missing locally before deployment. Writer and UI pending. Wait for Fleet contract before quote or messaging changes.
Typecheck, ESLint, 69 focused tests, production build and 3623 tests in 390 files passed after excluding nested worktrees and rerunning with 6 workers and 60s timeout. No browser QA.
