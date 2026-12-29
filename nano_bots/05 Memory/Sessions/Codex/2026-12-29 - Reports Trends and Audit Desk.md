# Reports Trends and Audit Desk

Implemented in `codex/reports-trends-audit-desk` from `80966803` in the
`.worktrees/haven-approvals-brief` worktree. The separate Admin Reports
account report and Accounting's financial workspace retain their existing scope.

- Reports and Executive Reports use the selected Trends layout. Manager and
  Owner can follow a performance day to its saved version and return to the
  chart. Day and week inspectors, booking filters, service, maintenance,
  forecast accuracy, CSV and print use the selected period.
- Front Desk, Manager and Owner share the daily reader, a 14-day chart and
  searchable history. The existing index selects three figures per snapshot
  without fetching every document. Preserved Front Desk submissions and
  revisions, Manager review and on-demand AI digest, and Owner read-only access.
- System Audit and Audit Logs open Desk with a Timeline switch. Both support
  Security events and the same event evidence. The Admin-only Password reset
  audit shares the layout and period controls. Photos load only on request.

Offline Edge exercised actual components with synthetic data across 320, 375,
768, 1280 and 1366 px. Checked keyboard chart selection, modal navigation,
return to the selected report, revision controls, reset paging and photo access,
forecast drill-through, 90-day CSV and print styles. Scoped automated WCAG A/AA
checks found no violations in the tested screen and dialog states. These checks
did not use authenticated sessions or verify the live PostgREST response.
No records, schema, grants or deployments changed.

Typecheck, ESLint on 32 files, 5,069 tests in 521 files, production build and
diff checks passed locally using Node 24.21.0. The repository targets Node 22.
Removed the orphaned performance panel, related preview route, static reports
prototype, six-option studies, offline harness and local review screenshots.
