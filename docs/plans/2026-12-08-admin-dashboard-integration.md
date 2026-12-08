# Admin Dashboard Integration Plan

**Goal:** Replace the System Administrator overview with the approved governance desk layout using authoritative admin data.

**Architecture:** Keep the existing role-switched `/manager_dashboard` route and Admin shell. Add account-review breakdowns to the Admin overview payload, derive review signals from those counts and the existing System Health endpoint, and render the new overview in a scoped component. Unknown system checks stay unknown; module actions navigate through existing Admin sections.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, existing CSS tokens, Vitest and Testing Library.

## 1. Review data

- Add failing tests for recovery, suspension, migration, unavailable-probe, and all-clear signal derivation.
- Add the minimal account breakdown fields to `/api/admin/data?section=overview` and derive typed signals from real overview and System Health payloads.
- Run the focused tests until they pass.

## 2. Live overview

- Replace only the Admin overview body with the approved compact header, four metrics, review queue and detail, system posture, and recent activity.
- Fetch System Health independently so overview account data remains usable if a probe fails; keep unknown and loading states explicit.
- Wire filters, selected signal, and source-module navigation through the existing Admin section setter.
- Add focused render and interaction tests, then run them.

## 3. Styling and verification

- Add scoped responsive light/dark CSS without changing other account dashboards.
- Verify typecheck, touched-file lint, focused tests, full suite, and isolated build.
- Review signed-in Admin desktop/phone/dark layouts when credentials are available; otherwise report the browser limit honestly.
- Update `SYSTEM.md`, `DESIGN.md`, and the memory handoff with verified live behavior.
