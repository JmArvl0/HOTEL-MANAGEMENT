# Guest portal 1A to 1E

- My Stay prioritizes the arrival pass before arrival and Request service
  for the occupied room. Completed stays can surface an eligible recent receipt.
  Concierge moved to the header. Mobile navigation restores keyboard focus.
- Reservations and Payments share invoice amounts, separate applied credits,
  and preserve unavailable settlement and no-match states. Latest eligible
  receipts precede expandable activity.
- Requests and rides carry the guest's chosen stay. Switching stays clears
  ride fields and consent. Task sheets follow the selected theme.
- Profile can discard changes and reports unsaved edits. Security separates
  password guidance and sound. Rewards leads with the active tier and benefit.
- Passed typecheck, ESLint on 42 TypeScript files, 3,413 Vitest tests in 364
  files excluding sibling worktrees, targeted service reruns and a production
  build. Edge checked real components with simulated inputs and routing at
  phone, tablet and desktop widths, both themes and reduced motion. No live
  payment, service submission or authenticated account change was exercised.
- Updated the installed premium-ui-ux Haven preference for Request service.
  Local only, no migrations or deployments. Front Desk remains at `03ceeb96`.

### Password validation follow-up

- Separated new-password rules from the status below confirmation. Partial
  input stays neutral until blur. A submitted error takes the same status
  slot. The shared password policy and sign-in flow are unchanged.
- Edge used local sample data at 320, 375, 390, 1024 and 1440 px, including
  light and dark themes and reduced motion. Confirmation and submit stayed
  in place through empty, partial, mismatched and matched states.
- Passed lint, typecheck, 30 targeted tests, 3,414 tests across 364 files
  excluding sibling worktrees, and the production build. Saved the placement
  rule to the installed premium-ui-ux preferences and review checklist.
- The local preview now checks sample inputs without a password write. The
  real change form focuses a rejected current password, skips duplicate
  banners and avoids directing users to fields when none were flagged.
  Edge verified both with simulated responses. No live credentials changed.
  Passed 41 focused checks, 3,418 tests across 364 files excluding sibling
  worktrees, touched-file lint, typecheck and production build.
