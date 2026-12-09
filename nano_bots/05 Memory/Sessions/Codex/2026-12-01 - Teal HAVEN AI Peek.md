# Teal HAVEN AI peek

**Date:** 2026-12-01
**State:** Implemented locally; authenticated browser visual check remains.

The user approved the image with a deep-teal HAVEN AI header and full-width
action bar, an amber unavailable badge, a light message area, and a matching
tail aimed toward the existing AI toggle. The live `SummaryPeek` in
`components/ai/haven-ai-drawer.tsx` now follows that structure. Its role and
module appear below the title; guidance headline and support are separated.
The current recommendation, scoped fact count, and analysis time still come
from the existing placement GET. Absent, loading, stale, unavailable, and
current states remain honest. The action still opens the existing drawer
without a Gemini POST. A shortened viewport constrains the card's body while
keeping its action visible. The AI toggle and drawer were not changed.

A new focused test covers unavailable guidance with an available fact and no
analysis. It failed against the prior combined message, then passed after the
revision. All 14 targeted drawer tests passed. Full Vitest passed 256 files and
2,589 tests. Typecheck, touched ESLint, PostCSS parse, the Impeccable detector,
and the elevated webpack production build (117 static pages) passed. White on
teal contrast is 7.75:1; amber badge text is 6.91:1. Standard Turbopack build
still fails on the known Windows `sharp` junction permission issue.

Browser navigation reached the local app but redirected the staff dashboard
to `/login`; no authenticated visual confirmation or hotel record write was
performed. The generated Next.js type-reference file was restored after build.
