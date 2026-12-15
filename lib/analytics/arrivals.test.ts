import { describe, expect, it } from "vitest";
import { expectedArrivals, lossRate, summarizeArrivals } from "./arrivals";
import { bookingHistory, type BookingRecord } from "./backtest";
import { forecastLongRange, indexPickups } from "./long-range";
import { isWeekendNight } from "./nights";
import type { ClosedPickup } from "./occupancy";
import { hotelMidnight, shiftDate, type ReservationLike } from "./types";

const TODAY = "2026-12-13";
/** Ten rooms held. One in ten is lost on weeknights and two in ten on weekends. Nothing new is sold. */
const history = (nights = 84, kept?: (night: string) => number | undefined): ClosedPickup[] =>
  Array.from({ length: nights }, (_, index) => shiftDate(TODAY, -index - 1)).flatMap(night => {
    const stayed = kept ? kept(night) : isWeekendNight(night) ? 8 : 9;
    return Array.from({ length: 94 }, (_, lead) => ({ night, lead, booked: 10, kept: stayed, occupied: stayed ?? 9 }));
  });
const held = (night: string, count: number): ReservationLike[] => Array.from({ length: count }, (_, index) =>
  ({ id: `${night}-${index}`, status: "confirmed", check_in: night, check_out: shiftDate(night, 1), created_at: "2026-10-01T00:00:00Z" }));

describe("expected arrivals", () => {
  it("gives the middle and where 8 in 10 similar nights should land", () => {
    expect(expectedArrivals(12, { rate: 0.1, nights: 24 })).toEqual({ booked: 12, expected: 11, low: 9, high: 12 });
    expect(expectedArrivals(12, { rate: 0, nights: 24 })).toEqual({ booked: 12, expected: 12, low: 12, high: 12 });
    expect(expectedArrivals(1, { rate: 1, nights: 24 })).toEqual({ booked: 1, expected: 0, low: 0, high: 0 });
  });

  it("needs enough nights and enough booked rooms", () => {
    const nights = (count: number, booked: number) => Array.from({ length: count }, () => Array.from({ length: 94 }, () => ({ night: "", lead: 0, booked, kept: booked, occupied: booked })));
    expect(lossRate(nights(7, 10), 10)).toBeNull();
    expect(lossRate(nights(10, 1), 10)).toBeNull();
    expect(lossRate(nights(8, 10), 10)).toEqual({ rate: 0, nights: 8 });
  });
});

describe("cancellations in the longer outlook", () => {
  const friday = "2027-01-15", monday = "2027-01-18";
  const run = (pickups: ClosedPickup[]) => forecastLongRange({ reservations: [...held(friday, 10), ...held(monday, 20)], pickups: indexPickups(pickups), actual: new Map(), totalRooms: 20, today: TODAY, horizon: 60 }).days;

  it("takes losses from the bookings held now, once", () => {
    const days = run(history());
    expect(days.find(day => day.date === friday)).toMatchObject({ knownOccupied: 10, predictedOccupied: 8, arrivals: { booked: 10, expected: 8 } });
    // Twice as many bookings lose twice as many rooms.
    expect(days.find(day => day.date === monday)).toMatchObject({ predictedOccupied: 18, arrivals: { booked: 20, expected: 18 } });
    expect(days.find(day => day.date === "2027-01-20")).not.toHaveProperty("arrivals");
  });

  it("falls back to the average net change without enough history", () => {
    const day = run(history(84, () => undefined)).find(entry => entry.date === monday)!;
    expect(day).toMatchObject({ predictedOccupied: 19 });
    expect(day).not.toHaveProperty("arrivals");
  });
});

describe("booking history", () => {
  const at = (date: string, hour: number) => new Date(Date.parse(hotelMidnight(date)) + hour * 3_600_000).toISOString();
  const night = "2026-12-10";
  const record = (id: string, over: Partial<BookingRecord>): BookingRecord =>
    ({ id, status: "checked_out", check_in: night, check_out: "2026-12-12", knownOn: "2026-12-01", endedOn: "2026-12-12", checked_in_at: at(night, 15), checked_out_at: at("2026-12-12", 10), ...over });

  it("knows which held bookings stayed each night", () => {
    const records = [
      record("stayed", {}), record("left early", { endedOn: "2026-12-11", checked_out_at: at("2026-12-11", 9) }),
      record("no show", { status: "no_show", endedOn: "2026-12-11", checked_in_at: null, checked_out_at: null }),
      record("cancelled", { status: "cancelled", endedOn: "2026-12-08", checked_in_at: null, checked_out_at: null })
    ];
    const { pickups } = bookingHistory([record("older", { check_in: "2026-11-01", check_out: "2026-11-02", knownOn: "2026-10-01", endedOn: "2026-11-02", checked_in_at: at("2026-11-01", 15), checked_out_at: at("2026-11-02", 9) }), ...records], 5, "2026-11-01", TODAY, 5);
    const find = (date: string, lead: number) => pickups.find(entry => entry.night === date && entry.lead === lead);
    expect(find(night, 5)).toMatchObject({ booked: 4, kept: 2, occupied: 2 });
    expect(find(night, 0)).toMatchObject({ booked: 3, kept: 2 });
    expect(find("2026-12-11", 1)).toMatchObject({ booked: 3, kept: 1, occupied: 1 });
  });

  it("summarises the hotel only, with nothing about a guest", () => {
    const summary = summarizeArrivals(indexPickups(history()), [record("a", {}), record("b", { status: "no_show" }), record("c", { status: "cancelled" }), record("d", { check_in: TODAY }), record("e", { check_in: "2026-01-01" })], TODAY);
    expect(summary).toMatchObject({ bookings: 3, cancelled: 1, noShow: 1 });
    expect(summary.ranges[1]).toEqual({ label: "8 to 30 days ahead", weekday: 10, weekend: 20 });
    expect(summarizeArrivals(new Map(), [], TODAY).ranges.every(range => range.weekday === null && range.weekend === null)).toBe(true);
  });
});
