import { shiftDate } from "./types";

export const MAX_REPORT_DAYS = 90;
export type ReportPeriod = { from: string; through: string };
export type PeriodResult = ReportPeriod & { limited?: boolean };

export const periodDays = ({ from, through }: ReportPeriod) => Math.round((Date.parse(through) - Date.parse(from)) / 86_400_000) + 1;
const monthStart = (date: string) => `${date.slice(0, 7)}-01`;
const lastDays = (last: string, days: number): ReportPeriod => ({ from: shiftDate(last, 1 - days), through: last });

/** The one-tap periods. `last` is the newest completed day. */
export function reportPresets(last: string) {
  const beforeThisMonth = shiftDate(monthStart(last), -1);
  return [
    { label: "Yesterday", period: lastDays(last, 1) },
    { label: "Last 7 days", period: lastDays(last, 7) },
    { label: "Last 14 days", period: lastDays(last, 14) },
    { label: "Last 30 days", period: lastDays(last, 30) },
    { label: "This month", period: { from: monthStart(last), through: last } },
    { label: "Last month", period: { from: monthStart(beforeThisMonth), through: beforeThisMonth } },
    { label: "Last 90 days", period: lastDays(last, MAX_REPORT_DAYS) },
  ];
}

/** Order two picked days and keep them within the limit, measured from the day picked first. */
export function spanPeriod(anchor: string, other: string, last: string): PeriodResult {
  const day = other > last ? last : other;
  const furthest = MAX_REPORT_DAYS - 1;
  if (day >= anchor) {
    const limit = shiftDate(anchor, furthest);
    return day > limit ? { from: anchor, through: limit, limited: true } : { from: anchor, through: day };
  }
  const limit = shiftDate(anchor, -furthest);
  return day < limit ? { from: limit, through: anchor, limited: true } : { from: day, through: anchor };
}

/** Move the whole period back or forward by its own length. */
export function movePeriod(period: ReportPeriod, direction: -1 | 1, last: string): ReportPeriod {
  const days = periodDays(period);
  const through = shiftDate(period.through, days * direction);
  return lastDays(through > last ? last : through, days);
}

export const previousPeriod = (period: ReportPeriod): ReportPeriod => lastDays(shiftDate(period.from, -1), periodDays(period));
