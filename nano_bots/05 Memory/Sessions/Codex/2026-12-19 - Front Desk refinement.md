# Front Desk refinement

Local continuation of [[2026-12-19 - Front Desk billing and checkout]] and [[2026-12-19 - Front Desk check-in]].

The reservation header prioritizes guest, room and dates. Guest, Stay and Billing tools avoid repeating the primary collection action. The Front Desk folio has a newest-first activity list, expandable details, category filters and compact mobile totals. Statement and receipt actions retain their role checks. Checkout reviews charges and requires explicit confirmation after a verified zero balance.

The collection sheet previews the remainder or credit and isolates references by method within the active attempt. The receipt uses the issued snapshot. Only a refreshed zero marks the folio settled. The arrival checklist keeps pending guest edits mounted and asks before discarding. It lists ready rooms first, distinguishes selected and assigned rooms, shows server blockers at the action and links review rows back to the relevant step. A readiness flag alone cannot identify a cleaning issue.

Typecheck, ESLint on touched implementation and test files, production build and git diff whitespace check passed. Full Vitest passed 3,391 tests in 363 files with sibling worktrees excluded. After the final gutter and narrow refresh-button adjustment, all 75 targeted tests, lint and build passed.

Edge exercised current components and the reservation detail markup in a temporary in-memory fixture with sample records, simulated responses and peripheral panels stubbed. Checked 320, 390, 768, 1024 and 1440px, including reduced motion. Checked tools dismissal and focus, payment filtering, partial collection, guest edits, room selection, review and simulated check-in. No live payment, room release, authenticated end-to-end test or physical device performance profile. No API, database or deployment change.
