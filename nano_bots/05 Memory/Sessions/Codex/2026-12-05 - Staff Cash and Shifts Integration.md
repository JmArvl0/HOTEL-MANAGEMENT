# Staff Cash and Shifts Integration — 2026-12-05

The user approved bringing the seven-role Cash & Shifts prototype into the
system while respecting its default palette. The live integration retains the
existing permissions and data sources.

- Front Desk and Accounting cash history now expands directly below the chosen
  ledger row. The expansion shows the recorded count, variance and close note;
  the full record, movements and Accounting reconciliation stay available.
  Search, status and pagination changes close the expansion.
- The five operational roles see a current authorized unresolved handover above
  the log, with a button that focuses its actual record even after switching
  from another filter.
- Owner Financial Overview shows real open/pending drawer counts and a read-only
  expandable history from the existing Owner ledger. Admin cash access is unchanged.
- CSS uses existing `--cash-*` and staff/Owner theme tokens. No API, database,
  migration, cash close rule, or role grant changed. `SYSTEM.md` and `DESIGN.md`
  were refreshed for the live UI.

Verification: focused 16 tests passed; `npm run typecheck` passed; ESLint on
touched TSX files had zero errors and three existing Owner dashboard warnings;
`npm test -- --maxWorkers=4` passed all 2,906 tests in 303 files; isolated
`npm run build` passed. An earlier parallel full suite had one unrelated gallery
focus failure that passed alone and on full rerun. Generated Next build config
entries were removed afterward.

Browser limit: the signed-in Front Desk route loaded, but Cash & Shifts showed
an unavailable ledger and Operational Handover stayed loading. Real-record and
responsive live browser QA remain to be done when that service is available.
The prototype and concurrent Housekeeping edits were preserved.

## Shift history visual clarification

The user confirmed the dropdown works and asked to distinguish its clickable
row from the contents. Prototype, Front Desk/Accounting, and Owner history now
show View details/Hide details cues and an inset SHIFT DETAILS card with a
separate surface, border and brand accent. The existing palette, content,
actions, data and permissions remain intact. Focused interaction tests (20),
typecheck, scoped ESLint, all 2,903 tests and an isolated production build
passed. Browser review covered the prototype on desktop, phone and dark theme.
Live real-record visual QA remains pending because the ledger was unavailable
in the signed-in browser session.

## Shift history dropdown behavior

The user asked for the history disclosure to behave like a dropdown. The prior
implementation inserted and removed details instantly. Prototype, Front Desk/
Accounting, and Owner now keep a linked panel per row so it can slide open and
closed, with one row open at a time. Escape closes an open trigger; `aria-controls`
is stable, and collapsed content is inert and hidden from assistive technology.
Reduced-motion preferences remove the transition. The existing palette and
cash permissions are unchanged. Focused 20 tests, typecheck, scoped ESLint,
all 2,903 tests and an isolated production build passed. Browser review
confirmed desktop and 390px behavior without horizontal overflow. Live
real-record visual QA remains pending because the ledger was unavailable.
An earlier repeat typecheck briefly failed in concurrent Housekeeping edits;
the current worktree typecheck, all 20 focused tests, all 2,906 tests, scoped
ESLint (zero errors, three existing Owner warnings), and isolated production
build passed during approval verification. Preserve the concurrent
Housekeeping session's uncommitted work.
