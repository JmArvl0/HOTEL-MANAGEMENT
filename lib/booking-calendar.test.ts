import { describe, expect, it } from "vitest";
import { buildNightCalendar, calendarQuerySchema } from "@/lib/booking-calendar";
import type { RatePlan } from "@/lib/rate-plans";
import type { ActiveHoldRow } from "@/lib/booking";
import type { StayRuleTerms } from "@/lib/stay-rules";

const types = [
  { id: "t1", name: "Garden Twin", max_guests: 2, base_rate: 5800 },
  { id: "t2", name: "Ocean Suite", max_guests: 4, base_rate: 9800 },
];
const rooms = [
  { id: "r1", type: "Garden Twin", status: "available", housekeeping: "clean" },
  { id: "r2", type: "Ocean Suite", status: "available", housekeeping: "clean" },
];
const now = "2027-01-01T00:00:00Z";
const base = { start: "2027-01-08", days: 3, now, types, plans: [] as RatePlan[] };

describe("stay picker nights", () => {
  it("gives the cheapest free type per night and counts free rooms", () => {
    const nights = buildNightCalendar({ ...base, guests: 2, rows: { rooms, reservations: [
      { room_type: "Garden Twin", check_in: "2027-01-09", check_out: "2027-01-10", status: "confirmed" },
    ], holds: [] } });
    expect(nights).toEqual([
      { date: "2027-01-08", available: 2, from: 5800 },
      { date: "2027-01-09", available: 1, from: 9800 },
      { date: "2027-01-10", available: 2, from: 5800 },
    ]);
  });

  it("only counts room types that fit the party", () => {
    const nights = buildNightCalendar({ ...base, guests: 3, rows: { rooms, reservations: [], holds: [] } });
    expect(nights.every(night => night.available === 1 && night.from === 9800)).toBe(true);
  });

  it("marks a night full when every fitting room is taken or held", () => {
    const nights = buildNightCalendar({ ...base, guests: 3, rows: { rooms, reservations: [], holds: [
      { room_type: "Ocean Suite", check_in: "2027-01-08", check_out: "2027-01-09", status: "active", expires_at: "2027-01-02T00:00:00Z" },
    ] } });
    expect(nights[0]).toEqual({ date: "2027-01-08", available: 0, from: null });
    expect(nights[1].available).toBe(1);
  });

  it("uses an active rate plan for the nights it covers", () => {
    const plans: RatePlan[] = [{ id: "p1", room_type_id: "t1", name: "Weekend", start_date: "2027-01-09", end_date: "2027-01-09", days_of_week: 127, nightly_rate: 5200, status: "active" }];
    const nights = buildNightCalendar({ ...base, plans, guests: 2, rows: { rooms, reservations: [], holds: [] } });
    expect(nights.map(night => night.from)).toEqual([5800, 5200, 5800]);
  });

  describe("with stay rules", () => {
    const rule = (extra: Partial<StayRuleTerms>): StayRuleTerms => ({ kind: "min_stay", start_date: "2027-01-08", end_date: "2027-01-09", days_of_week: 127, room_type_ids: null, min_nights: 3, ...extra });
    const closed = (room_type_ids: string[] | null) => rule({ kind: "closed_to_arrival", min_nights: null, room_type_ids });
    const build = (rules: StayRuleTerms[], guests = 2, holds: ActiveHoldRow[] = []) => buildNightCalendar({ ...base, guests, rules, rows: { rooms, reservations: [], holds } });

    it("closes a date only when no free type that fits takes a check-in", () => {
      expect(build([closed(null)]).map(night => night.closed)).toEqual([true, true, undefined]);
      expect(build([closed(["t1"])])[0].closed).toBeUndefined();
      expect(build([closed(["t2"])], 3)[0].closed).toBe(true);
      const suiteTaken: ActiveHoldRow[] = [{ room_type: "Ocean Suite", check_in: "2027-01-08", check_out: "2027-01-09", status: "active", expires_at: "2027-01-02T00:00:00Z" }];
      expect(build([closed(["t1"])], 2, suiteTaken).map(night => night.closed)).toEqual([true, undefined, undefined]);
    });
    it("keeps sold out apart from closed", () => {
      const suiteTaken: ActiveHoldRow[] = [{ room_type: "Ocean Suite", check_in: "2027-01-08", check_out: "2027-01-09", status: "active", expires_at: "2027-01-02T00:00:00Z" }];
      expect(build([closed(null)], 3, suiteTaken)[0]).toEqual({ date: "2027-01-08", available: 0, from: null });
    });
    it("shows the lowest minimum among the types that fit", () => {
      expect(build([rule({}), rule({ min_nights: 5, room_type_ids: ["t2"] })]).map(night => night.minNights)).toEqual([3, 3, undefined]);
      expect(build([rule({}), rule({ min_nights: 5, room_type_ids: ["t2"] })], 4)[0].minNights).toBe(5);
      expect(build([rule({ room_type_ids: ["t1"] })])[0].minNights).toBeUndefined();
      expect(build([rule({ room_type_ids: ["t2"] }), closed(["t1"])])[0]).toMatchObject({ minNights: 3 });
    });
  });

  it("validates the query and caps the span", () => {
    expect(calendarQuerySchema.safeParse({ start: "2027-01-08", days: "42", guests: "2" }).success).toBe(true);
    expect(calendarQuerySchema.safeParse({ start: "2027-01-08", days: "90" }).success).toBe(false);
    expect(calendarQuerySchema.safeParse({ start: "Jan 8" }).success).toBe(false);
    expect(calendarQuerySchema.safeParse({ start: "2027-01-08", extra: "1" }).success).toBe(false);
  });
});
