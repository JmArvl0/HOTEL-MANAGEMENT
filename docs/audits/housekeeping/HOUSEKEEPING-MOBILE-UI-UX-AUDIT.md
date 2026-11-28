# Mobile Housekeeping experience

## A shift from the attendant's perspective

An attendant has an **Open My Tasks** shortcut on the phone dashboard. The queue has room search, collapsed filters, priority and status text, and distinct groups for work, inspection, and Maintenance restrictions. It keeps an active assigned room in My Tasks. The first thing on the queue, however, is a Workforce card. At `320×700`, the first assigned card started at `y=646` and its first action at `y=831`. The loaded assignment overview and suggestions were collapsed as intended.

From the queue, the tested turnover required the dashboard shortcut, Claim, Start cleaning, opening Complete Task, checking four items, confirming, opening Inspect, and recording an outcome. The flow took 11 taps before optional notes, search typing, or scrolling. Claim can be skipped for an already assigned task. After a failed inspection the original record shows the reason and the re-clean work appears as a separate card. This history is valuable for handover. Keep cleaning, inspection, and room readiness separately named.

The narrow completion screenshot shows the HAVEN AI launcher and opening prompt on top of modal content. Staff can finish the checklist by scrolling the items into view. This is extra work during a required operational step. Several successive banners say only “Housekeeping task … action recorded.” Explicit outcomes would reduce uncertainty after an interruption or handover.

## Module-by-module assessment

| Surface | What is available today | Improvement or verification needed |
| --- | --- | --- |
| Dashboard | Shift room-readiness overview, direct mobile entry to work, notifications, and profile controls | Show next assigned work quickly and make personal versus department totals explicit. Render loading and empty states separately. |
| Room-care queue | My Tasks, Needs attention, active work, pending inspection, Maintenance-blocked rooms, search, and collapsed completion/history summary | Reduce content before the first work card. Expose floor and the next action when authoritative. Preserve search and section on reload and Back. |
| Rooms and history | Scoped room dossier reached from each card. Recent task and Maintenance history. Dedicated booking rack is restricted to other roles. | Provide a clearly scoped Rooms shortcut if room lookups frequently begin without a task. Keep the dossier's existing data boundary. |
| Inspection | Explicit form and correction flow, with button and status text | Keep dialogs clear of the AI launcher. Make the inspection result an explicit choice. Align reviewer independence with property policy. |
| Guest Requests | Approved departmental requests have a separate workspace and backend transitions. Queue links to the inbox below its main work | Put Requests within one action during the shift. Preserve approval/stock validation and bracket pending or completed results with plain wording. |
| Maintenance reporting | Task-context issue report with category, description and priority. Read-only issue history through Room Details | Make blocked-room work-order navigation land on permitted details. There is no task maintenance photo field in the current schema. Camera support is a future privacy/storage decision. |
| Hotel Operations | Operational date, room discrepancy and continuity tools according to role | Explain why a discrepancy moves to Front Desk. Test end-to-end resolution on the device. |
| Lost & Found | Record item description, location, and local found time. Custody events and claim/release boundaries | Use appropriate field affordances. A room-aware proposal could prefill location and current Manila time after verification. Photos are outside the current record contract. |
| Hotel Supplies | Inventory facts and governed stock actions | Keep costs excluded. Reflow tables to keep item and action together. Quantify narrow-width friction and verify request/approval using safe records. |
| Approvals & Escalations | Housekeeping may file scoped operational escalations | Keep management approval separate. Provide a link back to the relevant task or request within the employee's access. |
| Operational Handover and Workforce | A shared handover workspace and scoped Workforce evidence | Give handover a secondary destination. Keep shift/attendance evidence available via a compact disclosure. Complete a property exercise covering open work, failed inspection, and Maintenance escalation. |
| Notifications, account and AI | Shared header bell, account controls and assistant surface | Verify each event deep link and status. On 320 px, the heading and date are visibly truncated. Keep capture, alerts, account, and navigation accessible with keyboard and touch. |

The visible surface comes from [`config/role-navigation.ts`](../../../config/role-navigation.ts), [`manager-dashboard-client.tsx`](../../../components/manager/manager-dashboard-client.tsx), and the [`Housekeeping queue`](../../../components/manager/housekeeping-queue-panel.tsx). Mark lower-priority feature proposals with the policy and evidence in the [findings register](HOUSEKEEPING-IMPROVEMENT-ROADMAP.md).

## Layout direction for the next pass

1. **Home.** Compact HAVEN header with notifications and account. Lead with the current task and the next urgent authorized room. Show counts derived from the employee's current shift or clearly labelled business day. Pending, In progress, and Completed should link to matching task filters. Use the reference image's hierarchy while retaining existing tokens and supported data.
2. **Tasks.** Use a search control and a compact floor/status filter. The card starts with room and next action, followed by task type, condition, priority, and any reason the room cannot be worked. Keep notes and less frequent actions in a secondary area. Leave enough bottom space for controls and mobile safe areas.
3. **Navigation.** Start by testing Home, Tasks, Requests, and More. Add a Rooms destination only if direct room lookups warrant a separate tab. Since the desktop nav and routing are shared, scope mobile changes to Housekeeping and keep its desktop layout. Active state, Back, scroll restoration, dynamic viewport, keyboard and focus require separate validation.
4. **Dialogs.** Put all floating overlays beneath active dialogs and keep them out of dialog focus. Keep longer checklist forms scrollable with reachable actions even when the keyboard opens. Use explicit inspection choices, guide invalid transitions, and show which record changed. Preserve the existing state machine, role gates, and readiness rules.

The three highest-impact changes are to clear dialog overlays, bring work above Workforce and summary content, and give Tasks and Requests stable mobile destinations. Use the current palette and theme variables. Keep decorative content out of the working queue.

## Official practice comparisons

| Practice and classification | Current HAVEN behavior and gap | Recommendation and reason |
| --- | --- | --- |
| Oracle OPERA Cloud separates room condition, optional inspection, serviceability, and occupancy discrepancies. Discrepancy reporting is a configured capability. | HAVEN already tracks the independent facts. Work-order navigation and scanability can make their ownership less clear in the narrow queue. | Present condition, serviceability, and deal-breakers as separate labeled facts. Keep resolution with the controlling department. [Oracle Housekeeping Board](https://docs.oracle.com/en/industries/hospitality/opera-cloud/25.2/ocsuh/t_housekeeping_using_the_housekeeping_board.htm) |
| Cloudbeds supports permission-gated inspection and shows room condition during room assignment. Inventory effects are vendor-specific. | HAVEN guards physical readiness separately and allows same-role self-inspection. | Keep HAVEN's readiness contract and decide whether inspection requires a different eligible worker. Surface the relevant condition in both departmental contexts. [Cloudbeds room conditions](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/216540808-Housekeeping-room-conditions), [Cloudbeds housekeeping management](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/25695101078427-Manage-Housekeeping-in-Cloudbeds-PMS) |
| Mews exposes scoped assignments and filters work by space, status, floor and reservation context in its mobile workflow. A native app and separate advanced automation are vendor-specific. | HAVEN has worker grouping and room-number search, but its queue doesn't offer a floor filter. Assigned work can begin below the fold. | Reuse HAVEN's existing floor record and web components. Prioritize assigned work and allow a floor filter if floor-by-floor rounds are confirmed. [Mews mobile housekeeping assignments](https://help.mews.com/s/article/How-to-assign-spaces-to-employees-for-housekeeping-using-the-Mews-app?language=en_US) |

## Evidence-bound scorecard

Scale 1–10. Scores reflect the observed local slices of each area. N/A means a reliable score needs additional evidence.

The technical UI review scored **12/20**. Accessibility 2/4 for the overlapping dialog layer, performance 2/4 for queue completeness, theme 3/4 for usable light and dark layouts with an unthemed AI prompt, responsive design 2/4 for phone scroll depth, and implementation integrity 3/4 for the coherent component system with misrouted work-order action. The static Impeccable detector reported no flags on the queue file. Browser screenshots and authenticated API checks provided the evidence for these findings.

| Area | Score | Basis |
| --- | --- | --- |
| Mobile navigation | 5 | Dashboard shortcut helps. Shared navigation and no stable task context. |
| Mobile visual design | 6 | Coherent operational card design. Too much above the current assignment on narrow phones. |
| One-handed usability | 5 | Primary action is large enough, with substantial scroll and an obstructing prompt. |
| Touch accessibility | 6 | Tested primary and checklist controls meet 44 px. Modal overlap and header truncation remain. |
| Dashboard usefulness | 6 | Live room-readiness context and a clear task shortcut. Next task requires entering the queue. |
| Task discoverability | 6 | Search and owned grouping work. Active work sits below its context panels. |
| Cleaning workflow | 8 | Claim, start, completion, re-clean and persisted room condition verified. |
| Room status clarity | 7 | Separate factors visible. Scoped details and labels need better access from a blocked room. |
| Inspection workflow | 7 | Pass and fail work. Default choice and independence need review. |
| Guest request handling | 7 | Authenticated department handoffs and exactly-once stock verified. See browser coverage and limits. |
| Maintenance reporting | 6 | Signed-in handoff and idempotent retry verified. The blocked-room workflow needs one accessible destination. |
| Notification usefulness | N/A | Full event matrix and shift-long behavior remain unverified. |
| Form usability | 6 | Legible checklist. AI overlay and native keyboard acceptance remain open. |
| Network failure recovery | 6 | Pre-submit offline failure and retry passed. Lost-response recovery requires further verification. |
| Mobile performance | N/A | Dev build timings and small fixtures are unsuitable for a release score. |
| Desktop compatibility | 8 | The core queue and action layout worked at the verified desktop widths. |
| Light and dark mode | 7 | Both used in Edge, with checklist contrast measurements in the test report. |
| Backend reliability | 8 | Real SQL validated task locking, completion, stock rollback, and inspection replay. |
| Business logic | 8 | Main turnover, corrective cleaning, and readiness guard work. |
| Data integrity | 8 | Isolated concurrency, transition, and stock tests passed. |
| RBAC and security | 7 | Role gates and room detail projection verified in scope. Property policy and session-edge review remain. |
| Departmental synchronization | 7 | Checkout, task generation, stock fulfillment and serviceability verified in SQL. |
| Production readiness | N/A | Device, property, hosted load, and remaining cross-department acceptance are pending. |
