# Pre-Merge Local Design Preview — 2026-12-02

The exact `5d42340` source ZIP remains in `design-archive/`. It was extracted
into ignored `.tmp/pre-merge-design-preview`, with no `.env.local` copied.
The extracted copy runs on `127.0.0.1:3000` with Next 16.3.2, React 18.3.1,
Webpack, demo mode, and a preview-only role route. Preview-only GET fixtures
fill old database gaps; the original ZIP and current `main` source were not
replaced. See `design-archive/README.md` for restart steps and role links.

Browser review confirmed Manager Overview, Room Management, Approvals,
Hotel Operations, Reports, Lost & Found, and Staff & Duty, plus Front Desk
Overview, Billing, Transactions, and Cash & Shifts. The fixtures are synthetic
and database-backed actions are not validated by this preview.

The extracted copy passed `npm run typecheck`, scoped ESLint on preview code,
all 2,551 Vitest tests (248 files), and an isolated `npm run build -- --webpack`
(116 static pages). A warning notes that the older Next version inferred the
parent lockfile as the workspace root. No module design decision was made.

Follow-up: the preview's activity POST to `/api/auth/session-status` returned
401 because the old handler required Supabase. This triggered the expired
session dialog after a click. The extracted copy now returns 200 for an
authenticated demo session, and still returns 401 without a session. The
affected Front Desk tab was refreshed; Billing loaded after a click with no
expired notice. Typecheck and scoped ESLint passed after this change.

## Synthetic module coverage — 2026-12-03

Expanded read-only fixtures in the ignored extraction for catalog room types,
rate plans, vehicles, request types, inventory movements and purchase orders,
maintenance assets and linked work, hotel fee catalog, occupant register,
room discrepancies, shift operations, identity review, predictive insights
and rates, ledger detail, pending deposit, refund queue, reconciliation, and
issued financial documents. A clearly marked SVG sample appears as the
Accounting-only payment proof. Approval samples now match each department's
preview account, so scoped queues show a case.

Browser checks showed populated Manager catalog, maintenance, inventory,
bookings, guest, request, transportation, Hotel Operations, and insights
screens; Front Desk finance and documents; Accounting deposit, refund,
reconciliation, documents, and approval screens; and Housekeeping and
Maintenance work and inventory screens. The Identity Review fixture was
corrected after its initial shape caused a client render error. The restarted
preview is on `127.0.0.1:3000` and the Manager dashboard was left open.

Typecheck and scoped ESLint passed. The full isolated Vitest run passed all
2,551 tests in 248 files, and the isolated webpack build generated 116 pages.
The final approval actor fields passed a subsequent typecheck, scoped ESLint,
13 focused approval tests, and browser checks for Maintenance and Accounting.
The exact ZIP and current `main` application source remain separate. Preview
actions that require the old database are still not simulated.

The final HAVEN AI check found its brief empty without a configured model.
The isolated preview now serves synthetic indicators, a clearly labeled sample
brief, and static answers to the suggested questions. Browser verification
showed the brief and an answer rendering on the Manager screen; typecheck and
scoped ESLint passed after the AI fixture changes. The preview does not call
Gemini.
