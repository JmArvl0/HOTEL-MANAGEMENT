# Housekeeping post-audit implementation

November 27, 2026 · Local release candidate

## Summary

The Housekeeping task queue now reads current work and today’s completions separately from older room history. Open work and pending inspections are paged by task ID so completed history cannot hide an older assignment. The app keeps earlier records in the room dossier and reports a refresh failure rather than silently substituting empty room conditions.

On phones, Housekeeping opens with personal work counts and the next assigned room. Home, Tasks, Requests, and More are within one tap. The Tasks view preserves room search on refresh and Back/Forward. The first task appears ahead of Workforce information. A blocked task opens the room’s read-only Maintenance tab. The inspection form requires the worker to choose a result, and work dialogs take precedence over the AI drawer.

All changes stay in the existing web workspace. The implementation uses the current cleaning and readiness RPCs, operational role gates, theme, and data. It adds no migration, dependency, role, or new hotel policy.

## Audit resolution register

The 15 original findings have eight verified fixes, four partial resolutions, one change awaiting broader verification, one property-policy deferral, and one test observation that did not establish a product defect. The implementation review also identified and corrected one misleading room-readiness statement, HK-LOGIC-002. The original audit record is kept intact.

| Finding | Priority | Root cause and implemented change | Evidence and status |
| --- | --- | --- | --- |
| HK-PERF-001 | P1 | `lib/staff-data.ts` requested every task newest-first. The query now includes current tasks, pending inspections, and today’s completed rows. Stable ID pagination advances even when an earlier task leaves the scope. Room, stay, staff, and maintenance enrichment is batched and errors propagate. | Verified with the 1,000-row API cap and synthetic historical rows. Multi-page results are in the verification section. |
| HK-MOBILE-001 | P1 | Workforce and a tall header preceded the queue. The compact header and queue lead. Workforce loads when expanded after work. `HousekeepingQueuePanel` and `staff-theme.css` implement the change. | Verified with the first owned action in view at 320×568 and a 44 px phone control. |
| HK-UI-001 | P1 | The shared AI toggle floated above dialogs. Housekeeping hides the assistant while a modal is open. On phones, the launcher sits in More. | Verified modal occlusion in Edge. Hardware and assistive-technology acceptance remain open. |
| HK-UX-001 | P2 | Section and search existed only in React. Housekeeping sections now use a validated `view` query with search and scroll context in the browser history entry. Search stays out of the URL. | Verified Back, Forward, and reload restored Room 207 search. Full independent filter and scroll acceptance is partial. |
| HK-UX-002 | P1 | Blocked-room link selected the restricted Maintenance section. It now opens the authorized room dossier directly on Maintenance. Manager and other existing navigation remain separate. | Verified Edge showed the seeded work order in the task’s room. |
| HK-UX-003 | P2 | Requests was below the queue or inside the sidebar. The mobile nav and Home provide direct access. | Verified home links and phone navigation. |
| HK-UX-004 | P2 | Inspection defaulted to passed, and an absent reason could be serialized as the word `undefined`. The form now starts blank, validates the choice, and sends a failure reason only when supplied. | Verified empty choice rejected and explicit pass persisted. Existing SQL tests cover failure and correction. |
| HK-UX-005 | P2 | Floor was absent from the task projection and filters. The queue exposes the actual floor with combined search, type, and status filters. | Added a component regression for floor filtering and unchanged totals. |
| HK-UI-002 | P3 | Long header labels and date shared one narrow line. The role uses Home and Tasks labels and shows the date in Home content at phone widths. | Verified in the 320 px captures. |
| HK-POLISH-001 | P3 | Generic notifications omitted the room and resulting action. Task feedback names the room and the action or next state. | Implemented in the existing task workflow. Toast announcements and longer strings need property accessibility acceptance. |
| HK-RBAC-001 | P1 policy | The current policy permits one Housekeeping worker to clean and inspect. The existing same-role inspection gate is still authoritative. | Deferred to the property. A different entitlement requires an approved policy and staffing model. |
| HK-RBAC-002 | P2 | Housekeeping received guest IDs and names from the departmental request projection. Housekeeping now sees room context and opaque references needed for authorized actions. Room rates, finance, guest contact, and claimant details stay behind their existing gates. | Implemented. The working queue intentionally shows peer work used for departmental coordination. The property still needs to approve its visibility policy. |
| HK-LOGIC-001 | P2 | Arrival enrichment used UTC midnight and returned only a date. It now uses the Asia/Manila date and an explicit expected arrival time when present. A date-only record remains date-only. | Implemented. Property treatment of calendar versus operational-day rollover needs acceptance. |
| HK-INT-001 | P2 | A lost acknowledgment could leave the employee guessing, and reopening an issue form generated a new request ID. Task actions now retain an unconfirmed payload for an exact retry, suppress overlapping mutations for that task, and refresh on reconnect. The queue labels cached data when refresh fails. | Edge dropped the acknowledgement after a successful Maintenance write. The same payload and key retried and the room retained one matching order. The wider uncertain-response matrix remains partial. |
| HK-QA-001 | P3 | The earlier Lost & Found test was still loading during a concurrent test run and passed on isolation. A repeatable product defect was not established. | No product change. Monitor the suite across the regular CI and property workflow. |
| HK-LOGIC-002 | P2 new | The room dossier described physical `available` as guest-ready even during pending inspection. It now states occupancy separately and leaves the assignment decision to Front Desk. | Implemented in the scoped dossier. The room readiness and blocked inspection SQL regressions exercise the authoritative rules. |

## Module and permission boundaries

- **Home, Tasks, Room Details and history.** The current task order is active owned work, then priority and arrival context. Department work remains visible where operationally necessary. Floor, room status, cleaning condition, maintenance restrictions and inspection have separate meanings. Historical room events are read through the existing dossier.
- **Inspection and correction.** Housekeeping starts and completes authorized tasks and records a deliberate pass or fail. Failed inspections still preserve their reason and create corrective work. No UI state can release a Maintenance-blocked room or replace the server’s room-eligibility decision.
- **Requests and Maintenance.** Housekeeping fulfills approved requests within its department and files maintenance work from the task. Retry respects existing inventory and idempotency controls. Housekeeping can read maintenance concerns through the room dossier. Diagnosis, restriction and technical resolution remain Maintenance operations.
- **Other modules.** More retains existing Hotel Operations, supplies, handover, Lost & Found and escalation workflows under their original permissions. The audit established no authorization to add an inspector role, change claimant custody, or collect photos. Theme, profile and notifications remain in the staff workspace. The existing drawer remains accessible from More on phones.

| Area | Housekeeping authority |
| --- | --- |
| Assigned and departmental room care, floor, recent room history | Allowed operational read |
| Claim, start, defer, complete, record DND and service outcome | Conditional on authoritative task or stay state and actor |
| Inspection | Conditional on pending inspection and the current Housekeeping policy |
| Report room damage and view relevant work order | Conditional reporting and read-only review |
| Guest request and supply context | Departmental approved fulfillment plus scoped inventory. Other department actions denied. |
| Lost & Found | Record and secure within policy. Claim authorization and release are separate roles. |
| Reassignment to other workers and reprioritization | Owner assignment or Manager prioritization under current permissions |
| Room rate management, reservations, finance, refunds, ID documents, account administration, serviceability override | Denied |

The design keeps cloud PMS practices that fit HAVEN: Oracle separates inspection and serviceability, Cloudbeds gates inspection by configured permissions, and Mews gives the attendant scoped work and floor filters. HAVEN still owns its own readiness rules and role boundaries. [Oracle Housekeeping Board](https://docs.oracle.com/en/industries/hospitality/opera-cloud/25.2/ocsuh/t_housekeeping_using_the_housekeeping_board.htm), [Cloudbeds room conditions](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/216540808-Housekeeping-room-conditions), [Mews mobile assignments](https://help.mews.com/s/article/How-to-assign-spaces-to-employees-for-housekeeping-using-the-Mews-app?language=en_US)

## Before and after in Edge

| Scenario | Before | After |
| --- | --- | --- |
| First owned task action at 320×568 | `y=831`, outside the viewport | `y=429`, with a 44 px button fully visible above the bottom navigation |
| First owned task action at 390×844 light | `y=1042` | `y=437`, with a 44 px button |
| First owned task action at 1366×768 | `y=640` | `y=292`, with the regular desktop sidebar |
| Guest Requests from Home | Open Tasks, scroll past work, then select Requests | One tap from Home or the mobile navigation |
| Find blocked work order | Returned to Dashboard | Opens the relevant room’s Maintenance tab |
| Inspect a room | Pass already selected | Empty selection prevented submission. The worker explicitly chose Pass. |
| Drop a maintenance response after the server records it | Unconfirmed. Reopening the form would generate a new request key. | Retry sent the same key and fields. The room dossier showed one matching work order. |

Measurements came from synthetic fixtures of comparable shape. Home and Tasks fit at 320×568, 360×800, 390×844 in both themes, 412×915, 430×932, 768×1024, 1366×768, and 1920×1080 in Edge. This is Chromium browser emulation.

- [Previous 320 px queue](evidence/HK-MOBILE-001-queue-320.png) and [updated queue](evidence/post-audit-tasks-320.png)
- [320 px shift home](evidence/post-audit-home-320.png) and [390 px dark shift home](evidence/post-audit-home-390-dark.png)
- [Previous overlapping checklist](evidence/HK-UI-001-completion-320.png) and [updated checklist](evidence/post-audit-completion-320.png)
- [Maintenance tab from blocked room](evidence/post-audit-maintenance-320.png), [fulfilled request](evidence/post-audit-request-fulfilled-390.png), and [desktop queue](evidence/post-audit-tasks-1366.png)

### Measured scorecard

| Area | Original audit | Post-implementation evidence |
| --- | --- | --- |
| Mobile navigation | 5/10 | Direct Tasks and Requests, with restored room search on Back, Forward, and reload. |
| Mobile visual design and one-handed use | 6/10 and 5/10 | The first active task fits at 320×568 with the next action above the mobile bar. Physical one-hand comfort remains open. |
| Touch accessibility and mobile forms | 6/10 and 6/10 | Tested phone actions remained 44 px. The checklist had no assistant obstruction. Native keyboard and assistive technology remain open. |
| Home and task discoverability | 6/10 and 6/10 | Personal counts and assigned work are visible from Home. Floor filtering uses recorded values. |
| Cleaning, room status and inspection | 8/10, 7/10 and 7/10 | Explicit inspection result persisted. SQL covered readiness, correction history and Maintenance blocking. Room detail separates occupancy from assignment. |
| Requests and Maintenance | 7/10 and 6/10 | Mobile Start and Complete showed Fulfilled, with one stock deduction and duplicate refusal. Blocked-room details and maintenance retry passed. |
| Notifications and cross-department handover | N/A for notifications, 7/10 for synchronization | Current notification and custody workflow preserved. Full property notification and handover exercise remains open. |
| Network recovery and mobile performance | 6/10 and N/A | Verified a lost acknowledgement after commit and a safe exact retry for maintenance. Proved queue completeness under the API cap. Device throughput and broad network matrix remain open. |
| Desktop and themes | 8/10 and 7/10 | Desktop queue rendered at two widths. Edge captures cover the new light and dark surfaces. |
| Backend reliability, logic, data integrity and RBAC | 8/10, 8/10, 8/10 and 7/10 | Queue pagination and response minimization verified locally. Existing authoritative transition and role suites passed. Property approval remains open for shared workload and inspection policy. |
| Production readiness | N/A | Staging and property acceptance are still required. |

## Verification and readiness

| Check | Result |
| --- | --- |
| Configured cap with historical backlog | With 1,020 prior completions, the operational queue returned 18 relevant tasks and preserved the older assigned marker. |
| Configured cap with more than 1,000 eligible tasks | Three HTTP 200 reads each returned all 1,038 matching rows and all 1,021 explicit marker tasks. Warm local HTTP timings were 158, 155, and 149 ms. These were not production measurements. |
| Edge | Nine viewport/theme configurations rendered with no horizontal overflow. Blocked-room details, navigation history, explicit inspection, lost acknowledgement and request fulfillment passed. |
| Room-care shift | In Edge at 390×844, the Housekeeping account claimed, started and completed Room 201. It recorded a failed inspection, started and completed the resulting corrective task, then passed inspection. A fresh authenticated read preserved the failure and confirmed the child’s passed and clean state. |
| Local PostgreSQL | Housekeeping workflow, occupant and guest controls, RBAC, hotel operations, Front Office booking, and Front Desk exact hold suites exited successfully. |
| Cross-role HTTP | Six checks passed with signed-in synthetic accounts. DND blocked a stale start, late and declined service persisted, Maintenance received exactly one issue on replay, Guest and Front Desk saw request progress, Lost & Found release stayed restricted, and Owner data returned 403 to Housekeeping. |
| Typecheck, focused frontend tests, scoped ESLint | Typecheck and scoped lint completed with no errors. All 42 tests in the affected queue, guest-request and stylesheet suites passed after correcting the duplicate room label and staff stylesheet scoping. |
| Final full Vitest run | 289 files and 2,844 tests passed. |
| Isolated production build | Passed with loopback placeholders and checked-in schema and test fixtures. |

The before condition and measurement method remain in the [original test report](HOUSEKEEPING-TEST-RESULTS.md). Physical Android and iPhone, native keyboard and screen reader, hotel Wi-Fi, hosted load, property inspection policy, and external Workforce acceptance remain open. The release candidate is for staging or UAT. No production deployment or live payment was part of the work.

## Mobile visual follow-up

The follow-up puts the HAVEN wordmark, personal workload, and the next two rooms on Home. Room readiness is expandable on phones. The Tasks page uses one card border, shorter task metadata, and one way to clear a room search. More retains workspace search. The progress bar uses the Housekeeping account’s open assignments and completions for the current Manila day.

Edge verified the workload count against the authenticated API, the primary action above the navigation at 320, 360, 390, and 430 px, and the transition from Continue cleaning to the correct room. The 390 px checks covered both themes, the readiness disclosure, the completion dialog, and search from More. The layout also fit at 1366 px. Typecheck and 45 affected tests passed.

- [Light mobile home](evidence/mobile-refresh-home-light.png)
- [Dark mobile home](evidence/mobile-refresh-home-dark.png)
- [Tasks at 320 px](evidence/mobile-refresh-tasks-320.png)
