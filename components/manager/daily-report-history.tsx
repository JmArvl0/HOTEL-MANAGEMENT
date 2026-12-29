"use client";

import { useMemo } from "react";
import { CheckCircle2, ChevronRight, Clock3, History, RotateCcw } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { TablePagination, paginateTableRows } from "@/components/ui/table-pagination";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import {
  filterReports, reportLabels, reportPageSize,
  type ReportEntry, type ReportFilter, type ReportIndex,
} from "@/lib/daily-report-history";

export function ReportStatus({ row, index }: { row: ReportEntry; index: ReportIndex }) {
  const status = index.revised.has(row.id) ? "revised" : row.status;
  const Icon = { revised: History, submitted: Clock3, acknowledged: CheckCircle2, returned: RotateCcw }[status];
  return <span className="dr-status" data-status={status}>
    <Icon size={14} aria-hidden="true" />{status === "revised" ? "Replaced" : reportLabels[status]}
  </span>;
}

export function ReviewTimeline({ row, index, open }: {
  row: ReportEntry; index: ReportIndex; open: (entry: ReportEntry) => void;
}) {
  const latest = index.byDay.get(row.report_date) ?? row;
  const series = index.lineage(latest);
  if (!series.some(entry => entry.id === row.id)) series.unshift(row);
  return <ol className="dr-timeline" aria-label="Report timeline">
    {series.map((entry, position) => <li key={entry.id} data-status={entry.status}>
      <div className="dr-row">
        <b>{entry.supersedes ? "Resubmitted" : "Submitted"}</b>
        {entry.id !== row.id && <button className="si-link report-actions" onClick={() => open(entry)}>
          View version {position + 1}
        </button>}
      </div>
      <span>{entry.submitted_by_name || "Front Desk"} · {formatHotelDateTime(entry.submitted_at)}</span>
      {entry.status !== "submitted" && <>
        <b>{entry.status === "returned" ? "Returned" : "Acknowledged"}</b>
        <span>{entry.reviewed_by_name || "Manager"} · {formatHotelDateTime(entry.reviewed_at)}</span>
        {entry.review_note && (entry.id !== row.id || entry.status !== "returned") && <p>{entry.review_note}</p>}
      </>}
    </li>)}
  </ol>;
}

const statuses = { ...reportLabels, revised: "Replaced" };
type Status = ReportFilter | "revised";
export const clearHistory = { status: "all" as Status, from: "", to: "", search: "", page: 1 };

export function ReportHistory({ rows, index, filters, update, current, open, close }: {
  rows: ReportEntry[]; index: ReportIndex; filters: typeof clearHistory;
  update: (value: Partial<typeof clearHistory>) => void;
  current?: string; open: (entry: ReportEntry) => void; close: () => void;
}) {
  const { status, search, from, to, page } = filters;
  const badRange = Boolean(from && to && from > to);
  const matches = useMemo(() => {
    const revised = status === "revised";
    return filterReports(revised ? rows.filter(row => index.revised.has(row.id)) : rows,
      index, revised ? "all" : status, search, from, to);
  }, [rows, index, status, search, from, to]);
  const result = paginateTableRows(matches, page, reportPageSize);
  const filtered = status !== "all" || Boolean(search || from || to);
  return <Modal isOpen title="Report history" size="xl" onClose={close} confirmDiscard={false}
    footer={matches.length ? <TablePagination {...result} noun="reports" onPageChange={page => update({ page })} /> : undefined}>
    <section className="si-workspace dr-workspace dr-history" aria-label="Report filters and results">
      <div className="dr-filters" role="group" aria-label="Report status">
        {(["all", "submitted", "returned", "acknowledged", "revised"] as const).map(key =>
          <button key={key} className="si-button" aria-pressed={status === key} data-status={key}
            onClick={() => update({ status: key === status ? "all" : key })}>
            {statuses[key]} <b>{key === "revised" ? index.revised.size : index.counts[key]}</b>
          </button>)}
      </div>
      <div className="si-tools">
        <HavenSearchInput label="Search by submitting staff" placeholder="Find staff" value={search}
          onValueChange={value => update({ search: value })} debounceMs={180} />
        <label>From<input aria-label="Report date from" type="date" value={from} max={to || undefined}
          onChange={event => update({ from: event.target.value })} /></label>
        <label>To<input aria-label="Report date to" type="date" value={to} min={from || undefined}
          onChange={event => update({ to: event.target.value })} /></label>
        {filtered && <button className="si-link" onClick={() => update(clearHistory)}>Clear filters</button>}
      </div>
      {badRange ? <p className="dr-warning" role="alert">Choose an end date on or after the start date.</p>
        : !matches.length ? <div className="si-empty" role="status">
          <h3>{rows.length ? "No matching reports" : "No reports submitted yet"}</h3>
          <p>{rows.length ? "Change the dates, staff name or status." : "Saved daily reports will appear here."}</p>
        </div> : <div className="dr-versions">
          {result.rows.map(row => <button key={row.id} aria-current={row.id === current}
            aria-label={"View report " + formatStayDate(row.report_date)}
            aria-describedby={"dr-author-" + row.id + " dr-state-" + row.id} onClick={() => open(row)}>
            <strong>{formatStayDate(row.report_date)}{row.supersedes && <small>Resubmission</small>}</strong>
            <span id={"dr-author-" + row.id}>{row.submitted_by_name || "Front Desk"}<small>Updated {formatHotelDateTime(row.reviewed_at || row.submitted_at)}</small></span>
            <span id={"dr-state-" + row.id}><ReportStatus row={row} index={index} /></span>
            <ChevronRight size={17} aria-hidden="true" />
          </button>)}
        </div>}
    </section>
  </Modal>;
}
