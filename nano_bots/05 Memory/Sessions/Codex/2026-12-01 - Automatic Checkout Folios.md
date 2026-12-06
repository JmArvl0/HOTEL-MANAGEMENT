# Automatic checkout folios

The folio slice in the [workflow automation plan](../../../../docs/plans/2026-12-01-hotel-workflow-automation-implementation.md)
uses the existing ledger snapshot and document writer. Settled checkout
creates the final folio. A partial payment after an approved departure
issues a receipt, and final collection issues the folio alongside its
receipt. Checkout and payment replay reuse the issued document, and the
system distinguishes final folios from interim statements. If issuance
fails, Haven records the failure and staff can use the existing issuance
action in the booking.

Typecheck, scoped ESLint, the production build, and all 2,844 Vitest tests
passed. Both PostgreSQL migration histories and 47 focused checkout,
Housekeeping, and payment checks passed.
Signed-in Edge verified the guest booking download, matching staff and guest
PDF numbers, interim statement exclusion, and final post-departure settlement.
The hosted migration
ledger was read only. Migration `20261201020000` and its application changes
remain local pending a matched staging release.
