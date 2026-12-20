# 2026-12-19 — Plan tasks 13, 14–18, 22, 23, 35–40 (merged 2026-12-20)

Update 2026-12-20: all branches below are merged to main `741e25b0` and migration `20261219010000` is applied.
Not deployed yet. The rest of this note describes the branches as they were on 2026-12-19.

Each task is on its own pushed branch from `origin/main` (31ca7927 / e42c7290). Nothing merged,
deployed or applied to the live database. Tasks 3, 4 and 24–34 were skipped on purpose.

| Task | Branch | What changed | Migration |
|---|---|---|---|
| 13 | `task-13-manager-dashboard` | Manager "The week ahead" panel (`lib/manager-outlook.ts`, `/api/manager/outlook`) | none |
| 18 | `task-18-room-type-forecast` | Pricing v3 forecasts occupancy per room type; RoomTypeDemand table | none |
| 22 | `task-22-supplies-guests` | Inventory v5: per-guest-night usage × guests booked next 3 nights | none |
| 23 | `task-23-chart-help` | "How to read this" help on 8 forecast views | none |
| 14 | `task-14-phone-results` | Bed filter, "Available only", sticky bar, compact phone cards | none |
| 15 | `task-15-reviews-payments` | Ratings + newest reviews (hidden while 0 reviews), GCash/Maya/Card/Cash | none |
| 16 | `task-16-calendar-prices` | Nightly price / "Full" in the date picker (`/api/booking/calendar`) | none |
| 17 | `task-17-booking-a11y` | axe WCAG 2.2 AA pass, 44px targets, reduced motion; `scripts/booking-a11y-qa.mjs` | none |
| 35 | `task-35-monitoring` | `instrumentation.ts` + `lib/monitoring.ts` ([haven-error] logs, optional `ERROR_WEBHOOK_URL`), `/api/health`, `uptime.yml` (needs repo var `HAVEN_HEALTH_URL`) | none |
| 36 | `task-36-backups` | `scripts/db-backup.mjs` (needs Docker); Free plan has no auto backups — Owner decides on Pro/PITR | none |
| 37 | `task-37-retired-routes` | Removed PO submit/approval and asset write routes | **`20261219010000_retire_purchase_order_and_asset_writes.sql` — not applied** |
| 38 | `task-38-premerge-css` | Deleted/merged/renamed the `*-premerge.css` files | none |
| 39 | `task-39-split-dashboard` | `manager-dashboard-client.tsx` 2,741 → 944 lines, split per workspace area | none |
| 40 | `task-40-schema-snapshot` | `scripts/schema-snapshot.mjs`, CI `schema-sql` artifact, squash plan `docs/plans/2026-12-19-migration-squash.md` | none (squash needs Owner) |
| — | `task-playwright-roles` | Retired Accounting removed from the Playwright role fixtures | none |

## Verification
Unit tests per branch pass (full suite 3,351 on task-39); only known load flakes (backtest,
landing-nav, guest-details-email-code, location-showcase) time out under full load and pass alone.
`tsc` and eslint clean on each branch. Booking pages checked in Edge at 375/1280; health and error
reporting checked on a local dev server.

## Merge notes
- 14, 15, 16, 17 all touch `search.css`, `room-results.tsx`, `DESIGN.md`, `SYSTEM.md`: expect small conflicts; merge in order 14 → 15 → 16 → 17.
- 38 renames `staff-workspaces-premerge.css`; 39 still imports the old name → fix the import when merging the second one.
- 35, 36, 40 each add a paragraph before the same line in SYSTEM.md §14.
- 13 and 39 both touch the Manager dashboard; merge 39 last of the dashboard branches.
