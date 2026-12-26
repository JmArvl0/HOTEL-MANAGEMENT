# 2026-12-08 — Dashboard Render Performance

Trigger: the user asked why the system renders slowly. After the diagnosis they approved fixing the top items. Nothing is committed.

## Work completed (local)
- `lib/use-visible-interval.ts` (new): interval hook that skips ticks while `document.hidden` and refreshes once on `visibilitychange`. Tests: `lib/use-visible-interval.test.tsx` (5).
- `components/manager/manager-dashboard-client.tsx`: the four 30-second pollers (dashboard load, Overview suggestions, shift status, alerts) use the hook. Each keeps its initial load.
- `lib/data.ts`: `loadFollowUps(role, userId)` runs the refunds, approvals, alert policy, report notifications, pending trips, cash shift, and shift float reads in one `Promise.all` alongside the main dashboard read. They previously ran after it, adding a sequential wait. Tests: `lib/dashboard-follow-ups.test.ts` (5), including a check that follow-up reads start before the first main read finishes.
- Test anchors updated for the refactor: `lib/guest-request-progress.test.ts`, `lib/manager-operations.test.ts`, and `lib/accounting.test.ts` (compact cash query text restored).
- `SYSTEM.md`: the `getDashboard` paragraph and the manager refresh architecture paragraph.

## Tried and reverted
- Owner/Admin split with `next/dynamic` in `app/(manager)/manager_dashboard/page.tsx`. It did not split the bundle: owner text stayed in the page chunk. Reverted; the file is back to its static imports.

## Diagnosis, not fixed
- Session revalidation: a `user_accounts` query runs on every session read (`lib/auth.ts` JWT callback). Removing it changes how fast a disabled account loses access.
- Invoices: manager and accounting read every `invoices` row to compute totals. Needs SQL aggregates through an RPC migration on the hosted production database.
- Bundle: the manager route is about 2.89 MB uncompressed across 33 chunks; recharts sits in a 670 KB chunk; a 911 KB chunk has no recognised markers. A real split needs a client wrapper with `ssr:false` imports, and the governance tests that read `page.tsx` would change.
- `docs/lacking-of-the-system/04-performance.md` is partly stale: the ES5 claim (target is ES2017), the force-dynamic claim (landing page uses `revalidate = 300`), and the React 18 claim (React 19.3 in use).

## Verification
- `npx tsc --noEmit -p tsconfig.json`: exit 0.
- `npx vitest run`: 316 files, 2,981 tests pass.
- Not measured: a signed-in load-time comparison. The browser pane is not signed in and no real account was used, so the gains are shown by test and code path, not milliseconds.

## Build-artifact note
A measurement production build with `HAVEN_BUILD_DIR` rewrote `tsconfig.json` and `next-env.d.ts` to reference `.next-build-*` folders. Both were reverted to HEAD and the measurement folders deleted. After any such build, check `git diff -- tsconfig.json next-env.d.ts` before committing.

## Decisions needed from the user
1. Session revalidation: keep current behaviour, or add a short-lived cache and accept a stated revocation delay.
2. Approve the invoice aggregate migration for the production database.
3. Approve a client-wrapper bundle split, including updating the governance tests.

## Next action
Make the three decisions above. Then measure a signed-in manager load before and after the change.