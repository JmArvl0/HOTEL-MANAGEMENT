import { describe, expect, it } from "vitest";
import { combineOutlook, confidenceFor, forecastLongRange, indexPickups, seasonFactors } from "./long-range";
import type { ClosedPickup, OccupancyDay } from "./occupancy";
import { shiftDate, type ReservationLike } from "./types";

const TODAY = "2026-12-13"; // Sunday
const weekend = (date: string) => [5, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
const stay = (night: string, id = night): ReservationLike => ({ id, status: "confirmed", check_in: night, check_out: shiftDate(night, 1), created_at: "2026-10-01T00:00:00Z" });
/** Weekends usually gain 6 rooms and other nights 2, whatever the distance. */
const history = (nights = 84, change: (night: string, lead: number) => number = night => weekend(night) ? 6 : 2): ClosedPickup[] =>
  Array.from({ length: nights }, (_, index) => shiftDate(TODAY, -index - 1)).flatMap(night =>
    Array.from({ length: 94 }, (_, lead) => ({ night, lead, booked: 3, occupied: 3 + change(night, lead) })));
const run = (over: Partial<Parameters<typeof forecastLongRange>[0]> = {}) => forecastLongRange({
  reservations: [], pickups: indexPickups(history()), actual: new Map(), totalRooms: 20, today: TODAY, horizon: 91, ...over
});

describe("forecastLongRange", () => {
  it("starts from bookings and adds what similar nights usually gain", () => {
    const friday = "2027-01-15", monday = "2027-01-18";
    const { days, usesLastYear } = run({ reservations: [stay(friday), stay(friday, "second"), stay(monday)] });
    expect(days).toHaveLength(91);
    expect(days.find(day => day.date === friday)).toMatchObject({ knownOccupied: 2, predictedOccupied: 8, predictedOccupancyPct: 40, pickupRooms: 6 });
    expect(days.find(day => day.date === monday)).toMatchObject({ knownOccupied: 1, predictedOccupied: 3 });
    expect(usesLastYear).toBe(false);
  });

  it("labels nights less certain, then as a rough guide", () => {
    expect([0, 7, 8, 30, 31, 90].map(confidenceFor)).toEqual(["standard", "standard", "less_certain", "less_certain", "rough", "rough"]);
  });

  it("widens the range with distance and never narrows it", () => {
    const noisy = history(84, (night, lead) => Number(night.slice(8)) % 2 ? Math.round(lead / 15) + 2 : 2 - Math.round(lead / 30));
    const { days } = run({ pickups: indexPickups(noisy) });
    for (const kind of [true, false]) {
      const widths = days.filter(day => weekend(day.date) === kind).map(day => day.highPct! - day.lowPct!);
      expect(widths.at(-1)).toBeGreaterThan(widths[0]);
    }
    for (const day of days) {
      expect(day.lowPct).toBeLessThanOrEqual(day.predictedOccupancyPct!);
      expect(day.highPct).toBeGreaterThanOrEqual(day.predictedOccupancyPct!);
      expect(day.lowPct).toBeGreaterThanOrEqual(0);
      expect(day.highPct).toBeLessThanOrEqual(100);
    }
  });

  it("shows bookings only when there are too few similar nights", () => {
    // 28 nights hold 20 ordinary nights but only 8 weekend nights; 21 hold 6.
    expect(run({ pickups: indexPickups(history(21)) }).days.find(day => weekend(day.date))).not.toHaveProperty("predictedOccupied");
    expect(run({ pickups: indexPickups(history(28)) }).days.find(day => weekend(day.date))).toHaveProperty("predictedOccupied");
    expect(run({ pickups: new Map() }).days.every(day => day.predictedOccupancyPct === undefined && day.lowPct === undefined)).toBe(true);
    expect(run({ totalRooms: 0 }).days[10]).toMatchObject({ knownOccupancyPct: 0 });
  });

  it("ignores nights on or after today", () => {
    const leak = [...history(), ...Array.from({ length: 94 }, (_, lead) => ({ night: TODAY, lead, booked: 0, occupied: 20 }))];
    expect(run({ pickups: indexPickups(leak) })).toEqual(run());
  });

  it("uses last year only when its records are complete enough, within limits", () => {
    const night = "2026-12-24";
    const lastYear = (week: number, usual: number) => new Map([
      ...Array.from({ length: 84 }, (_, index) => [shiftDate(TODAY, -364 - 84 + index), usual] as const),
      ...Array.from({ length: 7 }, (_, index) => [shiftDate(night, -364 - 3 + index), week] as const)
    ]);
    expect(seasonFactors(lastYear(60, 50), TODAY)(night)).toBeCloseTo(1.2);
    expect(seasonFactors(lastYear(100, 20), TODAY)(night)).toBe(1.35);
    expect(seasonFactors(lastYear(0, 50), TODAY)(night)).toBe(0.75);
    const gap = lastYear(60, 50);
    gap.delete(shiftDate(night, -364));
    expect(seasonFactors(gap, TODAY)(night)).toBeNull();
    const result = run({ actual: lastYear(100, 20) });
    expect(result.usesLastYear).toBe(true);
    expect(result.days.find(day => day.date === night)?.pickupRooms).toBe(3); // 2 × 1.35
  });
});

describe("combineOutlook", () => {
  const standard = (predictedOccupancyPct?: number): OccupancyDay => ({
    date: TODAY, totalRooms: 20, serviceableRooms: 19, roomsAvailableToSell: 9, overbookedRooms: 0, knownOccupied: 10, knownOccupancyPct: 50,
    ...(predictedOccupancyPct !== undefined && { predictedOccupied: predictedOccupancyPct / 5, predictedOccupancyPct }), riskLevel: "low", dataQuality: "medium", basisObservations: 20
  });

  it("keeps the standard estimate for the first week and stretches the range to include it", () => {
    const longRange = run().days;
    const [first, second] = combineOutlook([standard(90)], longRange);
    expect(first).toMatchObject({ predictedOccupancyPct: 90, serviceableRooms: 19, highPct: 90, confidence: "standard" });
    expect(second).toEqual(longRange[1]);
  });

  it("fills in an estimate when the standard forecast has none yet", () => {
    expect(combineOutlook([standard()], run().days)[0]).toMatchObject({ knownOccupied: 10, predictedOccupancyPct: 10 });
  });
});
