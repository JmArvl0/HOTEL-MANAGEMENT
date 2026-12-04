# Pre-Merge Staff Design Restoration Implementation Plan

> Execute this plan in the current local workspace, one module at a time. Keep the current server contracts and permissions authoritative.

**Goal:** Restore the staff module designs from feature commit `5d42340` to the live local screens while retaining the post-merge workflows.

**Architecture:** The archived feature tree is the visual reference. Current components remain the behavioral base, because the reconciliation and later commits changed billing scope, Front Office operations, reports, and approvals. Port markup and scoped styles into those components; do not copy old route handlers or migrations.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, hand-written CSS, Vitest.

---

### Task 1: Preserve the source design

**Files:** `design-archive/pre-merge-58-conflicts-5d42340.zip`, `design-archive/README.md`

1. Archive tracked commit `5d42340` in a standalone ZIP.
2. Verify the archive can be opened and contains the staff component and style files.
3. Record its provenance and explain that it is a source snapshot, not a runnable replacement for the current app.

### Task 2: Restore the staff overview and shared shell

**Files:** `components/manager/manager-dashboard-client.tsx`, `components/manager/hotel-command-center.tsx`, `components/manager/phase-two.module.css`, `app/staff-theme.css`, `components/manager/manager-overview.css`

1. Compare the feature manager dashboard, navigation, and `ManagerOverview` against current role navigation and `HotelCommandCenter`.
2. Port the feature's visual hierarchy, spacing, room-readiness and attention panels onto current data and navigation callbacks.
3. Keep the current command-center endpoint, role checks, AI entry, and all module links.
4. Run `npm run typecheck` and the manager overview/layout tests.

### Task 3: Restore operational workspace designs

**Files:** `components/manager/cash-shifts-workspace.tsx`, `components/manager/cash-shifts-workspace.css`, `components/manager/housekeeping-queue-panel.tsx`, `components/manager/housekeeping-queue.css`, `components/manager/guest-requests-panel.tsx`, `components/manager/guest-requests.css`, `components/manager/transportation-panel.tsx`, `components/manager/transportation-workspace.css`, `components/manager/lost-found-panel.tsx`, `components/manager/lost-found.css`

1. For each current module, map its data and actions to the corresponding feature layout.
2. Restore the feature's queue/detail, filter, summary, and responsive treatment where the current component can support it.
3. Preserve new controls such as housekeeping service outcomes and DND, shift reconciliation, guest-request batch handling, transport transitions, and custody history.
4. Run the focused tests for each module before proceeding.

### Task 4: Restore Front Office presentation

**Files:** `components/front-desk/fused-room-rack-panel.tsx`, `components/front-desk/fused-room-rack-panel.css`, `components/front-desk/room-board.tsx`, `components/front-desk/room-board.module.css`

1. Port the pre-merge rack and room focus design into the current reservation and room board components.
2. Keep current booking, hold, readiness, check-in, room-change, and payment flows.
3. Run front-desk component tests and review role-scoped entry points.

### Task 5: Restore finance, approval, guest, and reporting presentation

**Files:** `components/manager/manager-dashboard-client.tsx`, current finance/report/approval/guest components, and scoped CSS as required.

1. Map deleted feature workspaces for billing, transactions, deposit verification, documents, guest management, approvals, and reports to the current live components.
2. Recreate their layout and visual language on current data/actions. Do not call retired endpoints or re-enable retired Hotel responsibilities.
3. Run focused finance, approvals, guest, and report tests.

### Task 6: Verify and record

**Files:** `DESIGN.md`, `nano_bots/05 Memory/AI Session Handoff.md`, session record, and `Current Status.md` only if warranted.

1. Run `npm run typecheck`, ESLint on touched files, targeted Vitest, `npm test`, and `npm run build`.
2. Check desktop and narrow layouts in a browser when available; distinguish visual inspection from code/test verification.
3. Record exactly which screens were restored and any remaining limits.

### Verified local outcome (2026-12-02)

- Preserved all 1,958 tracked pre-merge files in the ZIP and verified it opens.
- Adapted Room Management, Guest Requests, Transportation, Cash & Shifts,
  Housekeeping, Manager Overview, Approvals, Accounting/guest tables and guest
  profile, and Manager Reports. Lost & Found's design had mostly survived.
- Kept current data, permission, and action routes. Deleted feature Billing
  and Guest Management components are recoverable from the ZIP but cannot be
  mounted directly because their root API endpoints were retired; the older
  Manager Overview also expects removed dashboard fields.
- Typecheck, 113 focused tests, all 2,881 tests, scoped lint with zero errors,
  and an isolated webpack build generating 145 pages passed after the
  browser-driven room-card width correction.
- Signed-in local Front Desk browser checks covered the Guest Requests queue,
  Transportation queue/detail, and Room Management at a 964px width. Manager
  and Accounting roles, Cash & Shifts, and print presentation still need
  visual review.
