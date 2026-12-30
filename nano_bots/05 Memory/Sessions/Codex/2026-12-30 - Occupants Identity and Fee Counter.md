# Occupants, identity review and fee posting

Implemented on `codex/occupants-identity-fees` from `c9e2c0f2`.

- Front Desk, Manager and Owner share Floors and Register. Floors uses the
  existing directory and retains unknown or unassigned rooms. Emergency view
  ignores filters. The print layout omits references. Reservation links remain
  with Front Desk and Manager. The one staying guest editor covers arrival,
  reservation and departure. Attendance changes require confirmation and
  notify a mounted register to refresh.
- Manager and Owner compare a masked pair, reveal differences on request,
  review evidence or preview a merge. The surviving record stays on the left.
  The existing server checks remain authoritative.
- Fee Counter shows a sample in Hotel Operations. Front Desk reviews the
  selected in-house stay and matching quote before posting in the folio.
  The Owner can open that fee in Rules, review changes and save its version.
- Removed the legacy layouts and the isolated nine-option lab, including
  previews, screenshots, PDF samples and ZIP. Updated DESIGN and SYSTEM.

Typecheck, touched-file ESLint, production build and diff checks passed.
Full Vitest checkpoint passed 5,334 tests in 541 files before the last
regressions were added. The final focused run passed 132 tests in 11 files
again after cleanup. A photo fallback test had timed out during the concurrent
build and passed on both separate runs.

Offline Edge used bundled implementation components with synthetic responses.
Checked 96 role, width and theme combinations, 60 flow states, six print
contexts, keyboard focus, selected axe checks and failure paths. No authenticated
live walkthrough, physical device checks, live writes, migrations or deployment.
