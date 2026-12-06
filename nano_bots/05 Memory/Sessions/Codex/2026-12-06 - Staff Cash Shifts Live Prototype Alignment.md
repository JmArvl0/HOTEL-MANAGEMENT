# Staff Cash & Shifts live prototype alignment — 2026-12-06

The user showed that the approved Staff Cash & Shifts preview had been integrated functionally but its visual layout was still absent from the live Front Desk Cash & Shifts page. This session aligned the shared live Front Desk/Accounting workspace with the approved preview using the existing cash palette and real ledger and handover data.

- Added Cash drawer and Shift handover tabs. The count panel remains mounted, so an unsubmitted physical count survives switching tabs.
- Reworked the live drawer into a full-width summary with real expected, counted, difference, and cash basis values; kept the existing guarded count, close, reconciliation, and follow-up actions.
- Replaced cash movement and history tables with the preview's compact activity rows and full-row shift controls. Each history control opens a distinct inset detail card; search, status, pagination, Escape, full record, movements, and Accounting reconciliation stay available.
- Used the existing `--cash-*` tokens, responsive layout, and role gates. No API, migration, permission, or cash calculation changed.

Verification: 23 focused tests passed after strengthening the draft-preservation check; typecheck and scoped ESLint passed. The full suite passed 2,910 tests across 303 files. An isolated production build passed after the sandbox denied creation of its first output directory; the generated tsconfig and next-env edits were restored. Signed-in Front Desk browser review confirmed the live desktop and 390px phone layouts, both tabs, an expanded real shift, and the corrected Status filter. Accounting and Owner accounts were not signed in for visual QA.

Only the Cash & Shifts implementation, its tests, and this note belong to this session. Preserve concurrent Housekeeping, Guest Requests, design, status, and shared handoff changes when committing.
