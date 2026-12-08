# Admin Dashboard Integration — 2026-12-08

## Request and result

The user approved the Admin dashboard prototype and its smaller "Your governance
desk." heading for live integration. The live System Administrator overview now
uses the approved compact header, summary cards, filterable signal queue,
selected evidence, system posture, and recent audit activity. The existing Admin
shell, source modules, and server role checks remain authoritative.

## Data and scope

- Overview signals derive from recovery-required and suspended account flags,
  sign-in/OTP failures recorded in the previous 24 hours, and confirmed System
  Health problems. The account review total counts overlapping flags once.
- The overview fetches System Health separately so an unavailable technical
  probe does not hide account evidence. Unknown storage, deployment, or
  migration states are labeled unknown, never healthy.
- Queue details link to Users & Staff, Security events, or System Health for
  action. The queue itself is read-only.
- The HAVEN AI launcher remains, while its large initial preview is hidden on
  the Admin landing screen so it does not cover the approved header.
- `/manager_dashboard` still routes Admin, Owner, operational staff, and Guest
  to their designated workspaces. Owners retain authorized admin API reads
  without seeing the Admin landing dashboard.

## Verification

- Current checkout: `npm run typecheck` passed; touched-file ESLint had zero
  errors and two existing warnings in the AI drawer test file; `npm test`
  passed 307 files / 2,924 tests.
- An isolated `npm run build` passed. A first build attempt hit Windows EPERM
  creating an output directory; retry in a fresh directory passed. Generated
  `tsconfig.json` and `next-env.d.ts` edits were restored.
- Production-build fixture browser checks passed for signed-in Admin, Owner,
  Manager, and Guest. Admin desktop and 390px captures showed the compact title
  and no horizontal overflow. A pre-existing Front Desk room-rack check failed
  in the older isolated checkout, so role-specific checks were run separately.
- No hosted deployment or live database validation was performed. The fixture
  migration ledger mirrors local files; it is not evidence of a hosted ledger.

## Files

`components/admin/admin-overview.tsx`, `components/admin/admin-overview.css`,
`lib/admin-overview.ts`, `app/api/admin/data/route.ts`,
`components/admin/admin-dashboard-client.tsx`, the focused tests, and
`scripts/hotel-browser-smoke.mjs`. The approved synthetic prototype remains
under `/prototypes/admin-dashboard`.
