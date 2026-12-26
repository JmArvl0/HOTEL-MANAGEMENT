import { formatPeso, formatStayDate } from "@/lib/format";
import type { BusinessPerformance } from "@/lib/analytics/performance";
import type { HousekeepingForecast } from "@/lib/analytics/housekeeping";
import type { InventoryForecast } from "@/lib/analytics/inventory";
import type { OccupancyForecast } from "@/lib/analytics/occupancy";

/**
 * The small graphs in the conversation. HAVEN draws them from the record the AI just read,
 * so the AI only chooses which one to show and never gives it a number.
 */
export interface GraphPoint { label: string; /** The label in full, for the line under the graph. */ name: string; values: number[]; /** The number at the end of each bar, or on top of the column. */ marks: string[]; /** Every value in words. */ text: string }
export interface Graph {
  title: string;
  /** Columns stack one night or day. Rows put each value on its own bar. */
  kind: "columns" | "rows";
  series: string[]; points: GraphPoint[];
  /** The top of the scale when it is not the largest value, such as 100%. */
  max?: number;
  note?: string;
}

const day = (date: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(new Date(`${date}T00:00:00Z`));
const short = (date: string) => day(date, { weekday: "short" });
const long = (date: string) => day(date, { weekday: "short", month: "short", day: "numeric" });
const count = (value: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
const SUPPLIES_SHOWN = 5;

function income({ today, monthToDate }: Pick<BusinessPerformance, "today" | "monthToDate">): Graph {
  const earlier = monthToDate.previous.flatMap(({ label, totals }) => totals ? [{ label, revenue: totals.revenue }] : []);
  return {
    title: "Room income", kind: "rows", series: ["Income"],
    points: [{ label: "This month so far", revenue: monthToDate.current.revenue }, ...earlier].map(({ label, revenue }) => ({ label, name: label, values: [revenue], marks: [formatPeso(revenue)], text: formatPeso(revenue) })),
    note: `Up to tonight, ${formatStayDate(today)}.${earlier.length ? "" : " There is no earlier month to compare with yet."}`,
  };
}

/** The forecast includes a separate day-seven lead. The chat week starts tonight. */
export function occupancyWeek(data: unknown) {
  const forecast = data as OccupancyForecast;
  return forecast.days.length <= 7 ? forecast : { ...forecast, days: forecast.days.slice(0, 7) };
}

function occupancy({ days }: Pick<OccupancyForecast, "days">): Graph {
  const unsure = days.some(row => row.predictedOccupancyPct === undefined);
  return {
    title: "How full each night is", kind: "columns", series: ["Booked", "Expected to be added"], max: Math.max(100, ...days.map(row => row.knownOccupancyPct)),
    points: days.map(({ date, knownOccupancyPct: booked, predictedOccupancyPct: expected }) => ({
      label: short(date), name: long(date), values: [booked, Math.max(0, (expected ?? booked) - booked)], marks: [`${count(Math.max(booked, expected ?? booked))}%`],
      text: `${count(booked)}% booked${expected === undefined ? ", no forecast" : `, ${count(expected)}% expected`}`,
    })),
    note: unsure ? "Some nights show bookings only, because there is too little history for a forecast." : undefined,
  };
}

function cleaning({ days }: Pick<HousekeepingForecast, "days">): Graph {
  return {
    title: "Rooms to clean each day", kind: "columns", series: ["After check-out", "During the stay"],
    points: days.map(({ date, checkoutCleans, stayoverServices }) => ({ label: short(date), name: long(date), values: [checkoutCleans, stayoverServices], marks: [count(checkoutCleans + stayoverServices)], text: `${count(checkoutCleans)} after check-out, ${count(stayoverServices)} during the stay` })),
  };
}

function supplies({ items }: Pick<InventoryForecast, "items">): Graph | null {
  const known = items.flatMap(item => item.predictedConsumption === null ? [] : [{ ...item, need: Math.ceil(item.predictedConsumption) }]);
  // The supplies closest to running out come first.
  const shown = known.sort((a, b) => (a.currentStock - a.need) - (b.currentStock - b.need) || a.name.localeCompare(b.name)).slice(0, SUPPLIES_SHOWN);
  return shown.length ? {
    title: "Supplies for the next 3 days", kind: "rows", series: ["Left now", "Needed"],
    points: shown.map(({ name, currentStock, need, unit }) => ({ label: name, name, values: [currentStock, need], marks: [count(currentStock), count(need)], text: `${count(currentStock)} ${unit} left, about ${count(need)} needed` })),
    note: known.length > shown.length ? "Only the supplies closest to running out are shown." : undefined,
  } : null;
}

/** Each graph with the record it is drawn from. Whoever may read the record may see the graph. */
export const GRAPHS = {
  income: { record: "getBusinessPerformance", about: "room income this month beside earlier months", draw: (data: unknown) => income(data as BusinessPerformance) },
  occupancy: { record: "getOccupancyForecast", about: "how full each of the next 7 nights is starting tonight, booked and expected", draw: (data: unknown) => occupancy(occupancyWeek(data)) },
  cleaning: { record: "getHousekeepingForecast", about: "rooms to clean each day", draw: (data: unknown) => cleaning(data as HousekeepingForecast) },
  supplies: { record: "getInventoryRiskSummary", about: "supplies left beside what the next 3 days need", draw: (data: unknown) => supplies(data as InventoryForecast) },
} as const;
export type GraphName = keyof typeof GRAPHS;
