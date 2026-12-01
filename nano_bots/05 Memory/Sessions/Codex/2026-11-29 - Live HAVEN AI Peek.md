# Live HAVEN AI Peek — 2026-11-29

## Request and result

The user approved the larger white peek prototype and asked for it in the
system directly. `HavenAiDrawer` now renders that shape for the live staff
`haven-ai-placement-peek`: a rounded card with a small white triangular tail
aimed at the existing AI toggle. Only the peek's content and styling changed;
the toggle markup, styling, and drag behavior remain as before. The card
shows the real role/module, guidance state, scoped fact count, analysis time
when known, and an action into the existing Recommendation drawer. Dismissal
still works for the current module.

The placement GET currently supplies facts but no stored recommendation. In
that state the card explicitly says no recommendation is stored, and never
uses the fictional action from the prototype. Loading and unavailable states
do not claim a known fact count. A real recommendation, if later supplied by
the same API, appears in the card. Opening the drawer from the card does not
send a Gemini request. No API, database, or hotel record changed.

## Verification

- Red focused test failed on the former summary shape; the new behavior then
  passed both focused drawer files (15 tests).
- Full Vitest passed: 248 files, 2,553 tests.
- ESLint passed on the touched TSX files; PostCSS parsed the shared stylesheet.
- Isolated TypeScript check for the changed component and test passed.
- Standard typecheck remains blocked by malformed generated `.next/dev/types`.
- Default Turbopack build failed at the known Windows `sharp` junction access
  denial. An isolated webpack build also hit Windows `EPERM` while creating a
  generated route output folder. Its generated `.tmp/ai-peek-build` output was
  removed after verifying the path stayed inside the workspace.
- The browser reached `/manager_dashboard` and redirected to `/login`, so
  authenticated visual QA was not available in this session.

## Files

- `components/ai/haven-ai-drawer.tsx`
- `components/ai/placement-preview-drawer.css`
- `components/ai/haven-ai-drawer.test.tsx`
- `DESIGN.md`, `SYSTEM.md`
