import { closedOccupancy } from "./evaluation";
import { combineOutlook, forecastLongRange, indexPickups, LAST_YEAR_OFFSET, LONG_RANGE_MODEL_VERSION, MAX_LEAD, type OutlookDay } from "./long-range";
import { eventPickups, learnEvents, type HotelEvent } from "./events";
import { LEAD_SPREAD } from "./nights";
import { REVENUE_MODEL_VERSION } from "./revenue";
import { closedRevenue, revenuePairs, scoreRevenue, type RevenueHistory, type RevenuePair, type RevenueScore } from "./revenue-backtest";
import { DAILY_FORECAST_DAYS, forecastOccupancy, OCCUPANCY_MODEL_VERSION, PICKUP_HISTORY_DAYS, type ClosedPickup, type OccupancyDay } from "./occupancy";
import { analyticsDay, shiftDate, type ReservationLike, type RoomLike } from "./types";

/**
 * Checks the occupancy forecast on nights that have already passed. For each past
 * day the forecast is run again using only bookings known before that day began,
 * then compared with the rooms actually occupied.
 *
 * Saved forecasts (evaluation.ts) are the stronger evidence because nothing is
 * rebuilt. This works from booking history, so it can answer before enough
 * forecasts have been saved.
 */

/** Names every forecast checked here, so changing one starts a new set of results. */
export const BACKTEST_VERSION = `${OCCUPANCY_MODEL_VERSION}+${LONG_RANGE_MODEL_VERSION}+${REVENUE_MODEL_VERSION}`;
export const BACKTEST_NIGHTS = 90;
export const MIN_BACKTEST_NIGHTS = 14;
/** Booking history one check reads, including last year's weeks for the season adjustment. */
export const BACKTEST_HISTORY_DAYS = BACKTEST_NIGHTS + MAX_LEAD + PICKUP_HISTORY_DAYS + LAST_YEAR_OFFSET;

/** How far ahead each score looks. "week" is the headline. */
export const BACKTEST_RANGES = [
  { key: "week", fromLead: 1, throughLead: 7 },
  { key: "next-day", fromLead: 1, throughLead: 1 },
  { key: "days-2-3", fromLead: 2, throughLead: 3 },
  { key: "days-4-7", fromLead: 4, throughLead: 7 },
  { key: "days-8-30", fromLead: 8, throughLead: 30 },
  { key: "days-31-60", fromLead: 31, throughLead: 60 },
  { key: "days-61-90", fromLead: 61, throughLead: 90 }
] as const;
export type BacktestRangeKey = (typeof BACKTEST_RANGES)[number]["key"];

/** A booking that was really confirmed at some point, with when that became known and when it ended. */
export type BookingRecord = Pick<ReservationLike, "id" | "status" | "check_in" | "check_out" | "checked_in_at" | "checked_out_at"> & {
  knownOn: string;
  endedOn: string | null;
};

export type BacktestScore = {
  key: BacktestRangeKey;
  fromLead: number;
  throughLead: number;
  /** Forecasts compared. One night is compared once per day ahead. */
  comparisons: number;
  /** Average miss, in occupancy points. */
  meanError: number;
  /** Positive means the forecast was usually too high. */
  bias: number;
  /** Nights with nobody in house cannot have a percentage error. */
  percentageError: number | null;
  baselineError: number | null;
  averageActual: number;
  /** Share of nights that ended inside the shown range. Only the 30/60/90-day outlook shows one. */
  insideRange: number | null;
};

export type BacktestResult = {
  from: string;
  through: string;
  activeRooms: number;
  nightsChecked: number;
  scores: BacktestScore[];
  revenue: RevenueScore[];
};

type BookingRow = Omit<ReservationLike, "source">;
export type BookingEnding = { reservationId: string; at: string; wasConfirmed: boolean };

/**
 * Rebuild what the hotel knew and when. A booking counts from its verified deposit,
 * or from creation when it has none (walk-ins). A cancelled booking counts only when
 * the log shows it had been confirmed, and only until the day it ended.
 */
export function bookingRecords(
  reservations: readonly BookingRow[],
  deposits: readonly { reservationId: string; at: string }[],
  endings: readonly BookingEnding[]
): BookingRecord[] {
  const confirmed = new Map<string, string>();
  for (const { reservationId, at } of deposits) {
    const day = analyticsDay(at);
    const known = confirmed.get(reservationId);
    if (day && (!known || day < known)) confirmed.set(reservationId, day);
  }
  const ended = new Map(endings.filter(ending => ending.wasConfirmed).map(ending => [ending.reservationId, analyticsDay(ending.at)]));

  return reservations.flatMap(row => {
    if (row.status === "pending") return [];
    const released = row.status === "cancelled" || row.status === "no_show";
    const endedOn = released ? ended.get(row.id) : row.checked_out_at ? analyticsDay(row.checked_out_at) : null;
    if (endedOn === undefined) return [];
    return [{
      id: row.id, status: row.status, check_in: row.check_in, check_out: row.check_out,
      checked_in_at: row.checked_in_at, checked_out_at: row.checked_out_at,
      knownOn: confirmed.get(row.id) ?? analyticsDay(row.created_at), endedOn
    }];
  });
}

/** Known before the hotel day began: that day's own bookings and cancellations are not used. */
export const heldOn = (record: BookingRecord, day: string) => record.knownOn < day && (record.endedOn === null || record.endedOn >= day);

export function reservationsAsOf(records: readonly BookingRecord[], day: string): ReservationLike[] {
  return records.filter(record => record.check_out > day && heldOn(record, day)).map(record => ({
    id: record.id, status: "confirmed", check_in: record.check_in, check_out: record.check_out, created_at: record.knownOn
  }));
}

/** Cancelled and no-show bookings never stay. Someone who left early no longer does. */
export const stayed = (record: BookingRecord, night: string) =>
  (record.status === "checked_in" || record.status === "checked_out") && (record.endedOn === null || record.endedOn > night);

type BookingHistory = {
  /** First night with a recorded arrival. Empty nights before it are not results. */
  firstNight: string | null;
  actual: ReadonlyMap<string, number>;
  pickups: readonly ClosedPickup[];
};

/** Actual occupancy and bookings at each lead for every closed night in the window. */
export function bookingHistory(records: readonly BookingRecord[], activeRooms: number, from: string, today: string, maxLead: number): BookingHistory {
  const arrivals = records.flatMap(record => record.checked_in_at ? [analyticsDay(record.checked_in_at)] : []).sort();
  const firstNight = arrivals[0] ?? null;
  const actual = new Map<string, number>();
  const pickups: ClosedPickup[] = [];
  if (!firstNight || activeRooms <= 0) return { firstNight, actual, pickups };

  // Guests can arrive early or leave late, so a stay may fall outside its booked dates.
  const spans = records.map(record => {
    const arrived = record.checked_in_at ? analyticsDay(record.checked_in_at) : record.check_in;
    const left = record.status === "checked_in" ? today : record.endedOn ?? record.check_out;
    return {
      record, start: arrived < record.check_in ? arrived : record.check_in, end: left > record.check_out ? left : record.check_out,
      stay: { ...record, created_at: record.knownOn }
    };
  });

  for (let night = from > firstNight ? from : firstNight; night < today; night = shiftDate(night, 1)) {
    const tonight = spans.filter(span => span.start <= night && span.end >= night);
    const staying = tonight.filter(({ record }) => record.check_in <= night && record.check_out > night);
    const percent = closedOccupancy(tonight.map(span => span.stay), night, activeRooms);
    if (percent === null) continue;
    actual.set(night, percent);
    const occupied = Math.round(percent * activeRooms / 100);
    for (let lead = 0; lead <= maxLead; lead++) {
      const issued = shiftDate(night, -lead);
      if (issued < firstNight) break;
      const held = staying.filter(({ record }) => heldOn(record, issued));
      pickups.push({ night, lead, booked: held.length, kept: held.filter(({ record }) => stayed(record, night)).length, occupied });
    }
  }
  return { firstNight, actual, pickups };
}

type Pair = { night: string; lead: number; actual: number; predicted: number; baseline: number | null; inside?: boolean };

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const tenth = (value: number) => Math.round(value * 10) / 10 || 0;

export function scoreRange(range: { key: BacktestRangeKey; fromLead: number; throughLead: number }, all: readonly Pair[]): BacktestScore | null {
  const pairs = all.filter(pair => pair.lead >= range.fromLead && pair.lead <= range.throughLead);
  if (new Set(pairs.map(pair => pair.night)).size < MIN_BACKTEST_NIGHTS) return null;
  const nonzero = pairs.filter(pair => pair.actual > 0);
  // The comparison is only fair on the same nights.
  const withBaseline = pairs.filter(pair => pair.baseline !== null);
  return {
    key: range.key, fromLead: range.fromLead, throughLead: range.throughLead,
    comparisons: pairs.length,
    meanError: tenth(mean(pairs.map(pair => Math.abs(pair.predicted - pair.actual)))),
    bias: tenth(mean(pairs.map(pair => pair.predicted - pair.actual))),
    percentageError: nonzero.length ? tenth(mean(nonzero.map(pair => Math.abs(pair.predicted - pair.actual) / pair.actual * 100))) : null,
    baselineError: withBaseline.length === pairs.length ? tenth(mean(withBaseline.map(pair => Math.abs(pair.baseline! - pair.actual)))) : null,
    averageActual: tenth(mean(pairs.map(pair => pair.actual))),
    insideRange: pairs.every(pair => pair.inside !== undefined) ? Math.round(mean(pairs.map(pair => pair.inside ? 100 : 0))) : null
  };
}

export function runBacktest({ records, activeRooms, today, nights = BACKTEST_NIGHTS, events = [], revenueHistory }: {
  records: readonly BookingRecord[]; activeRooms: number; today: string; nights?: number; events?: readonly HotelEvent[];
  /** Agreed prices and past rates. Without them only occupancy is checked. */
  revenueHistory?: RevenueHistory;
}): BacktestResult {
  const from = shiftDate(today, -nights);
  const through = shiftDate(today, -1);
  const { firstNight, actual, pickups } = bookingHistory(records, activeRooms, shiftDate(today, -BACKTEST_HISTORY_DAYS), today, MAX_LEAD + LEAD_SPREAD);
  const pickupIndex = indexPickups(pickups);
  const lifts = learnEvents(events, pickupIndex);
  const firstWeekPickups = pickups.filter(pickup => pickup.lead < DAILY_FORECAST_DAYS);
  const rooms: RoomLike[] = Array.from({ length: activeRooms }, (_, index) => ({ id: String(index), number: String(index), status: "available" }));
  const pairs: Pair[] = [];
  const revenue = revenueHistory && closedRevenue(records, revenueHistory.bookings, today);
  const moneyPairs: RevenuePair[] = [];

  for (let issued = shiftDate(from, -MAX_LEAD); issued < through; issued = shiftDate(issued, 1)) {
    const lastWeek = Array.from({ length: 7 }, (_, index) => actual.get(shiftDate(issued, -index - 1)));
    const baseline = lastWeek.every(value => value !== undefined) ? mean(lastWeek as number[]) : null;
    const reservations = reservationsAsOf(records, issued);
    // Both forecasts ignore nights on or after the issue day themselves.
    const firstWeek: (OccupancyDay & Pick<OutlookDay, "lowPct" | "highPct">)[] = forecastOccupancy({ reservations, rooms, today: issued, pickupHistory: firstWeekPickups,
      eventPickup: eventPickups(lifts, issued, DAILY_FORECAST_DAYS) }).days;
    const later = forecastLongRange({ reservations, pickups: pickupIndex, actual, totalRooms: activeRooms, today: issued, horizon: MAX_LEAD + 1, events: lifts }).days;
    [...firstWeek, ...later.slice(DAILY_FORECAST_DAYS)].forEach((day, lead) => {
      const happened = actual.get(day.date);
      if (lead === 0 || day.date < from || happened === undefined || day.predictedOccupancyPct === undefined) return;
      pairs.push({
        night: day.date, lead, actual: happened, predicted: day.predictedOccupancyPct, baseline,
        ...(day.lowPct !== undefined && day.highPct !== undefined && { inside: happened >= day.lowPct - 0.5 && happened <= day.highPct + 0.5 })
      });
    });
    if (revenueHistory && revenue && firstNight) moneyPairs.push(...revenuePairs({
      history: revenueHistory, held: reservations, days: combineOutlook(firstWeek, later), revenue, activeRooms, issued, from, firstNight, today
    }));
  }

  return {
    from, through, activeRooms,
    nightsChecked: new Set(pairs.map(pair => pair.night)).size,
    scores: BACKTEST_RANGES.flatMap(range => scoreRange(range, pairs) ?? []),
    revenue: scoreRevenue(moneyPairs)
  };
}
