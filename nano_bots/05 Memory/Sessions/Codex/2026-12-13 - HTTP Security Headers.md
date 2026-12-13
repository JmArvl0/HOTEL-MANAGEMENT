# HTTP security headers

Local branch `codex/haven-security-headers` from `origin/main` at `65a6d585`. No deployment, migration or live database access.

- Next.js sends six headers on all paths. The global CSP is report-only. Keep the stronger enforced `default-src 'none'` on both image APIs when enabling enforcement.
- Browser-only Zod `jitless` removed 14 homepage eval reports without allowing unsafe-eval. Server validation is unchanged.
- Node 22.22.2 passed the production build, typecheck, four focused tests and lint (67 existing warnings, none on changed files). Full Vitest passed 3,133 of 3,134 tests. One unrelated backtest exceeded 5 seconds, including in isolation. All 13 tests in that file passed with a one-time 20-second timeout.
- Local production HTTP checks passed on the homepage, logo and both image APIs using loopback fixtures. Edge confirmed the permissions on the homepage, login, registration and kiosk with external requests blocked. The recovery URL redirected to login. No CSP violations appeared until a deliberate test triggered an img-src report.
- Before enforcement, spend a week checking preview consoles across real booking, map, QR, upload and test checkout flows. No reports are collected centrally.
