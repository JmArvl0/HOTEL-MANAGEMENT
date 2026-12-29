import { beforeEach, describe, expect, it, vi } from "vitest";

const email = vi.hoisted(() => vi.fn(async () => "sent"));
vi.mock("@/lib/guest-email-delivery", () => ({ deliverGuestEmail: email }));

import { existsSync } from "node:fs";
import { currentLeg, rideGroup } from "@/components/customer/transportation-request-list";
import { placeFromText, project, RIDE_PLATES, rideScene, roadBetween } from "@/lib/ride-map";
import { noticeId, runRideReminders, syncRideNotices } from "@/lib/ride-notices";
import { hotelInstant, pickupTiming, rideCopy, rideSignature, rideStage, rideSteps } from "@/lib/ride-progress";
import { legProgress } from "@/lib/ride-progress-server";
import type { CustomerTransportationRequest } from "@/lib/transportation-display";

const hotel = { lat: 14.5826446, lng: 120.9786887 };
const pickup = Date.parse("2026-12-22T18:30:00+08:00");
const minutes = (count: number) => count * 60_000;

type Row = Record<string, unknown>;
/** Small stand-in for the three tables the notices read and the one they write. */
function fakeClient(trip: Row, inbox: Row[] = []) {
  const notices = new Map<string, Row>();
  const from = (table: string) => {
    const result = table === "fleet_transport_inbox" ? { data: inbox, error: null } : { data: [trip], error: null };
    const query: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve(result).then(done) };
    for (const name of ["select", "eq", "in", "not", "or", "order", "limit"]) query[name] = () => query;
    query.maybeSingle = async () => ({ data: table === "fleet_transport_links" ? { request_id: trip.id } : trip, error: null });
    query.upsert = (row: Row) => ({ select: async () => {
      if (notices.has(row.id as string)) return { data: [], error: null };
      notices.set(row.id as string, row); return { data: [{ id: row.id }], error: null };
    } });
    return query;
  };
  return { client: { from } as never, notices };
}
const link = (over: Row = {}) => ({ id: "link-1", leg: "OUTBOUND", partner_status: "ASSIGNED", needs_review: false,
  guest_safety: { assignment_reference: "a1", driver: { name: "Ramon Cruz" }, vehicle: { plate_number: "NDH 4821", description: "White Toyota Innova" } }, ...over });
const trip = (over: Row = {}) => ({ id: "trip-1", status: "REQUESTED", service_type: "PICKUP", pickup_location: "NAIA Terminal 3", dropoff_location: "Haven",
  pickup_date: "2026-12-22", pickup_time: "18:30:00", return_date: null, return_time: null,
  reservations: { user_id: "guest-1", guest_email: "guest@example.test", status: "confirmed" }, fleet_transport_links: [link()], ...over });

describe("ride stages", () => {
  it("follows Fleet per leg, and a closed request wins", () => {
    const rideUpdates = [{ leg: "OUTBOUND" as const, status: "COMPLETED" as const }, { leg: "RETURN" as const, status: "ASSIGNED" as const }];
    expect(rideStage({ status: "REQUESTED", rideUpdates }, "OUTBOUND")).toBe("completed");
    expect(rideStage({ status: "REQUESTED", rideUpdates }, "RETURN")).toBe("assigned");
    expect(rideStage({ status: "CANCELLED", rideUpdates }, "RETURN")).toBe("cancelled");
    expect(rideStage({ status: "ASSIGNED", rideUpdates: [] }, "OUTBOUND")).toBe("assigned");
  });
  it("groups by the legs, so a finished Fleet ride is not listed as active", () => {
    const request = { status: "REQUESTED", service_type: "ROUND_TRIP", rideUpdates: [{ leg: "OUTBOUND", status: "COMPLETED" }, { leg: "RETURN", status: "SCHEDULED" }] } as unknown as CustomerTransportationRequest;
    expect([rideGroup(request), currentLeg(request)]).toEqual(["active", "RETURN"]);
    expect(rideGroup({ ...request, service_type: "PICKUP" })).toBe("completed");
  });
  it("marks a pickup soon or late only for a booked ride", () => {
    expect(hotelInstant("2026-12-22", "18:30:00")).toBe(pickup);
    expect(pickupTiming("assigned", pickup, pickup - minutes(41))).toBeNull();
    expect(pickupTiming("assigned", pickup, pickup - minutes(30))).toBe("soon");
    expect(pickupTiming("assigned", pickup, pickup + minutes(11))).toBe("late");
    expect(pickupTiming("started", pickup, pickup + minutes(11))).toBeNull();
    expect(pickupTiming("requested", pickup, pickup - minutes(5))).toBeNull();
  });
  it("shows Booked only when Fleet or the hotel scheduled the ride first", () => {
    const stages = (...args: Parameters<typeof rideSteps>) => rideSteps(...args).map(step => step.stage);
    expect(stages("requested", {})).toEqual(["requested", "assigned", "started", "completed"]);
    expect(stages("assigned", { assigned: "t1" })).not.toContain("accepted");
    expect(stages("accepted", {})).toContain("accepted");
    expect(stages("started", { accepted: "t1" })).toContain("accepted");
  });
  it("never claims the guest was picked up", () => {
    const copy = rideCopy({ stage: "started", timing: null, minutes: 0, driver: "Ramon Cruz", toHotel: true });
    expect(`${copy.title} ${copy.text}`).not.toMatch(/picked up/i);
  });
  it("keeps the first time per status and the newest confirmed pickup", () => {
    const event = (version: number, status: string, at: string, confirmed: string | null) => ({ link_id: "l", payload: { request_version: version, status, occurred_at: at, wire_snapshot: { confirmed_pickup_datetime: confirmed } } });
    expect(legProgress("OUTBOUND", [event(3, "ASSIGNED", "t3", "p2"), event(1, "SCHEDULED", "t1", "p1"), event(2, "ASSIGNED", "t2", "p1")]))
      .toEqual({ leg: "OUTBOUND", times: { accepted: "t1", assigned: "t2" }, confirmedPickup: "p2" });
  });
  it("shows Picked up only when Fleet reported it, and says so only then", () => {
    const stages = (...args: Parameters<typeof rideSteps>) => rideSteps(...args).map(step => step.stage);
    expect(stages("started", { started: "t" })).not.toContain("pickedUp");
    expect(stages("completed", { completed: "t" })).not.toContain("pickedUp");
    expect(stages("pickedUp", {})).toEqual(["requested", "assigned", "started", "pickedUp", "completed"]);
    expect(rideStage({ status: "REQUESTED", rideUpdates: [{ leg: "OUTBOUND", status: "PICKED_UP" }] }, "OUTBOUND")).toBe("pickedUp");
    expect(rideCopy({ stage: "pickedUp", timing: null, minutes: 0, driver: null, toHotel: true }).title).toBe("You’re on your way");
  });
  it("restarts the driver steps when Fleet loses the driver, until the next one", () => {
    const event = (version: number, status: string, confirmed = "2026-12-22T10:30:00Z") => ({ link_id: "l", payload: { request_version: version, status, occurred_at: `t${version}`, wire_snapshot: { confirmed_pickup_datetime: confirmed } } });
    const lost = [event(1, "ASSIGNED"), event(2, "IN_TRANSIT"), event(3, "SCHEDULED"), event(4, "SCHEDULED")];
    expect(legProgress("OUTBOUND", lost)).toMatchObject({ times: {}, waitingSince: 3 });
    const found = legProgress("OUTBOUND", [...lost, event(5, "ASSIGNED", "2026-12-22T11:00:00Z")]);
    expect(found.times).toEqual({ assigned: "t5" }); expect(found.waitingSince).toBeUndefined(); expect(found.movedAt).toBe(5);
    expect(rideCopy({ stage: "accepted", timing: null, minutes: 0, driver: null, toHotel: true, waiting: true }).title).toMatch(/new driver/);
    expect(rideCopy({ stage: "accepted", timing: "soon", minutes: 20, driver: null, toHotel: true, waiting: true })).toMatchObject({ title: "20 minutes to pickup", text: expect.stringMatching(/new driver/) });
    // The same moment written another way is not a new pickup time.
    expect(legProgress("OUTBOUND", [event(1, "ASSIGNED"), event(2, "ASSIGNED", "2026-12-22T18:30:00+08:00")]).movedAt).toBeUndefined();
  });
  it("gives the same signature whatever order the legs arrive in", () => {
    const a = { leg: "OUTBOUND", partner_status: "ASSIGNED", partner_version: 2, needs_review: false }, b = { ...a, leg: "RETURN" };
    expect(rideSignature("REQUESTED", 1, [a, b])).toBe(rideSignature("REQUESTED", 1, [b, a]));
    expect(rideSignature("REQUESTED", 1, [a])).not.toBe(rideSignature("REQUESTED", 1, [{ ...a, partner_version: 3 }]));
  });
});

describe("ride map", () => {
  it("locates only named NAIA terminals and dropped pins", () => {
    expect(placeFromText("NAIA Terminal 3, Pasay City")).not.toBeNull();
    expect(placeFromText("Airport T1 arrivals")).not.toBeNull();
    expect(placeFromText("14.560000, 121.010000")).toEqual({ lat: 14.56, lng: 121.01 });
    for (const text of ["Terminal 3, Cubao bus station", "SM North EDSA, Quezon City", "NAIA", "95.123, 121.010"]) expect(placeFromText(text), text).toBeNull();
  });
  it("draws a road only between places it knows", () => {
    const from = placeFromText("NAIA Terminal 3");
    expect(roadBetween({ from, to: hotel })!.length).toBeGreaterThan(20);
    expect(roadBetween({ from: hotel, to: from })![0].lat).toBeCloseTo(hotel.lat, 2);
    expect(roadBetween({ from, to: { lat: 14.6, lng: 121.05 } })).toBeNull();
    expect(roadBetween({ from: null, to: hotel })).toBeNull();
  });
  it("shows no map when no stored picture covers the ride, and ships every picture", () => {
    expect(rideScene({ from: null, to: { lat: 10.3, lng: 123.9 } }, "trip", false)).toBeNull();
    expect(rideScene({ from: placeFromText("NAIA Terminal 3"), to: hotel }, "from", false)!.plate.id).toBe("naia-3");
    const plate = RIDE_PLATES.metro;
    expect(project(plate, { lng: plate.center[0], lat: plate.center[1] })).toEqual([plate.w / 2, plate.h / 2]);
    for (const id of Object.keys(RIDE_PLATES)) for (const theme of ["light", "dark"]) expect(existsSync(`public/ride-maps/${id}-${theme}.webp`)).toBe(true);
  });
});

describe("ride notices", () => {
  beforeEach(() => email.mockClear());
  const early = pickup - minutes(180);

  it("tells the guest once per event, even when Fleet repeats it", async () => {
    const { client, notices } = fakeClient(trip());
    expect(await syncRideNotices(client, { externalRequestId: "x" }, early)).toBe(1);
    expect(await syncRideNotices(client, { externalRequestId: "x" }, early)).toBe(0);
    const [notice] = [...notices.values()];
    expect(notice).toMatchObject({ user_id: "guest-1", type: "transportation_scheduled", title: "Ramon Cruz will drive your ride", href: "/account/transportation?ride=trip-1" });
    expect(email).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(email.mock.calls)).not.toContain("NDH 4821");
  });
  it("announces a different driver as a new event", async () => {
    const fake = trip(); const { client, notices } = fakeClient(fake);
    await syncRideNotices(client, { requestId: "trip-1" }, early);
    fake.fleet_transport_links = [link({ guest_safety: { assignment_reference: "a2", driver: { name: "Lito Reyes" }, vehicle: { plate_number: "ABC 1234", description: null } } })];
    await syncRideNotices(client, { requestId: "trip-1" }, early);
    expect([...notices.values()].map(row => row.title)).toEqual(["Ramon Cruz will drive your ride", "Lito Reyes will drive your ride"]);
  });
  it("tells the guest about a lost driver, the next driver and a moved pickup, once each", async () => {
    const event = (version: number, status: string, at: string) => ({ link_id: "link-1", payload: { request_version: version, status, occurred_at: "t", wire_snapshot: { confirmed_pickup_datetime: at } } });
    const inbox = [event(2, "ASSIGNED", "2026-12-22T10:30:00Z"), event(3, "SCHEDULED", "2026-12-22T10:30:00Z")];
    const fake = trip({ fleet_transport_links: [link({ partner_status: "SCHEDULED", guest_safety: null })] });
    const { client, notices } = fakeClient(fake, inbox);
    await syncRideNotices(client, { requestId: "trip-1" }, early); await syncRideNotices(client, { requestId: "trip-1" }, early);
    expect([...notices.values()].map(row => row.title)).toEqual(["We’re finding a new driver for your ride"]);
    inbox.push(event(4, "ASSIGNED", "2026-12-22T11:00:00Z")); fake.fleet_transport_links = [link()];
    await syncRideNotices(client, { requestId: "trip-1" }, early); await syncRideNotices(client, { requestId: "trip-1" }, early);
    expect([...notices.values()].slice(1).map(row => row.title)).toEqual(["Ramon Cruz will drive your ride", expect.stringMatching(/^New pickup time: .*7:00/)]);
  });
  it("still tells a guest who already checked out about the departure ride", async () => {
    const { client, notices } = fakeClient(trip({ reservations: { user_id: "guest-1", guest_email: null, status: "checked_out" }, fleet_transport_links: [link({ partner_status: "PICKED_UP" })] }));
    await syncRideNotices(client, { requestId: "trip-1" }, early);
    expect([...notices.values()].map(row => row.title)).toEqual(["You’ve been picked up"]);
  });
  it("reminds once before pickup, and again only when the pickup moves", async () => {
    const event = { link_id: "link-1", payload: { request_version: 2, status: "ASSIGNED", occurred_at: "t", wire_snapshot: { confirmed_pickup_datetime: "2026-12-22T10:30:00Z" } } };
    const { client, notices } = fakeClient(trip(), [event]);
    await runRideReminders(client, pickup - minutes(90)); expect(notices.size).toBe(1);
    await runRideReminders(client, pickup - minutes(30)); await runRideReminders(client, pickup - minutes(20));
    expect(notices.size).toBe(2);
    expect([...notices.values()][1].detail).toContain("NDH 4821");
    event.payload.wire_snapshot.confirmed_pickup_datetime = "2026-12-22T11:00:00Z";
    await runRideReminders(client, pickup); expect(notices.size).toBe(3);
    await runRideReminders(client, pickup + minutes(60)); expect(notices.size).toBe(3);
  });
  it("reminds for a hotel-run ride without repeating the staff notice", async () => {
    const { client, notices } = fakeClient(trip({ status: "SCHEDULED", fleet_transport_links: [] }));
    await runRideReminders(client, early); expect(notices.size).toBe(0);
    await runRideReminders(client, pickup - minutes(20)); expect(notices.size).toBe(1);
  });
  it.each([["needs review", trip({ fleet_transport_links: [link({ needs_review: true })] })], ["closed request", trip({ status: "CANCELLED" })],
    ["cancelled stay", trip({ reservations: { user_id: "guest-1", guest_email: null, status: "cancelled" } })], ["just received", trip({ fleet_transport_links: [link({ partner_status: "RECEIVED" })] })]])("stays quiet: %s", async (_name, row) => {
    const { client, notices } = fakeClient(row);
    await syncRideNotices(client, { requestId: "trip-1" }, pickup - minutes(20));
    expect(notices.size).toBe(0);
  });
  it("never throws at Fleet when the lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(syncRideNotices({ from: () => { throw new Error("down"); } } as never, { requestId: "trip-1" })).resolves.toBe(0);
  });
  it("uses valid, separate ids per leg", () => {
    expect(noticeId("trip-1", "OUTBOUND", "accepted")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(noticeId("trip-1", "OUTBOUND", "accepted")).not.toBe(noticeId("trip-1", "RETURN", "accepted"));
  });
});
