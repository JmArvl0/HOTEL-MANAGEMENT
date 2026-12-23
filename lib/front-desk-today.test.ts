import { describe, expect, it } from "vitest";
import { buildFrontDeskToday, canReadFrontDeskToday, type TodaySource } from "./front-desk-today";

const today = "2026-12-15";
const stay = (over: Partial<TodaySource["reservations"][number]>): TodaySource["reservations"][number] => ({
  id: "RSV-1", confirmation_number: "HVN-1", guest_id: "GST-1", guest_name: "Ana Cruz", room_type: "Deluxe King", room_id: null, room_number: null,
  check_in: today, check_out: "2026-12-17", status: "confirmed", source: "Front Desk", payment_status: "unpaid", deposit_required: 0,
  expected_arrival: null, special_requests: null, request_options: [], ...over,
});
const room = (over: Partial<TodaySource["rooms"][number]>): TodaySource["rooms"][number] => ({ id: "RM-1", number: "101", type: "Deluxe King", status: "available", housekeeping: "clean", administratively_active: true, ...over });
const empty: TodaySource = { reservations: [], invoices: [], rooms: [], maintenance: [], flags: [], transfers: [] };
const build = (source: Partial<TodaySource>, money = true, now = "15:30") => buildFrontDeskToday({ ...empty, ...source }, { today, now, money, nowIso: "2026-12-15T07:30:00.000Z" });

describe("Front Desk today list", () => {
  it("is open to Front Desk and Managers only", () => {
    expect(canReadFrontDeskToday("front_desk")).toBe(true);
    expect(canReadFrontDeskToday("manager")).toBe(true);
    for (const role of ["owner", "admin", "housekeeping", "maintenance", "accounting", "guest"] as const) expect(canReadFrontDeskToday(role)).toBe(false);
  });

  it("puts the latest arrivals first and leaves on-time and checked-in stays out of the late count", () => {
    const result = build({ reservations: [
      stay({ id: "A", expected_arrival: "14:00" }),
      stay({ id: "B", expected_arrival: "12:10" }),
      stay({ id: "C", expected_arrival: "18:00" }),
      stay({ id: "D", expected_arrival: null }),
      stay({ id: "E", status: "checked_in", expected_arrival: "09:00", room_id: "RM-9" }),
    ] });
    expect(result.arrivals.map(row => [row.id, row.minutesLate])).toEqual([["B", 200], ["A", 90], ["C", 0], ["D", 0]]);
  });

  it("shows amounts owed and unpaid website deposits to Front Desk only", () => {
    const source = { reservations: [
      stay({ id: "A" }), stay({ id: "B", source: "Website", deposit_required: 1500, payment_status: "unpaid" }),
      stay({ id: "C", source: "Website", deposit_required: 1500, payment_status: "partial" }),
    ], invoices: [{ reservation_id: "A", balance: "3200.50" }, { reservation_id: "C", balance: 0 }] };
    const desk = build(source);
    expect(desk.arrivals.map(row => [row.id, row.balance, row.depositDue])).toEqual([["A", 3200.5, false], ["B", null, true], ["C", 0, false]]);
    const manager = build(source, false);
    expect(manager.money).toBe(false);
    expect(manager.arrivals.every(row => row.balance === null && !row.depositDue)).toBe(true);
  });

  it("keeps a missing balance unknown and distinguishes assigned rooms from ready rooms", () => {
    const result = build({
      reservations: [stay({ room_id: "RM-1" }), stay({ id: "A", room_id: "RM-2" })],
      rooms: [room({ housekeeping: "inspection" }), room({ id: "RM-2" })],
      invoices: [{ reservation_id: "RSV-1", balance: null }, { reservation_id: "A", balance: "invalid" }],
    });
    expect(result.arrivals.find(row => row.id === "RSV-1")).toMatchObject({ hasRoom: true, roomReady: false, balance: null });
    expect(result.arrivals.find(row => row.id === "A")).toMatchObject({ roomReady: true, balance: null });
  });

  it("marks an arrival on a blocked room and lists every booking whose room needs replacing", () => {
    const result = build({
      reservations: [stay({ room_id: "RM-1" })], rooms: [room({ status: "maintenance" })],
      maintenance: [{ room_id: "RM-1", room_number: "101", status: "open", serviceability_impact: "blocked" }],
      onBlockedRooms: [
        { id: "LATER", confirmation_number: "HVN-9", guest_name: null, room_id: "RM-1", check_in: "2026-12-20" },
        { id: "RSV-1", confirmation_number: "HVN-1", guest_name: "Ana Cruz", room_id: "RM-1", check_in: today },
      ],
    });
    expect(result.arrivals[0]).toMatchObject({ hasRoom: true, roomReady: false, roomBlocked: true });
    expect(result.replaceRooms).toEqual([
      { id: "RSV-1", reference: "HVN-1", guestName: "Ana Cruz", roomNumber: "101", checkIn: today },
      { id: "LATER", reference: "HVN-9", guestName: "Guest", roomNumber: "101", checkIn: "2026-12-20" },
    ]);
  });

  it("lists active flags, guest notes and requests without restricted notes or expired flags", () => {
    const result = build({
      reservations: [stay({ special_requests: "  Late check-in, quiet room ", request_options: ["extra_pillow", "airport_pickup"] })],
      flags: [
        { guest_id: "GST-1", flag_type: "vip", instructions: "Welcome amenity", expires_at: null },
        { guest_id: "GST-1", flag_type: "do_not_rent", instructions: null, expires_at: "2027-01-01T00:00:00+00:00" },
        { guest_id: "GST-1", flag_type: "accessibility", instructions: "Ground floor", expires_at: "2026-12-01T00:00:00+00:00" },
        { guest_id: "GST-2", flag_type: "vip", instructions: null, expires_at: null },
      ],
    });
    const [arrival] = result.arrivals;
    expect(arrival.flags).toEqual([{ type: "do_not_rent", instructions: null }, { type: "vip", instructions: "Welcome amenity" }]);
    expect(arrival.notes).toBe("Late check-in, quiet room");
    expect(arrival.requests).toEqual(["extra pillow", "airport pickup"]);
    expect(JSON.stringify(result)).not.toContain("restricted");
  });

  it("compares arrivals with ready rooms per room type", () => {
    const result = build({
      reservations: [
        stay({ id: "A" }), stay({ id: "B" }), stay({ id: "C", room_type: "Family Suite" }),
        stay({ id: "IN", status: "checked_in", room_id: "RM-5", check_out: "2026-12-18" }),
      ],
      rooms: [
        room({ id: "RM-1" }), room({ id: "RM-2", housekeeping: "dirty" }), room({ id: "RM-3", housekeeping: "inspection" }),
        room({ id: "RM-4", administratively_active: false }), room({ id: "RM-5" }), room({ id: "RM-6", number: "106" }),
        room({ id: "RM-7", type: "Family Suite", number: "201" }), room({ id: "RM-8", type: "Family Suite", number: "202" }),
      ],
      maintenance: [{ room_id: "RM-6", room_number: "106", status: "open", serviceability_impact: "blocked" }],
    });
    expect(result.roomTypes).toEqual([
      { type: "Deluxe King", arrivals: 2, ready: 1, preparing: 2 },
      { type: "Family Suite", arrivals: 1, ready: 2, preparing: 0 },
    ]);
  });

  it("lists stays still to check out, overdue first, then by amount owed", () => {
    const result = build({
      reservations: [
        stay({ id: "A", status: "checked_in", check_in: "2026-12-13", check_out: today, room_id: "RM-1" }),
        stay({ id: "B", status: "checked_in", check_in: "2026-12-12", check_out: today, room_number: "102" }),
        stay({ id: "C", status: "checked_in", check_in: "2026-12-10", check_out: "2026-12-14" }),
        stay({ id: "D", status: "checked_in", check_in: "2026-12-14", check_out: "2026-12-16" }),
      ],
      rooms: [room({ id: "RM-1", number: "101" })],
      invoices: [{ reservation_id: "B", balance: 900 }, { reservation_id: "A", balance: -50 }],
    });
    expect(result.departures.map(row => [row.id, row.overdue, row.balance, row.roomNumber])).toEqual([
      ["C", true, null, null], ["B", false, 900, "102"], ["A", false, 0, "101"],
    ]);
  });

  it("splits round trips into today's legs and keeps the guest name", () => {
    const trip = { id: "T1", reservation_id: "RSV-1", service_type: "ROUND_TRIP", pickup_location: "NAIA Terminal 3", dropoff_location: "Haven Hotel", pickup_date: today, pickup_time: "16:00",
      return_location: "Terminal 1", return_date: today, return_time: "19:30", passenger_count: 2, status: "SCHEDULED", driver_name: null };
    const result = build({ reservations: [stay({})], transfers: [trip, { ...trip, id: "T2", service_type: "DROPOFF", pickup_date: "2026-12-16" }] });
    expect(result.transfers).toEqual([
      expect.objectContaining({ id: "T1:out", kind: "pickup", time: "16:00", passengers: 2 }),
      expect.objectContaining({ id: "T1:return", kind: "return", time: "19:30", from: "Haven Hotel", to: "Terminal 1", guestName: "Ana Cruz" }),
    ]);
    expect(build({ transfers: null }).transfers).toBeNull();
  });
});
