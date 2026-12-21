import { fromCentavos } from "@/lib/booking";
import { agreedNightPrice, type RevenueBooking } from "./revenue";
import { NIGHT_COVERING_PAST_STATUSES, NIGHT_COVERING_STATUSES, shiftDate } from "./types";

/**
 * Owner view of how the business is doing: what the hotel actually sold, compared with
 * earlier periods. Room revenue uses the price agreed with each guest per night (the same
 * rule as the Revenue Forecast), so it includes VAT and the service charge.
 */

export const PERFORMANCE_PERIODS = [30, 90] as const;
export type PerformancePeriod = typeof PERFORMANCE_PERIODS[number];

export type PerformanceStay = RevenueBooking & { id: string; status: string; source: string | null; created_at: string };
export type Totals = { nights: number; available: number; roomsSold: number; revenue: number; occupancy: number | null; adr: number | null; revpar: number | null };
export type Compared = { current: Totals; previous: { label: string; totals: Totals | null }[] };
export type TrendPoint = { day: number; date: string; revenue: number | null; previousDate: string; previous: number | null };
export type SourceShare = { source: string; bookings: number; revenue: number; share: number };
export type LossCounts = { bookings: number; cancelled: number; noShow: number };
export type PeriodView = {
  days: PerformancePeriod;
  trend: TrendPoint[]; revenue: number | null; previousRevenue: number | null;
  sources: SourceShare[]; sourceBookings: number;
  losses: { current: LossCounts; previous: LossCounts | null };
};
export type BusinessPerformance = {
  today: string; rooms: number;
  tonight: Compared; monthToDate: Compared;
  onTheBooks: Totals & { from: string; through: string };
  periods: PeriodView[];
  /** Stays whose nightly price had to be taken from the stay total. */
  withoutNightlyPrice: number;
};

const peso = (centavos: number) => fromCentavos(Math.round(centavos));
const SOURCE_LABELS: Record<string, string> = { website: "Website", "walk-in": "Walk-in", phone: "Phone", "front desk": "Front desk", direct: "Direct" };
export const sourceLabel = (value: string | null) => SOURCE_LABELS[(value ?? "").trim().toLowerCase()] ?? (value?.trim() || "Not recorded");

/** Same calendar day in another month, or that month's last day. */
export function shiftMonths(iso: string, months: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10);
}

export function businessPerformance({ stays, rooms, today, earliest }: {
  stays: readonly PerformanceStay[]; rooms: number; today: string;
  /** First night the hotel has data for; earlier comparison periods show "Not enough history". */
  earliest: string | null;
}): BusinessPerformance {
  // Room-nights and revenue per night. Nights up to tonight also count guests who already
  // left; future nights count only bookings still held.
  const sold = new Map<string, { rooms: number; revenue: number }>();
  let withoutNightlyPrice = 0;
  for (const stay of stays) {
    const price = agreedNightPrice(stay);
    let estimated = false;
    for (let date = stay.check_in; date < stay.check_out; date = shiftDate(date, 1)) {
      const counts = (date <= today ? NIGHT_COVERING_PAST_STATUSES : NIGHT_COVERING_STATUSES) as readonly string[];
      if (!counts.includes(stay.status)) continue;
      const agreed = price.at(date);
      if (agreed === undefined) estimated = true;
      const night = sold.get(date) ?? { rooms: 0, revenue: 0 };
      night.rooms++; night.revenue += agreed ?? price.perNight ?? 0;
      sold.set(date, night);
    }
    if (estimated && NIGHT_COVERING_PAST_STATUSES.includes(stay.status as never)) withoutNightlyPrice++;
  }

  const measure = (from: string, through: string): Totals => {
    let nights = 0, roomsSold = 0, revenue = 0;
    for (let date = from; date <= through; date = shiftDate(date, 1)) {
      nights++;
      const night = sold.get(date);
      roomsSold += night?.rooms ?? 0; revenue += night?.revenue ?? 0;
    }
    const available = rooms * nights;
    return {
      nights, available, roomsSold, revenue: peso(revenue),
      occupancy: available ? Math.round(roomsSold / available * 1000) / 10 : null,
      adr: roomsSold ? peso(revenue / roomsSold) : null,
      revpar: available ? peso(revenue / available) : null
    };
  };
  // Earlier periods before the hotel's first booking are "not enough history", not zero.
  const totals = (from: string, through: string) => earliest && from >= earliest ? measure(from, through) : null;
  const always = measure;

  const monthStart = `${today.slice(0, 8)}01`;
  const tonight: Compared = {
    current: always(today, today),
    previous: [
      { label: "Same night last week", totals: totals(shiftDate(today, -7), shiftDate(today, -7)) },
      { label: "Same night last month", totals: totals(shiftMonths(today, -1), shiftMonths(today, -1)) },
      { label: "Same night last year", totals: totals(shiftMonths(today, -12), shiftMonths(today, -12)) }
    ]
  };
  const monthToDate: Compared = {
    current: always(monthStart, today),
    previous: [
      { label: "Same days last month", totals: totals(shiftMonths(monthStart, -1), shiftMonths(today, -1)) },
      { label: "Same days last year", totals: totals(shiftMonths(monthStart, -12), shiftMonths(today, -12)) }
    ]
  };
  const ahead = always(today, shiftDate(today, 29));

  // A zero is meaningful only once hotel history has begun.
  const revenueOn = (date: string) => earliest && date >= earliest ? peso(sold.get(date)?.revenue ?? 0) : null;
  const periods = PERFORMANCE_PERIODS.map((days): PeriodView => {
    // Past periods end last night, so today's unfinished night never skews the comparison.
    const start = shiftDate(today, -days), before = shiftDate(start, -days);
    const trend = Array.from({ length: days }, (_, index) => {
      const date = shiftDate(start, index), previousDate = shiftDate(before, index);
      return { day: index + 1, date, revenue: revenueOn(date), previousDate, previous: revenueOn(previousDate) };
    });
    const previous = totals(before, shiftDate(start, -1));

    const made = stays.filter(stay => stay.created_at.slice(0, 10) >= start && stay.created_at.slice(0, 10) < today && !["cancelled", "pending"].includes(stay.status));
    const bySource = new Map<string, { bookings: number; revenue: number }>();
    for (const stay of made) {
      const entry = bySource.get(sourceLabel(stay.source)) ?? { bookings: 0, revenue: 0 };
      entry.bookings++; entry.revenue += Number(stay.total) || 0;
      bySource.set(sourceLabel(stay.source), entry);
    }
    const sourceRevenue = [...bySource.values()].reduce((sum, entry) => sum + entry.revenue, 0);
    const sources = [...bySource.entries()].map(([source, entry]) => ({
      source, bookings: entry.bookings, revenue: Math.round(entry.revenue * 100) / 100,
      share: sourceRevenue ? Math.round(entry.revenue / sourceRevenue * 1000) / 10 : 0
    })).sort((a, b) => b.revenue - a.revenue || b.bookings - a.bookings || a.source.localeCompare(b.source));

    // Bookings due to arrive in the period and how they ended (the cancellation forecast's basis).
    const losses = (from: string, through: string): LossCounts => {
      const due = stays.filter(stay => stay.check_in >= from && stay.check_in <= through && stay.status !== "pending");
      return { bookings: due.length, cancelled: due.filter(stay => stay.status === "cancelled").length, noShow: due.filter(stay => stay.status === "no_show").length };
    };
    return {
      days, trend, revenue: earliest && earliest < today ? measure(start, shiftDate(today, -1)).revenue : null,
      previousRevenue: previous ? previous.revenue : null,
      sources, sourceBookings: made.length,
      losses: { current: losses(start, shiftDate(today, -1)), previous: earliest && before >= earliest ? losses(before, shiftDate(start, -1)) : null }
    };
  });

  return { today, rooms, tonight, monthToDate, onTheBooks: { ...ahead, from: today, through: shiftDate(today, 29) }, periods, withoutNightlyPrice };
}
