import type { DailyReportSnapshot } from "./front-desk-reports";

export const reportPageSize = 10;
export type ReportStatus = "submitted" | "acknowledged" | "returned";
export type ReportFilter = ReportStatus | "all";

export type ReportEntry = {
  id: string;
  report_date: string;
  submitted_at: string;
  submitted_by_name: string | null;
  status: ReportStatus;
  reviewed_at: string | null;
  reviewed_by_name: string | null;
  review_note: string | null;
  supersedes: string | null;
  version: number;
  trend?: { collections: number | null; arrivals: number | null; departures: number | null };
};
export type ReportDocument = { snapshot: DailyReportSnapshot; row?: ReportEntry; supersedes?: string };
export type ReportDecision = "submit" | "acknowledge" | "return";

export const reportLabels = {
  submitted: "Awaiting review", returned: "Needs revision", acknowledged: "Acknowledged", all: "Total reports",
};

// Keep every saved version in history. Only the latest return can still need a correction.
export function indexReports(rows: ReportEntry[]) {
  const byDay = new Map<string, ReportEntry>();
  const byId = new Map(rows.map(row => [row.id, row]));
  const revised = new Set(rows.flatMap(row => row.supersedes ? [row.supersedes] : []));
  const counts = { submitted: 0, acknowledged: 0, returned: 0, all: rows.length };
  for (const row of rows) {
    if (!byDay.has(row.report_date)) byDay.set(row.report_date, row);
    if (row.status === "returned" && byDay.get(row.report_date)?.id !== row.id) revised.add(row.id);
    if (!revised.has(row.id)) counts[row.status]++;
  }
  function lineage(row: ReportEntry) {
    const result = [row];
    const seen = new Set([row.id]);
    let prior = row.supersedes;
    while (prior && !seen.has(prior)) {
      const entry = byId.get(prior);
      if (!entry || entry.report_date !== row.report_date) break;
      result.push(entry);
      seen.add(prior);
      prior = entry.supersedes;
    }
    return result.reverse();
  }
  return { byDay, byId, revised, counts, lineage };
}

export type ReportIndex = ReturnType<typeof indexReports>;
export function filterReports(rows: ReportEntry[], index: ReportIndex, status: ReportFilter, search: string, from: string, to: string) {
  const term = search.trim().toLowerCase();
  return rows.filter(row =>
    (status === "all" || (row.status === status && !index.revised.has(row.id))) &&
    (!from || row.report_date >= from) && (!to || row.report_date <= to) &&
    (!term || row.submitted_by_name?.toLowerCase().includes(term)));
}

export const reportLabel = (key: string) => key.replaceAll("_", " ").replace(/\bgcash\b/i, "GCash").replace(/^./, first => first.toUpperCase());
