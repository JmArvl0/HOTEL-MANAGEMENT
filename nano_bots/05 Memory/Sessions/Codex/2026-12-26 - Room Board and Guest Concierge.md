# Room Board and Guest Concierge

2026-12-26 · Local implementation

- Front Desk and Manager share the floor board, density choice and inline
  timeline/agenda. Calendar navigation uses its own rack date window.
  Current actions and eligibility still use the operational snapshot.
  Arrival priority shows an existing photo when present and recorded
  readiness and expected time. The rack has no cleaning deadline.
- Guest Concierge groups arrivals, due departures, other in-house stays,
  upcoming visits and inactive records. Its keycard also appears in the
  profile dialog. Search, loyalty filtering, flags, history, draft protection
  and financial gates remain. Room and guest links require existing access.
- Shared room details, reservation tabs, discrepancy reporting, roster,
  configuration and keyboard focus updated. Removed the unused live guest
  dialog and duplicate roster layout. Kept development-only studies separate.
  No new navigation or write permissions. Staff reads include arrival time,
  room type, departure date and authorized stay guest IDs.
- Edge checks used bundled components with synthetic responses, blocked
  external requests and no write submissions. Checked both staff modules,
  day selection, 14-day range, desktop and mobile details, guest editor,
  owner/manager configuration, admin inventory, reservation history,
  light and dark themes. No authenticated live-session or screen-reader QA.
- The view indicator moved in 240 ms and respected reduced motion.
  Keyboard checks covered tabs, room dates, reaching closed sections,
  Escape and focus return. The lowest ratio across 480 sampled solid
  foreground/background text pairs was 5.36 to 1. This was a spot check.
- Typecheck, scoped ESLint, 204 focused tests, the isolated production
  build and all 4,663 tests across 495 files passed. Excluded unrelated
  nested worktrees. Used a 40-second test timeout on the final full run
  after two source scans timed out under load. Fontconfig cache and jsdom
  limitations were logged. Restored temporary Next build path changes.
  No installs, migration, live record edits or deployment.
