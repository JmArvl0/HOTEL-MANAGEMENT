# Housekeeping findings and implementation roadmap

## Master register

Priority definitions follow the audit brief. P0 is a critical operational, security, or data integrity failure. P1 is a serious usability or workflow defect. P2 is a meaningful improvement. P3 is polish. Estimates apply to implementation and regression work. Status reflects evidence from this audit.

| ID | Module and device | Finding | Category | Priority | Effort | Verification |
| --- | --- | --- | --- | --- | --- | --- |
| HK-MOBILE-001 | Queue, Edge `320×700` and `667×375` | Workforce block pushes the first owned action below the fold | Mobile layout | P1 | Medium | Confirmed |
| HK-UI-001 | Completion and inspection, Edge `320×700` | Floating HAVEN AI prompt overlaps the modal | Layering and accessibility | P1 | Small | Confirmed |
| HK-UX-001 | Mobile section navigation | Tasks and search state have no stable route | Navigation | P2 | Medium | Confirmed |
| HK-UX-002 | Blocked room card | Work-order link targets a section Housekeeping cannot open | Navigation and permissions | P1 | Small | Confirmed |
| HK-UX-003 | Dashboard and Requests | Dashboard has a task shortcut, while the request shortcut sits after the queue | Discoverability | P2 | Medium | Confirmed |
| HK-UX-004 | Inspection dialog, Edge `320×700` | Pass is preselected | Error prevention | P2 | Small | Confirmed |
| HK-UX-005 | Queue, phones | Search has status/type filters and no floor filter | Discovery | P2 | Medium | Recommendation |
| HK-UI-002 | Header, Edge `320×700` | The section name and operating date visibly truncate | Visual clarity | P3 | Small | Confirmed |
| HK-POLISH-001 | Task confirmation, Edge `320×700` | Generic success toasts omit room and next state | Microcopy | P3 | Small | Confirmed |
| HK-RBAC-001 | Inspection, all devices | Same worker can complete and inspect their own room | Hotel policy | P1 for property decision | Medium | Confirmed capability |
| HK-RBAC-002 | Tasks and requests API | Department projections include peer work and booking identifiers | Data minimization | P2 | Medium | Potential Risk |
| HK-LOGIC-001 | Arrival hints | UTC cutoff and date-only arrival enrichment diverge from the desired operational context | Time semantics | P2 | Small | Potential Risk |
| HK-PERF-001 | Queue API at scale | Completed history hides an older assigned task once the configured REST cap is reached | Query completeness | P1 | Medium | Confirmed |
| HK-INT-001 | Phone network | An uncertain response needs explicit reconciliation on reconnect | Operational continuity | P2 | Medium | Recommendation |
| HK-QA-001 | Lost & Found Vitest | Pagination test timed out in loading under the concurrent QA run. Isolated retry passed. | Test reliability | P3 | Small | Potential Risk |

## Findings, reproduction, and acceptance criteria

### On-shift workflow

- **HK-MOBILE-001.** Sign in as Housekeeping with owned work. Use Open My Tasks at `320×700`. The first card starts at `y=646`, and its 44 px Complete Task control starts at `y=831`. At `667×375`, the first card starts at `y=709`. Workforce and the introductory block precede search and work in `HousekeepingQueuePanel`. Moving Workforce under a disclosure and tightening the queue heading should expose the first owned work card and primary action at `320×568` with realistic content. Keep 44 px targets and an independent queue loading state. See the [test evidence](HOUSEKEEPING-TEST-RESULTS.md).
- **HK-UI-001.** From an active task, open Complete Task at `320×700` while the default HAVEN AI prompt is present. The prompt crosses the checklist. Inspect Room shows the same competing layer during the workflow. Core actions remain possible with scrolling. Inspect the shared AI toggle, portal layering, and modal focus behavior. Acceptance requires no overlap or off-dialog tab stop, plus focus restoration and reachable submit/cancel in both themes. See [the completion screenshot](evidence/HK-UI-001-completion-320.png).
- **HK-UX-001.** Open My Tasks and filter by room. The URL stays `/manager_dashboard`. Edge Back returned to the previous page instead of another workspace section. Forward reopened Dashboard and the queue search was empty. `selectedSection` and search live in React state. Stable destinations should preserve the authorized section and filters on refresh and restore navigation and scroll position on Back and Forward. Verify direct links with Housekeeping and a different role.
- **HK-UX-002.** Open a Maintenance-blocked card as Housekeeping and use View work order. The handler selects `maintenance_orders`, which is absent from the role's allowed sections. The renderer falls back to overview. A read-only work-order view in the existing scoped room dossier should open directly from the card and preserve the queue on return. Technical resolution and serviceability settings remain with Maintenance.
- **HK-UX-003.** From mobile Home, open My Tasks and scroll past the work cards to Open Guest Requests. Build an accessible direct route or dedicated Requests tab with status/text that matches the actionable queue. Use measurements from realistic task counts, and preserve role-specific request views.
- **HK-UX-004.** Open Inspect and examine its selected result before interacting. The default is `passed`. Require intentionally selecting Pass or Fail, keep failure reason mandatory, and verify keyboard and touch on a short viewport. Verification includes an unchanged result when an employee closes the form.
- **HK-UX-005.** Open Filters and scan the controls. The queue offers work type and status plus text search. Floor is available in the rooms data but absent from the task projection. Add a floor filter if the property organizes rounds by floor. The test involves a multi-floor fixture, combined filters and clear-all. See [Mews mobile assignments](https://help.mews.com/s/article/How-to-assign-spaces-to-employees-for-housekeeping-using-the-Mews-app?language=en_US).
- **HK-UI-002.** At 320 px, the header reduces Housekeeping and the date to ellipsized fragments as search, theme, bell, and account share the row. Keep a legible section name or move the date into the abbreviated body context, while preserving accessible control names and focus. See [the narrow queue screenshot](evidence/HK-MOBILE-001-queue-320.png).
- **HK-POLISH-001.** Start inspection and re-cleaning in quick sequence. Success messages in the screenshot say only that an action was recorded. Include room plus result, for example “Room 201 sent for inspection.” Use one accessible live announcement per action, keep prior feedback from obscuring dialogs, and preserve server error details in internal logging. See [inspection evidence](evidence/HK-UX-004-inspection-320.png).

### Operational controls and reliability

- **HK-RBAC-001.** Complete and then inspect the same room as one Housekeeping account. This succeeds by design. The property should choose whether the inspector must be distinct and how limited staffing is handled. If the policy changes, enforce the reviewer boundary in SQL and the authenticated endpoint, explain it in the queue, and verify that Front Desk never sees an early release. See [Oracle Housekeeping Board](https://docs.oracle.com/en/industries/hospitality/opera-cloud/25.2/ocsuh/t_housekeeping_using_the_housekeeping_board.htm), [Cloudbeds inspection conditions](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/216540808-Housekeeping-room-conditions).
- **HK-RBAC-002.** The task GET projects department-wide assignments and reservation references. The guest-request GET includes a contextual guest name and identifier. Have the property approve exactly what a room attendant needs. Minimize fields through the server and verify with separate shifts, unassigned work and read-only Front Desk. This review does not establish unauthorized access to protected data.
- **HK-LOGIC-001.** Seed confirmed and pending arrivals before and after Manila midnight and the configured operating-day rollover. Compare the queue's arrival context with Front Desk. `lib/staff-data.ts` uses `new Date().toISOString().slice(0,10)` and selects `check_in` only. Acceptance requires a shared date definition and a clear distinction between a documented arrival time and a date-only hint.
- **HK-PERF-001.** Start the local REST stack with the repository's configured 1,000-row cap. Seed 1,020 completed tasks and one older assigned marker, alongside normal fixture work. SQL counted 1,038 tasks. Three HTTP 200 responses returned 1,000 rows and omitted the marker each time. The uncapped comparison included it. `lib/staff-data.ts` reads the whole queue newest-first without paging or separating active work. Acceptance requires all active tasks to be discoverable with large history, accurate summary denominators, stable paging, and clear partial-state errors. See the [measurements](HOUSEKEEPING-TEST-RESULTS.md#queue-scale-and-completeness).
- **HK-INT-001.** Drop connectivity before and immediately after server acknowledgement for start, completion, inspection, and fulfillment, then reload and retry. Start and completion use state checks, while inspection and maintenance have explicit request keys. Reveal the persisted status before retrying uncertain outcomes. Acceptance requires one business effect and an accessible message, including when the worker is offline. See the [results](HOUSEKEEPING-TEST-RESULTS.md) for exercised cases.
- **HK-QA-001.** In the combined one-worker UI run, `components/manager/lost-found-panel.test.tsx` expected ten rows while the DOM still showed the loading state. All eight tests passed in a single-suite retry. If this becomes repeatable, check the mocked fetch and clock behavior under load before touching product filters. Acceptance is a stable cold run of the test matrix.

## Feature gap decisions

| Request or idea | Classification | Rationale |
| --- | --- | --- |
| Priority cleaning, task history inside a room, checklist, corrections, DND, guest service, reporting, supply and handover | Already implemented | Improve discovery and limits in the current workflow. Preserve state rules. |
| Direct current task and request access, clear modal layering | Essential | Improves frequent phone actions and removes visual obstruction. |
| Filter by floor and show supported arrival context | Highly recommended if rounds are floor-based | Reduces manual scanning without new housekeeping states. |
| Standalone room directory and personal shift summary | Useful enhancement | Validate need and clear scope against existing room dossier and team metrics. |
| Separate inspector entitlement | Property decision | Readiness and staffing implications require owner approval. |
| Photo capture, identity/media retention, new statuses | Optional and policy dependent | Existing issue and lost-property reporting work with text. Validate retention, access, and storage before adding media. |
| Standalone fleet/tablet product or native app | Out of scope | The requested system is a responsive web workspace. |

## Implementation phases

| Phase | Scope and exit evidence |
| --- | --- |
| 1. Critical production blockers | Fix the verified active-task omission and test accuracy beyond the REST cap. Obtain the inspection independence decision. This audit did not establish a P0 defect. |
| 2. Backend and business logic | Verify data scoping, business-day arrival context, state/stock synchronization, and serviceability. Add targeted SQL coverage for any changed rule. |
| 3. Mobile operational workflow | Resolve blocked work-order navigation, set stable routes, make the next task and guest request one action away, and require an explicit inspection choice. |
| 4. Mobile UI/UX | Clear the overlay and prioritize real work, then evaluate a compact dashboard, detachable controls and bottom destinations with the supplied concept. |
| 5. Responsive compatibility | Repeat the width matrix, both themes, keyboard/focus, dialogs, safe-area handling, and older shared layouts. |
| 6. Performance and reliability | Verify history beyond the service cap, pre- and post-commit network interruption, partial loading and retry with isolated realistic data. |
| 7. Visual polish | Fix header truncation, role-specific status feedback, and measured touch spacing. Re-run contrast and motion checks. |
| 8. Regression | Repeat a real-role local shift and department handoffs, then use authorized property devices and staging for release acceptance. |
