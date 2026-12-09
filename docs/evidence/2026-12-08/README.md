# Haven system evidence — 8 December 2026

This package records what was directly observed in the local checkout on 8 December 2026 (Asia/Singapore). The screenshots came from the built application running against the isolated fixture backend in [`scripts/hotel-browser-smoke.mjs`](../../../scripts/hotel-browser-smoke.mjs). They show actual rendered UI and role navigation, but the displayed hotel records are synthetic. The working tree also contained unrelated uncommitted changes, so these images do not represent a frozen Git commit or the currently deployed site.

The Gemini provider smoke made a minimal request using the configured key without recording its value. The HAVEN AI screenshots include both the key-disabled fallback and a separate live-key browser run that rendered a Gemini brief and Ask HAVEN answer over synthetic fixture data. Neither is a production session.

## Web Application Design and System Screenshots

| View | Evidence | What it demonstrates |
| --- | --- | --- |
| Public site | [Home](screenshots/public-home.png), [sign in](screenshots/login.png) | Public and authentication layouts at desktop width. |
| Manager | [Dashboard](screenshots/manager-dashboard.png) | Signed-in management shell and navigation; operational widgets report unavailable fixture data. |
| Front Desk | [Room Rack, light](screenshots/room-rack-light.png), [dark](screenshots/room-rack-dark.png), [mobile](screenshots/room-rack-mobile.png) | Room 701 fixture, responsive layout, status color and readable badge contrast. |

The repo's design reference is [`DESIGN.md`](../../../DESIGN.md); the system contract is [`SYSTEM.md`](../../../SYSTEM.md). The [browser smoke result](checks/browser-smoke.log) records successful signed-in role and authorization checks for manager, Front Desk, owner, and guest.

## Google Gemini AI, QR-Based Operations, and Predictive Analytics Screenshots

| Feature | Screenshot | Implementation and result |
| --- | --- | --- |
| Gemini-backed HAVEN AI | [Live brief and answer](screenshots/gemini-ai-answer.png), [key-disabled fallback](screenshots/gemini-ai-fallback.png) | [`gemini-client.ts`](../../../lib/ai/gemini-client.ts), [`haven-ai-panel.tsx`](../../../components/manager/haven-ai-panel.tsx); [live provider smoke](checks/gemini-smoke.log) returned `ready` from `gemini-3.6-flash`. The live UI answer uses synthetic fixture data and correctly notes missing history. |
| QR operations | [Scanner modal](screenshots/qr-operations-scanner.png) | [`qr-scanner.tsx`](../../../components/qr/qr-scanner.tsx), [`app/api/qr`](../../../app/api/qr); this records the camera-off/manual-entry state. A physical camera scan is not evidenced. |
| Predictive analytics | [Insights](screenshots/predictive-analytics.png), [forecast evaluation](screenshots/forecast-evaluation.png) | [`predictive-insights-panel.tsx`](../../../components/manager/predictive-insights-panel.tsx), [`forecast-evaluation-panel.tsx`](../../../components/manager/forecast-evaluation-panel.tsx). The fixture has insufficient historical observations and no saved forecasts, so these are interface evidence, not accuracy results. |

## Deployment and Infrastructure Evidence

[`ci.yml`](../../../.github/workflows/ci.yml) defines locked installation, route type generation, typecheck, lint, tests, production build, dependency audit, browser smoke, and database replay. [`vercel.json`](../../../vercel.json) contains deployment configuration and analytics/reminder cron schedules; it disables automatic deployment from `main`. Database schema changes are versioned under [`supabase/migrations`](../../../supabase/migrations).

The [22 November release record](../../qa/defense-release-2026-11-22.md) links a passed GitHub Actions run and successful Vercel **Preview** for frozen commit `91e910b7bda936b55c34ae05f04de9fbcb7193a6`. That record explicitly leaves production deployment and signed-in hosted QA pending. This session's Vercel CLI token was invalid, and the hosted links could not be independently opened here. No current deployment SHA, production health, or current migration ledger is claimed.

The local [production build log](checks/build.log) passed with placeholder Supabase variables in an isolated build directory; it does not prove deployment.

## Actual System Testing Results

| Check | Result | Evidence |
| --- | --- | --- |
| TypeScript | Passed | [Typecheck log](checks/typecheck.log) |
| Vitest | Passed, 305 files / 2,917 tests | [Test log](checks/vitest.log) |
| Production build | Passed locally with placeholder DB config | [Build log](checks/build.log) |
| Isolated browser smoke | Passed, four signed-in roles plus Room Rack light/dark/mobile checks | [Browser log](checks/browser-smoke.log) |
| Gemini provider smoke | Passed, model returned `ready` | [Gemini log](checks/gemini-smoke.log) |
| Gemini-backed UI | Live brief and Ask HAVEN answer rendered on retry in the isolated fixture browser | [UI browser log](checks/gemini-ui-browser.log), [screenshot](screenshots/gemini-ai-answer.png) |
| `npm run lint` | Passed with 0 errors and 69 warnings | [Lint log](checks/lint.log) |
| ESLint, touched browser script | Passed | `npx eslint scripts/hotel-browser-smoke.mjs` |

The first opt-in Gemini UI attempt timed out waiting 90 seconds for a rendered answer; a second attempt completed. This does not establish response-time reliability. The initial `npm run lint` scanned unrelated generated `.next-*` output and failed. [ESLint config](../../../eslint.config.mjs) now ignores generated `.next-*` directories, and the standard command passed on rerun. The role browser smoke uses a local fixture server, not live Supabase. The existing [September system test report](../../../SYSTEM-TEST-REPORT.md) and [November defense rehearsal](../../qa/defense-phase-three-2026-11-22.md) document earlier live database and local test results respectively; their dates and environments should stay attached when cited. Testing was performed with Node 26.6.0 on this machine, while [`.nvmrc`](../../../.nvmrc) specifies Node 22.22.2 for the project and CI.

**Reproduce the local captures:** Build with `HAVEN_BUILD_DIR` set to a disposable directory and placeholder database configuration, then set `HAVEN_BUILD_DIR`, `HAVEN_BROWSER_PATH` (installed Chromium or Edge), and `HAVEN_SMOKE_ARTIFACTS` (output directory) before running `node scripts/hotel-browser-smoke.mjs`. The artifact variable is optional; the browser checks run without it. Set `HAVEN_SMOKE_AI_ANSWER=1` only when a valid local Gemini key is configured and a live provider request is intended. Run `node scripts/ai-smoke.mjs` only with a valid locally configured Gemini key. Never commit the key or a real guest record.

## Repository and Development History Evidence

[`repository-history.md`](repository-history.md) records the checkout branch, HEAD, commit count, remote, recent commits, and the fact that the worktree was dirty during capture. The package and browser-smoke script are local uncommitted additions at the time of this record; they are not represented by the recorded HEAD SHA. The [release record](../../qa/defense-release-2026-11-22.md) is the source for the older frozen candidate's CI and Preview links.

## Remaining evidence to collect

1. Reconnect Vercel access and record the current deployment URL, SHA, environment, and a signed-in hosted smoke result.
2. Capture a real QR scan on a permitted device, with test data and no guest personal information.
3. Capture a signed-in hosted Gemini answer if the manuscript requires production UI evidence; the local fixture capture and provider smoke do not verify the deployed path.
4. Record forecast accuracy only after saved forecast batches have matched actual outcomes, including period, model version, baseline, and sample size.

Do not relabel the fixture screenshots as production screenshots or the empty evaluation view as a measured forecast score.
