import { describe, expect, it } from "vitest";
import { staffFleetSummary } from "./transportation-monitoring";
import type { FleetGuestUpdate } from "./transportation";

const trip = { status: "REQUESTED" as const, pickup_date: "2026-12-19", return_date: null, service_type: "PICKUP" };
const sent = { state: "SENT", attempts: 1, auto_dispatch: true };
const link: FleetGuestUpdate = { leg: "OUTBOUND", needs_review: false, partner_status: "RECEIVED", fleet_transport_outbox: sent };
const today = "2026-12-21";

describe("hotel transportation monitoring", () => {
  it.each([true, false])("flags a past receipt without treating it as completion (automatic %s)", auto_dispatch => {
    const summary = staffFleetSummary(trip, [{ ...link, fleet_transport_outbox: [{ ...sent, auto_dispatch }] }], today);
    expect(summary).toMatchObject({ fleetManaged: auto_dispatch, fleetDispatched: true, fleetAttention: true,
      fleetLegs: [{ delivery: "received", status: "RECEIVED", reconciliation: "past_pickup" }] });
  });
  it("keeps pending local preparations out of Fleet and ignores closed trips", () => {
    expect(staffFleetSummary(trip, [{ ...link, fleet_transport_outbox: { attempts: 0 } }], today).fleetLegs).toEqual([]);
    expect(staffFleetSummary({ ...trip, status: "CANCELLED" }, [link], today).fleetAttention).toBe(false);
    expect(staffFleetSummary(trip, [link], trip.pickup_date).fleetAttention).toBe(false);
  });
  it("separates completed outbound from a missing or rejected return", () => {
    const round = { ...trip, service_type: "ROUND_TRIP", return_date: "2026-12-22" };
    const out = { ...link, partner_status: "COMPLETED" };
    expect(staffFleetSummary(round, [out], today)).toMatchObject({ fleetAccepted: false,
      fleetLegs: [{ reconciliation: null }, { reconciliation: "delivery" }] });
    const back = { ...link, leg: "RETURN" as const, partner_status: "REJECTED" };
    expect(staffFleetSummary(round, [back, out], today).fleetLegs[1].reconciliation).toBe("declined");
  });
  it("withholds disputed updates and does not leak delivery internals", () => {
    const summary = staffFleetSummary(trip, [{ ...link, needs_review: true }], today);
    expect(summary.rideUpdates).toEqual([]);
    expect(summary.fleetLegs).toEqual([{ leg: "OUTBOUND", linked: true, delivery: "review", status: null, reconciliation: "delivery" }]);
  });
});
