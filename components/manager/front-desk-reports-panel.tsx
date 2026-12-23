"use client";

import { useRef, useState } from "react";
import { CalendarDays, ChevronDown, ClipboardCheck, FileText, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { DownloadMenu, printDownload } from "@/components/ui/download-menu";
import { downloadHotelPdf } from "@/components/ui/hotel-pdf-download";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { AI_DISCLOSURE } from "@/lib/ai/prompts";
import { analyticsDay, shiftDate } from "@/lib/analytics/types";
import { cashDifference, cashMoney } from "@/lib/cash-shift-display";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { canGenerateFrontDeskReport, canReviewFrontDeskReports } from "@/lib/permissions";
import type { DailyReportSnapshot } from "@/lib/front-desk-reports";
import type { ReportEntry } from "@/lib/daily-report-history";
import type { Role } from "@/lib/types";
import { ReportDecisionDialog } from "./daily-report-decision";
import { clearHistory, ReportHistory, ReportKPIs, ReportStatus, ReviewTimeline } from "./daily-report-history";
import { useDailyReports } from "./use-daily-reports";
import "./staff-inbox.css";
import "./daily-report.css";

const label = (key: string) => key.replaceAll("_", " ").replace(/\bgcash\b/i, "GCash").replace(/^./, first => first.toUpperCase());

function Breakdown({ title, hint, entries }: { title: string; hint: string; entries: Record<string, number | string> }) {
  const [open, setOpen] = useState(false);
  return <section className="dr-breakdown">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      <strong>{title}</strong><span>{hint}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    <dl>{Object.entries(entries).map(([key, value]) => <div key={key}><dt>{label(key)}</dt><dd>{value}</dd></div>)}
      {!Object.keys(entries).length && <div><dt>Nothing recorded</dt><dd>—</dd></div>}
    </dl>
  </section>;
}

export function ReportSnapshotView({ snapshot }: { snapshot: DailyReportSnapshot }) {
  const { reservations, collections, guestRequests, cashShifts: shifts } = snapshot;
  const methods = Object.entries(collections.byMethod ?? {});
  const variance = cashDifference(shifts?.variance);
  const shiftCount = shifts?.closed ?? 0;
  return <div className="dr-snapshot">
    <dl className="dr-highlights">
      <div><dt>Collections</dt><dd>{cashMoney(collections.total)}</dd><small>{collections.count} settled {collections.count === 1 ? "payment" : "payments"}</small></div>
      <div><dt>Arrivals</dt><dd>{reservations.arrivals}</dd><small>Checked in</small></div>
      <div><dt>Departures</dt><dd>{reservations.departures}</dd><small>Checked out</small></div>
      <div data-variance={shiftCount ? variance.tone : "neutral"}><dt>Cash variance</dt>
        <dd>{shiftCount ? cashMoney(shifts?.variance) : "—"}</dd>
        <small>{!shifts ? "Not recorded" : !shiftCount ? "No closed shifts" : variance.tone === "variance"
          ? Number(shifts.variance) < 0 ? "Shortage" : "Overage" : variance.label}</small>
      </div>
    </dl>
    <div className="dr-cash">
      <section><h3>Payment methods</h3>
        {methods.length ? <dl>{methods.map(([key, total]) => <div key={key}><dt>{label(key)}</dt><dd>{cashMoney(total)}</dd></div>)}</dl>
          : <p>{collections.count ? "Breakdown unavailable for this report." : "No settled payments."}</p>}
      </section>
      <section><h3>Cash count {shifts && <small>· {shiftCount} closed {shiftCount === 1 ? "shift" : "shifts"}</small>}</h3>
        {shiftCount ? <dl><div><dt>Expected</dt><dd>{cashMoney(shifts?.expected)}</dd></div>
          <div><dt>Counted</dt><dd>{cashMoney(shifts?.counted)}</dd></div></dl>
          : <p>{shifts ? "No cash shift closed on this day." : "Cash counts were not recorded in this snapshot."}</p>}
      </section>
    </div>
    <div className="dr-groups">
      <Breakdown title="Reservations" hint={reservations.created + " new · " + reservations.cancelled + " cancelled · " + reservations.noShow + " no-shows"}
        entries={{ ...reservations.bySource, Cancelled: reservations.cancelled, "No-shows": reservations.noShow }} />
      <Breakdown title="Payments by purpose" hint={collections.count + (collections.count === 1 ? " transaction" : " transactions")} entries={collections.byPurpose} />
      <Breakdown title="Guest requests" hint={guestRequests.opened + " opened · " + guestRequests.escalated + " escalated"}
        entries={{ Opened: guestRequests.opened, Escalated: guestRequests.escalated,
          ...Object.fromEntries(Object.entries(guestRequests.openByDepartment).map(([key, value]) => ["Open · " + label(key), value])) }} />
      {snapshot.housekeeping && <Breakdown title="Room care turnover"
        hint={snapshot.housekeeping.tasksCompleted + " completed · " + snapshot.housekeeping.awaitingInspection + " awaiting inspection"}
        entries={{ "Tasks completed": snapshot.housekeeping.tasksCompleted, "Awaiting inspection": snapshot.housekeeping.awaitingInspection,
          "Avg turnaround (min)": snapshot.housekeeping.avgTurnaroundMinutes ?? "—", ...snapshot.housekeeping.byType }} />}
      <Breakdown title="Transportation" hint="Requests by status" entries={snapshot.transportation} />
      <Breakdown title="Exception approvals" hint="Raised on this day" entries={snapshot.approvals} />
      <Breakdown title="Rooms at generation" hint={"As of " + formatHotelDateTime(snapshot.generatedAt)} entries={snapshot.rooms} />
    </div>
  </div>;
}

type ExecutiveDigest = { executiveOverview: string; bottlenecks: string[]; actionPlan: string[] };

// AI Executive Digest — advisory narration over the authoritative snapshot.
// The operational view offers this on demand to the reviewing Manager.
function ExecutiveDigestCard({ reportDate }: { reportDate: string }) {
  const [open, setOpen] = useState(false);
  const [digest, setDigest] = useState<ExecutiveDigest | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  async function refresh() {
    setLoading(true);
    setMessage("");
    try {
      const response = await fetchPublic("/api/ai/report-summary", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: reportDate, mode: "digest" })
      });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error ?? "Unable to build the digest.");
      if (!body.data) { setDigest(null); setMessage(body.message ?? "AI assistance is temporarily unavailable."); return; }
      setDigest(body.data);
    } catch (cause) {
      setDigest(null);
      setMessage(userMessage(cause, "Unable to build the digest."));
    } finally { setLoading(false); }
  }
  return (
    <details className="si-box dr-digest" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary><Sparkles size={16} aria-hidden="true" /> AI Executive Digest · {formatStayDate(reportDate)}</summary>
      <div className="ai-digest-body">
        <p>Optional summary of activity for this date. Review the saved figures before deciding.</p>
        <button className="si-button" onClick={() => void refresh()} disabled={loading}>
          {loading ? "Reading the day…" : digest ? "Refresh digest" : "Generate digest"}
        </button>
        {loading && <HavenSkeletonCard hasHeader />}
        {message && <p role="status">{message}</p>}
        {digest && !loading && <>
          <h4>Executive overview</h4>
          <p>{digest.executiveOverview}</p>
          {digest.bottlenecks.length > 0 && <><h4>Operational bottlenecks</h4><ul>{digest.bottlenecks.map((b, i) => <li key={i}>{b}</li>)}</ul></>}
          {digest.actionPlan.length > 0 && <><h4>Manager action plan</h4><ul>{digest.actionPlan.map((a, i) => <li key={i}>{a}</li>)}</ul></>}
          <p className="concierge-disclosure">{AI_DISCLOSURE}</p>
        </>}
      </div>
    </details>
  );
}

export default function FrontDeskReportsPanel({ role, initialDate }: { role: Role; initialDate?: string }) {
  return <Workspace key={role + initialDate} role={role} initialDate={initialDate} />;
}

function Workspace({ role, initialDate }: { role: Role; initialDate?: string }) {
  const reports = useDailyReports();
  return <DailyReportsWorkspace role={role} initialDate={initialDate} reports={reports} />;
}

export function DailyReportsWorkspace({ role, initialDate, reports, historyDate }: {
  role: Role; initialDate?: string; reports: ReturnType<typeof useDailyReports>; historyDate?: string;
}) {
  const today = analyticsDay(new Date());
  const yesterday = shiftDate(today, -1);
  const [date, setDate] = useState(initialDate ?? today);
  const [filters, setFilters] = useState(historyDate ? { ...clearHistory, from: historyDate, to: historyDate } : clearHistory);
  const day = useRef<HTMLElement>(null);
  const { rows, index, active, decision, error, notice, close, refresh } = reports;
  const canGenerate = canGenerateFrontDeskReport(role);
  const canReview = canReviewFrontDeskReports(role);
  const validDay = Boolean(date && date <= today);
  const latest = index.byDay.get(date);
  const returned = latest?.status === "returned";
  const document = active?.document;
  const target = active?.target;
  const inHistory = target?.place === "history";
  const saved = document?.row;
  const preview = document && !saved;
  const digestDate = inHistory ? target.row.report_date : today;

  function changeDate(value: string) {
    close();
    reports.setNotice(undefined);
    setDate(value);
  }
  function showDay(row?: ReportEntry) {
    const selected = row?.report_date ?? date;
    setDate(selected);
    void reports.open({ place: "day", date: selected, supersedes: row?.id });
    if (row) day.current?.scrollIntoView?.({ block: "start" });
  }
  function updateFilters(change: Partial<typeof clearHistory>) {
    if (inHistory) close();
    setFilters(previous => ({ ...previous, page: 1, ...change }));
  }

  const reader = active && (active.error ? <div role="alert" className="dr-warning">
    <span>{active.error}</span>
    <button className="si-button" onClick={() => void reports.open(active.target)}>Try again</button>
    <button className="si-link" onClick={refresh}>Refresh history</button>
  </div> : !document ? <p role="status" className="dr-loading">Preparing report…</p> :
    <article className="dr-document report-preview" aria-label={saved ? "Saved report" : "Report preview"}>
      <header className="si-record">
        <div>
          <small>{saved ? "Saved snapshot" : document.supersedes ? "Revised preview" : "Preview ready"}</small>
          <h2>{formatStayDate(document.snapshot.reportDate)}</h2>
          <small>Generated {formatHotelDateTime(document.snapshot.generatedAt)} · Manila time</small>
        </div>
        <div className="si-actions report-actions">
          <DownloadMenu label="Download daily operations report" actions={saved ? [
            { value: "pdf", label: "Download PDF", run: () => downloadHotelPdf("daily-operations-report", saved.id) }, printDownload,
          ] : [printDownload]} />
          {preview && canGenerate && <button className="si-button primary" disabled={!document.snapshot.previewVersion || document.snapshot.reportDate !== date}
            onClick={() => reports.setDecision("submit")}><Send size={15} />{document.supersedes ? "Resubmit to Manager" : "Submit to Manager"}</button>}
          {canReview && saved?.status === "submitted" && <>
            <button className="si-button" onClick={() => reports.setDecision("return")}>Return for revision</button>
            <button className="si-button primary" onClick={() => reports.setDecision("acknowledge")}><ClipboardCheck size={16} />Acknowledge</button>
          </>}
          {canGenerate && saved?.status === "returned" && !index.revised.has(saved.id) &&
            <button className="si-button primary" onClick={() => showDay(saved)}>Prepare revision</button>}
          {!inHistory && <button className="si-button" aria-label="Close report" onClick={close}><X size={16} /></button>}
        </div>
      </header>
      {preview && <p className="dr-caption">{document.snapshot.previewVersion
        ? "Submit the current preview for Manager review. Downloading a copy keeps it unsubmitted."
        : "This preview cannot be submitted. Generate it again to verify the latest figures."}</p>}
      {saved && <ReviewTimeline row={saved} index={index} />}
      <ReportSnapshotView snapshot={document.snapshot} />
    </article>);

  return <section className="si-workspace dr-workspace" data-print={document ? (inHistory ? "history" : "day") : undefined}>
    <header className="si-title">
      <div><small>{canGenerate ? "Front Desk" : canReview ? "Manager review" : "Saved snapshots · Read only"}</small>
        <h1>{canGenerate ? "Daily operations report" : "Front Desk reports"}</h1>
      </div>
      <button className="si-button" aria-label="Refresh report history" disabled={!rows && !error} onClick={refresh}><RefreshCw size={15} /><span>Refresh</span></button>
    </header>
    {notice && <div role={notice.warning ? "alert" : "status"} className={notice.warning ? "dr-warning" : "dr-notice"}><span>{notice.message}</span>
      <button className="si-link" aria-label="Dismiss message" onClick={() => reports.setNotice(undefined)}><X size={16} /></button>
    </div>}
    {error ? <div role="alert" className="si-box dr-warning"><span>{error} Report totals could not be confirmed.</span>
      <button className="si-button" onClick={refresh}>Retry history</button></div>
      : !rows ? <HavenSkeletonCard hasHeader /> : <>
        <ReportKPIs index={index} status={filters.status} select={status => updateFilters({ status })} />
        {canGenerate && <section className="si-box dr-day" aria-label="Hotel day" ref={day}>
          <div className="dr-day-bar">
            <div className="dr-day-title"><CalendarDays size={19} />
              <div><h2>{date === today ? "Today’s report" : date === yesterday ? "Yesterday’s report" : "Daily report"}</h2>
                {latest ? <ReportStatus row={latest} index={index} /> : <small>{validDay ? "Not submitted" : "Choose today or a past date"}</small>}
              </div>
            </div>
            <div className="dr-day-tools">
              <div className="dr-quick">
                <button aria-pressed={date === today} onClick={() => date !== today && changeDate(today)}>Today</button>
                <button aria-pressed={date === yesterday} onClick={() => date !== yesterday && changeDate(yesterday)}>Yesterday</button>
              </div>
              <input aria-label="Report date" type="date" value={date} max={today} onChange={event => changeDate(event.target.value)} />
              {(!active || inHistory) && <button className="si-button primary" disabled={!validDay}
                onClick={() => latest && !returned ? void reports.open({ place: "day", row: latest }) : showDay(latest)}>
                <FileText size={16}/>{!latest ? "Generate preview" : returned ? "Prepare revision" : latest.status === "submitted" ? "View submission" : "View final report"}
              </button>}
              {preview && <button className="si-link" onClick={() => showDay(latest)}>Refresh preview</button>}
            </div>
          </div>
          {returned && <div className="dr-correction"><strong>Manager’s note</strong><p>{latest.review_note || "Check the returned report before resubmitting."}</p></div>}
          {!inHistory && reader}
          {!active && !latest && <p className="dr-caption">Preview the hotel day’s activity before sending it to the Manager.</p>}
        </section>}
        {canReview && <ExecutiveDigestCard key={digestDate} reportDate={digestDate} />}
        <ReportHistory rows={rows} index={index} filters={filters} update={updateFilters} current={inHistory ? target.row.id : undefined}
          open={row => void reports.open({ place: "history", row })} close={close}>
          {inHistory && reader}
        </ReportHistory>
      </>}
    {decision && document && <ReportDecisionDialog decision={decision} report={document}
      onClose={() => reports.setDecision(undefined)} onSave={reports.save} />}
  </section>;
}
