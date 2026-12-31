# Reservation history, reviews and pricing

Local implementation on `codex/haven-insights` from `ccf04f67` in
`.worktrees/haven-approvals-brief`. The primary checkout contains separate work.

- History uses Timeline with Desk search, date grouping, keyboard navigation
  and responsive details. Guests see their own stay and folio. Front Desk can
  issue receipts. Manager and Owner can open oversight milestones.
- Reviews use Postcard for a completed stay, a masked public preview and one
  final publish action. Gallery serves the homepage and booking pages.
  Spotlight separates the latest five reviews from the 30-day summary.
  Its graph selects a review. Low ratings appear first in the review queue.
- Pricing opens on Calendar. Trends and the rate inspector keep the selected
  room and night. The catalog and forecast share one plan desk. Manager proposes,
  Owner decides predictive rates, Owner and Admin review manual rates. The
  calendar checks pending plans outside the limited outcome history by room
  ID and hotel night. Rate math and the existing review keys stay unchanged.

Offline Edge used production components with sample records, local adapters
and simulated API responses. Checked widths from 320 to 1366, light and dark
themes, keyboard selection, receipt visibility, guest review privacy,
room filters, price bounds, confirmation, rejection, retirement, recovery
and pending decisions. Targeted axe scans helped catch low contrast on rate
drops and destructive confirmations. Rechecks passed. No live sessions,
database changes, AI calls, installs, pushes or deployment.

Typecheck, scoped ESLint on 31 TypeScript files, diff checks and production
build passed. During a concurrent test run one Supplies dialog test timed
out. All nine Supplies tests passed separately. The final standalone run
with one retry allowed passed 5,437 tests in 552 files. Removed the nine
prototypes, archive, review images and temporary harness. Post-cleanup
verification passed 169 tests in 16 files.
