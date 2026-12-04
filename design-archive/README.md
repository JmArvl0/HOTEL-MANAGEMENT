# Pre-merge design source

`pre-merge-58-conflicts-5d42340.zip` is a standalone copy of the tracked tree at
commit `5d42340`, the staff redesign branch immediately before the reconciliation
that resolved 58 conflicts in merge `f439932` on 2026-11-26.

The ZIP has 1,958 entries. It includes the original staff and Front Office
components, styles, tests, pages, and design assets, including the removed
Billing, Transactions, Deposit Verification, Guest Management, Approvals, and
Manager Overview workspaces. It is a source snapshot for visual recovery. Its
older API and database assumptions must not replace the current application's
workflows.

The live-screen restoration is tracked in
`docs/plans/2026-12-01-pre-merge-design-restoration.md`.

## Local design review preview

The ZIP is extracted to `C:\Projects\HOTEL-MANAGEMENT\.tmp\pre-merge-design-preview`.
That ignored directory is the app currently served at `http://127.0.0.1:3000`.
It contains preview-only sign-in and read-only demo responses for archived
screens that otherwise require the old database. These additions are **only in
the extracted copy**; the ZIP remains the exact pre-merge source snapshot.
No `.env.local` or production credentials were copied into the preview.

Synthetic records now cover the staff role menus: bookings, rooms, guests,
requests, transportation, approvals, handovers, lost and found, catalog setup,
housekeeping, maintenance assets, inventory and movements, billing, deposit
verification, refunds, cash shifts, reconciliation, financial documents,
reports, and predictive insights. The payment proof is a clearly marked
sample image. HAVEN AI shows a static sample brief, indicators, and answers to
the suggested questions; it does not contact an AI model. The preview responds
to reads and shows the old screen designs;
database-backed save, approval, payment, and close actions are not simulated.

Open `http://127.0.0.1:3000/design-preview/manager` for the Manager modules or
`http://127.0.0.1:3000/design-preview/front_desk` for the Front Desk modules.
The links switch the demo role in the same browser session. Accounting,
Housekeeping and Maintenance are also available at `/design-preview/accounting`,
`/design-preview/housekeeping` and `/design-preview/maintenance`.

To restart the local preview in PowerShell with Node 22 after stopping any
server already using port 3000:

```powershell
Set-Location C:\Projects\HOTEL-MANAGEMENT\.tmp\pre-merge-design-preview
$env:PATH = 'C:\Projects\HOTEL-MANAGEMENT\.tmp\hotel-remaining\node22;' + $env:PATH
$env:HAVEN_DESIGN_PREVIEW = '1'
$env:NEXTAUTH_URL = 'http://127.0.0.1:3000'
$env:NEXTAUTH_SECRET = ''
$env:NEXT_PUBLIC_SUPABASE_URL = ''
$env:SUPABASE_SERVICE_ROLE_KEY = ''
npm run dev -- --webpack -H 127.0.0.1 -p 3000
```

This preview is for comparing visual designs. Demo data is synthetic, and
database-backed actions are not a functional acceptance test. The local
`main` checkout remains separate.
