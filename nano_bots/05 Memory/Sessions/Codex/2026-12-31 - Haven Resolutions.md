# Cancellation, refunds and folio corrections

2026-12-31 · Local branch **codex/haven-resolutions** from f0acb705 in
.worktrees/haven-approvals-brief. No schema change, push, deployment,
real charge, cancellation or payout.

- Cancellation Desk integrates Rooms and the policy Timeline in guest and staff
  reviews. The folio-scoped preview batches group reads. Front Desk must verify
  the no-show cutoff before confirming and can retry without losing the reason.
- Settlement, Ledger and Tracker connect Haven Money, Cash Review, reservation
  details and guest Payments & Folio. Owner records Finance outcomes. Finance
  pays externally. Guest-facing progress uses only the guest's request status.
- Compare, Receipt and Journal are shared across correction entry points.
  Existing posting routes enforce authority. Guest history links reversals to the
  original item. Recorded changes are shown without inferring historical balances.

The full run passed 5,394 tests in 547 files. After the no-show retry and time-zone
regressions were added, 226 focused tests passed in 15 files. Typecheck, ESLint
on 57 changed TS/TSX files and the production build passed. Offline Edge
exercised 160 component states using fictional data at five widths and two themes,
including role variations, Ledger, Tracker, guest history and dialogs. No detected
overflow, runtime errors or selected desktop axe A/AA violations. This did not
exercise signed-in production workflows, a live database or Finance.

Removed all nine prototype options, the ZIP, local review harnesses, screenshots
and temporary logs. Preserved unrelated workspace changes.
