import { describe, expect, it } from "vitest";
import { dispatchStatus, dispatchBoard, dispatchRide, dispatchRows, hotelClock, nextOperation, type StaffTrip } from "./dispatch";

const today = "2026-12-21";
const clock = hotelClock(new Date("2026-12-20T16:15:00Z"));
const trip: StaffTrip = {
  id: "A", reservation_id: "R", service_type: "ROUND_TRIP", pickup_date: today, pickup_time: "00:05:00",
  pickup_location: "Terminal 1", dropoff_location: "Haven", return_date: today, return_time: "01:15:00",
  return_location: "Terminal 3", passenger_count: 2, special_instructions: null, status: "ASSIGNED",
  driver_name: "Test driver", fare_amount: 0, staff_notes: "Private", customer_visible_notes: null,
  cancellation_reason: null, completed_at: null, version: 1, created_at: "2026-12-18",
};
const ride = (changes: Partial<StaffTrip> = {}) => dispatchRide({ ...trip, ...changes });

describe("Haven Dispatch", () => {
  it("counts open requests once, but computes next-hour workload and focus per leg in Manila", () => {
    expect(clock).toEqual({ today, now: "00:15" });
    const board = dispatchBoard([ride(), ride({ id: "B", status: "CANCELLED" })], clock);
    expect(board).toMatchObject({ counts: { today: 1, history: 1 }, movements: 2, nextHour: 1 });
    expect(dispatchRows(board, "today", "all", "")[0]).toMatchObject({
      group: "Next hour", leg: { id: "A:return", from: "Haven", to: "Terminal 3" },
    });
    expect(dispatchRows(board, "today", "all", "", "A:out")[0]).toMatchObject({
      group: "Needs attention", late: true, leg: { from: "Terminal 1", to: "Haven" },
    });
  });

  it("separates Fleet exceptions, local work and active trips, and filters only searchable fields", () => {
    const fleet = ride({ id: "B", status: "SCHEDULED", fleetManaged: true, fleetAttention: true });
    const board = dispatchBoard([ride({ status: "IN_PROGRESS" }), fleet, ride({ id: "C", status: "SCHEDULED" })], clock);
    expect(board).toMatchObject({ unassigned: 1, counts: { planning: 1, road: 1, fleet: 1 } });
    expect(nextOperation(fleet.trip)).toBeUndefined();
    expect(dispatchRows(board, "road", "ROUND_TRIP", " DRIVER ")).toHaveLength(1);
    expect(dispatchRows(board, "planning", "PICKUP", "")).toHaveLength(0);
    expect(dispatchRows(board, "all", "all", "private")).toHaveLength(0);
  });

  it("counts Fleet transit separately from delivery acceptance and follows the active leg", () => {
    const accepted = { fleetManaged: true, fleetAccepted: true };
    const board = dispatchBoard([ride(accepted), ride({ id: "B", ...accepted, rideUpdates: [
      { leg: "OUTBOUND", status: "IN_TRANSIT" },
    ] })], clock);
    expect(board.counts.road).toBe(1);
    expect(dispatchRows(board, "road", "all", "")[0].leg.id).toBe("B:out");
  });

  it("keeps tomorrow’s return in Upcoming when the pickup is today", () => {
    const board = dispatchBoard([ride({ return_date: "2026-12-22" })], clock);
    expect(dispatchRows(board, "upcoming", "all", "Terminal 3")[0].leg.id).toBe("A:return");
    expect(dispatchRows(board, "today", "all", "")[0].leg.id).toBe("A:out");
  });
});

it("distinguishes a receipt from confirmation and focuses the unresolved leg", () => {
  const received = { ...trip, fleetManaged: true, fleetAccepted: true };
  expect(dispatchStatus(received)).toBe("Received by Fleet");
  const board = dispatchBoard([ride({ ...received, fleetAttention: true, fleetLegs: [
    { leg: "OUTBOUND", delivery: "received", status: "RECEIVED", reconciliation: "past_pickup" },
    { leg: "RETURN", delivery: "received", status: "SCHEDULED", reconciliation: null },
  ] })], clock);
  expect(dispatchRows(board, "fleet", "all", "")[0].leg.id).toBe("A:out");
});

it("focuses the open return follow-up and removes resolved threads from the filter", () => {
  const escalation = { action: "ESCALATED" as const, recorded_at: "2026-12-21T00:00:00Z", event_id: "x", next_follow_up_at: null };
  const back = { leg: "RETURN" as const, reference: "FLEET51", latest: escalation, delivery: "received" as const, status: null, reconciliation: null };
  const board = dispatchBoard([ride({ fleetLegs: [back] }), ride({ id: "B", fleetLegs: [
    { ...back, latest: { ...escalation, action: "RESOLVED" } },
  ] })], clock);
  expect(board.counts.followups).toBe(1);
  expect(dispatchRows(board, "followups", "all", "fleet51").map(row => row.leg.id)).toEqual(["A:return"]);
});

it("counts a Fleet receipt once, focuses the pending return and excludes exceptions", () => {
  const back = { leg: "RETURN" as const, delivery: "received" as const, status: "RECEIVED" as const, reconciliation: null };
  const board = dispatchBoard([
    ride({ fleetManaged: true, fleetLegs: [back] }),
    ride({ id: "B", fleetManaged: true, fleetAttention: true, fleetLegs: [{ ...back, reconciliation: "past_pickup" }] }),
    ride({ id: "C", fleetManaged: true, fleetLegs: [{ ...back, status: "ASSIGNED" }] }),
    ride({ id: "D", fleetManaged: true, status: "CANCELLED", fleetLegs: [back] }),
  ], clock);
  expect(board.counts.waiting).toBe(1);
  expect(dispatchRows(board, "waiting", "all", "").map(row => row.leg.id)).toEqual(["A:return"]);
});
