# 2026-12-08 - Housekeeping and Maintenance Dashboard Prototype

## Work completed
- Built a development-only prototype at `/prototypes/hk-maintenance-dashboard` (dev server
  only; 404 in production). It is not wired to live data or any API.
- Housekeeping view: arrival countdowns and urgency sorting, a turnover progress count, team
  load, Maintenance holds with a link to the linked work order, and a room checklist that must
  be complete before inspection is requested.
- Maintenance view: a triage board (sale-blocking orders first, then priority and age), sale
  impact per order, the diagnosis note, an order lifecycle (claim, start, waiting for parts,
  resume, resolve), repeat-issue risk from the 90-day pattern (framed as a pattern, not a
  failure prediction), and a sample preventive-checks list.
- Both views share one synthetic state. Resolving a repair clears the sale hold and queues a
  post-repair clean in Housekeeping.

## Decisions
- No system decision was made. The prototype is for review before anything is applied.
- Proposed, not in the system: the room checklist and the preventive schedule. Both need new
  data (checklist items per turnover and a preventive asset schedule). They are labelled as
  proposals in the UI.

## Affected files
- `components/prototypes/hk-maintenance-dashboard-prototype.tsx`
- `components/prototypes/hk-maintenance-dashboard-prototype.css`
- `components/prototypes/hk-maintenance-dashboard-prototype.test.tsx`
- `app/prototypes/hk-maintenance-dashboard/page.tsx`
- `nano_bots/05 Memory/Current Status.md`

No change to `SYSTEM.md`: no documented system behavior changed. The live housekeeping queue
panel and the manager dashboard overview are unchanged.

## Verification
- `npx vitest run components/prototypes/hk-maintenance-dashboard-prototype.test.tsx`: 2 of 2 pass.
- `npx tsc --noEmit`: 0 errors project-wide at the time of the run.
- `npx eslint` on the three new source files: clean.
- Browser on the existing dev server (port 3000): desktop, tablet, phone and dark theme render
  without overlap. Role switching and the cross-role handoff were checked through the tests.

## Unresolved
- Not verified with a signed-in Housekeeping or Maintenance account, or on live data.
- Nothing is committed. The new files are untracked.

## Recommended next action
Review the prototype with the user. If approved, apply the layout and interaction pattern to
the live Housekeeping and Maintenance dashboards, and decide whether the checklist and
preventive schedule become real data (a migration) or stay out of scope.

## Follow-up: workspace-body proposal (same day)

The user clarified that the target is the live workspace-body dashboards in the housekeeping and
maintenance accounts, not the standalone prototype above. The standalone prototype is still in
the repo; remove it on request.

### Work completed
- `/prototypes/workspace-dashboards` (dev only, 404 in production): real staff shell and
  workspace-body with synthetic data. Role, Current/Proposed and Dark/Light toggles.
- Proposed housekeeping and maintenance overview, same props as `Overview`: four pipeline stage
  cards, a "Next up" list ordered by what unblocks the shift, and the room status donut. The
  bottom "Needs attention" panel is dropped for these roles; for them it only holds navigation
  links and a zeroed approvals count.
- Every other role renders the live `Overview` unchanged.

### Findings in the live code (KI-022)
- Maintenance "Maintenance guest requests" reads `openRequests`, zeroed for maintenance: always 0.
- Housekeeping "Rooms ready" hint reads `openMaintenance`, zeroed for housekeeping: always
  "0 maintenance blocks".
- Both reproduced in the Current view with a fixture that mirrors `lib/data.ts`
  `forbiddenByRole`.

### Decisions
- Phase 1 uses only fields the payload already carries: no new queries, no change to
  `lib/data.ts`.
- Item-level lists (which rooms are dirty, which orders are urgent) need the payload extended.
  Phase 2, not in the prototype.
- Not applied to the live `Overview`. The proposal has the same props, so applying it is a
  one-line swap in `manager-dashboard-client.tsx` once approved.

### Affected files
- `components/prototypes/workspace-dashboard-proposal.tsx`, `.css`, `.test.tsx`
- `components/prototypes/workspace-dashboards-prototype.tsx`
- `app/prototypes/workspace-dashboards/page.tsx`
- `nano_bots/05 Memory/Known Issues.md` (KI-022), `nano_bots/05 Memory/Current Status.md`

### Verification
- `npx vitest run components/prototypes/workspace-dashboard-proposal.test.tsx components/manager/overview-composition.test.tsx`: 17 of 17 pass (5 new).
- `npx tsc --noEmit`: 0 errors project-wide, after the final edit.
- Browser on the existing dev server (port 3000): Housekeeping and Maintenance; Current and
  Proposed; Dark and Light; 375 phone and 1280 desktop. The phone toolbar wraps after the fix;
  four stage cards sit on one row at 1280.
- Not re-checked after the last CSS change: the 641–1099px two-column stage layout.
- Not verified: signed-in Housekeeping or Maintenance accounts (none used).

### Unresolved
- Nothing committed. The new files are untracked.
- In dark theme the room-status donut legend labels are low contrast. The markup is shared with
  the live Overview, so it is not fixed here.

### Recommended next action
Review the Proposed view. If approved, swap the housekeeping and maintenance branch in
`manager-dashboard-client.tsx` to `ProposedWorkspaceOverview`, fix KI-022 in the same change, and
remove the standalone prototype if no longer wanted.

### Applied to the live Overview (approved by the user)

- `components/manager/manager-dashboard-client.tsx`: `Overview` returns `WorkspaceOverview` for housekeeping and maintenance. The branches that became unreachable (cards, header copy, shortcut button, priority list, room-activity arm, role conditions in Needs attention) are removed. `Section` is now exported for a type-only import.
- New `components/manager/workspace-overview.tsx` and `workspace-overview.css`, moved from the prototype. It does not import `Overview`, so there is no runtime cycle. Test: `components/manager/workspace-overview.test.tsx` (4 tests).
- `components/manager/overview-composition.test.tsx`: housekeeping and maintenance now expect "Next up"; the housekeeping rooms-ready click targets the stage card.
- Deleted the prototype copies `components/prototypes/workspace-dashboard-proposal.*`. `/prototypes/workspace-dashboards` is now a role and theme preview of the live Overview.
- `SYSTEM.md`: file tree and role table updated.
- Verification: `npx vitest run` 315 files, 2,967 tests pass. `npx tsc --noEmit` 0 errors. Browser preview: housekeeping "2 rooms technically blocked" (no "maintenance blocks"); maintenance "Guest requests to convert 2".
- Not verified: signed-in housekeeping or maintenance accounts. Not committed.
- Still open: the standalone housekeeping prototype (`/prototypes/hk-maintenance-dashboard`) is not removed.

### Removed the standalone prototype (same day, on request)

- Deleted `app/prototypes/hk-maintenance-dashboard/`, `components/prototypes/hk-maintenance-dashboard-prototype.tsx`, `.css` and `.test.tsx`. They were untracked, so git cannot restore them.
- No code referenced them (checked with `git grep`). The only references were in these memory notes.
- The "Still open" bullet above is superseded by this entry.

### Phase 2: item-level lists (same day, on request)

#### Work completed
- `lib/data.ts`: `getDashboard` returns `workItems` for `housekeeping` and `maintenance` only. `buildWorkItems` builds each list from rows that role's own query already returned. Housekeeping gets dirty, cleaning and awaiting-inspection rooms, overdue tasks (with room), technically blocked room numbers, and its approved guest requests. Maintenance gets urgent and other active orders (critical first, with room), technically blocked room numbers, and its approved guest requests. Each list is capped at 8.
- The housekeeping task select now includes `room_number` and `task`. Same query for all non-guest roles; only `workItems` and the existing metrics reach the client.
- `components/manager/workspace-overview.tsx`: each Next-up action names up to three rows, then "and N more", then the existing note. Without rows, the card keeps the phase 1 copy.
- `lib/types.ts`: `WorkItem`, `WorkItemKey`, optional `DashboardData.workItems`.
- `components/prototypes/workspace-dashboards-prototype.tsx`: synthetic items, so the preview shows the lists.

#### Decisions
- Housekeeping sees technically blocked rooms by number only. The repair detail stays with Maintenance. This matches the existing `outOfServiceRooms` count, which is not zeroed for housekeeping.
- Lists are gated by role inside `buildWorkItems`, not by `forbiddenByRole`, because `forbiddenByRole` only zeroes metrics. Other roles get no `workItems` key at all.

#### Affected files
- `lib/data.ts`, `lib/types.ts`, `components/manager/workspace-overview.tsx`, `components/prototypes/workspace-dashboards-prototype.tsx`, `SYSTEM.md`
- Tests: `lib/department-dashboard.test.ts` (4 new), `components/manager/workspace-overview.test.tsx` (2 new). `lib/guest-request-progress.test.ts` moved one source anchor from `const departmentRequests` to `const departmentOpen`, because the approved/open filter now sits on that line.

#### Verification
- Targeted suites (department dashboard, workspace overview, overview composition): 25 of 25 pass.
- `npx tsc --noEmit`: no output, so 0 errors. `npx eslint` on the touched source files: clean.
- `npx vitest run`: 314 files and 2,971 tests pass. The first full run had two failures. One was the source-anchor test above, which my refactor broke and which is now fixed. The other was the `components/landing/hotel-gallery.test.tsx` focus check. It passed in isolation and in the rerun, so it matches the known flake.
- Browser, dev preview at `/prototypes/workspace-dashboards`, synthetic data: Housekeeping and Maintenance both show names in Next up. At 375px the detail line clamps to two lines with an ellipsis, and the room numbers come first, so they stay visible.

#### Unresolved
- Not verified: signed-in housekeeping or maintenance accounts, and live data.
- Nothing committed. The new and modified files are uncommitted.