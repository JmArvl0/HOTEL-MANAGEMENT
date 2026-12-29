"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, CalendarDays, ChartSpline, Download, RefreshCw, SlidersHorizontal } from "lucide-react";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { shiftDate } from "@/lib/analytics/types";
import type { Role } from "@/lib/types";
import { DailyReportsWorkspace } from "./front-desk-reports-panel";
import { useDailyReports } from "./use-daily-reports";
import ForecastEvaluationPanel from "./forecast-evaluation-panel";
import { ReportExport, ReportFilters } from "./report-controls";
import { ReportExplorer } from "./report-explorer";
import { period, scope, type Filters, type Snapshot } from "./report-display";
import "./manager-reports.css";

type View = "analytical" | "operational";
type Props = { role: Role; initialView?: View; onMaintenance: () => void };
type ReportRequest = { filters?: Filters };
type Result = { request: ReportRequest; data?: Snapshot; applied?: Filters; error?: string };

export function HotelReports(props: Props) {
  if (props.role !== "manager" && props.role !== "owner") return null;
  return <Reports key={props.role} {...props} />;
}

function Reports({ role, initialView = "analytical", onMaintenance }: Props) {
  const [view, setView] = useState<View | "accuracy">(initialView);
  const [request, setRequest] = useState<ReportRequest | null>(initialView === "analytical" ? {} : null);
  const [result, setResult] = useState<Result>();
  const [dialog, setDialog] = useState<"export" | "filters">();
  const [historyDate, setHistoryDate] = useState<string>();
  const reports = useDailyReports();
  const origin = useRef<HTMLElement | null>(null);
  const back = useRef<HTMLButtonElement>(null);
  const { data, applied, error } = result ?? {};
  const loading = request !== null && request !== result?.request;

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    const filters = request.filters;
    async function load(request: ReportRequest) {
      const query = new URLSearchParams(filters ?? {}).toString();
      let denied = false;
      try {
        const response = await fetchPublic("/api/staff/analytical-report?" + query, { cache: "no-store", signal });
        denied = response.status === 401 || response.status === 403;
        const body = await readResponse(response);
        if (signal.aborted) return;
        if (response.ok && body.data?.range && Array.isArray(body.data.previousTrend)) {
          setResult({ request, data: body.data, applied: {
            ...body.data.range, roomType: filters?.roomType ?? "", source: filters?.source ?? "",
          } });
          return;
        }
      } catch { if (signal.aborted) return; }
      setResult(last => ({
        ...(denied ? {} : last), request,
        error: denied ? "Report access is unavailable." : "Could not load the requested report.",
      }));
    }
    void load(request);
    return () => controller.abort();
  }, [request]);

  function performance() {
    if (view === "analytical") return;
    reports.close();
    setView("analytical");
    if (!request) setRequest({});
    if (origin.current) {
      const target = origin.current;
      origin.current = null;
      requestAnimationFrame(() => target.focus());
    }
  }
  function drill(target: "accuracy" | "operational", trigger: HTMLElement | null, date?: string) {
    origin.current = trigger;
    setView(target);
    setHistoryDate(date);
    if (date) {
      const row = reports.index.byDay.get(date);
      if (row) void reports.open({ place: "history", row });
    } else requestAnimationFrame(() => back.current?.focus());
  }
  function apply(filters: Filters) {
    setDialog(undefined);
    setRequest({ filters });
  }
  const active = view === "analytical";
  return <div className="si-workspace hr-workspace">
    {view === "accuracy" ? <div className="hr-row">
      <button ref={back} className="si-button" onClick={performance}><ArrowLeft size={16} />Back to performance</button>
      {data && <strong>{period(data.range)}</strong>}
    </div> : <header className="si-title hr-title">
      <h1>{role === "owner" ? "Executive Reports" : "Reports"}</h1>
      <div className="hr-switch hr-screen" role="group" aria-label="Report type">
        <button aria-pressed={active} onClick={performance}><ChartSpline size={16} />Performance</button>
        <button aria-pressed={!active} onClick={() => { if (active) { setHistoryDate(undefined); setView("operational"); } }}>
          <BookOpen size={16} />Daily operations
        </button>
      </div>
    </header>}
    {request && <div className="hr-report" hidden={!active}>
      {loading && <div role="status">{data ? "Updating report… Showing the last loaded period." : <><p>Loading report…</p><HavenSkeletonCard hasHeader /></>}</div>}
      {!loading && error && <div className="hr-row si-box hr-alert" role="alert">
        <span>{error} {data && "Showing the last successful report. Export is paused."}</span>
        <button className="si-button" onClick={() => setRequest({ ...request })}>Try again</button>
      </div>}
      {data && applied && <>
        <div className="hr-row hr-tools hr-screen">
          <button className="si-button hr-range" disabled={loading} aria-haspopup="dialog" onClick={() => setDialog("filters")}>
            <CalendarDays size={16} />{period(data.range)}
          </button>
          <div className="hr-switch" role="group" aria-label="Completed hotel days">
            {[7, 30, 90].map(days => <button key={days} disabled={loading}
              aria-pressed={data.range.from === shiftDate(data.calendarToday, -days) && data.range.through === shiftDate(data.calendarToday, -1)}
              onClick={() => apply({ ...applied, from: shiftDate(data.calendarToday, -days), through: shiftDate(data.calendarToday, -1) })}>
              {days} days</button>)}
          </div>
          <div className="si-actions">
            <button className="si-button hr-icon" title="Refresh" aria-label="Refresh" disabled={loading}
              onClick={() => { reports.refresh(); setRequest({ filters: applied }); }}><RefreshCw size={16} /></button>
            <button className="si-button" disabled={loading} onClick={() => setDialog("filters")} aria-haspopup="dialog"
              aria-label={applied.roomType || applied.source ? "Filters applied" : "Filters"} title="Filters">
              <SlidersHorizontal size={16} /><span>Filters</span>{(applied.roomType || applied.source) && <i />}</button>
            <button className="si-button primary" disabled={loading || !!error} onClick={() => setDialog("export")}
              aria-label="Export" title="Export" aria-haspopup="dialog"><Download size={16} /><span>Export</span></button>
          </div>
        </div>
        {(applied.roomType || applied.source) && <p>Bookings &amp; rooms only · {scope(applied)}</p>}
        <ReportExplorer data={data} applied={applied} reports={reports} updating={loading} active={active} maintenance={onMaintenance}
          filters={() => setDialog("filters")} drill={drill} />
        {dialog === "filters" && <ReportFilters data={data} applied={applied} close={() => setDialog(undefined)} apply={apply} />}
        {dialog === "export" && <ReportExport data={data} applied={applied} close={() => setDialog(undefined)} />}
      </>}
    </div>}
    {view === "operational" && <DailyReportsWorkspace role={role} reports={reports} historyDate={historyDate} />}
    {view === "accuracy" && data && <ForecastEvaluationPanel snapshotAt={null} reportRange={data.range} />}
  </div>;
}
