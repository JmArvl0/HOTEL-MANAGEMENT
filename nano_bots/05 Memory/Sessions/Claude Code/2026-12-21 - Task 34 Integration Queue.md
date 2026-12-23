# 2026-12-21 - Task 34 Integration Queue

Worktree and branch `task-31-integration-outbox`. Local and uncommitted. No hosted database was used or changed.

## Built

- `supabase/migrations/20261221040000_integration_outbox_review.sql` (needs `20261221030000` first): status `skipped`;
  claim, protect trigger and order index updated for it; `integration_outbox_review` (retry: Admin/Owner, skip: Owner)
  replaces and drops `integration_outbox_requeue`; `integration_outbox_overview` (one mode per call, no payloads);
  `integration_outbox_held_back`. Finance skip is blocked by the function and by a check constraint.
- `GET /api/admin/integration-outbox` now returns live and mock separately. New `POST /api/admin/integration-outbox/[id]`.
- Integration Status page for Admin and Owner under Governance (`components/admin/integration-status-panel.tsx`).
- `20261221010000_transportation_follow_up_log.sql` was copied in unchanged because it is already applied live.

## Decisions

- A retry adds up to three attempts (the previous default); the caller can no longer choose the number.
- The page does not show whether a partner token is set. The only related name in the code, `FINANCE_HANDOFF_TOKEN`,
  guards Finance's incoming answers, so showing it next to "Not connected" would mislead.
- `skipped` is recorded in the audit log and counted; the page does not list skipped messages.

## Checks

- Disposable PostgreSQL 18 on loopback: every migration replayed (0 regression failures); outbox DB test 32 of 32
  after the review fixes. Eight deliberate breaks of the SQL were each caught by a test. Not run in CI.
- Typecheck and eslint clean; build passed. Vitest after the review fixes: 3,776 tests in 400 files passed.
- Both dashboards rendered in Edge with sample data at 375 and 1280 px (light, dark for Owner; empty, error, loading,
  stale): no sideways scroll, 44px targets, no axe WCAG A/AA problems in the panel or dialog except the shared
  page-header label in the dark theme (existing).

## Independent review (same day, separate reviewer)

Fixed, each with a regression test: equal versions on one key could go out together or in random order (now `queue_no`);
a repeated finish that waited on the first was reported as a lost lease; the "parked" audit rows did not say live or mock;
the page kept an old list after an unconfirmed change was closed. Tests added for account recovery with an old request
key, the 100-try ceiling, 20-row history, late versions behind a parked one, and attempt-log write access.
The page was renamed from Partner Messages to Integration Status.

## Open

- **Gate before Finance is ever connected:** a queued refund message stays waiting after the hotel settles that refund, so
  a real transport could send refunds that are already paid. Reconcile or re-check the handoff status first. The live
  database already has two paid refund handoffs; they are not in the outbox and must not be replayed.
- A Finance message at 100 tries can be neither retried nor skipped. Needs a decision with Finance.

- Not checked with a real sign-in or real data.
- Apply order when approved: `030000`, then `040000`.
- Whether Finance messages may ever be skipped is a later decision with Finance.
