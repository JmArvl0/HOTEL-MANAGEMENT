# Guest Pocket, Gallery with Tray and Wallet

Implemented in `.worktrees/haven-approvals-brief` on
`codex/guest-pocket-gallery-wallet` based on main `ede1f2d1`. Existing
guest-only access and the separate root checkout's app work are preserved.

- Pocket puts the pass and current room together, with the actual QR fetched
  on demand. Booking-time ID requirements govern arrival instructions. Added
  room photos, stay details, breakfast links and reservation-scoped actions.
  Updated hold confirmation, help, published contacts and the stay guide.
- My Requests combines a searchable service gallery and a shared tray.
  Kept guest submission review, repair photos, instructions, history and
  withdrawals. Guest details only receive safe repair metadata and validated
  extension dates. Staff-only fields stay on the server.
- Wallet replaces the guest folio desk. The picker includes filters and
  pagination. Balance, activity, receipts and pending deposits keep their
  existing authorization and accounting. Missing settlement stays unavailable.

## Checks

Typecheck, ESLint on 37 changed TS/TSX files, production build and
`git diff --check` passed. All 5,181 tests in 527 suites passed with five
Vitest threads and one retry allowed. The first run caught an outdated
heading assertion. A subsequent six-thread run timed out dismissing the
unrelated Supplies dialog. The isolated rerun and final suite both passed.
Local Node was 24.21.0, the project targets 22.22.2.

Offline Edge with synthetic inputs checked 70 layouts and dialogs at
320–1440px, 30 additional stay and payment states, 21 service/repair states
and 4 receipt layouts. The 89 axe checks reported no violations.
Verified sample PDF, PNG and A4 print and simulated email behavior.
Authenticated live workflows, actual messages and transactions remain untested.
Removed the study, ZIP, preview screens and local browser review files.
After removal, all 194 focused tests across 23 files passed.
No deployment or live record changes.
