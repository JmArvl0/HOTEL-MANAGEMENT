# Dependency audit

Task 5 on `codex/haven-dependency-audit` from `c0cf8c74`. The hold and retention work is on a separate branch. No migrations, application changes or deployment.

| npm audit scope | Before | After |
| --- | --- | --- |
| Production | 0 | 0 |
| Full | 1 critical, 4 high, 9 moderate | 9 moderate |

Only development packages changed. npm resolved six entries in `package-lock.json` within the original version ranges. `package.json` is unchanged.

| Package | Previous | Updated |
| --- | --- | --- |
| cross-spawn | 7.0.6 | 7.1.1 |
| brace-expansion | 1.1.18 and 5.0.9 | 1.1.21 and 5.0.12 |
| js-yaml | 4.3.1 | 4.3.2 |
| undici | 8.10.2 | 8.12.2 |
| vite | 8.2.2 | 8.2.4 |

`npm audit` still exits with code 1 for the moderate findings in the Vitest and TypeScript ESLint trees, including `@vitest/mocker` and `minimatch`. The requested development scope covered high and critical findings only.

The existing `npm audit --omit=dev --audit-level=high` check now runs once after `npm ci` in the verify job. Its failure is non-blocking during the initial reporting period. The workflow test checks the location, command and reporting behavior.

## Verification

A clean install verified all six updated package versions on disk. Node 22.22.2 with npm 11.19.0 passed both production audit commands, the focused workflow test, the full suite once (3,153 tests, 332 files, three workers, 20-second timeout), both TypeScript checks and the local production build. ESLint found no errors and only six existing warnings in protected files. The workflow test file passed lint with zero warnings allowed. No forced audit fixes, major upgrades or live database access.
