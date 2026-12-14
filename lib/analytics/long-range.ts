import { expectedArrivals, lossRate, type ArrivalEstimate } from "./arrivals";
import { eventExtra, NO_EVENTS, type EventLifts } from "./events";
import { isWeekendNight, LEAD_SPREAD } from "./nights";
import { countNights, DAILY_FORECAST_DAYS, PICKUP_HISTORY_DAYS, type ClosedPickup, type OccupancyDay } from "./occupancy";
import { occupancyRisk, shiftDate, type ReservationLike } from "./types";

/**
 * Occupancy for the next 30, 60 or 90 nights. Each night starts from the bookings
 * already held, then adds what similar nights usually gained or lost from the same
 * distance. Similar means Friday and Saturday together, and the other five together.
 * When last year's records exist, busier or quieter weeks adjust that change.
 *
 * With enough history the change is split in two: bookings that usually cancel or do
 * not arrive, as a share of the bookings held now, and new bookings still to come.
 * Each is counted once. Confirmed holidays and events add what they usually bring.
 *
 * Saved forecasts only reach seven days ahead, so the history here is rebuilt from
 * booking records (backtest.ts). The first week keeps the standard forecast.
 */

export const LONG_RANGE_MODEL_VERSION = "occupancy-range-v2";
export const LONG_RANGE_HORIZONS = [30, 60, 90] as const;
export type LongRangeHorizon = (typeof LONG_RANGE_HORIZONS)[number];
/** Seven nights adds arrivals and holidays to the standard forecast. */
export const OUTLOOK_HORIZONS = [7, ...LONG_RANGE_HORIZONS] as const;
export type OutlookHorizon = (typeof OUTLOOK_HORIZONS)[number];
export const MAX_LEAD = 90;
export const LAST_YEAR_OFFSET = 364; // Keeps the same weekday.
const MIN_SIMILAR_NIGHTS = 8;
const SEASON_LIMITS = [0.75, 1.35] as const;

export type ForecastConfidence = "standard" | "less_certain" | "rough";
export type OutlookDay = OccupancyDay & {
  confidence: ForecastConfidence;
  /** Where the middle 8 in 10 similar past nights ended. */
  lowPct?: number;
  highPct?: number;
  /** How many of the booked rooms usually stay. Missing when there is too little history. */
  arrivals?: ArrivalEstimate;
};

export const confidenceFor = (lead: number): ForecastConfidence =>
  lead < DAILY_FORECAST_DAYS ? "standard" : lead <= 30 ? "less_certain" : "rough";

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const quantile = (sorted: readonly number[], share: number) => {
  const position = (sorted.length - 1) * share;
  const below = Math.floor(position);
  return sorted[below] + ((sorted[below + 1] ?? sorted[below]) - sorted[below]) * (position - below);
};

export type PickupIndex = ReadonlyMap<string, readonly (ClosedPickup | undefined)[]>;

export function indexPickups(pickups: readonly ClosedPickup[]): PickupIndex {
  const nights = new Map<string, (ClosedPickup | undefined)[]>();
  for (const pickup of pickups) {
    const leads = nights.get(pickup.night) ?? [];
    leads[pickup.lead] = pickup;
    nights.set(pickup.night, leads);
  }
  return nights;
}

/** How busy the same week was last year, against the 12 weeks this forecast learns from. */
export function seasonFactors(actual: ReadonlyMap<string, number>, today: string): (night: string) => number | null {
  const collect = (from: string, count: number) => Array.from({ length: count }, (_, index) => actual.get(shiftDate(from, index)))
    .filter((value): value is number => value !== undefined);
  const learning = collect(shiftDate(today, -LAST_YEAR_OFFSET - PICKUP_HISTORY_DAYS), PICKUP_HISTORY_DAYS);
  const usual = learning.length < PICKUP_HISTORY_DAYS * 0.75 ? 0 : mean(learning);
  return night => {
    const week = usual > 0 ? collect(shiftDate(night, -LAST_YEAR_OFFSET - 3), 7) : [];
    return week.length < 7 ? null : Math.min(SEASON_LIMITS[1], Math.max(SEASON_LIMITS[0], mean(week) / usual));
  };
}

export function forecastLongRange({ reservations, pickups, actual, totalRooms, serviceableRooms = totalRooms, today, horizon, events = NO_EVENTS }: {
  reservations: ReservationLike[];
  pickups: PickupIndex;
  actual: ReadonlyMap<string, number>;
  totalRooms: number;
  serviceableRooms?: number;
  today: string;
  horizon: number;
  events?: EventLifts;
}): { days: OutlookDay[]; usesLastYear: boolean } {
  // A night only teaches the forecast once it has ended.
  const similar = { weekend: [] as (readonly (ClosedPickup | undefined)[])[], weekday: [] as (readonly (ClosedPickup | undefined)[])[] };
  for (let offset = 1; offset <= PICKUP_HISTORY_DAYS; offset++) {
    const night = shiftDate(today, -offset);
    const leads = pickups.get(night);
    // Event nights are learned separately, so they do not raise ordinary nights.
    if (leads && !events.isEventNight.has(night)) similar[isWeekendNight(night) ? "weekend" : "weekday"].push(leads);
  }

  const seasonFor = seasonFactors(actual, today);
  // The range may widen with distance but never narrows again.
  const widest = { weekend: [0, 0], weekday: [0, 0] };
  let usesLastYear = false;
  const days = Array.from({ length: Math.min(horizon, MAX_LEAD + 1) }, (_, lead): OutlookDay => {
    const date = shiftDate(today, lead);
    const kind = isWeekendNight(date) ? "weekend" : "weekday";
    const booked = countNights(reservations, date, false);
    const bookedPct = totalRooms ? Math.round(booked / totalRooms * 100) : 0;
    const loss = lossRate(similar[kind], lead);
    const changes: number[] = [];
    let nights = 0;
    for (const leads of similar[kind]) {
      const before = changes.length;
      for (let near = Math.max(0, lead - LEAD_SPREAD); near <= lead + LEAD_SPREAD; near++) {
        const pickup = leads[near];
        if (pickup) changes.push(pickup.occupied - pickup.booked * (1 - (loss?.rate ?? 0)));
      }
      if (changes.length > before) nights++;
    }
    const day: OutlookDay = {
      date, totalRooms, serviceableRooms, knownOccupied: booked, knownOccupancyPct: bookedPct,
      roomsAvailableToSell: Math.max(0, serviceableRooms - booked), overbookedRooms: Math.max(0, booked - serviceableRooms),
      riskLevel: occupancyRisk(bookedPct), dataQuality: "limited", basisObservations: nights, confidence: confidenceFor(lead),
      ...(loss && booked > 0 && { arrivals: expectedArrivals(booked, loss) })
    };
    if (totalRooms <= 0 || nights < MIN_SIMILAR_NIGHTS) return day;

    const extra = eventExtra(events, date, today, lead, loss ? "fresh" : "net");
    // Last year's same week held the same holiday. The weeks on either side show the season without counting it twice.
    const weeks = (extra === null ? [0] : [-7, 7]).flatMap(shift => seasonFor(shiftDate(date, shift)) ?? []);
    const season = weeks.length ? mean(weeks) : null;
    if (season !== null) usesLastYear = true;
    const usual = mean(changes);
    const staying = booked * (1 - (loss?.rate ?? 0));
    const change = usual * (season ?? 1) + (extra ?? 0);
    changes.sort((a, b) => a - b);
    widest[kind][0] = Math.max(widest[kind][0], usual - quantile(changes, 0.1));
    widest[kind][1] = Math.max(widest[kind][1], quantile(changes, 0.9) - usual);
    const rooms = (value: number) => Math.max(0, Math.min(totalRooms, value));
    const percent = (value: number) => Math.round(rooms(value) / totalRooms * 100);
    const expected = Math.round(rooms(staying + change));
    return {
      ...day, predictedOccupied: expected, predictedOccupancyPct: percent(expected), pickupRooms: expected - booked, ...(extra !== null && { eventRooms: Math.round(extra) }),
      lowPct: Math.min(percent(expected), percent(staying + change - widest[kind][0])),
      highPct: Math.max(percent(expected), percent(staying + change + widest[kind][1])),
      riskLevel: occupancyRisk(percent(expected)), dataQuality: nights >= 14 && lead < DAILY_FORECAST_DAYS ? "medium" : "limited"
    };
  });
  return { days, usesLastYear };
}

/** The first week keeps the standard estimate, so a night never shows two different numbers. */
export function combineOutlook(standard: readonly OccupancyDay[], longRange: readonly OutlookDay[]): OutlookDay[] {
  const known = new Map(standard.map(day => [day.date, day]));
  return longRange.map(day => {
    const first = known.get(day.date);
    if (!first) return day;
    if (first.predictedOccupancyPct === undefined) return { ...day, ...first, predictedOccupied: day.predictedOccupied, predictedOccupancyPct: day.predictedOccupancyPct };
    return {
      ...day, ...first, eventRooms: first.eventRooms,
      lowPct: day.lowPct === undefined ? undefined : Math.min(day.lowPct, first.predictedOccupancyPct),
      highPct: day.highPct === undefined ? undefined : Math.max(day.highPct, first.predictedOccupancyPct)
    };
  });
}
