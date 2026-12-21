import type { AnalyticalReport } from "@/lib/analytics/analytical-report";
import { roomRates } from "@/lib/analytics/report-period";
import type { Filters } from "./report-display";

export function reportCsv(data: AnalyticalReport, filters: { roomType: string; source: string }) {
  const lines: (number | string | null)[][] = [["Section", "Measure", "Date or group", "Value", "Context"],
    ["Scope", "Start", null, data.range.from, data.zone], ["Scope", "End", null, data.range.through, data.zone],
    ["Scope", "Previous start", null, data.previous.from, data.zone],
    ["Scope", "Previous end", null, data.previous.through, data.zone],
    ["Scope", "Generated", null, data.generatedAt, "UTC"],
    ["Scope", "Room type", null, filters.roomType || "All", "Booking and room-type sections"],
    ["Scope", "Booking source", null, filters.source || "All", "Booking and room-type sections"]];
  for (const [period, values] of [["Current period", data.current], ["Previous period", data.prior]] as const) {
    for (const [key, value] of Object.entries(values)) lines.push([period, key, null, value, "Property-wide"]);
  }
  for (const [label, days] of [["Daily trend", data.trend], ["Previous daily trend", data.previousTrend]] as const) {
    for (const { date, closed, ...row } of days) {
      const rates = roomRates(row.booked, row.supply, row.roomAccrual);
      for (const [key, value] of Object.entries({ ...row, closed: Number(closed), ...rates })) {
        lines.push([label, key, date, value, "Property-wide"]);
      }
    }
  }
  for (const [key, value] of Object.entries(data.booking)) if (!Array.isArray(value)) lines.push(["Bookings", key, null, value, "Selected filters"]);
  for (const [source, count] of data.booking.sources) lines.push(["Booking sources", "Reservations created", source, count, null]);
  for (const { type, ...row } of data.byRoomType) for (const [key, value] of Object.entries(row)) lines.push(["Room types", key, type, value, "Selected filters"]);
  for (const [key, value] of Object.entries(data.service)) lines.push(["Service", key, null, value, "Property-wide"]);
  for (const row of data.recurring) lines.push(["Repeat maintenance", row.category, row.location, row.count, null]);
  for (const [key, value] of Object.entries(data.forecast)) lines.push(["Occupancy forecast", key, data.forecast.model, value, "Property-wide"]);
  return lines.map(row => row.map(value => {
    const text = value == null ? "" : String(value);
    const escaped = typeof value === "string" && /^[\s\uFEFF]*[=+@-]/.test(text) ? `'${text}` : text;
    return `"${escaped.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n");
}

export function downloadReport(data: AnalyticalReport, filters: Filters) {
  const csv = reportCsv(data, filters);
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `haven-analytical-${data.range.from}-${data.range.through}.csv`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
