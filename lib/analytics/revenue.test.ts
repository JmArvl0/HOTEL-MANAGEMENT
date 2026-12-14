import { describe, expect, it } from "vitest";
import type { RatePlan } from "@/lib/rate-plans";
import type { OutlookDay } from "./long-range";
import { forecastRevenue, type RevenueBooking } from "./revenue";
import { shiftDate } from "./types";

const TODAY = "2026-12-14"; // Monday
const day = (index: number, over: Partial<OutlookDay> = {}): OutlookDay => ({
  date: shiftDate(TODAY, index), totalRooms: 10, serviceableRooms: 10, roomsAvailableToSell: 10, overbookedRooms: 0, knownOccupied: 0, knownOccupancyPct: 0,
  predictedOccupied: 5, predictedOccupancyPct: 50, lowPct: 30, highPct: 70, riskLevel: "low", dataQuality: "limited", basisObservations: 20, confidence: "less_certain", ...over
});
const booking = (over: Partial<RevenueBooking> = {}): RevenueBooking =>
  ({ room_type: "Deluxe", check_in: TODAY, check_out: shiftDate(TODAY, 2), nightly_rates: [{ date: TODAY, rate: 1800 }, { date: shiftDate(TODAY, 1), rate: 1900.5 }], total: 3700.5, ...over });
const plan = { id: "p", room_type_id: "d", name: "Weekend", start_date: "2026-12-01", end_date: "2026-12-31", days_of_week: 48, nightly_rate: 3000, status: "active" } as RatePlan;
const run = (over: Partial<Parameters<typeof forecastRevenue>[0]> = {}) => forecastRevenue({
  days: Array.from({ length: 91 }, (_, index) => day(index)), bookings: [booking()], plans: [plan], serviceableRooms: 10, today: TODAY,
  roomTypes: [{ id: "d", name: "Deluxe", base_rate: 2000, rooms: 10 }], ...over
});

describe("forecastRevenue", () => {
  it("uses the agreed price for booked nights and today's rate for the rest", () => {
    const [monday, tuesday, wednesday, , friday] = run().nights;
    expect(monday).toMatchObject({ bookedRooms: 1, bookedRevenue: 1800, estimate: { rooms: 5, revenue: 1800 + 4 * 2000, low: 1800 + 2 * 2000, high: 1800 + 6 * 2000 } });
    expect(tuesday).toMatchObject({ bookedRevenue: 1900.5 });
    expect(wednesday).toMatchObject({ bookedRooms: 0, estimate: { revenue: 10000 } });
    expect(friday.estimate?.revenue).toBe(15000); // The active weekend plan.
  });

  it("adds up periods with ADR and RevPAR, and adds no tax", () => {
    const { periods } = run();
    expect(periods.map(period => period.days)).toEqual([7, 30, 60, 90]);
    expect(periods[0]).toMatchObject({ from: TODAY, through: "2026-12-20", booked: { revenue: 3700.5, rooms: 2, adr: 1850.25, revpar: 52.86 } });
    const expected = 3700.5 + 8 * 2000 + 3 * 10000 + 2 * 15000;
    expect(periods[0].expected).toMatchObject({ revenue: expected, rooms: 35, adr: Math.round(expected / 35 * 100) / 100, revpar: Math.round(expected / 70 * 100) / 100 });
    expect(periods[0].expected!.low).toBeLessThan(expected);
    expect(periods[0].expected!.high).toBeGreaterThan(expected);
  });

  it("prices cancelled rooms and their replacements separately", () => {
    const bookings = Array.from({ length: 5 }, () => booking({ nightly_rates: [{ date: TODAY, rate: 1000 }], check_out: shiftDate(TODAY, 1) }));
    const days = Array.from({ length: 7 }, (_, index) => day(index, index ? {} : { knownOccupied: 5, arrivals: { booked: 5, expected: 4, low: 3, high: 5 } }));
    expect(run({ bookings, days }).nights[0]).toMatchObject({ bookedRevenue: 5000, estimate: { rooms: 5, revenue: 4 * 1000 + 2000 } });
  });

  it("never sells more rooms than are serviceable", () => {
    const full = Array.from({ length: 7 }, (_, index) => day(index, { predictedOccupied: 10, predictedOccupancyPct: 100, lowPct: 90, highPct: 100 }));
    expect(run({ days: full, bookings: [], serviceableRooms: 8 }).nights[0].estimate).toEqual({ rooms: 8, revenue: 16000, low: 16000, high: 16000 });
  });

  it("shows bookings only when a night has no estimate", () => {
    const days = Array.from({ length: 30 }, (_, index) => day(index, index === 10 ? { predictedOccupied: undefined, predictedOccupancyPct: undefined } : {}));
    const [week, month] = run({ days }).periods;
    expect(week.expected).not.toBeNull();
    expect(month).toMatchObject({ expected: null, booked: { revenue: 3700.5 } });
  });

  it("falls back to the stay total, then to the current rate, and counts those bookings", () => {
    const legacy = booking({ nightly_rates: null }), unpriced = booking({ nightly_rates: null, total: null });
    const result = run({ bookings: [booking(), legacy, unpriced] });
    expect(result.nights[0].bookedRevenue).toBe(1800 + 1850.25 + 2000);
    expect(result.withoutNightlyPrice).toBe(2);
  });

  it("counts only the nights still ahead of a stay in progress", () => {
    const result = run({ bookings: [booking({ check_in: shiftDate(TODAY, -2), check_out: shiftDate(TODAY, 1), nightly_rates: [{ date: shiftDate(TODAY, -2), rate: 900 }, { date: shiftDate(TODAY, -1), rate: 900 }, { date: TODAY, rate: 950 }] })] });
    expect(result.periods[0].booked).toMatchObject({ revenue: 950, rooms: 1 });
  });

  it("gives no expected amount without priced rooms", () => {
    expect(run({ roomTypes: [] }).periods[0]).toMatchObject({ expected: null, booked: { revenue: 3700.5 } });
  });
});
