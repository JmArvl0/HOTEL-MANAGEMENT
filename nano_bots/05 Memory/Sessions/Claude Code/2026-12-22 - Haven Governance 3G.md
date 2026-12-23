# Haven Governance 3G

The user picked Option A of `public/prototypes/admin-governance-v3-preview.html` for Admin Reports.

## Work
- `lib/governance.ts`: one classifier for totals, checks and lists, CSV, directory filters.
- `lib/governance-data.ts`: `section=reports` read, five rows a page, 503 without counts if a source fails.
- `components/admin/haven-governance.tsx` and `.css`: screen, phone sheet, print table.
- `admin-dashboard-client.tsx`: old six-card report removed, Users & Staff opens with matching filters.
- `haven-access.tsx`: optional `startWith` filters. `accountState()` accepts lighter rows.
- Unused `admin-report-lower` and `admin-config-list` styles removed from `staff-theme.css`.

## Decisions
- "Setup link needed" covers staff with no unused, unexpired link. Links last one hour, so this is common.
- The button says "Issue link" because HAVEN shows a link to copy. It does not email it.
- "Open in Users & Staff" for Recovery required uses the directory's own filter, which also includes other accounts flagged for recovery.
- No database change.

## Verification
- Focused tests, typecheck and scoped lint passed. Real component rendered with sample data at 320, 390, 640, 900 and 1180 px across light and dark.
- Not run: full suite, production build, signed-in or live-data check.

## Next
- 3H Staff & Duty: analyze, recommend, wait for the pick.
- The checkout holds unrelated Fleet and website edits. Commit 3G files separately.
