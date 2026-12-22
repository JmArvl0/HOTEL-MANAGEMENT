# Haven Pulse 2Z

Follow-up to [[2026-12-21 - Haven Security 2Y]] (0bc0e10f). Local work only.

- Admin System Health now has four filters, a responsive service explorer, diagnostics, a version-level ledger and a reminder confirmation. The overview shares the visibility-aware refresh. The most recent successful SMTP check must be within the displayed 24-hour window to count as passed.
- Failed or missing signals stay distinct from zero and from a verified empty set. Running and latest deployments have separate identities. A failed refresh marks the last snapshot stale. Admin has Forecast Accuracy access. The Manager-only manual generation endpoint remains guarded.
- Existing SQL revokes service-role reads of guest_email_deliveries. docs/plans/haven-pulse-reminders.sql is an unnumbered, unapplied draft for two narrowly scoped functions. Verify the live ledger before numbering. Until available, history is unavailable and retry stays disabled. Only an existing failed email can be retried, without a fresh notification.
- Two isolated local copies at 0bc0e10f plus scoped code kept concurrent Fleet work out of verification. Full checkpoint passed 3,725 tests. Final 151 focused tests, typecheck, scoped ESLint and whitespace checks passed. Offline Edge exercised service selection, migration search, version differences, pending file dialog, keyboard tabs, confirmation/cancel, unavailable and stale cases in both themes at 320–1280px. No live DB, SMTP, provider, Finance, job execution, push or deploy.
- Production build passed. The isolated nested checkout triggered the multiple lockfiles warning.
