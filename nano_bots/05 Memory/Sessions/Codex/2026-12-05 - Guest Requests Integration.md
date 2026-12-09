# Guest Requests Integration — 2026-12-05

The user approved integrating the reviewed Guest Requests prototype. The live
`GuestRequestsPanel` now has four read-only KPIs, separate count badges directly
below search, and a queue, selected detail, and stock view with fixed matching
heights and internal scrolling. The detail adds next-step guidance, item stock
context, and fulfillment progress while preserving batch Front Desk review,
department-owned start/complete, and escalation. Housekeeping sees only
approved requests. All is the default queue filter for every supported role.

Added a permission-gated staff stock GET route. It reads all active
inventory-linked request catalog types and inventory through server-only
service-role code, deriving in-stock/low/out state from quantity. The staff
request projection now includes its saved `inventory_item_id`; known zero stock
disables Complete in the panel. The existing transactional fulfillment RPC
continues to reject insufficient stock. No migration, stock mutation, or
permission expansion was needed. The synthetic prototype remains separate.

Verification: focused Guest Requests, inventory resolver, and RBAC tests passed
(39 tests); typecheck and scoped ESLint passed. An isolated webpack production
build passed, including `/api/staff/guest-request-stock`. The first sandboxed
build hit EPERM creating generated files; an approved elevated retry passed.
Generated build output and Next config additions were removed. The full test
suite passed 2,893 of 2,894 tests; the unrelated gallery focus-restoration test
failed in that run and passed when rerun alone (11/11). `git diff --check` passed.
The local live dashboard redirected to sign-in, so authenticated visual QA
was not completed. No deployment was performed. Other concurrent workspace
changes were preserved.

## All-filter follow-up

The user requested All as the initial filter and reiterated live integration.
The live panel and the separate prototype now open on All. Prototype role
switching, reset, and Clear filters also return to All. The live integration
remains in `manager-dashboard-client.tsx`. Focused render/RBAC tests passed
(26/26), along with typecheck, scoped ESLint, and `git diff --check`.
Browser review showed All selected with all six sample submissions for Front
Desk and all three approved sample submissions for Housekeeping. The earlier
isolated production build covers the integrated module; this follow-up changed
only the initial client filter state and preview controls.
