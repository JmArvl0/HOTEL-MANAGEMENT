# Verified payment receipt

Added the verified Xendit receipt to booking confirmation. A verified
deposit, confirmed reservation and clear review are required. The checkout
amount covers both ledger portions for full payment. The folio supplies
the current balance. The 1.05-second paper feed and stamp use CSS.

Typecheck, touched-file ESLint, 124 targeted tests and 3,305 tests across
the current checkout passed. As in the footer run, Vitest excluded sibling
worktrees. Edge ran the confirmation UI with sample data and isolated
dependencies from 320px to 1440px. Checked pending through settlement,
review, unknown review, refund, full payment, deposit, copy feedback, dark
theme and reduced motion. No authenticated payment, migration or deployment.

Production build passed. The local server on 3296 served the compiled motion
CSS. A signed-out visit to confirmation reached login with no receipt in Edge.
