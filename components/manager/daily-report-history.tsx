"use client";

import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ClipboardCheck, Files, History, RotateCcw, Send, X } from "lucide-react";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { TablePagination, paginateTableRows } from "@/components/ui/table-pagination";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import {
  filterReports, reportLabels, reportPageSize,
  type ReportEntry, type ReportFilter, type ReportIndex,
} from "@/lib/daily-report-history";
import { ModuleSummaryCards } from "./module-summary-cards";

export function ReportStatus({ row, index }: { row: ReportEntry; index: ReportIndex }) {
  const revised = index.revised.has(row.id);
  return <span className="dr-status" data-status={revised ? "revised" : row.status}>
    {revised ? "Revised" : reportLabels[row.status]}
  </span>;
}

export function ReportKPIs({ index, status, select }: {
  index: ReportIndex; status: ReportFilter; select: (key: ReportFilter) => void;
}) {
  const counts = index.counts;
  return <ModuleSummaryCards layout="workload" activeQueue={status} ariaLabel="Report history summary"
    onSelect={key => select(key === status ? "all" : key as ReportFilter)} cards={[
      { queue: "submitted", label: reportLabels.submitted, value: counts.submitted, hint: "Sent to Manager", icon: Send, tone: "active" },
      { queue: "returned", label: reportLabels.returned, value: counts.returned, hint: "Back with Front Desk", icon: RotateCcw, tone: "attention" },
      { queue: "acknowledged", label: reportLabels.acknowledged, value: counts.acknowledged, hint: "Review complete", icon: ClipboardCheck, tone: "done" },
      { queue: "all", label: reportLabels.all, value: counts.all, hint: "All saved versions", icon: Files, tone: "today" },
    ]} />;
}

export function ReviewTimeline({ row, index }: { row: ReportEntry; index: ReportIndex }) {
  return <ol className="dr-timeline" aria-label="Report timeline">
    {index.lineage(row).map(entry => <Fragment key={entry.id}>
      <li><b>{entry.supersedes ? "Resubmitted" : "Submitted"}</b>
        <span>{entry.submitted_by_name || "Front Desk"} · {formatHotelDateTime(entry.submitted_at)}</span></li>
      {entry.status !== "submitted" && <li data-status={entry.status}>
        <b>{entry.status === "returned" ? "Returned" : "Acknowledged"}</b>
        <span>{entry.reviewed_by_name || "Manager"} · {formatHotelDateTime(entry.reviewed_at)}</span>
        {entry.review_note && <p>{entry.review_note}</p>}
      </li>}
    </Fragment>)}
  </ol>;
}

export const clearHistory = { status: "all" as ReportFilter, from: "", to: "", search: "", page: 1 };

export function ReportHistory({ rows, index, filters, update, current, open, close, children }: {
  rows: ReportEntry[]; index: ReportIndex; filters: typeof clearHistory;
  update: (value: Partial<typeof clearHistory>) => void;
  current?: string; open: (entry: ReportEntry) => void; close: () => void; children?: ReactNode;
}) {
  const { status, search, from, to, page } = filters;
  const badRange = Boolean(from && to && from > to);
  const matches = useMemo(() => filterReports(rows, index, status, search, from, to), [rows, index, status, search, from, to]);
  const result = paginateTableRows(matches, page, reportPageSize);
  const detail = useRef<HTMLDivElement>(null);
  const returnTo = useRef("");
  const filtered = status !== "all" || Boolean(search || from || to);
  useEffect(() => {
    if (current && detail.current) {
      detail.current.focus({ preventScroll: true });
      detail.current.scrollIntoView?.({ block: "start" });
    } else if (returnTo.current) {
      document.getElementById("dr-open-" + returnTo.current)?.focus();
      returnTo.current = "";
    }
  }, [current]);

  function dismiss() {
    returnTo.current = current ?? "";
    close();
  }
  function jump(position: number) {
    update({ page: Math.floor(position / reportPageSize) + 1 });
    open(matches[position]);
  }
  return <section className="si-box dr-history" data-focused={Boolean(current)} aria-label="Report history">
    <div className="si-heading"><h2><History size={17} />Report history</h2>
      <small aria-live="polite">{status === "all" ? "All statuses" : reportLabels[status]} · {matches.length} of {rows.length}</small>
    </div>
    <div className="si-tools">
      <HavenSearchInput label="Search by submitting staff" placeholder="Search by submitting staff" value={search}
        onValueChange={value => update({ search: value })} debounceMs={180} />
      <label>From<input aria-label="Report date from" type="date" value={from} max={to || undefined}
        onChange={event => update({ from: event.target.value })} /></label>
      <label>To<input aria-label="Report date to" type="date" value={to} min={from || undefined}
        onChange={event => update({ to: event.target.value })} /></label>
      {filtered && <button className="si-link" onClick={() => update(clearHistory)}>Clear filters</button>}
    </div>
    {badRange ? <p className="dr-warning" role="alert">Choose an end date on or after the start date.</p>
      : !matches.length ? <div className="si-empty">
        <h3>{rows.length ? "No matching reports" : "No reports submitted yet"}</h3>
        <p>{rows.length ? "Change the dates, staff name or status." : "Saved daily reports will appear here."}</p>
      </div> : <>
        <table className="dr-table" aria-label="Front desk report history">
          <thead><tr><th>Report date</th><th>Submitted by</th><th>Status</th><th>Last update</th><th>Report</th></tr></thead>
          <tbody>{result.rows.map((row, offset) => {
            const selected = current === row.id;
            const position = result.start - 1 + offset;
            return <Fragment key={row.id}>
              <tr className="dr-row" data-active={selected}>
                <td><strong>{formatStayDate(row.report_date)}</strong>{row.supersedes && <small>Resubmission</small>}</td>
                <td>{row.submitted_by_name || "Front Desk"}</td>
                <td><ReportStatus row={row} index={index} /></td>
                <td>{formatHotelDateTime(row.reviewed_at || row.submitted_at)}</td>
                <td><button className="si-button" id={"dr-open-" + row.id} aria-expanded={selected}
                  aria-label={(selected ? "Close report " : "View report ") + formatStayDate(row.report_date)}
                  onClick={() => selected ? dismiss() : open(row)}>{selected ? "Close" : "View report"}</button></td>
              </tr>
              {selected && <tr className="dr-expanded"><td colSpan={5}>
                <div ref={detail} tabIndex={-1} className="dr-focus" role="region" aria-label="Selected report">
                  <div className="dr-browse">
                    <button className="si-link" onClick={dismiss}><X size={15} /> Close report</button>
                    <span>{position + 1} of {matches.length}</span>
                    <button className="si-button" aria-label="Previous report" disabled={position === 0} onClick={() => jump(position - 1)}><ChevronLeft size={16} /></button>
                    <button className="si-button" aria-label="Next report" disabled={position + 1 >= matches.length} onClick={() => jump(position + 1)}><ChevronRight size={16} /></button>
                  </div>
                  {children}
                </div>
              </td></tr>}
            </Fragment>;
          })}</tbody>
        </table>
        <TablePagination {...result} noun="reports" onPageChange={page => update({ page })} />
      </>}
  </section>;
}
