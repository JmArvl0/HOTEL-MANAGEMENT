# Guest Pass, Rewards Card and Notifications Brief

The user selected the recommended combinations. Implemented locally on
`codex/guest-pass-rewards-brief` from `6723f360`. Preserved role checks,
the existing Fleet integration and the redemption operation.

- Guest Transportation uses Ride Pass, a map on demand, tracking, sharing,
  signs, cancellation and rating. The shared planner has three steps.
  My Reservations links each request to its own pass. Requested times are
  labelled separately from confirmed pickup. Only a recorded posting
  qualifies a fare as added to the stay.
- Haven Rewards uses Card with tier comparison, calculator, interactive
  six-month Ledger, search and transaction details. History is limited to
  the latest 100 entries. Shared redemption review loads eligible bills
  only when needed, scoped to both the current account and guest.
- Notifications uses Brief with Inbox details across guest and authorized
  staff surfaces. Guest read state is shared with the account page.
  Staff read state remains local to the browser. Existing operational
  permissions and the separate toast flow are unchanged.

## Verification

Typecheck, ESLint on 38 changed TS/TSX files, stylesheet parsing and
production build passed locally on Node 24.21.0. The full Vitest run
passed 5,206 tests in 529 files with one retry allowed. The subsequent
reservation link regression and UI were covered by a new build and 193
focused tests in 14 files after cleanup. jsdom logged unsupported browser
APIs including navigation. Offline Edge exercised real components and CSS
with fixture data at 320, 390, 768 and 1250 px in both themes. 144 layout
and state checks, 80 automated axe scans and eight additional reservation
panel checks passed. This does not establish full WCAG conformance.

Removed these modules' nine prototypes, temporary review scripts, archive
and screenshots. No live authenticated sessions, real Fleet or redemption
transactions, physical-device checks, installation, migration or deployment.
