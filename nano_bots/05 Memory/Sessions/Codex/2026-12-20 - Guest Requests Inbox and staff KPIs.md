# Guest Requests Inbox and staff KPIs

The approved Inbox and Focus views share a selected submission, queue filters
and service actions. Inline stock links and an on-demand list replace the
fixed inventory rail. A bounded jump menu and five-row desktop pages avoid
mounting the entire queue. Role-wide counts remain independent of filters.

The shared staff summary now supports compact workload counts and exact
amounts. Applied to Guest Requests, Room Rack, Booking List, Calendar,
Approvals, Transactions, Guest Folios, Reconciliation and Financial Documents.
Room and booking context uses the existing hotel-day data. No API, RPC,
permissions, financial calculation or inventory transaction changes.

Reviewed Lost & Found, Housekeeping, Guest Management and Transportation
with sample records. Only Lost & Found showed both panes scrolling at
1280 × 800. Their layouts are unchanged pending review.

Typecheck, touched-file ESLint, focused Vitest and the full workspace suite
passed (3,482 tests in 369 files, excluding nested worktrees). Production
build passed. Edge covered light and dark, desktop and phone, sample
decisions, fulfillment, filters, resizing, stock, keyboard selection and
1,004 sample submissions. Approvals and finance had card-only visual checks.
No authenticated live writes, deployment or migration. See SYSTEM.md §7.7
and DESIGN.md §10.
