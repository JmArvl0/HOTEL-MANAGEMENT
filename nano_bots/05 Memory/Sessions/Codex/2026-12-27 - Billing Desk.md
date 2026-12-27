# Billing Desk · 2026-12-27

The user chose the Desk with the Ledger financial overview. Front Desk opens
Billing in Bookings, Managers use Guest Folios, and Owners use Haven Money →
Records → Guest bills. Guest Payments uses only the signed-in guest's stays.
Shared visual hierarchy replaces the separate billing layouts. The same work
covers checkout, payment review and receipts, correction and cash review dialogs.

Front Desk enrichment uses only the guarded daily booking IDs. Unknown amounts
remain unavailable. Manager correction and overpayment controls reflect day-close
assignment on the linked stay. Database enforcement and transactional routes
remain in place. A failed correction and failed refresh can be retried inside
the dialog without dropping the draft or changing its retry key.

Typecheck, scoped ESLint, diff checks and the production build passed. Build logged
homepage cache refresh warnings. Full Vitest excluding nested worktrees passed
4,711 of 4,715 tests during edits. The two affected suites passed on the fresh
253-test run across 18 files, including navigation and correction recovery.
Edge checks rendered real components against isolated sample records for all
four roles. Desktop, narrow layouts, guest receipt print, payment review and
correction views were checked. No authenticated live transactions or deployment.
