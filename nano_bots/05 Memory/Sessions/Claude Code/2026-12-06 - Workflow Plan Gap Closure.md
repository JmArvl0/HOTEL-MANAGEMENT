# Workflow plan gap closure

Analyzed the [workflow automation plan](../../../../docs/plans/2026-12-01-hotel-workflow-automation-implementation.md) against the local Phase 1 and Phase 2 code, then closed the two gaps that were code-only and verifiable locally.

## Changes

- **Automatic folio gate.** `20261201020000` adds `hotel_automation_settings` (single `default` row, `automatic_checkout_folio_enabled` default `false`, RLS on, anon/authenticated revoked). `hotel_issue_settled_checkout_folio` returns `null` while the gate is off. Departure and payment still complete; staff issue the folio from the booking through the existing path.
- **Approval on the turnover.** `20261201010000` adds `housekeeping_tasks.checkout_approval_id` and sets it from `hotel_complete_departure`'s `p_approval_id` on the turnover insert. Ordinary checkout leaves it null.
- **SQL suite.** `scripts/housekeeping-workflow-db-test.mjs` enables the gate for its existing folio scenarios, adds a gate-off check in a rolled-back savepoint, and asserts the approval link on the exception turnover.
- **Docs.** `SYSTEM.md` describes the gate and the approval link. The plan's audit rows and Phase 2 status were updated to match.

## Verification (2026-12-06, disposable PostgreSQL 18 on loopback 55432)

- `scripts/backend-remediation-db-test.mjs`: replayed all repository migrations into the template. 0 SQL regression failures.
- `scripts/housekeeping-workflow-db-test.mjs`: 49 checks passed.
- `scripts/rbac-db-test.mjs`: passed.
- `scripts/hotel-operations-db-test.mjs`: 13 passed, 0 failed.
- Cluster stopped after the run. Logs under `.tmp/backend-remediation/`.

Not run this session: typecheck, ESLint, Vitest, and the production build. No TypeScript changed in this session. The working tree already held uncommitted TypeScript edits from earlier sessions, which I did not touch.

## Still open (from the plan)

- Lock order: the departure path locks reservation, invoice, assignment, room. Approval execution locks the approval first. Each approval caller still needs an audit before one order is documented.
- Restriction is not shown on the turnover task; it appears on the room status and the departure result only.
- Checklist validation needs property policy.
- Scoped recovery action for legacy departures is not built.
- Phase 0 baseline, staging rehearsal, and property decisions need people, not code.
- Phases 2 (other rows), 3, and 4 have no acceptance evidence.

## Decisions for the owner

- Enabling automatic folio issuance: `hotel_automation_settings.automatic_checkout_folio_enabled` must be set to `true` only after the Hotel Owner decision is recorded.
- Migrations `20261201010000` and `20261201020000` remain uncommitted and not applied to hosted Supabase (hosted ledger was last checked at `20261120040000`).

## Lock-order audit (follow-up, 2026-12-06)

Decision: keep the code and document the order: approval row (when an approval executes), reservation, invoice, active assignment, room advisory lock, room row, document advisory locks last. Scan of the replayed definitions found no function that locks an approval row after a reservation, invoice, assignment, or room lock. Limit: explicit `for update`/`for share` statements and quoted advisory keys only; implicit foreign-key locks were not traced. The order is recorded in the plan, a comment in `20261201010000`, and `SYSTEM.md`. Comment-only SQL change, so no suite was re-run. The template was replayed again and the cluster stopped afterward.

## Legacy departure turnover recovery (2026-12-06)

Built the scoped recovery for a recorded departure with no active turnover. Migration `20261201030000` adds `front_desk_recover_departure_turnover` (Front Desk only via `hotel_actor`; reservation locked first; refuses without a `reservation_checkout` audit entry, when another active assignment or checked-in stay uses the room, or when the stay is not checked out). It creates one `checkout_cleaning` turnover, sets the room dirty (maintenance if a restriction is active), links `readiness_task_id`, writes `checkout_turnover_recovered`, and replays to the same task. Route: `app/api/front-desk/reservations/[id]/turnover-recovery/route.ts`. Staff UI: "Create room turnover" in the booking detail for checked-out stays without an active turnover, Front Desk only (`components/manager/manager-dashboard-client.tsx`).

Verified: replay of all migrations (0 regression failures); housekeeping SQL suite 55 checks passed, including forbidden role, room in use, unrecorded departure, create, replay, and stay/audit unchanged; rbac and hotel-operations suites passed; `tsc --noEmit` exit 0; ESLint exit 0 on the touched route and dashboard file; `vitest run components/manager` 35 files / 268 tests passed. No route-level unit test was added; refusals are covered at the SQL layer. Browser QA: see the section below (all 6 checks passed in run 16). Migration and app changes are uncommitted and not applied to hosted Supabase.

Note: the audit log is immutable (`AUDIT_HISTORY_IMMUTABLE`), so tests cannot delete audit rows to simulate an unrecorded departure; they use a separate stay with no audit row.

## Browser check of the recovery button (2026-12-06)

Runner: `scripts/turnover-recovery-ui-qa.mjs` (fresh database with all 172 migrations, real PostgREST 16.5 from the official v16.5 release, Next.js dev app, real NextAuth sessions, Microsoft Edge via Playwright). Final run 16 on fictional data: 6 of 6 checks passed. Verified: the button appears on a legacy checked-out stay for Front Desk; clicking it creates one pending `checkout_cleaning` turnover linked to that stay (`readiness_task_id` set, room dirty), and the button disappears; a checked-out stay that already has a turnover shows no button; the manager view of a departed stay shows no button; on a 390 px viewport the button is 82 px tall and 320 px wide. Earlier runs failed on the row lookup: run 13 and 14 used an evaluate-based lookup that required a text-only node, which the button (it holds an SVG) never matched; run 15 failed on the manager row because manager rows are plain `<tr>` without `role="row"` and the button text has a leading space. Run 16 uses `tr, [role=row]` with a whitespace-tolerant "View" pattern. Earlier PASS results on a wrong stay were discarded. Evidence: `.tmp/turnover-recovery-qa/evidence/` (`results.json`, screenshots `00`–`05`). Run logs: `.tmp/turnover-recovery-run14.log` (failed), `run15.log` (5/6), `run16.log` (6/6). Still not covered: a hosted staging run, and the Front Desk visual review beyond the screenshots.

## Remaining phases pass (2026-12-06)

Asked to finish all remaining phases. Done here: the restriction on the turnover task (already live: `lib/staff-data.ts` derives `maintenance_blocked` per room, so it cannot go stale), the placeholder checks in the housekeeping SQL suite replaced by real assertions, three new scenario checks (rejected balance-required departure leaves no record changed; ordinary departure with a restriction; two simultaneous ordinary departures with different keys), and the post-departure overpayment message corrected (it had suggested a folio credit the database refuses after departure). Verified: housekeeping SQL suite 55 checks pass; `tsc --noEmit` exit 0; ESLint exit 0 on the touched route and error-messages file; full `vitest run` 289 files / 2,847 tests pass.

Not done, and why:
- Phase 1 checklist validation: blocked on a property decision. No required-checklist policy exists, and `housekeeping_complete_task` accepts any checklist.
- Phase 0 ledger comparison: blocked. No staging or production access here.
- Phase 1 stale-approval rejection scenario: not yet covered by a test.
- Phase 2 (arrival planning, stay changes, folio/cash/loyalty, routine housekeeping, cancellations, shift continuity, guest records): no acceptance evidence; several need owner or manager policy decisions first.
- Phase 3 (live payments and Finance, Fleet, Workforce, Restaurant, Facilities/SCM): not started. Live payments and each partner boundary need sandbox or partner access and owner decisions.
- Phase 4 (queues, policy publishing, reporting, retirement of old surfaces): not started.

## Phase 2 arrival room planning (2026-12-06)

The arrival dialog offered the ready-now room list, so a room dirty today but clean before a future arrival was hidden. The new RPC `front_desk_arrival_room_suggestions` (migration `20261201040000`) uses `room_is_sellable` for the arrival night and excludes rooms another active assignment occupies during any night of the stay. The reserved type comes first, then ready-now rooms. Route `GET /api/front-desk/reservations/[id]/arrival-rooms` (Front Desk only). The arrival dialog uses it for unassigned confirmed stays, with a "Ready by arrival" label for rooms not yet clean, and falls back to the old list when empty. The ready-now move picker (`front_desk_eligible_room_inventory`) is unchanged.

Physical readiness is not relaxed: check-in still refuses a dirty room (`ROOM_NOT_READY`). The new suite checks that refusal and then a successful check-in after cleaning.

Verified: `scripts/arrival-room-suggestions-db-test.mjs` 9 checks pass; template rebuilt with `backend-remediation-db-test.mjs` (0 regression failures); housekeeping suite 55 checks pass; hotel-operations suite 13 pass; `tsc --noEmit` exit 0; ESLint exit 0 on the new route, dialog, and test; full `vitest run` 290 files / 2,851 tests pass.

Not verified: the QR and booking-entry paths. Phase 2 arrival is not accepted yet.

### Browser check of the arrival dialog (2026-12-06)

Runner: `scripts/arrival-dialog-ui-qa.mjs` (fresh database with all 173 migrations, real PostgREST 16.5, Next.js dev app, real NextAuth session, Microsoft Edge). Final run 8: 4 of 4 passed. Verified as Front Desk: an unassigned arrival tomorrow lists a dirty room as "Ready by arrival" and a clean room as "Suggested room"; a room under a Maintenance block is not listed; an arrival today does not list the dirty room. Screenshots `01-tomorrow-room-step.png` and `02-same-day-room-step.png` in `.tmp/arrival-dialog-qa/evidence/`.

Runner issues found and fixed: the row action for an unassigned arrival is "Select room", not "View reservation"; PostgREST intermittently exited with code 3 and no output at startup, so the runner now retries the start up to three times. The room-step copy was corrected: it no longer says "only clean ... rooms are shown".

Run 9 added a 390 px phone check (option heights at least 44 px, Ready by arrival label present): 5 of 5 passed. PostgREST still exited twice before starting on attempt 3, so the startup failure is mitigated by the retry, not explained. The QR path ends at the same booking detail and dialog; camera decoding is not covered by a headless browser.

### Open items pass (2026-12-06)

- Stale departure approval: new check in `scripts/housekeeping-workflow-db-test.mjs`. The approval is refused with `APPROVAL_STALE`, and the stay, assignment, room, task, folio, approval and audit records are unchanged. Suite: 56 checks pass.
- Checklist validation: still blocked. No required-checklist policy exists; the owner or manager must name the required items.
- Staging ledger comparison: still blocked. No staging or production access.
