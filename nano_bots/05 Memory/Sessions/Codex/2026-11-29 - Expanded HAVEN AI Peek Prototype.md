# Expanded HAVEN AI Peek Prototype — 2026-11-29

## Request and result

The user requested implementation of the previously generated image as a
prototype. Added the standalone `public/prototypes/haven-ai-peek-prototype.html`
with its own CSS and JS. The sample Front Desk Bookings screen places a larger
closed HAVEN AI briefing card beside the right-edge AI tab. The card shows
context, status, next step, fact count, freshness, and a clear route to the
sample drawer. Preview controls switch between current, stale, absent, and
unavailable states, restore a dismissed peek, and switch themes. The drawer
has Recommendation, Why this?, and sample Ask tabs. The booking search and
status filter operate on fictional rows. No live API, Gemini call, database
record, or production component logic was changed.

In a follow-up, the user pointed out that the card resembled a notification.
A literal forest arrow was tried, then the user clarified that the red mark
described a visual relationship rather than an arrow to copy. A revised image
was generated and briefly tried as a docked header. The user then supplied a
sketch and narrowed the change to the peek alone. The current prototype keeps
the white card and unchanged AI tab, adding a small same-surface tail at the
card edge aimed toward the tab. The earlier shared live/sample CSS changes
were restored to their prior state.

## Verification

- `node --check` and touched-file ESLint passed.
- PostCSS parsed the stylesheet; jsdom parsed the HTML with 47 unique IDs.
- `npm test` passed: 248 files, 2,552 tests.
- After the connector change, focused drawer tests passed: 2 files, 14 tests.
- PostCSS parsed both changed stylesheets; Impeccable detector returned no
  findings.
- After the docked-header revision, the same 14 focused tests, touched-file
  ESLint, JS syntax, and both CSS parses passed. The detector returned no
  findings in degraded regex mode.
- After the peek-only revision, 14 focused drawer tests, JS syntax, touched
  ESLint, both CSS parses, and the detector in degraded mode passed.
- `npm run typecheck` remains blocked by malformed generated `.next/dev/types`.
- `npm run build` remains blocked by the known Windows Turbopack junction
  permission error for `sharp`.
- Browser visual QA was not completed: browser control timed out on localhost
  and rejected direct local-file navigation under its URL policy. A local
  server request was also denied by the execution sandbox.

## Review boundary

The image and prototype are illustrative. The live placement GET currently
does not supply stored recommendation text, so a production peek must use its
honest absent/current state rules rather than imply sample guidance exists.
