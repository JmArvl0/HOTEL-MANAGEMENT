# Live Tabbed AI Placement Drawer — 2026-11-28

The user approved applying the informative, tabbed AI panel to the system while
preserving existing component colors and layout. The live `HavenAiDrawer` now
uses Recommendation, Why this?, and Ask AI tabs. Recommendation leads with the
actual stored guidance state and recommendation when present, followed by a
facts → guidance → staff review visual path and two real fact previews. Why
this? shows all returned scoped facts, their basis, source, and timestamp. Ask
AI has module context, editable prompt shortcuts, and the existing explicit
Send question boundary. The disclosure is a compact footer. Arrow/Home/End
keys work on tabs. Module changes remount the live panel to clear prior tab,
question, and answer state. Existing staff shell geometry, draggable toggle,
responsive overlay, and design tokens remain in use.

The current `GET /api/ai/placement` returns no stored recommendation or
priority/severity field. The live panel therefore labels the absent state and
does not import the fictional prototype's attention scale, reason, checklist,
or next step. No API, migration, approval, or hotel-record behavior changed.

Verification: focused drawer tests passed (2 files, 14 tests); full Vitest
passed (248 files, 2,552 tests); touched TSX ESLint and CSS parse passed; an
isolated application typecheck passed; an isolated webpack production build
passed after the sandboxed attempt hit Windows EPERM. Build output and Next's
generated config edits were removed. `npm run typecheck` remains blocked by
malformed `.next/dev/types` files. Browser QA reached `/login` from
`/manager_dashboard`, so authenticated visual review remains. No deployment.
