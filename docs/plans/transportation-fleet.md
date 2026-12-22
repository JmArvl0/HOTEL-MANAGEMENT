# Haven transportation implementation plan

Proposed scope for Hotel, Fleet and Accounting • Planning only

## 1. Ownership and delivery order

Fleet owns rates, availability, route calculations, vehicle and driver assignment, dispatch, ride status, fees and fare corrections. Haven owns the reservation link, consent, request, communication, monitoring and hotel folio. Default proposal is PHP hotel collection without markup. Confirm the collection agreement before enabling charges. Never collect again when Fleet collects directly.

Build in the order below. Hotel work can start on the read model and legacy inventory while Fleet reviews the contract. Do not enable a new write path until both systems pass staging.

| Phase | Deliverable | Exit check |
|---|---|---|
| 0. Agree on contract | Fleet and Haven sign off on the API checklist below, examples and failure responses. Accounting approves collection, posting time, cancellation fees and late corrections. Inventory active rides by owner, leg, delivery attempt and charge. | Each existing ride has a responsible operator and a migration outcome. |
| 1. Prepare data and adapter | Extend the existing Fleet adapter and durable delivery queue. Add consent, quote acceptance, command history and reconciliation records. Build the read model alongside current screens. | Replaying current fixtures yields the same ride details and folio totals. |
| 2. Request and price | Route all three intake paths through the agreed quote and booking flow. Add guest acceptance and expired-price handling. | A quote cannot dispatch. One acceptance creates at most one booking per leg. |
| 3. Monitor and coordinate | Replace Dispatch controls for Fleet rides, add follow-ups, notifications, changes and cancellation. | Staff can resolve a delayed pickup without changing Fleet status. |
| 4. Bill and reconcile | Guard existing fare posting with collection mode and acceptance checks. Add Accounting exceptions. | One agreed charge, no duplicate on retry or callback replay. |
| 5. Cut over | Pilot authorized test stays, then enable all intake paths. Retire local operations after legacy rides close. | No new hotel-operated rides, no lost open requests, reconciled folio totals. |

## 2. Request lifecycle

Current baseline in [SYSTEM.md §7.11](../../SYSTEM.md#711-transportation-service-and-fleet-preparation) and [Fleet preparation](../integrations/HAVEN_FLEET_PREPARATION.md). Haven already queues authorized requests per leg and attempts automatic delivery. The current create operation must be treated as a potential dispatch. Hosted partner acceptance remains unverified.

1. Guest portal and Front Desk use a confirmed or checked-in stay. Staff verify the guest and record who requested the ride. Website checkout saves preferences only. On first reservation confirmation invite the guest to review a fresh price. Keep transport outside room deposit and never block room confirmation on Fleet availability.
2. Reuse stay-window, hotel endpoint, time order, duplicate, contact, capacity and sharing checks. Capture luggage, preferences, pickup instructions and separate photo permission. Send only required information. No consent means no transfer to Fleet.
3. Ask Fleet for options and validity per leg. Show pickup time in Manila, route, capacity, currency, inclusions, exclusions, total, expiry and whether the price is fixed. No availability means offer revised details. An outage means pending quotation, never a locally calculated estimate.
4. Record the selected quote revision, amount, terms, time, guest and channel. Staff-assisted acceptance needs evidence of guest agreement. Any material edit or expiry before booking requires a new quote and acceptance. If Fleet only provides estimates, agree on a final-price approval policy before launch.
5. Confirm booking using the saved quote and stable leg identity. Disable the old automatic create for this path, including confirmation triggers and retry jobs. An uncertain response requires lookup before another create. If one leg fails, retain the other, explain partial confirmation and offer follow-up or cancellation. Never resubmit both.
6. If advance quotes are unavailable, use a Fleet-confirmed non-dispatching inquiry and manual guest approval only if Fleet supports it. Otherwise hold the new flow at pilot and keep existing bookings on their original contract.

## 3. Fleet API agreement

[Current partner schema](../integrations/contracts/fleet-haven-2026-11-06.schema.json) covers existing wire behavior. The following operation names describe capabilities for negotiation. They are not confirmed hosted URLs. Fleet should return versioned schemas, staging access, sample payloads and status mapping for each.

| Operation | Haven sends | Fleet returns or publishes | Work |
|---|---|---|---|
| Quote options | Request and leg IDs, pickup and destination with agreed place identifiers, scheduled time with offset, passengers, bags, preferences | Quote ID, revision, option ID, seats and bag capacity, PHP centavos, fees, inclusions, fixed/estimate, expiry, availability | New. Agree on supported locations and round-trip price allocation. |
| Confirm booking | Existing HAVEN create envelope, external request ID, leg kind, round-trip reference, accepted quote and option, permitted traveler data | Stable Fleet reference, versioned snapshot, pickup_profile_accepted and ride_details_accepted, price confirmation or explicit rejection | Extend existing create. Confirm when inventory is reserved and dispatch starts. |
| Status callback | Haven acknowledges after durable commit | Full snapshot per leg with event ID, version, status, timestamps, assignment and fare revision. Request ETA, delay reason and guest-safe explanation. | Reuse POST /api/integrations/fleet/transport-status. Version extensions with Fleet. |
| Lookup and reconciliation | Source and external request ID or Fleet reference, leg, known version | Latest authoritative snapshot, booking existence and pending command outcomes | Extend existing limited lookup for missed events, timeouts and recovery. |
| Follow-up and reply | Leg, thread and message IDs, reason, urgency, staff message | Receipt ID, received time, reply event with thread ID, response time, resolution state | New. Agree callback or cursor-based inbox, response targets and escalation contact. |
| Change or cancel | Command ID, leg, expected version, reason, proposed changes | Fee preview, replacement quote if needed, pending/accepted/declined outcome and latest snapshot | New. Define cutoff, no-show, partial return and fee approval rules. Tracking withdrawal is separate. |
| Fare and corrections | Correlate with accepted quote and Fleet reference | Per-leg amount, currency, revision, finality, collection party, fee breakdown, correction reason and prior revision | Extend existing fare evidence. Define zero fares, refunds and settlement report export. |
| Ride safety | Existing scoped photo, tracking renewal and withdrawal requests | Assignment-bound data, expiry, revocation outcome | Retain existing contract. Verify public link invalidation with Fleet. |

**Transport rules.** Keep server-only HTTPS, separate directional and photo credentials, environment isolation and current replay checks. Agree on supported schema versions, rate limits, timeouts, retry windows and incident contacts. Use a stable idempotency key per logical command across retries. A changed payload needs a new command. Reject conflicting repeats. Older snapshots cannot regress state. Distinguish a delivery receipt from booking acceptance.

Propose machine-readable error codes for invalid route, no capacity, expired price, version conflict and denied cancellation. Refresh on conflict, respect Retry-After on throttling, and retry transient errors with bounded backoff and the same ID. Stop on authentication failure and alert support. After uncertain writes reconcile by source ID. Escalate exhausted deliveries to staff.

**Contract examples required from Fleet.** One-way success, return with one rejected leg, expired quote, changed fare, duplicate create after timeout, delayed pickup, reassignment, follow-up reply, cancellation with fee and a correction after payment. For each include request, response, callback order and expected final state.

## 4. Hotel screens and permissions

Rename Haven Dispatch to Transportation Requests. Reuse the workload cards, Inbox, mobile Focus, itinerary and Haven Today links. Count pickup legs for today in Manila and label counts accordingly. Show separate delivery, Fleet ride, follow-up and billing states. A stale update is a warning. Only Fleet can declare the trip delayed, started or completed.

- Guest sees own trips, quote review, per-leg timeline, last update, safe driver and tracking information, change/cancel request and folio. Keep current assignment, consent, expiry and ownership safeguards. Never expose internal notes.
- Front Desk creates on behalf of guests, monitors today's pickups, awaiting confirmation, in transit and needs attention. Show Fleet reference, last sync, ETA when supplied, responsible staff and next action. Allow follow-up, controlled retry, request changes, notify guest and confirm agreed fare.
- Manager reviews exceptions and escalates. Owner stays read-only. Accounting handles adjustments and reversals. Enforce permissions on server and database paths. No hotel role sets Fleet prices or trip status.
- Start with proposed configurable alerts for no receipt after 15 minutes, no assignment 30 minutes before pickup and pickup time passed without progress. Agree thresholds with Fleet. Suppress duplicate alerts, close on relevant updates and show unresolved items at shift handoff.
- Follow-up example: guest waiting → staff selects leg and requests ETA → record queued, delivered, replied and resolved timestamps → staff sends guest-safe summary. Keep an owner and next follow-up due time. If messaging is unavailable, log a call using the approved Fleet contact and mark it manual. Never label a local note as delivered.
- Cancel locally only before any outbound booking attempt, atomically stopping queued work. After an attempt, reconcile and request cancellation from Fleet. Keep original booking until confirmed. Apply this to stay cancellation too. For a change, retain the original details pending acceptance. Surface declined changes, fees and already-started rides to staff.

## 5. Billing and persistence

Reuse [confirmed fare posting](../../supabase/migrations/20261120030000_confirmed_transportation_folio_fares.sql). Keep guest acceptance separate from Front Desk posting. A callback alone never charges the guest.

| Condition | Hotel action |
|---|---|
| All required legs priced, accepted, hotel-collected, eligible stay | Show breakdown and total. Front Desk confirms current revision through post_confirmed_fleet_fare. Preserve atomic single posting. |
| Missing leg, uncertain charge, changed price or stale revision | Block posting. Refresh, obtain renewed agreement when needed and reconcile affected legs. |
| Partially cancelled return or fee-only case | Send to Accounting until an approved revised set of billable legs exists. Never silently drop a leg or bill the original total. |
| Zero fare or Fleet collected | Record outcome without positive folio charge. |
| Corrected after posting, refunded, disputed or received after checkout | Accounting reviews linked adjustment or reversal. Preserve original posting. Flag unresolved items before checkout. |

Extend existing request, leg links, outbox, inbox and audit records where possible. Persist fulfillment owner and contract version, quote history and acceptance, follow-up messages, command outcomes and reconciliation exceptions. Enforce unique external leg, operation and event identities. Use additive migrations only after live ledger verification. Keep service-role access on the server, redact contact details from logs and restrict retention of message content. No destructive history rewrite.

## 6. Implementation map and release checks

| Area | Starting points |
|---|---|
| Intake and consent | components/customer/transportation-request-form.tsx, lib/fleet-submission.ts, app/api/transportation/route.ts, website confirmation trigger and automatic delivery jobs |
| Contract and events | lib/fleet-contract.ts, lib/fleet-wire.ts, lib/fleet-delivery.ts, app/api/integrations/fleet/transport-status/route.ts |
| Work queues | lib/dispatch.ts, components/manager/transportation-panel.tsx, dispatch-itinerary.tsx, components/customer/transportation-request-list.tsx |
| Operational retirement | lib/permissions.ts, app/api/transportation/[id]/transition, staff_transition_transportation_request, components/catalog/transport-vehicle-types-panel.tsx and catalog API |
| Billing | app/api/transportation/[id]/fleet, get_transportation_fleet_fare and post_confirmed_fleet_fare |

1. Classify existing records before rollout. Leave attempted Fleet rides on their current identities. Preserve old local rides under restricted legacy handling until closed. Never forward historical guest details without permission. Disable new local writes at UI, API and RPC layers. Retire catalog editing after checking all callers.
2. Test domain mappings and permissions with Vitest. Exercise real database transactions for concurrent approval, cancellation versus delivery, duplicate callbacks, stale quotes, corrected fares and repeat posting. Run typecheck, touched-file ESLint, targeted tests, full npm test and npm run build.
3. Perform manual desktop and mobile QA for all three intake paths and roles. Run coordinated Fleet staging rides including outage recovery, no duplicate dispatch, return-leg failure, messaging, cancellation, tracking revocation and folio reconciliation. Compare Fleet references and amounts against Haven records.
4. Monitor unmatched references, delivery failures, stale legs, overdue replies and billing discrepancies. Pause new submissions on duplicate booking or charge, preserve callbacks and reconciliation, and review affected IDs. Roll back UI independently. Never reroute attempted rides into local dispatch.
5. Update SYSTEM.md, support runbook, guest copy and staff training when behavior ships. Release only after Fleet and Accounting sign-off on pilot evidence.

