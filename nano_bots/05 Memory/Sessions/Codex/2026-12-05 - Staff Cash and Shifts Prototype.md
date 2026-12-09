# Staff Cash & Shifts prototype — 2026-12-05

The user requested a preview before changing cash and shift modules across staff accounts, using the designated palette. Added a development-only `/prototypes/staff-cash-shifts` route with synthetic data. The live Cash & Shifts workspace, Operational Handover, APIs, permissions, migrations, and financial records were not changed.

The preview switches among Front Desk, Accounting, Housekeeping, Maintenance, Manager, Owner, and System Admin. It uses the current Cash & Shifts ivory/forest light and dark values. Front Desk can preview an independent physical count. Accounting sees the closed-shift reconciliation queue and a sample review action. Owner sees a proposed read-only finance summary based on existing ledger read permission. Housekeeping, Maintenance, Manager, and System Admin see role-specific shift context without cash balances or cash controls. The sample handover stays separate from cash closure and reconciliation. Search, status filtering, history details, theme switching, count review, and handover expansion are local-only interactions.

Verification: `npm run typecheck`, scoped ESLint, 3 focused prototype tests, all 2,900 tests, and an isolated elevated production build passed. The first default and isolated sandbox builds encountered Windows `EPERM` while creating Next output folders; the elevated isolated build completed. Brave review of the local route covered desktop, 390px and 320px layouts, Front Desk cash, Accounting cash, Housekeeping shift, and dark mode. The 320px page had no horizontal overflow; the browser logged no errors. The preview tab was left open for review. Next-generated `tsconfig.json` and `next-env.d.ts` edits were removed.

Await design feedback before integrating into live staff modules. Role-specific financial or shift access beyond the current permission map would need a separate product and security decision.

## Shift history dropdown follow-up (same day)

The user reported that the Shift history dropdown did not work properly. Browser reproduction showed that selecting the first row changed its expanded state, but the details rendered after all rows; the chevron stayed pointed down. A regression test failed on that behavior before the fix. Each row now renders its detail immediately below itself, with matching `aria-expanded`/`aria-controls` and a rotating chevron. Search and status changes clear any open detail. The existing account change already clears it.

Four focused tests, scoped ESLint, typecheck, all 2,901 tests, and an isolated elevated production build passed. Brave review verified row switching, filter reset, desktop layout, and 390px mobile layout without horizontal overflow or console errors. The live cash and handover modules remain unchanged.
