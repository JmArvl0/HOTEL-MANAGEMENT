import type { BookingRecord } from "./backtest";
import type { OutlookDay } from "./long-range";
import { ratesAsOf, type ApprovedRate } from "./rate-history";
import { agreedNightPrice, forecastRevenue, REVENUE_PERIODS, type RevenueBooking, type RevenueRoomType } from "./revenue";
import { NIGHT_COVERING_PAST_STATUSES, shiftDate } from "./types";

/**
 * Checks the revenue forecast the same way as the occupancy forecast: it is made again for
 * past days with only what was known then, and compared with the room revenue of the nights
 * that followed. Rooms not booked yet are priced with the rates live on that day. The base
 * rate has no history, so today's is used.
 */

export type RevenueHistory = { bookings: ReadonlyMap<string, RevenueBooking>; roomTypes: readonly RevenueRoomType[]; rates: readonly ApprovedRate[] };
export type RevenueScore = {
  key: `revenue-${number}`; days: number;
  /** Past forecasts compared. Their nights overlap. */
  comparisons: number;
  /** Average miss as a share of the average real revenue. */
  errorPercent: number;
  /** Positive means the forecast was usually too high. */
  biasPercent: number;
  /** The same miss when the period just before is used as the guess. */
  baselinePercent: number | null;
  meanError: number;
  averageActual: number;
  insideRange: number;
};
export type RevenuePair = { days: number; predicted: number; low: number; high: number; actual: number; baseline: number | null };

const MIN_REVENUE_COMPARISONS = 14;
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const tenth = (value: number) => Math.round(value * 10) / 10 || 0;

/** Pesos per closed night, with the same rule as the Owner's business results. */
export function closedRevenue(records: readonly BookingRecord[], bookings: RevenueHistory["bookings"], today: string) {
  const revenue = new Map<string, number>();
  for (const record of records) {
    const booking = bookings.get(record.id);
    if (!booking || !(NIGHT_COVERING_PAST_STATUSES as readonly string[]).includes(record.status)) continue;
    const { at, perNight } = agreedNightPrice(booking);
    for (let night = record.check_in; night < record.check_out && night < today; night = shiftDate(night, 1)) {
      revenue.set(night, (revenue.get(night) ?? 0) + (at(night) ?? perNight ?? 0) / 100);
    }
  }
  return revenue;
}

export function revenuePairs({ history, held, days, revenue, activeRooms, issued, from, firstNight, today }: {
  history: RevenueHistory; held: readonly { id: string }[]; days: readonly OutlookDay[]; revenue: ReadonlyMap<string, number>;
  activeRooms: number; issued: string; from: string; firstNight: string; today: string;
}): RevenuePair[] {
  const total = (start: string, length: number) => Array.from({ length }, (_, index) => revenue.get(shiftDate(start, index)) ?? 0).reduce((sum, value) => sum + value, 0);
  const { periods } = forecastRevenue({
    days, bookings: held.flatMap(row => history.bookings.get(row.id) ?? []), roomTypes: history.roomTypes,
    plans: ratesAsOf(history.rates, issued), serviceableRooms: activeRooms, today: issued
  });
  return periods.flatMap(period => period.expected && period.through >= from && period.through < today ? [{
    days: period.days, predicted: period.expected.revenue, low: period.expected.low, high: period.expected.high,
    actual: total(issued, period.days), baseline: shiftDate(issued, -period.days) >= firstNight ? total(shiftDate(issued, -period.days), period.days) : null
  }] : []);
}

export function scoreRevenue(all: readonly RevenuePair[]): RevenueScore[] {
  return REVENUE_PERIODS.flatMap((days): RevenueScore[] => {
    const pairs = all.filter(pair => pair.days === days);
    if (pairs.length < MIN_REVENUE_COMPARISONS) return [];
    const averageActual = mean(pairs.map(pair => pair.actual));
    if (averageActual <= 0) return [];
    const share = (value: number) => tenth(value / averageActual * 100);
    const meanError = mean(pairs.map(pair => Math.abs(pair.predicted - pair.actual)));
    return [{
      key: `revenue-${days}`, days, comparisons: pairs.length, errorPercent: share(meanError),
      biasPercent: share(mean(pairs.map(pair => pair.predicted - pair.actual))),
      baselinePercent: pairs.every(pair => pair.baseline !== null) ? share(mean(pairs.map(pair => Math.abs(pair.baseline! - pair.actual)))) : null,
      meanError: Math.round(meanError), averageActual: Math.round(averageActual),
      insideRange: Math.round(mean(pairs.map(pair => pair.actual >= pair.low - 1 && pair.actual <= pair.high + 1 ? 100 : 0)))
    }];
  });
}
