import type { AnalyticalReport, ReportRange } from "@/lib/analytics/analytical-report";

export type Snapshot = AnalyticalReport & { calendarToday: string };
export type Filters = ReportRange & { roomType: string; source: string };
export const metrics = {
  accrual: "Booked room accrual", bookedOccupancy: "Booked occupancy", adr: "ADR", revpar: "RevPAR",
  actual: "Recorded occupancy", collections: "Settled collections", refunds: "Refunds",
};
export type Metric = keyof typeof metrics;
export const isRate = (metric: Metric) => metric === "bookedOccupancy" || metric === "actual";
const price = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const number = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "UTC" });
const shortDay = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
export const dateLabel = (date: string, short = false) => (short ? shortDay : day).format(Date.parse(date));
export const period = ({ from, through }: ReportRange) => from === through ? dateLabel(from)
  : dateLabel(from, from.slice(0, 4) === through.slice(0, 4)) + " – " + dateLabel(through);
export const generated = (data: AnalyticalReport) => new Intl.DateTimeFormat("en-PH", {
  timeZone: data.zone, dateStyle: "medium", timeStyle: "short",
}).format(Date.parse(data.generatedAt)) + " · " + data.zone;
export const scope = (filters: Filters) => (filters.roomType || "All room types") + " · " + (filters.source || "All sources");
export const fmt = (value: number | null, suffix = "") => value === null ? "—" : number.format(value) + suffix;
export const money = (value: number | null) => value === null ? "—" : price.format(value);
export const display = (key: Metric, value: number | null) => isRate(key) ? fmt(value, "%") : money(value);

export function change(key: Metric, current: number | null, prior: number | null) {
  if (current === null || prior === null) return null;
  const diff = current - prior;
  if (Math.abs(diff) < 0.005) return "No change";
  return (diff > 0 ? "+" : "−") + (isRate(key) ? fmt(Math.abs(diff), " pp") : money(Math.abs(diff)));
}

export function unavailable(row: AnalyticalReport["current"], key: Metric) {
  if (row[key] !== null) return "";
  if (key === "actual") return "Missing occupancy records";
  if (row.closedDays < row.expected) return "Missing night audits";
  if (row.capacity === null) return "Incomplete closing inventory";
  if (key === "adr" && !row.booked) return "No booked nights";
  if ((key === "bookedOccupancy" || key === "revpar") && !row.capacity) return "No serviceable supply";
  return "Missing room prices";
}
