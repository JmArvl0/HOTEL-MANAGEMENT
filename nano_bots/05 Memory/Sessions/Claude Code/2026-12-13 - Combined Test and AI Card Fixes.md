# Combined Test and AI Card Fixes (2026-12-13)

Tested `update-ws-and-release-notes`, `task-8-forecast-backtest`, `task-9-forecast-horizon` and this branch
together on a local merge. The merge was not pushed. Nothing hosted was read or changed.

## Fixed on `fix-phone-menu-ai-card`

- The HAVEN AI card covered the open phone menu, so some items could not be tapped. It now hides while the
  menu is open, below 1001px. Already on main before these branches.
- The card showed dark text on a dark background when the device itself was set to dark mode. Its text now
  uses the colour tokens that change together with the background. Also already on main.
- The Playwright sign-in helper now chooses "Sign in with password" first.

## Results on the combined code

- Type-check clean, lint 0 errors, 3,130 tests pass, build passes, `npm audit --omit=dev` finds nothing.
- Migration replay 0 failures; database tests 31 of 41 pass, with the same ten old failures. These ran
  before the display fixes, which touch no SQL.
- Daily forecast job through local PostgREST: about 3 seconds, check saved.
- Browser: 178 role and forecast checks, 50 short-history checks and 17 booking, sign-in and recovery checks pass.
- Existing Playwright role suite (Chromium, Accounting left out): 327 pass, 78 fail, 75 skipped. Main fails 77
  of the same tests. The other one (`should access booking search page`) passes and fails at random on one build.

## Open

- The role suite is out of date: it still has the Accounting role, old menu names, and expects an error page
  where the app sends people back to their own dashboard.
- Not tested: paying through Xendit, the hosted database, the job on Vercel, real email delivery.
