import { describe, expect, it } from "vitest";
import { coversNight, eventExtra, eventPickups, learnEvents, NO_EVENTS, type HotelEvent } from "./events";
import { forecastLongRange, indexPickups } from "./long-range";
import { forecastOccupancy, type ClosedPickup } from "./occupancy";
import { shiftDate } from "./types";

const TODAY = "2026-12-13";
const CHRISTMAS = "2026-12-25";
const holiday = (startDate: string, over: Partial<HotelEvent> = {}): HotelEvent =>
  ({ id: startDate, name: `Holiday ${startDate}`, type: "national_holiday", startDate, endDate: startDate, confirmed: true, note: null, ...over });
const PAST = ["2026-08-21", "2026-08-31", "2026-11-01", "2026-11-30"].map(date => holiday(date));
/** Ordinary nights gain 2 rooms. Holiday nights, and the night before, gain 6. */
const history = (events: HotelEvent[]): ClosedPickup[] => Array.from({ length: 200 }, (_, index) => shiftDate(TODAY, -index - 1)).flatMap(night =>
  Array.from({ length: 94 }, (_, lead) => ({ night, lead, booked: 3, kept: 3, occupied: events.some(event => coversNight(event, night)) ? 9 : 5 })));
const learned = (events: HotelEvent[], coming: HotelEvent[] = [holiday(CHRISTMAS)]) => learnEvents([...events, ...coming], indexPickups(history(events)));

describe("learning from past holidays", () => {
  it("counts the night before, when guests usually arrive", () => {
    const christmas = holiday(CHRISTMAS);
    expect(["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"].map(night => coversNight(christmas, night))).toEqual([false, true, true, false]);
  });

  it("adds what past holidays gained over ordinary nights", () => {
    const lifts = learned(PAST);
    expect(eventExtra(lifts, CHRISTMAS, TODAY, 12, "net")).toBeCloseTo(4);
    expect(eventExtra(lifts, CHRISTMAS, TODAY, 12, "fresh")).toBeCloseTo(4);
    expect(eventExtra(lifts, "2026-12-20", TODAY, 7, "net")).toBeNull();
  });

  it("stays out of the estimate with fewer than 8 past nights", () => {
    expect(eventExtra(learned(PAST.slice(0, 3)), CHRISTMAS, TODAY, 12, "net")).toBeNull();
  });

  it("needs several holidays, not one long one", () => {
    const long = [holiday("2026-10-05", { endDate: "2026-10-20" })];
    expect(eventExtra(learned(long), CHRISTMAS, TODAY, 12, "net")).toBeNull();
  });

  it("never uses a date that is not official", () => {
    expect(eventExtra(learned(PAST, [holiday(CHRISTMAS, { confirmed: false })]), CHRISTMAS, TODAY, 12, "net")).toBeNull();
  });

  it("does not learn a local event from public holidays", () => {
    expect(eventExtra(learned(PAST, [holiday(CHRISTMAS, { type: "local_event" })]), CHRISTMAS, TODAY, 12, "net")).toBeNull();
    expect(eventExtra(learned(PAST, [holiday(CHRISTMAS, { type: "long_weekend" })]), CHRISTMAS, TODAY, 12, "net")).toBeCloseTo(4);
  });

  it("uses only holidays that ended before the forecast day", () => {
    expect(eventExtra(learned(PAST), CHRISTMAS, "2026-11-20", 35, "net")).toBeNull();
  });
});

describe("using holidays in the forecast", () => {
  const run = (events = learned(PAST)) => forecastLongRange({ reservations: [], pickups: indexPickups(history(PAST)), actual: new Map(), totalRooms: 20, today: TODAY, horizon: 31, events }).days;

  it("raises only the holiday nights and says by how much", () => {
    const days = run();
    expect(days.find(day => day.date === CHRISTMAS)).toMatchObject({ predictedOccupied: 6, eventRooms: 4 });
    const ordinary = days.find(day => day.date === "2026-12-28")!;
    expect(ordinary.predictedOccupied).toBe(2);
    expect(ordinary).not.toHaveProperty("eventRooms");
    expect(run(NO_EVENTS).find(day => day.date === CHRISTMAS)).not.toHaveProperty("eventRooms");
  });

  it("adjusts the first seven nights too, only when an estimate exists", () => {
    const coming = holiday("2026-12-16");
    const eventPickup = eventPickups(learned(PAST, [coming]), TODAY, 8);
    expect(Object.keys(eventPickup)).toEqual(["2026-12-15", "2026-12-16"]);
    const rooms = Array.from({ length: 20 }, (_, index) => ({ id: String(index), number: String(index), status: "available" }));
    const pickupHistory = history([]).filter(entry => entry.lead < 8);
    const days = forecastOccupancy({ reservations: [], rooms, today: TODAY, pickupHistory, eventPickup }).days;
    expect(days[3]).toMatchObject({ date: "2026-12-16", predictedOccupied: 6, pickupRooms: 6, eventRooms: 4 });
    expect(days[4]).not.toHaveProperty("eventRooms");
    expect(forecastOccupancy({ reservations: [], rooms, today: TODAY, eventPickup }).days[3]).not.toHaveProperty("predictedOccupied");
  });
});
