"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, FileText, History, RefreshCw, Send, Sparkles, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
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
import { reportLabel, type ReportEntry } from "@/lib/daily-report-history";
import type { Role } from "@/lib/types";
import { ReportDecisionDialog } from "./daily-report-decision";
import { clearHistory, ReportHistory, ReportStatus, ReviewTimeline } from "./daily-report-history";
import { DailyReportTrends } from "./daily-report-trends";
import { useDailyReports } from "./use-daily-reports";
import "./staff-inbox.css";
import "./daily-report.css";

function isPastOrToday(day: string, today: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= "0001-01-01" && day <= today && Number.isFinite(Date.parse(day));
}

function Breakdown({ title, hint, entries, expanded = false, children }: {
  title: string; hint: string; entries?: Record<string, number | string>; expanded?: boolean; children?: ReactNode;
}) {
  const [open, setOpen] = useState(expanded);
  return <section className="dr-breakdown">
    <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
      <strong>{title}</strong><span>{hint}</span><ChevronDown size={16} aria-hidden="true" />
    </button>
    {entries && <dl>{Object.entries(entries).map(([key, value]) => <div key={key}><dt>{reportLabel(key)}</dt><dd>{value}</dd></div>)}
      {!Object.keys(entries).length && <div><dt>Nothing recorded</dt><dd>—</dd></div>}
    </dl>}
    {children}
  </section>;
}

const totalOf = (counts: Record<string, number>) => Object.values(counts).reduce((sum, count) => sum + count, 0);

export function ReportSnapshotView({ snapshot, actions, children }: {
  snapshot: DailyReportSnapshot; actions?: ReactNode; children?: ReactNode;
}) {
  const { reservations, collections, guestRequests, cashShifts: shifts, housekeeping } = snapshot;
  const methods = Object.entries(collections.byMethod ?? {});
  const variance = cashDifference(shifts?.variance);
  const shiftCount = shifts?.closed ?? 0;
  const shiftLabel = !shifts ? "Not recorded" : !shiftCount ? "No closed shifts" : variance.tone === "variance"
    ? Number(shifts.variance) < 0 ? "Shortage" : "Overage" : variance.label;
  const trips = totalOf(snapshot.transportation);
  return <div className="dr-snapshot">
    <dl className="dr-highlights">
      <div><dt>Collections</dt><dd>{cashMoney(collections.total)}</dd></div>
      <div><dt>Arrivals</dt><dd>{reservations.arrivals}</dd></div>
      <div><dt>Departures</dt><dd>{reservations.departures}</dd></div>
      <div data-variance={shiftCount ? variance.tone : "neutral"}><dt>Cash variance</dt>
        <dd>{shiftCount ? cashMoney(shifts?.variance) : "—"}</dd>
      </div>
    </dl>
    {actions}
    <div className="dr-groups">
      <Breakdown title="Payment methods" hint={cashMoney(collections.total)}
        entries={methods.length ? Object.fromEntries(methods.map(([key, total]) => [key, cashMoney(total)])) : undefined}>
        {!methods.length && <p>{collections.count ? "Breakdown unavailable for this report." : "No settled payments."}</p>}
      </Breakdown>
      <Breakdown title="Cash count" hint={shiftLabel} expanded={!!shiftCount && variance.tone === "variance"}
        entries={shifts ? { "Closed shifts": shiftCount, ...(shiftCount ? {
          Expected: cashMoney(shifts.expected), Counted: cashMoney(shifts.counted),
        } : {}) } : undefined}>
        {!shifts && <p>Cash counts were not recorded in this snapshot.</p>}
      </Breakdown>
      <Breakdown title="Bookings" hint={reservations.created + " new"}
        entries={{ ...reservations.bySource, Cancelled: reservations.cancelled, "No-shows": reservations.noShow }} />
      <Breakdown title="Payment purpose" hint={collections.count + " settled"} entries={collections.byPurpose} />
      <Breakdown title="Guest requests" hint={totalOf(guestRequests.openByDepartment) + " still open"}
        entries={{ Opened: guestRequests.opened, Escalated: guestRequests.escalated,
          ...Object.fromEntries(Object.entries(guestRequests.openByDepartment).map(([key, value]) => ["Open · " + reportLabel(key), value])) }} />
      {housekeeping && <Breakdown title="Room care" hint={housekeeping.tasksCompleted + " completed"}
        entries={{ "Tasks completed": housekeeping.tasksCompleted, "Awaiting inspection": housekeeping.awaitingInspection,
          "Avg turnaround (min)": housekeeping.avgTurnaroundMinutes ?? "—", ...housekeeping.byType }} />}
      <Breakdown title="Transportation" hint={trips + (trips === 1 ? " trip" : " trips")} entries={snapshot.transportation} />
      <Breakdown title="Exception approvals" hint={(snapshot.approvals.pending ?? 0) + " pending"} entries={snapshot.approvals} />
      <Breakdown title="Rooms at generation" hint={(snapshot.rooms.occupied ?? 0) + " occupied"} entries={snapshot.rooms} />
      {children}
    </div>
  </div>;
}

type ExecutiveDigest = { executiveOverview: string; bottlenecks: string[]; actionPlan: string[] };

// AI Executive Digest — advisory narration over the authoritative snapshot.
// The operational view offers this on demand to the reviewing Manager.
function ExecutiveDigestDialog({ reportDate, close }: { reportDate: string; close: () => void }) {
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
  return <Modal isOpen title="AI executive digest" description={formatStayDate(reportDate)} onClose={close}
    footer={<button className="btn btn-primary" onClick={() => void refresh()} disabled={loading}>
      {loading ? "Reading the day…" : digest ? "Refresh digest" : "Generate digest"}
    </button>}>
    <div className="modal-stack dr-digest">
      {!digest && !loading && !message && <p>Summarize activity for this date. Check the saved figures before deciding.</p>}
      {loading && <HavenSkeletonCard hasHeader />}
      {message && <p role="status">{message}</p>}
      {digest && !loading && <>
        <h3>Executive overview</h3>
        <p>{digest.executiveOverview}</p>
        {digest.bottlenecks.length > 0 && <><h3>Operational bottlenecks</h3><ul>{digest.bottlenecks.map((b, i) => <li key={i}>{b}</li>)}</ul></>}
        {digest.actionPlan.length > 0 && <><h3>Manager action plan</h3><ul>{digest.actionPlan.map((a, i) => <li key={i}>{a}</li>)}</ul></>}
      </>}
      <p className="concierge-disclosure">{AI_DISCLOSURE}</p>
    </div>
  </Modal>;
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
  const { rows, index, active, decision, error, notice, close, refresh, open } = reports;
  const canGenerate = canGenerateFrontDeskReport(role);
  const canReview = canReviewFrontDeskReports(role);
  const [selected, setSelected] = useState(initialDate ?? historyDate);
  const date = selected ?? (canGenerate ? today : rows?.[0]?.report_date ?? today);
  const [filters, setFilters] = useState(historyDate ? { ...clearHistory, from: historyDate, to: historyDate } : clearHistory);
  const [modal, setModal] = useState<"history" | "digest">();
  const validDay = isPastOrToday(date, today);
  const latest = index.byDay.get(date);
  const document = active?.document;
  const saved = document?.row;
  const preview = document && !saved;
  const position = saved && rows ? rows.findIndex(row => saved.id === row.id) : -1;
  const returned = saved?.status === "returned" ? saved : document?.supersedes ? latest : undefined;
  const loaded = useRef<ReportEntry[] | null>(null);

  // Only read one document after the compact index arrives. Respect a drill-in
  // already in flight and require a manual retry after a conflicting write.
  useEffect(() => {
    if (!rows || rows === loaded.current) return;
    loaded.current = rows;
    if (!validDay || active || notice?.warning) return;
    if (latest) void open({ place: "day", row: latest }, true);
    else if (canGenerate && !notice) void open({ place: "day", date });
  }, [rows, validDay, active, notice, latest, open, canGenerate, date]);

  function pick(value: string, row = index.byDay.get(value)) {
    setModal(undefined);
    setSelected(value);
    reports.setNotice(undefined);
    if (!isPastOrToday(value, today)) close();
    else if (row && saved?.id === row.id) return;
    else if (row) void open({ place: "history", row });
    else if (canGenerate) void open({ place: "day", date: value });
    else close();
  }
  function view(row: ReportEntry) {
    pick(row.report_date, row);
  }
  function generate() {
    void open({ place: "day", date, supersedes: latest?.status === "returned" ? latest.id : undefined });
  }

  const actions = <div className="dr-actions report-actions">
    {preview && canGenerate && <>
      <button className="si-button primary" disabled={!document.snapshot.previewVersion || document.snapshot.reportDate !== date}
        onClick={() => reports.setDecision("submit")}><Send size={16} />{document.supersedes ? "Resubmit to Manager" : "Submit to Manager"}</button>
      <button className="si-link" onClick={generate}>Refresh preview</button>
    </>}
    {canReview && saved?.status === "submitted" && !index.revised.has(saved.id) && <>
      <button className="si-button primary" onClick={() => reports.setDecision("acknowledge")}><ClipboardCheck size={16} />Acknowledge</button>
      <button className="si-button" onClick={() => reports.setDecision("return")}>Return for revision</button>
    </>}
    {canGenerate && saved?.status === "returned" && !index.revised.has(saved.id) &&
      <button className="si-button primary" onClick={generate}>Prepare revision</button>}
    <DownloadMenu label="Download daily operations report" actions={saved ? [
      { value: "pdf", label: "Download PDF", run: () => downloadHotelPdf("daily-operations-report", saved.id) }, printDownload,
    ] : [printDownload]} />
  </div>;

  return <section className="si-workspace dr-workspace" data-print={document ? "day" : undefined}>
    {canGenerate && <header className="si-title"><h1>Daily operations report</h1></header>}
    {notice && <div role={notice.warning ? "alert" : "status"} className={notice.warning ? "dr-warning" : "dr-notice"}><span>{notice.message}</span>
      <button className="si-link" aria-label="Dismiss message" onClick={() => reports.setNotice(undefined)}><X size={16} /></button>
    </div>}
    {error ? <div role="alert" className="si-box dr-warning"><span>{error} Report totals could not be confirmed.</span>
      <button className="si-button" onClick={refresh}>Retry history</button></div>
      : !rows ? <HavenSkeletonCard hasHeader /> : <>
        <div className="dr-row dr-toolbar">
          <div className="dr-selection">
            {canGenerate ? <div className="dr-quick" role="group" aria-label="Hotel day">
              <button aria-pressed={date === today} onClick={() => pick(today)}>Today</button>
              <button aria-pressed={date === yesterday} onClick={() => pick(yesterday)}>Yesterday</button>
            </div> : <h2>{canReview ? "Review reports" : "Saved reports"}</h2>}
            <input aria-label="Report date" type="date" value={date} max={today} onChange={event => pick(event.target.value)} />
          </div>
          <div className="dr-actions">
            {canReview && <button className="si-button" disabled={!validDay} onClick={() => setModal("digest")}><Sparkles size={16} />AI digest</button>}
            <button className="si-button" onClick={() => setModal("history")}><History size={16} />History</button>
            <button className="si-button" aria-label="Refresh report history" title="Refresh report history"
              onClick={() => { reports.setNotice(undefined); refresh(); }}><RefreshCw size={16} /></button>
          </div>
        </div>
        {!validDay ? <p className="dr-warning" role="alert">Choose today or a past date.</p> : <>
          <DailyReportTrends date={date} today={today} index={index} snapshot={document?.snapshot} pick={pick} />
          {active?.error ? <div role="alert" className="dr-warning">
            <span>{active.error}</span>
            <button className="si-button" onClick={() => void open(active.target)}>Try again</button>
            <button className="si-link" onClick={refresh}>Refresh history</button>
          </div> : document ? <article className="si-box dr-document report-preview" key={saved?.id ?? date}
            aria-label={saved ? "Saved report" : "Report preview"}>
            <header className="dr-row">
              <div><h2>{formatStayDate(document.snapshot.reportDate)}</h2>
                <small>{saved ? saved.submitted_by_name || "Front Desk" : "Generated"} · {formatHotelDateTime(saved?.submitted_at ?? document.snapshot.generatedAt)} Manila</small>
              </div>
              {saved ? <ReportStatus row={saved} index={index} /> : <span className="dr-status"><FileText size={14} />
                {document.supersedes ? "Revised preview" : "Preview"}</span>}
            </header>
            {returned && <div className="dr-correction"><strong>Manager’s note</strong><p>{returned.review_note || "Check the returned report before resubmitting."}</p></div>}
            {preview && !document.snapshot.previewVersion && <p className="dr-warning">Refresh the preview before submitting.</p>}
            <ReportSnapshotView snapshot={document.snapshot} actions={actions}>
              {saved && <Breakdown title="Review history" hint={"Version " + index.lineage(saved).length}>
                <ReviewTimeline row={saved} index={index} open={view} />
                <p>Generated {formatHotelDateTime(document.snapshot.generatedAt)} Manila</p>
              </Breakdown>}
            </ReportSnapshotView>
            {saved && rows.length > 1 && <nav className="dr-row report-actions" aria-label="Browse reports">
              <button className="si-button" aria-label="Previous report" disabled={position <= 0} onClick={() => view(rows[position - 1])}><ChevronLeft size={16} />Newer</button>
              <button className="si-button" aria-label="Next report" disabled={position < 0 || position + 1 >= rows.length} onClick={() => view(rows[position + 1])}>Older<ChevronRight size={16} /></button>
            </nav>}
          </article> : active ? <div role="status" className="si-box dr-blank">Preparing report…</div>
            : <div className="si-box dr-blank">
              <FileText size={28} aria-hidden="true" />
              <h2>{formatStayDate(date)}</h2>
              {latest ? <button className="si-button" onClick={() => view(latest)}>View submission</button>
                : canGenerate ? <button className="si-button primary" onClick={generate}>Generate preview</button>
                : <><p>No Front Desk report submitted.</p>
                  {rows[0] && <button className="si-button" onClick={() => view(rows[0])}>View latest</button>}</>}
            </div>}
        </>}
        {modal === "history" && <ReportHistory rows={rows} index={index} filters={filters}
          update={change => setFilters(previous => ({ ...previous, page: 1, ...change }))}
          current={saved?.id} open={view} close={() => setModal(undefined)} />}
        {canReview && modal === "digest" && <ExecutiveDigestDialog reportDate={date} close={() => setModal(undefined)} />}
      </>}
    {decision && document && <ReportDecisionDialog decision={decision} report={document}
      onClose={() => reports.setDecision(undefined)} onSave={reports.save} />}
  </section>;
}
