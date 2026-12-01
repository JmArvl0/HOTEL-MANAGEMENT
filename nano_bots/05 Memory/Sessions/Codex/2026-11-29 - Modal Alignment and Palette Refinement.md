# Modal alignment and palette refinement — 2026-11-29

## Scope and outcome

The user approved the nine-pattern prototype, supplied two screenshots, and
requested level fields, correct HAVEN colors, more visible reservation summary
boxes, and integration across live modals. No workflow, API, database, or
operational data changed.

The prototype now top-aligns paired fields, fixes date/select input height,
wraps narrow context strips, aligns receipt rows and warning icons, and avoids
orphaned fact cells on phones. Guest examples use the documented ink palette;
the account example follows dark/light account colors; the receipt remains the
documented green/paper exception. Neutral summary boxes use a stronger offset
shadow rather than a status tint.

The shared `components/ui/Modal.css` now anchors the light modal panel and ink
branded header despite later unscoped staff-theme rules. It restores light
semantic text for arrival and settings states, aligns form grids and controls,
and applies the neutral inset treatment to grouped reservation, room, arrival,
change, refund, cash and settings facts. Payment receipt and account modal
skins keep their scoped styling. Dedicated photo-gallery, navigation and
popover dialogs retain their purpose-specific layouts.

## Verification

- Prototype local jsdom smoke: all nine dialogs open/close; Escape, wizard Back
  state and guest validation passed.
- JS syntax, PostCSS parse, touched JS ESLint, and shared Modal Vitest (2 files,
  8 tests) passed.
- `npm run typecheck` and full `npm test` passed (255 files, 2,580 tests).
- `npm run build` stopped at the known Windows Turbopack `sharp` junction
  permission error. Ordinary `next build --webpack` could not write `.next`;
  elevated `next build --webpack` compiled, typechecked and completed 117
  static pages successfully.
- Impeccable layout detector returned no findings in regex fallback; its HTML
  parser dependencies are unavailable. Browser visual QA remains unverified:
  browser control previously timed out on localhost and blocked local files
  under its URL policy. The user screenshots supplied the visual evidence for
  this refinement.
