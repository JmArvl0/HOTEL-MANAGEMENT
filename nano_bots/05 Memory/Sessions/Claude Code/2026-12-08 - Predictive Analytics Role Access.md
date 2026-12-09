# 2026-12-08 — Predictive Analytics role access

**Approved by the user:** the role matrix for Predictive Analytics (Manager: all seven views, refresh, propose rates; Owner: all seven, approves predictive rate proposals; Admin: Forecast Accuracy only; Front Desk: Occupancy and Inventory; Housekeeping: Housekeeping Workload and Inventory; Maintenance: Recurring Maintenance Risk and Inventory; Accounting and guests: none).

## Work completed
- `lib/analytics/access.ts` — single view/action role map (new), with `access.test.ts`.
- Routes now read that map: `/api/analytics/insights` (sections for roles without a view are computed from empty inputs, so no withheld figure is returned), `evaluation`, `seasonal-occupancy`, `generate` (Manager only; cron unchanged), `pricing-recommendations` (GET and propose), and `catalog/rate-plans/[id]/review` (Owner-only for predictive proposals, checked before the RPC).
- Staff sidebar: Predictive Analytics visible to Manager, Front Desk, Housekeeping and Maintenance (`config/role-navigation.ts`). The panel receives `role`, shows only permitted tabs, hides refresh/propose/explain/accuracy controls where the role lacks them.
- Owner dashboard: Predictive Analytics section added. Admin dashboard: Forecast Accuracy section added.
- Tests updated: RBAC row, sidebar grouping, panel renders, pricing auth/route source contracts.
- `SYSTEM.md` §7.13 documents the access rules and the known gap.

## Verification
- `tsc --noEmit`: passed at this checkpoint. It now fails only at `lib/front-office-booking-fallback.test.ts(2,10)` (other stream's uncommitted test imports a missing export).
- ESLint on touched files: 0 errors (pre-existing warnings only).
- Targeted vitest (analytics, RBAC, panels, sidebar, rate plans, owner/admin): all pass.
- Full vitest: 2,937 of 2,938 passing. The one failure, `lib/front-office-booking-fallback.test.ts`, is in another in-flight stream (`accountingBookingPage` missing from source; test file uncommitted). Not touched here.
- Not verified: signed-in browser QA of the Owner/Admin sections and the staff sidebar for each role.

## Decisions
- Inventory is a module, not a role, so it is shared by Front Desk, Housekeeping and Maintenance, and Manager/Owner.
- Admin keeps no predictive rate authority at the route; non-predictive room-rate plans keep Owner/Admin.

## Unresolved
- The database RPC `admin_review_room_rate_plan` still accepts Admin for any plan until `supabase/migrations/20261208010000_predictive_rate_review_owner_only.sql` is applied. The file is written and contract-tested (`lib/analytics/predictive-rate-review-migration.test.ts`); not applied. Supabase CLI `migration list` returned 403, so remote ledger numbering and the live function body are unverified. Its body was copied from `20260929010000_room_rate_plans.sql`, which may differ from live.
- The room-catalog review UI still shows approve buttons to Admin for predictive plans (the route returns 403).
- Explain buttons: hidden for Admin in this module (Admin has no explain surface).

## Apply (done after CLI login)
- Logged in with the owner account; the Supabase CLI was upgraded to 3.5.0 (Scoop). The project `devDependencies` still pin `supabase` `^2.115.0`; not changed.
- Read the live `admin_review_room_rate_plan` body first: it matched the base migration source.
- Applied `20261208010000_predictive_rate_review_owner_only.sql` to the hosted production Supabase project with `supabase db query --remote --yes -f` (not `db push`). Only this file ran.
- Verified: live definition contains `OWNER_AUTHORITY_REQUIRED`; `anon` and `authenticated` lack EXECUTE; `service_role` has EXECUTE.
- Ledger: recorded `20261208010000` as applied (`supabase migration repair --status applied --remote --yes`). Verified with `migration list --remote`.
- Not done: 13 other local-only migrations (`20261118010000` … `20261126050000`) were not pushed and need review first.

## Follow-up cleanup (done)
- `components/catalog/room-catalog-panel.tsx`: Approve/Reject on predictive rate plans shown only to roles passing `canApprovePredictiveRates` (Owner).
- `components/manager/predictive-pricing-panel.tsx`: selection checkboxes, the Select column and the proposal wording shown only to roles that can propose.
- Verified: related suites pass (15 files, 128 tests); lint 0 errors on both files (4 pre-existing warnings).

## Next action
Decide on the additive migration for the RPC (check the live ledger before numbering), and do a signed-in browser check per role.
