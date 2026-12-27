# Cash and Shifts Split

The chosen design combines Split with the Register graph in Activity.
The Front Desk and Manager workspace replaces the two-tab cash screen with
Drawer, Activity, History and Handover. Its count stays mounted between tabs.
Switching to another module still requires saving a draft to retain work.
Bill counting, close review, explanation, uncertain retry, report and handover
links, transaction and shift details and reconciliation use existing actions.

The graph walks paid linked transactions in posting order, starting with the
opening float and subtracting refunds. Mismatched or incomplete financial
records leave the list available without drawing a balance. The Manager review
and Owner Money drawer screens share the summary and review design. Their
aggregate feeds do not identify individual linked payments.

Typecheck, scoped ESLint on 22 files, 118 focused tests, the full workspace
suite (4,748 tests in 501 files, excluding nested worktrees) and local webpack
build passed. The build warned about homepage cache revalidation. Edge used
isolated component bundles with synthetic records and external requests
blocked. Checked mobile to desktop, light and dark themes, cash access states,
keyboard navigation, bill and review dialogs, graph selection, refund details
and review cancellation. No signed-in database, real payment, close, PDF or
report submission was exercised. No schema, permission or deployment changes.

The approved graph placement is saved in the existing Premium UI/UX skill.
The isolated main merge revealed a dependency on a pending Operations sort.
Cash now orders its own notes oldest first within priority. All 118 targeted
tests passed on the corrected merge, along with typecheck and scoped ESLint.

Per the Owner's ongoing preference, AGENTS.md now requires removal of
implemented prototypes and their review screenshots. Removed the Cash
prototype routes, sample previews and proposal images, plus the local
comparison files, review gallery and 90 temporary screenshots. Kept the
implementation, regression tests and written design rationale.
