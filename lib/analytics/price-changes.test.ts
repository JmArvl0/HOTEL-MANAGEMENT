import { describe, expect, it } from "vitest";
import type { BookingRecord } from "./backtest";
import { nightKind } from "./nights";
import { learnFromPriceChanges, measurePriceChanges, type PriceChangeResult } from "./price-changes";
import { ratesAsOf, type ApprovedRate } from "./rate-history";
import { hotelMidnight, shiftDate } from "./types";

const TODAY = "2026-12-14"; // Monday
const NIGHT = "2026-12-09"; // Wednesday
const approved = (date: string, nightly_rate: number, over: Partial<ApprovedRate> = {}): ApprovedRate => ({
  id: `rate-${date}`, room_type_id: "d", name: "Predictive", start_date: date, end_date: date, days_of_week: 127, nightly_rate, status: "active",
  approvedAt: hotelMidnight(shiftDate(date, -3)), retiredAt: null, ...over
});
const stay = (night: string, lead: number, index: number, room_type = "Deluxe"): BookingRecord & { room_type: string } => ({
  id: `${night}-${lead}-${index}`, status: "checked_out", check_in: night, check_out: shiftDate(night, 1), knownOn: shiftDate(night, -lead),
  endedOn: shiftDate(night, 1), checked_in_at: hotelMidnight(night), checked_out_at: hotelMidnight(shiftDate(night, 1)), room_type
});
/** Every night: two rooms booked early, `late(night)` rooms booked the day before. */
const hotel = (late: (night: string) => number) => Array.from({ length: 100 }, (_, index) => shiftDate(TODAY, -index - 1)).flatMap(night =>
  [stay(night, 20, 0), stay(night, 20, 1), ...Array.from({ length: late(night) }, (_, index) => stay(night, 1, index)), stay(night, 1, 9, "Suite")]);
const measure = (rates: ApprovedRate[], records = hotel(night => night === NIGHT ? 1 : 2), over = {}) => measurePriceChanges({
  rates, otherPlans: [], roomTypes: [{ id: "d", name: "Deluxe", base_rate: 1000 }], rooms: new Map([["Deluxe", 5]]), records, eventNights: () => false, today: TODAY, ...over
});

describe("measurePriceChanges", () => {
  it("compares rooms sold after a raise with similar nights at the usual rate", () => {
    expect(measure([approved(NIGHT, 1200)])).toEqual([
      { id: `rate-${NIGHT}`, night: NIGHT, direction: "raise", roomsAfter: 1, earned: 1200, usual: { rooms: 2, earned: 2000, nights: expect.any(Number) } }
    ]);
  });

  it("compares weekdays with weekdays and leaves event nights out", () => {
    const records = hotel(night => nightKind(night) === "weekend" ? 5 : 2);
    expect(measure([approved(NIGHT, 900)], records)[0]).toMatchObject({ direction: "cut", usual: { rooms: 2 } });
    expect(measure([approved(NIGHT, 900)], records, { eventNights: () => true })[0].usual).toBeNull();
  });

  it("compares only nights that were about as full when the rate was approved", () => {
    const busy = [...hotel(() => 2), stay(NIGHT, 20, 5), stay(NIGHT, 20, 6), stay(NIGHT, 20, 7)];
    expect(measure([approved(NIGHT, 1200)], busy)[0].usual).toBeNull();
  });

  it("measures against the plan that would have applied, not only the base rate", () => {
    const otherPlans = [{ ...approved(NIGHT, 1500), id: "season", start_date: "2026-12-01", end_date: "2026-12-31" }];
    expect(measure([approved(NIGHT, 1200)], undefined, { otherPlans })[0].direction).toBe("cut");
  });

  it("skips rates that were unchanged, withdrawn before the night, or still ahead", () => {
    expect(measure([approved(NIGHT, 1000)])).toEqual([]);
    expect(measure([approved(NIGHT, 1200, { retiredAt: hotelMidnight(shiftDate(NIGHT, -1)) })])).toEqual([]);
    expect(measure([approved(shiftDate(TODAY, 1), 1200)])).toEqual([]);
  });
});

describe("learnFromPriceChanges", () => {
  const result = (index: number, earned: number, usual: PriceChangeResult["usual"] = { rooms: 2, earned: 2000, nights: 20 }): PriceChangeResult =>
    ({ id: String(index), night: NIGHT, direction: "raise", roomsAfter: 1, earned, usual });
  const many = (count: number, earned: number) => Array.from({ length: count }, (_, index) => result(index, earned));

  it("softens only after eight measured changes that earned less", () => {
    expect(learnFromPriceChanges(many(8, 1200))[0]).toMatchObject({ measured: 8, usualEarned: 2000, softened: true });
    expect(learnFromPriceChanges(many(7, 1200))[0].softened).toBe(false);
    expect(learnFromPriceChanges(many(8, 1950))[0].softened).toBe(false);
  });

  it("does not count changes without similar nights", () => {
    expect(learnFromPriceChanges([result(1, 1200, null)])).toEqual([]);
  });
});

it("knows which rates were live on a past day", () => {
  const rate = approved(NIGHT, 1200, { status: "retired", retiredAt: hotelMidnight("2026-12-08") });
  const live = (day: string) => ratesAsOf([rate], day).map(plan => plan.status);
  expect([live("2026-12-06"), live("2026-12-07"), live("2026-12-08"), live("2026-12-09")]).toEqual([[], ["active"], ["active"], []]);
});
