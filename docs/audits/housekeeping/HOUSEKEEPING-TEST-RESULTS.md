# Housekeeping local test results

## Test setup

November 27, 2026 · `f97e0f25` application snapshot · Node 22.22.2 · Next.js 16.4.6 · PostgreSQL 18.6 · PostgREST 16.5 · Microsoft Edge Chromium emulation.

An isolated source copy ran against a disposable database with synthetic room, reservation, cleaner, inspection, maintenance, request, and supply records. The browser used a real local Housekeeping role session. Separate Guest, Front Desk, Maintenance and Manager sessions were available for relevant checks. Local email and OTP delivery were outside scope. No external integration, real payment, or production write was part of the test. Browser redirect and notification behavior here applies to this development setup only.

## Viewports and observed layout

These are CSS-pixel viewport dimensions. Positions are measured from the top of the viewport with the task queue at its initial scroll position. Measurements in the matrix use the populated shift fixture after the baseline actions. The baseline assertion measured the active room button independently.

| Edge emulation | Theme | First owned card y | First Complete Task y | Primary action height |
| --- | --- | ---: | ---: | ---: |
| 320×568 | Light | 646 | 831 | 44 |
| 360×800 | Light | 626 | 1,061 | 44 |
| 390×844 | Light | 850 | 1,042 | 44 |
| 390×844 | Dark | 868 | 1,060 | 44 |
| 412×915 | Light | 850 | 1,042 | 44 |
| 430×932 | Light | 850 | 1,026 | 44 |
| 768×1024 | Light | 683 | 694 | 34 |
| 1366×768 | Light | 629 | 640 | 34 |
| 1920×1080 | Light | 534 | 545 | 34 |
| 667×375 | Light | 709 | 831 | 44 |

Home and Tasks had no document-level horizontal overflow in the viewport matrix. A `320×700` baseline captured room card `y=646` and button `y=831`, with 44 px controls. Dialog instruction contrast measured approximately 6.70:1 in the sampled workflows. Measured checklist label contrast passed 4.5:1. The same screenshots show a separate overlap problem. A viewport pass denotes successful render and measurements. It does not certify button reachability, modal behavior at every width, or accessibility conformance.

## Edge and authenticated HTTP coverage

| Role and workflow | Evidence | Result |
| --- | --- | --- |
| Housekeeping mobile cleaning | At `320×700`, Claim/Start/Complete/Inspect and the resulting re-clean sequence submitted from the real UI. Reloaded API showed original failure history and a final pass/clean state. Successful flows also ran at `390×844` dark and `430×932` light. | Pass |
| Housekeeping queue summary | In-progress value compared against same session's task API, including assigned active work | Pass |
| Housekeeping blocked room | At `390×844`, View work order changed the header to Dashboard. Room Details opened a read-only dossier. | HK-UX-002 confirmed |
| Housekeeping modules | At `390×844`, opened Guest Requests, Hotel Operations, Hotel Supplies, Lost & Found, Approvals & Escalations, and Operational Handover. The module checks exercised navigation and rendering. | Six successful visits |
| Housekeeping mobile offline Start | Edge was set offline before Start. API read showed no write. The page warned that the update could not be confirmed. Reconnect and retry returned 200 and persisted one in-progress state. | Pass for failure before submit |
| Housekeeping direct API restrictions | Reservations, guests, payments, invoices, refunds, staff, maintenance orders, and catalog returned 403. Room and dossier responses omitted rates and current guest details. | Pass for the tested API paths |
| Housekeeping peer assignment | Direct start against another worker's fixture task returned 409 with `TASK_ASSIGNED_TO_ANOTHER_WORKER`. | Denied as intended |
| Front Desk checkout and retry | Checkout returned 200. Retry returned 409. Housekeeping's fresh task read showed one linked turnover and dirty room state. Housekeeping itself received 403 on checkout. | Pass |
| Front Desk acting as a cleaner | Authenticated front desk task-start request returned 403. | Denied as intended |
| Housekeeping context preservation | Queue shares `/manager_dashboard`. Reload lost the room search. Back left the original workspace URL, and Forward reopened Dashboard with an empty room search on reentering Tasks. | HK-UX-001 confirmed |
| Housekeeping sets DND by touch | At `390×844`, Set DND and Submit returned 200. The room card displayed Do Not Disturb after the dialog closed. | Pass |
| Housekeeping reports a fault by touch | At `390×844`, opened Report Issue for Room 203, entered category and description, and submitted. Response was 201. | Pass |
| Housekeeping fulfills a guest request by touch | At `390×844`, tapped Start and Complete on an approved towel request. Both returned 200, and the submission showed Fulfilled. | Pass |

Six further checks used real signed-in local HTTP sessions. The table distinguishes those checks from mobile interactions.

| Department handoff | Authenticated HTTP evidence | Result |
| --- | --- | --- |
| Occupied-room service | DND persisted, a stale cleaning start returned `ROOM_SERVICE_DND`, and marking service late raised priority and set due time. Declining service deferred work and left room condition clean. | Pass |
| Housekeeping to Maintenance | Report and same-key retry both returned 201. Maintenance saw one work order, and the report did not set a formal room block. | Pass |
| Guest to Front Desk to Housekeeping | Guest submitted an extra towels request and Front Desk approved the batch. The Housekeeping resource returned it as approved. | Pass |
| Housekeeping fulfillment | Housekeeping started and completed a seeded approved towel request. A duplicate returned 409, stock decreased from 10 to 9, Front Desk saw completion, and the owned Guest request page rendered the fixture. | Pass |
| Housekeeping to Front Desk and Manager custody | Housekeeping recorded and secured a found item. Front Desk recorded the claim and the Manager authorized release. Housekeeping could see the state without claimant notes and received 409 when attempting release. Front Desk released the item. | Pass |
| Protected Owner data | Housekeeping session received 403 from `/api/owner/data`. | Denied as intended |

Earlier focused runs timed out on some automation selectors. The final focused Edge pass verified the DND, Maintenance report, and guest fulfillment forms. The standalone HTTP checks establish the independent role boundaries and persisted outcomes.

## PostgreSQL and automated tests

The repository migration replay passed with zero SQL regression failures. Existing loopback suites ran against fresh DB clones.

| Command | Observed result |
| --- | --- |
| `node scripts/backend-remediation-db-test.mjs` | Replay passed with zero regression failures. |
| `node scripts/housekeeping-workflow-db-test.mjs` | 27 assertions passed, including assignment, competing starts, completion replay, inspection replay, stock rollback, and blocked-room readiness. |
| `node scripts/occupant-guest-controls-db-test.mjs` | 21 assertions passed, including DND/service outcomes and related room and reservation controls. |
| `node scripts/hotel-operations-db-test.mjs` | 13 passed, zero failed, including checkout and operational-day consistency. |
| `node scripts/rbac-db-test.mjs` | Four suite summaries passed, covering all roles, department progress, re-clean permissions and role changes. |
| Scoped Vitest, eight files | Initial run passed 95 assertions in five files. Three UI workers timed out on startup. A one-worker thread rerun passed 31 UI assertions and timed out in one Lost & Found assertion. An isolated Lost & Found rerun passed all eight of its tests. Across the final outcomes, all eight suites and 127 tests passed. |

The eight files cover queue model and view, workflows, named action routes, assignment, suggestion logic, Lost & Found, and Hotel Operations. Some tests are contract or render tests. The browser and SQL results support the real-workflow claims separately. Build, repository-wide lint, and full Vitest were outside this audit verification run.

The intermittent UI test was `sorts newest first, filters by search and KPI, and paginates` at `components/manager/lost-found-panel.test.tsx:57`. It received zero while the component still showed `Loading item register…`. Date filtering was set to Any date. The isolated retry passed. Root cause of the intermittent stall is unverified.

## Queue scale and completeness

The cap used for the parity run was the 1,000-row limit in `supabase/config.toml`. An older assigned checkout task was seeded alongside 1,020 newer completed tasks and the existing populated fixture. The reads used the authenticated Housekeeping API.

| Local environment | SQL rows | API rows across three reads | Older assigned task present | Observed HTTP latency |
| --- | ---: | --- | --- | --- |
| Uncapped control | 1,038 | 1,038 each | Yes | 2,607 ms first after compilation, then 199 and 287 ms |
| Configured 1,000 row cap | 1,038 | 1,000 each | No | 276, 263, and 394 ms |

All six requests returned HTTP 200. These measurements are from the local development server and establish a completeness defect. They do not establish production response time or load capacity. See **HK-PERF-001**.

## Screenshot index

| Evidence | Description |
| --- | --- |
| [HK-MOBILE-001](evidence/HK-MOBILE-001-queue-320.png) | 320 px queue, active room starts near the bottom, truncated title. |
| [HK-UI-001](evidence/HK-UI-001-completion-320.png) | AI prompt crossing the 320 px checklist dialog. |
| [HK-UX-004 and HK-POLISH-001](evidence/HK-UX-004-inspection-320.png) | Inspection default and stacked generic feedback. |
| [HK-UX-002 navigation](evidence/HK-UX-002-work-order-destination-390.png) and [authorized alternate view](evidence/HK-UX-002-room-dossier-390.png) | Work Order changed the header to Dashboard. Read-only Room Details opened from the same task. |
| [390 px dark task queue](evidence/housekeeping-390-dark.png) | Current dashboard theme and narrow queue treatment. |
| [390 px occupied-room service](evidence/housekeeping-dnd-390.png) | Do Not Disturb visible on the room card after tapping Submit. |
| [390 px guest request fulfilled](evidence/housekeeping-requests-390.png) | Fulfilled badge after touch Start and Complete. |
| [1366 px desktop queue](evidence/housekeeping-1366-desktop.png) | Current desktop compatibility. |

## Outstanding acceptance

- Physical Android and iPhone sessions, iOS Safari, glare, one-handed comfort, native keyboard, safe-area behavior, assistive technology, and real device network transitions.
- All module views at every width and theme, and action-by-action focus checks. The matrix covers 10 Home/Tasks configurations and six additional module visits at 390 px.
- Lost-response recovery where the server already committed, prolonged poor signal, and staging performance under realistic hotel-wide concurrent use.
- Repeat the secondary workflows as one continuous staffed shift with discrepancy resolution, supply approval, live priority changes, notifications, and shift handover. The local browser and HTTP passes exercised complementary portions of the simulated shift.
- Maintenance photo and lost-property photo capture are outside the current forms. Property approval remains necessary for a policy that collects and retains photos.
- Hosted data, release configuration, real email/push, external partners, and a property pass on inspection independence and data minimization.
