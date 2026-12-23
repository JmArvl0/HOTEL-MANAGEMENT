# Transportation phase 0 review, 21 December 2026

Internal only. Share the [Fleet PDF](../integrations/Haven-Fleet-API-Requirements.pdf) or [editable handoff](../integrations/Haven-Fleet-API-Requirements.docx) separately. [Implementation plan](transportation-fleet.md).

## Inventory and disposition

Read-only service-role aggregate from the configured database. All 4 of 4 requests had confirmed stays, pickup dates before 20 December, one outbound leg, delivery SENT, Fleet RECEIVED, no review flag and no posted fare timestamp. No local-only request was present. Environment and test versus real ride classification remain unverified.

| Hotel state | Count | Automatic dispatch | Attempts per leg | Disposition |
|---|---:|---|---:|---|
| REQUESTED | 3 | Yes | 1 | Retain original IDs and reconcile individually |
| REVIEWED | 1 | No | 2 | Retain IDs and verify both attempts resolve to one booking |

Front Desk owns the exception queue. Fleet must verify final state and booking identity per leg through an approved private channel. Check for test fixtures, missed callbacks and actual service. Accounting checks fare evidence and folio before any recovery. No automatic resend, closure or billing. Repeat inventory immediately before cutover.

## Outstanding approvals

- [ ] Fleet engineering returns capability matrix, routes, sample exchanges, staging date, owner and dispatch commitment status. Confirm quote expiry, fees, availability and partial round trips.
- [ ] Haven and Fleet agree on a versioned extension. The strict v2 schemas in lib/fleet-wire.ts reject extra fields. Keep current create and status payloads isolated. Review website confirmation trigger and retry workers before switching to quote-first.
- [ ] Front Desk and Fleet agree on response targets, escalation contact, cancellation windows and fallback calls.
- [ ] Accounting and Fleet approve collection party, posting time, corrections and settlement. Hotel collection without markup remains a proposal.
- [ ] Resolve each outstanding leg or document an approved carryover. Record partner and Accounting sign-off before closing Phase 0. Joint staging verification remains a rollout gate.
