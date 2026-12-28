# Guest Requests Next up and Hotel Supplies

Implemented locally on `codex/haven-service-shelves` from `8061779c` in
`.worktrees/haven-service-shelves`. The primary checkout already contained
unrelated changes. Left that checkout alone.

- Next up leads with one submission. Room, team, wait, stock and permitted
  actions stay together. The full queue is searchable at all widths.
  Front Desk can route from the queue or a reservation with the same intake.
  Housekeeping sees its lane. Manager's queue is view-only with links to
  Request types and approvals. Maintenance keeps its existing repair access.
- Guests can choose, review and explicitly send, then track individual items,
  see repair updates and withdraw eligible pending services. Separate review
  and submit buttons fixed an early submit found in the isolated Edge check.
- Shelves is the default for Hotel Supplies. Logbook uses the same search,
  filters and detail. Activity is separate. Staff actions retain count, stock
  usage and delivery permissions. Owner uses limited read-only oversight for
  requests and low stock. The owner query uses existing approval and batch
  fields to group matching lines without forwarding raw batch IDs.
- No schema or inventory consumption changes. Guest quantities remain
  informational for linked stock, as described in SYSTEM.md §7.7.
- Removed the selected modules' preview routes, prototypes, options and
  review captures. Retained the shared service illustrations, tests and
  study notes. Updated DESIGN.md and SYSTEM.md. Saved the approved stock
  layout preference in the installed Premium UI/UX reference.

## Verification

- All 4,927 Vitest tests passed in 513 files (20s timeout, six workers).
  The runner logged non-failing font cache and jsdom warnings.
- Focused Vitest passed 93 tests in 13 suites. Changed TS/TSX files passed
  ESLint. Typecheck and the production build passed. All 26 illustration keys
  resolve to distinct SVG symbols. Restored a booking CSS comment used
  as a test boundary. Its seven focused checks passed.
- Isolated Edge ran production components with synthetic fixtures and
  intercepted requests across ten views from 320 to 1320 px. Confirmed
  that staff and guest review sent nothing before confirmation. Tested
  keyboard switching and filter retention for all three stock roles.
  No overflow or sampled axe violations in the final checks, including
  selected dialogs and dark theme samples. This did not exercise signed-in
  navigation, real transactions, storage or server permissions end to end.
- No real records changed. The user subsequently requested a merge and
  push to `origin/main` with deployment on hold. Vercel Git deployment is
  disabled for `main` in `vercel.json`.
