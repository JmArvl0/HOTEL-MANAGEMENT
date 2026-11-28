# Housekeeping workflow, data integrity, and permissions

## Action trace

Staff signs in through NextAuth and enters `/manager_dashboard`. The dashboard and named resource API provide role-filtered operational records. The queue uses named Housekeeping actions. They pass the signed-in user's ID to transactional PostgreSQL functions through the server's Supabase client. Manager prioritization, Front Desk checkout, and Maintenance work-order status use their respective departmental routes. The generic resource endpoint rejects writes.

| Operation | Server path and checks | Database effect and related view |
| --- | --- | --- |
| Review work and rooms | `GET /api/resources/housekeeping_tasks`, `GET /api/resources/rooms`, `GET /api/staff/rooms/[id]`. Departmental role gates, explicit fields for rooms and dossier | Task state, room condition, inspection, maintenance restriction, next arrival, and DND are distinct. Directory and dossier omit rates for Housekeeping. Room history is scoped by room and limited to recent rows. |
| Prioritize and assign | `POST /api/manager/housekeeping/[id]/prioritize` and `POST /api/housekeeping/tasks/[id]/assign` | Manager can prioritize. Housekeeping can claim work for itself. Owner can assign another active worker. Advisory suggestions do not commit assignments. Workforce automatic assignment has its own enablement and fresh attendance requirements. |
| Start room care | `POST /api/housekeeping/tasks/[id]/start` → `housekeeping_start_task` | Checks eligible state, active role, assignment, and applicable room and stay conditions. A room lock and in-progress uniqueness protect competing starts. Room condition changes to cleaning where appropriate. |
| Defer or record guest instructions | Task `/defer`, task `/service-outcome`, or reservation `/service-condition` | A reason or structured outcome is written. Decline defers work, late service adds priority and due context, and DND is scoped to an active stay. Front Desk has a separate set/clear action. None of these certify room readiness. |
| Complete room care | Task `/complete` → `housekeeping_complete_task` | Requires started work and correct actor. Writes checklist, completion, and audit history in the same transaction. When applicable, room enters pending inspection and stays ineligible. Linked guest-request completion and stock effects are guarded against replay. |
| Inspect | Task `/inspect` → `housekeeping_inspect_task` | Housekeeping only. Pass checks serviceability before readiness. Fail requires a reason, keeps failure history, and creates a single corrective child task. The same role may start and inspect its own job under the current policy. |
| Check out and turn room | Front Desk checkout API → `front_desk_checkout` and turnover integration | Checkout produces one linked pending task, dirty room condition, and authorized stay/folio updates. DND clears with history. The Front Desk read path consumes readiness separately. |
| Fulfill guest service | `POST /api/guest-requests/[id]/progress` → `staff_progress_guest_request` | Approval, owning department, status and inventory are checked in the mutation. Guest and Front Desk read the resulting request status. A linked task also participates in the stock transaction. |
| Escalate a room fault | Task `/maintenance` → `housekeeping_report_maintenance` | Role-bound reporting with an idempotency key. Creates a work order with room context. Maintenance owns formal blocks, diagnosis, resolution and cleanup routing. |
| Report room discrepancy | `POST /api/housekeeping/rooms/[id]/discrepancies` → hotel operation workflow | Splits the attendant's observation from Front Desk's booking facts. A discrepancy needs resolution through authorized hotel operations. |
| Record found property | `GET/POST /api/staff/lost-found` → `record_found_item` or `act_found_item` | Write records and custody events use versioned actions. Housekeeping may record/secure items. Claimant note and claim/release event detail are omitted from its response. |

Source anchors are [`lib/staff-data.ts`](../../../lib/staff-data.ts), [`lib/permissions.ts`](../../../lib/permissions.ts), [`housekeeping-route.ts`](../../../lib/housekeeping-route.ts), [`20260830010000`](../../../supabase/migrations/20260830010000_housekeeping_operational_workflow.sql), [`20260831010000`](../../../supabase/migrations/20260831010000_maintenance_operational_workflow.sql), and [`20261103200000`](../../../supabase/migrations/20261103200000_housekeeping_service_conditions.sql).

## Room turn and release

Checkout creates a dirty vacant room and a pending turnover. Start changes cleaning progress. Completion parks a vacant room for inspection when required. Pass can release a clean serviceable room. Fail preserves history and creates corrective work. A Maintenance block keeps the room ineligible even if inspection passes. Stayover service preserves occupancy and uses an independent DND fact. Sellability and physical assignment also depend on room inventory, stays, holds, and active administrative and maintenance restrictions.

The isolated SQL suites covered duplicate/concurrent work, status changes, room readiness, linked stock rollback and consumption, department authorization, and DND. Inspecting a room record alone does not establish availability. For the tested maintenance restriction, PostgreSQL `room_is_sellable` stayed false after inspection.

## Action-level permission matrix

| Capability | Housekeeping | Other role and evidence |
| --- | --- | --- |
| Dashboard, task queue, room and recent room-care history | Allowed and read-only for room details. Queue includes shared departmental work and peer assignments. | Front Desk and Manager have oversight views. Housekeeping room rates and reservation identities are omitted in the room dossier. |
| Claim work | Conditional, self only | Owner assignment can target an eligible active worker. Manager prioritization is a separate write. |
| Start, defer and complete assigned care | Conditional, role and workflow checks. Another worker's assigned work cannot be started. | SQL exercised cross-worker rejection and competing starts. Front Desk and Manager have different dispatch or prioritization capabilities. |
| Inspect | Conditional, pending inspection. Self-inspection allowed | Front Desk rejected by SQL. No standalone Housekeeping Supervisor role appears in the current role registry. |
| Update DND or outcome | Conditional, active linked room-care task and active stay | Front Desk owns the general stay instruction set/clear path. |
| Report maintenance | Allowed from room task | Maintenance controls the order and serviceability. Housekeeping has read context in the room dossier. |
| Fulfill guest request | Conditional, approved and routed to Housekeeping | Front Desk reviews. Guest reads owned outcome. Another department cannot act on the request. |
| Found property | Record and secure. Claimant information restricted. | Front Desk and Manager own scoped claim, custody and release steps under the workflow. |
| Supplies and Workforce | Scoped operational read and applicable supply requests. Own Workforce evidence. | Stock governance and employee lifecycle have separate role gates. |
| Pricing, guest profiles, reservations, folios, payments, refunds, staff accounts and settings | Denied through the corresponding restricted staff API or projection | Front Desk, Accounting and Admin/Owner each have their own named capabilities. A public room-type quote is a separate guest capability. |

## Data scope and policy follow-up

- **HK-RBAC-001** requires property sign-off on inspection independence. A role split is an implementation option once the hotel decides who qualifies. Preserve failed-inspection history and Front Desk readiness checks either way.
- **HK-RBAC-002** concerns minimization of staff queue payloads. The shared task read returns peer work and reservation IDs. Guest request records return contextual guest names and a guest identifier. Confirm whether department-wide context and each field are necessary. No guest finance or ID-document exposure is established by this observation.
- **HK-PERF-001** concerns queue history and enrichment. `listForRole` requests the task list newest-first in one query without explicit pagination. At the configured 1,000-row API cap an older assigned task was missing from all three successful reads. The uncapped local control included it. Isolate active work from paginated history. Secondary enrichment failures other than service conditions are not surfaced individually and need separate fault-injection verification.
- **HK-LOGIC-001** concerns the arrival-date cutoff. Task enrichment uses UTC calendar date, while the property uses Asia/Manila and an operating day. The discrepancy can affect arrival context near midnight. Arrival time is not selected for the current task-card presentation. Verify with cross-midnight, current/next business date, and planned-arrival fixtures.
