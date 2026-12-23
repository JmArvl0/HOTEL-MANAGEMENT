import { describe, expect, it } from "vitest";
import { bookingHistory, bookingRecords, MIN_BACKTEST_NIGHTS, reservationsAsOf, runBacktest, scoreRange, type BookingRecord } from "./backtest";
import { scoreRevenue, type RevenuePair } from "./revenue-backtest";
import { hotelMidnight, shiftDate } from "./types";

const TODAY = "2026-12-13";
const at = (date: string, hour: number) => new Date(Date.parse(hotelMidnight(date)) + hour * 3_600_000).toISOString();
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id, status: "confirmed", check_in: "2026-12-10", check_out: "2026-12-12", created_at: at("2026-12-01", 9), checked_in_at: null, checked_out_at: null, ...over
});
const week = { key: "week", fromLead: 1, throughLead: 7 } as const;
const pair = (index: number, actual: number, predicted: number, baseline: number | null = 50, lead = 1) => ({ night: shiftDate("2026-11-01", index), lead, actual, predicted, baseline });

describe("what was known on a past day", () => {
  it("counts a booking from its first verified deposit, or from creation without one", () => {
    const records = bookingRecords([row("paid"), row("walk-in")], [{ reservationId: "paid", at: at("2026-12-05", 10) }, { reservationId: "paid", at: at("2026-12-04", 10) }], []);
    expect(records.map(record => record.knownOn)).toEqual(["2026-12-04", "2026-12-01"]);
    expect(reservationsAsOf(records, "2026-12-04").map(entry => entry.id)).toEqual(["walk-in"]);
    expect(reservationsAsOf(records, "2026-12-05").map(entry => entry.id)).toEqual(["paid", "walk-in"]);
  });

  it("still counts a cancelled booking on days before it was cancelled", () => {
    const records = bookingRecords([row("gone", { status: "cancelled" })], [], [{ reservationId: "gone", at: at("2026-12-06", 15), wasConfirmed: true }]);
    expect(reservationsAsOf(records, "2026-12-06")).toHaveLength(1);
    expect(reservationsAsOf(records, "2026-12-07")).toHaveLength(0);
  });

  it("leaves out pending holds and cancellations that were never confirmed or have no date", () => {
    expect(bookingRecords([row("hold", { status: "pending" }), row("expired", { status: "cancelled" }), row("unpaid", { status: "cancelled" })], [],
      [{ reservationId: "unpaid", at: at("2026-12-02", 9), wasConfirmed: false }])).toEqual([]);
  });

  it("uses Manila days for events near midnight", () => {
    const [record] = bookingRecords([row("late", { created_at: "2026-12-01T16:30:00Z" })], [], []);
    expect(record.knownOn).toBe("2026-12-02");
  });
});

describe("scoring", () => {
  const nights = MIN_BACKTEST_NIGHTS;
  it("computes average error, lean and percentage error", () => {
    const pairs = Array.from({ length: nights }, (_, index) => index % 2 ? pair(index, 50, 60, 40) : pair(index, 80, 76, 70));
    expect(scoreRange(week, pairs)).toMatchObject({ comparisons: 14, meanError: 7, bias: 3, percentageError: 12.5, baselineError: 10, averageActual: 65 });
  });

  it("keeps empty nights in the average error but out of the percentage error", () => {
    expect(scoreRange(week, Array.from({ length: nights }, (_, index) => pair(index, index ? 50 : 0, index ? 50 : 14)))).toMatchObject({ meanError: 1, percentageError: 0 });
    expect(scoreRange(week, Array.from({ length: nights }, (_, index) => pair(index, 0, 5)))).toMatchObject({ meanError: 5, percentageError: null });
  });

  it("needs enough different nights, not just enough comparisons", () => {
    const repeated = Array.from({ length: 40 }, (_, index) => pair(index % (nights - 1), 50, 55, 50, 1 + index % 7));
    expect(scoreRange(week, repeated)).toBeNull();
  });

  it("gives no baseline score when the nights do not match", () => {
    expect(scoreRange(week, Array.from({ length: nights }, (_, index) => pair(index, 50, 55, index ? 50 : null)))?.baselineError).toBeNull();
  });
});

describe("running the forecast on past nights", () => {
  // Every night: two rooms booked a month ahead, one the day before.
  const steady = (days: number): BookingRecord[] => Array.from({ length: days }, (_, index) => shiftDate(TODAY, -index - 1)).flatMap(night =>
    [30, 30, 1].map((lead, room) => ({
      id: `${night}-${room}`, status: "checked_out", check_in: night, check_out: shiftDate(night, 1), knownOn: shiftDate(night, -lead),
      endedOn: shiftDate(night, 1), checked_in_at: at(night, 15), checked_out_at: at(shiftDate(night, 1), 10)
    })));

  it("learns the usual late booking and gets a steady hotel right", () => {
    const result = runBacktest({ records: steady(200), activeRooms: 10, today: TODAY });
    expect(result).toMatchObject({ from: "2026-09-14", through: "2026-12-12", nightsChecked: 90, activeRooms: 10 });
    expect(result.scores.find(score => score.key === "week")).toMatchObject({ comparisons: 630, meanError: 0, bias: 0, averageActual: 30, insideRange: null });
  });

  it("scores each longer distance once there is enough history to learn from it", () => {
    const short = runBacktest({ records: steady(120), activeRooms: 10, today: TODAY }).scores.map(score => score.key);
    expect(short).toContain("days-8-30");
    expect(short).not.toContain("days-61-90");
    const scores = runBacktest({ records: steady(400), activeRooms: 10, today: TODAY }).scores;
    expect(scores.map(score => score.key)).toEqual(["week", "next-day", "days-2-3", "days-4-7", "days-8-30", "days-31-60", "days-61-90"]);
    expect(scores.find(score => score.key === "days-31-60")).toMatchObject({ comparisons: 2700, insideRange: 100 });
    expect(scores.find(score => score.key === "days-61-90")).toMatchObject({ comparisons: 2700, meanError: 0, insideRange: 100 });
    // Nearby distances are pooled, so the 30-day booking edge costs a little just past it.
    expect(scores.find(score => score.key === "days-31-60")!.meanError).toBeLessThan(0.5);
  }, 20_000);

  it("separates weekend nights, so a busy Friday and Saturday do not distort the week", () => {
    // Weekdays gain one late room, Friday and Saturday gain five.
    const records = Array.from({ length: 200 }, (_, index) => shiftDate(TODAY, -index - 1)).flatMap(night =>
      Array.from({ length: [5, 6].includes(new Date(`${night}T00:00:00Z`).getUTCDay()) ? 5 : 1 }, (_, room) => ({ ...steady(1)[0], id: `${night}-${room}`,
        check_in: night, check_out: shiftDate(night, 1), knownOn: night, endedOn: shiftDate(night, 1), checked_in_at: at(night, 15), checked_out_at: at(shiftDate(night, 1), 10) })));
    const week = runBacktest({ records, activeRooms: 10, today: TODAY }).scores.find(score => score.key === "week")!;
    expect(week.meanError).toBe(0);
    expect(week.baselineError).toBeGreaterThan(10);
  });

  it("checks the revenue forecast with the prices guests agreed to", () => {
    const records = steady(300);
    const history = (rate: number) => ({
      bookings: new Map(records.map(record => [record.id, { room_type: "Deluxe", check_in: record.check_in, check_out: record.check_out, nightly_rates: [{ date: record.check_in, rate: 1000 }], total: 1000 }])),
      roomTypes: [{ id: "d", name: "Deluxe", base_rate: rate, rooms: 10 }], rates: []
    });
    const right = runBacktest({ records, activeRooms: 10, today: TODAY, nights: 20, revenueHistory: history(1000) }).revenue;
    expect(right.map(score => score.days)).toEqual([7, 30, 60, 90]);
    expect(right[0]).toMatchObject({ key: "revenue-7", comparisons: 20, errorPercent: 0, biasPercent: 0, baselinePercent: 0, averageActual: 21000, insideRange: 100 });
    // The late third room is priced at today's rate, twice what those guests really paid.
    const wrong = runBacktest({ records, activeRooms: 10, today: TODAY, nights: 20, revenueHistory: history(2000) }).revenue;
    expect(wrong[0].biasPercent).toBeGreaterThan(25);
    expect(runBacktest({ records, activeRooms: 10, today: TODAY, nights: 20 }).revenue).toEqual([]);
  });

  it("scores revenue only with enough periods and real income", () => {
    const pairs = (count: number, actual: number): RevenuePair[] => Array.from({ length: count }, () => ({ days: 7, predicted: 110, low: 90, high: 120, actual, baseline: null }));
    expect(scoreRevenue(pairs(13, 100))).toEqual([]);
    expect(scoreRevenue(pairs(14, 0))).toEqual([]);
    expect(scoreRevenue(pairs(14, 100))[0]).toMatchObject({ errorPercent: 10, biasPercent: 10, baselinePercent: null, insideRange: 100 });
  });

  it("does not use a surprise before it happened", () => {
    const records = steady(200);
    const surprise = Array.from({ length: 5 }, (_, index) => ({ ...records[0], id: `rush-${index}`, knownOn: records[0].check_in }));
    const score = runBacktest({ records: [...records, ...surprise], activeRooms: 10, today: TODAY }).scores.find(entry => entry.key === "next-day")!;
    // One night in ninety was 50 points higher than anyone could have known.
    expect(score.meanError).toBe(0.6);
    expect(score.bias).toBe(-0.6);
  });

  it("does not score empty nights before the hotel's first arrival", () => {
    const { firstNight, actual } = bookingHistory(steady(10), 10, "2026-06-01", TODAY, 7);
    expect(firstNight).toBe("2026-12-03");
    expect(actual.size).toBe(10);
    expect(runBacktest({ records: steady(10), activeRooms: 10, today: TODAY }).scores).toEqual([]);
  });

  it("returns no scores without bookings or rooms", () => {
    expect(runBacktest({ records: [], activeRooms: 10, today: TODAY })).toMatchObject({ nightsChecked: 0, scores: [] });
    expect(runBacktest({ records: steady(50), activeRooms: 0, today: TODAY })).toMatchObject({ nightsChecked: 0, scores: [] });
  });
});
