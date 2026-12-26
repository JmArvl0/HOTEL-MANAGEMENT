# Owner Financial Overview UI — 2026-12-26

The approved Owner layout puts net collections first and groups cash,
reconciliation, and refund indicators above three compact ledger previews.
Each preview opens a full paginated table within the Haven shell. Back returns
focus to the originating See all control. Cash shift history uses a table with
the existing search, status filter, and expandable read-only shift details.
All views use the same role-protected Owner ledger response.

Edge verified all three See all and Back flows, pagination, focus, and shift
search, filtering, and details at 1536×1024 and 768×1024 in light mode,
390×844 in dark mode, and 320×568 in light mode. No page overflow was observed.
The finance view keeps the AI launcher and suppresses its automatic overlay.
QA used synthetic responses and the temporary preview route was removed.

The 40 focused Owner tests, typecheck, and production build passed. Scoped ESLint reported two
pre-existing warnings and zero errors. The full suite passed 2,983 tests and
reproduced the three known booking availability failures in `rooms.reduce`.
