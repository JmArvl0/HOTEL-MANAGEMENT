# Health Command, Policy Studio and Payment Diagnostics

Developed on `codex/health-command-policies-studio` from `640f3122`.

- System Health groups eight services by impact, with state filters, details,
  migration and audit ledgers, scheduled job confirmations and Admin forecast
  comparison with keyboard date controls and daily evidence.
- Integration Status shares partner summaries, the parked queue and review
  dialogs across Admin and Owner. Kept Live and Test separate, the retry
  ceiling, the Owner-only skip restriction and the Finance exception.
- Studio groups policy edits across five topics, with stay previews, review,
  discard and the guarded link to each role's payment setup. Preserved separate
  updates for guest checks and operational policies.
- Diagnostics shares setup, booking impact, guest previews and the versioned
  switch. Admin reuses health checks. Only Owner can open change history.
  Removed the old switch. No changes to endpoints, permissions or the DB.
- Typecheck and targeted lint passed. Tested the actual components offline in
  Edge with synthetic responses at 320, 390, 1024 and 1440 px. Found a toast
  blocking mobile mode switching and adjusted it. The rerun covered 204 states
  and 70 axe scans with no reported issues. Authenticated sessions and live
  provider actions remain untested. No deployment.
- Restored the existing-bookings notice in the policy review. The complete
  rerun passed 5,133 tests in 523 files. The production build generated all
  181 static pages. Local Node was 24.21.0, outside the declared 22.x range.
  Deleted the temporary options, ZIP, browser harness and 166 screenshots.
  All 128 targeted tests passed again after cleanup.
