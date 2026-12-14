# Lint cleanup

Local branch `codex/haven-lint-cleanup` from the security merge `1480b73b` on main. No migration, hosted database access or deployment for this cleanup.

- Resolved 61 of 67 warnings. No rule changes or new suppressions. Per the user's exclusion, `components/manager/performance-reports.tsx` retains one unused import and `components/ui/AccessibleChart.tsx` retains five unused names.
- Cancellable panel requests ignore late results. Dialog state resets on reopening. The daily report panel keeps the loading indicator until its first history request settles. Also updated image handling, radio-group validation, subscriptions and unused code.
- Node 22.22.2 passed 131 focused tests and all 3,152 Vitest tests in 331 files with a 20-second per-test timeout. Regression tests cover cancellation, dialog state, report loading, event-stream credentials and virtual scrolling. Browser interactions were tested in jsdom. No manual browser pass for this cleanup.
- `npm run lint` reported zero errors and six warnings. All 41 changed code and test files passed ESLint with zero warnings allowed. Both `npm run typecheck` and `npx tsc --noEmit` passed, as did the local production build and `git diff --check`.
- On the earlier security merge, the GitHub app and database replay jobs passed. The separate Supabase Preview check reported an incompatible foreign key between `reviews.guest_id` (text) and `guests.id` (uuid) when creating the reviews table. No migration was changed.

## Changed files

- `components/account/` — `create-password.tsx`, `customer-profile-modal.test.tsx`, `customer-profile-modal.tsx`
- `components/ai/` — `haven-ai-drawer.test.tsx`
- `components/auth/` — `session-expiry-guard.tsx`, `verify-form.tsx`
- `components/booking/` — `guest-account-card.tsx`
- `components/catalog/` — `request-types-panel.tsx`, `room-catalog-panel.tsx`, `transport-vehicle-types-panel.tsx`
- `components/customer/` — `check-in-qr.tsx`, `customer-shell.tsx`
- `components/landing/` — `booking-intent.test.tsx`
- `components/manager/` — `front-desk-reports-panel.tsx`, `front-desk-reports-print.test.tsx`, `hotel-operations-client.ts`, `reservation-party-panel.tsx`, `staff-duty-panel.tsx`, `workforce-panel.tsx`, `xendit-reconciliation-panel.tsx`
- `components/owner/` — `owner-dashboard-client.tsx`, `payment-settings-panel.tsx`
- `components/qr/` — `qr-placard.tsx`
- `components/ui/` — `FormDialog.tsx`, `Modal.tsx`, `Performance.test.tsx`, `Performance.tsx`, `ProfilePopover.tsx`, `command-palette.tsx`, `dialog-state.test.tsx`, `haven-account-modal.tsx`, `haven-select.tsx`, `haven-skeleton.tsx`, `notification-bell.tsx`
- `hooks/` — `use-front-office-rack.ts`, `use-hydrated.ts`, `use-initial-load.test.ts`, `use-initial-load.ts`
- `lib/motion/` — `reduced-motion.ts`
- `lib/` — `ota-readiness.test.ts`
- `nano_bots/05 Memory/` — `AI Session Handoff.md`
- `nano_bots/05 Memory/Sessions/Codex/` — `2026-12-14 - Lint Cleanup.md`
- `scripts/` — `arrival-dialog-ui-qa.mjs`
