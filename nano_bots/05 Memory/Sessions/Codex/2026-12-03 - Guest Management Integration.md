# Guest Management Integration — 2026-12-03

## Outcome

After user approval, integrated the archived Guest Management directory and
inline profile into the live staff dashboard. The directory reads current
guest, reservation, and operational flag records through a role-gated staff
route. Entire guest rows select profiles; the guest button remains keyboard
accessible. Existing profile editing, flag actions, booking links, and Front
Desk Book again remain available. The development prototype remains a separate
synthetic design reference. No database migration was needed.

## Verification

- Typecheck and scoped ESLint passed (zero errors; existing dashboard warnings
  were present before this work).
- Focused guest interaction, profile, and schema compatibility tests passed:
  16 tests in 3 files. The HTTP schema test fixture now paginates its fake
  response so complete reads can terminate.
- The full Vitest run passed: 298 files, 2,882 tests. An earlier run exposed
  an immediate assertion before the selected profile finished loading; the
  test now waits for the profile control.
- An isolated elevated webpack production build passed after the sandboxed
  attempt hit the known Windows `EPERM` output-directory issue. Build-generated
  `tsconfig.json` and `next-env.d.ts` paths were removed afterward.
- Signed-in local Front Desk browser review loaded 37 guests. Clicking the
  stay-status cell selected the correct guest, whose inline profile showed
  stay, booking, contact, financial, and edit controls.
