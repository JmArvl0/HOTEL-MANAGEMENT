# Guest Requests and Services 2H

Front Desk, Manager and Housekeeping share the responsive staff queue.
Search includes the submission reference. Team and priority narrow the
badge counts. The summary retains the full role scope. Desktop keeps a
selection beside the queue, with a stock rail when space permits.
Phone detail returns focus to the originating row.

The detail groups by batch ID, displays portal quantities and shared
instructions, and separates withdrawals from approval, fulfillment and
stock warnings. Incomplete demo approvals have no write controls.
Review and escalation reuse the staff dialog. A changed batch invalidates
an open decision. Review refreshes before switching queues to avoid
showing another guest. Consecutive confirmations replace each other.
Inventory uses the same quantity-based state for the rail and saved links.
The displayed quantities do not change stock consumption or the RPCs.

Typecheck, changed-file ESLint, 78 focused tests and production build
(168 pages) passed. Workspace Vitest passed 3,477 tests across 369 files,
excluding nested .worktrees. The last toast and spacing polish was
rechecked with focused tests and in Edge. In-memory Edge samples covered
Front Desk approval, Start, Complete and decline, Housekeeping escalation
form and stock details, Manager filters, dark/light layouts, phone Back
focus and a 1,000-submission search and pagination check with reduced
motion. Live authenticated data and mutations were not tested.
No database change, deployment or commit. See SYSTEM.md §7.7 and DESIGN.md.
