"use client";

import { useEffect, useState } from "react";
import { Activity, ChartSpline, Clock3, RefreshCw, ScanSearch, SlidersHorizontal, ShieldCheck, ShieldAlert, UsersRound, X } from "lucide-react";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { activityCategories, activityDefaults, activityLabel, eventTitle, type ActivityData, type ActivityQuery,
  type ActivityRole, type ActivityView } from "@/lib/activity";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { ActivityRecords } from "./activity-records";
import { ActivityLayoutSwitch, PeriodControls, type ActivityLayout } from "./activity-period";
import { ActivityTimeline } from "./activity-timeline";
import "@/components/manager/staff-inbox.css";
import "./haven-activity.css";

type Props = { role: ActivityRole; view: ActivityView; onView: (view: ActivityView) => void };
type Result = { request: ActivityQuery; data?: ActivityData; error?: "denied" | "unavailable" };

export function HavenActivity(props: Props) {
  const [layout, setLayout] = useState<ActivityLayout>("desk");
  return <Workspace key={props.role + props.view} {...props} layout={layout} setLayout={setLayout} />;
}

function Workspace({ role, view, onView, layout, setLayout }: Props & {
  layout: ActivityLayout; setLayout: (layout: ActivityLayout) => void;
}) {
  const [chart, setChart] = useState(false);
  const [chartMounted, setChartMounted] = useState(layout === "timeline");
  const [more, setMore] = useState(false);
  const [query, setQuery] = useState(activityDefaults);
  const [result, setResult] = useState<Result>();
  const [initial, setInitial] = useState<"first" | "last">("first");
  const security = view === "security";
  const loading = result?.request !== query;
  const data = result?.data;
  const error = !loading && result?.error;

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ section: view });
    for (const [name, value] of Object.entries(query)) if (value) params.set(name, String(value));
    async function read() {
      let denied = false;
      try {
        const response = await fetchPublic("/api/" + role + "/data?" + params, { cache: "no-store", signal: controller.signal });
        denied = response.status === 401 || response.status === 403;
        const body = await readResponse(response);
        if (controller.signal.aborted) return;
        if (response.ok && body.data?.counts && Array.isArray(body.data.rows)) {
          setResult({ request: query, data: body.data });
          return;
        }
      } catch { if (controller.signal.aborted) return; }
      setResult({ request: query, error: denied ? "denied" : "unavailable" });
    }
    void read();
    return () => controller.abort();
  }, [role, view, query]);

  function update(patch: Partial<ActivityQuery>, last = false) {
    setInitial(last ? "last" : "first");
    setQuery(previous => ({
      ...previous, asOf: data?.asOf ?? "", interval: "", page: 1, ...patch,
    }));
  }

  const filtered = query.search || query.category || query.entity || query.action || query.interval || query.queue !== "all";
  const metadata = data && (data.from === data.to ? formatStayDate(data.from)
    : formatStayDate(data.from) + " – " + formatStayDate(data.to));
  function picker(key: "category" | "action" | "entity", values: readonly string[]) {
    const name = key === "category" ? "categories" : key === "action" ? "actions" : "entities";
    return <HavenSelect ariaLabel={"Filter by " + key} value={query[key]} onChange={value => update({ [key]: value })}
      options={[{ value: "", label: "All " + name }, ...[...new Set([...values, query[key]])].filter(Boolean)
        .map(value => ({ value, label: key === "action" ? eventTitle(value) : activityLabel(value) }))]} />;
  }

  const timeline = layout === "timeline";
  const showChart = timeline || chart;
  const filters = [
    { key: "category", label: activityLabel(query.category) },
    { key: "action", label: eventTitle(query.action) },
    { key: "entity", label: activityLabel(query.entity) },
    { key: "interval", label: query.interval && (data?.bins.find(bin => bin.key === query.interval)?.label ?? "Selected interval") },
  ].filter(filter => filter.label);
  const queues = [
    { key: "all", label: "All events", icon: Activity, hint: "All recorded events in this period" },
    { key: "privileged", label: "Privileged", icon: ShieldCheck, hint: role === "owner" ? "Administrator and Owner actions" : "Administrator actions" },
    { key: "failed", label: "Failed sign-ins", icon: ShieldAlert, hint: "Failed login and OTP attempts" },
    { key: "accounts", label: "Account changes", icon: UsersRound, hint: "Account access and profile changes" },
  ] as const;

  return <section className="si-workspace ha-workspace ha-activity" aria-label="Haven Activity">
    <header className="si-title">
      <h1>{role === "owner" ? "System Audit" : "Audit Logs"}</h1>
      <div className="ha-row ha-switches">
        <div className="ha-options" role="group" aria-label="Activity view">
          <button aria-pressed={!security} onClick={() => onView("audit")}><ScanSearch size={15} />Audit trail</button>
          <button aria-pressed={security} onClick={() => onView("security")}><ShieldCheck size={15} />Security events</button>
        </div>
        <ActivityLayoutSwitch value={layout} onChange={next => {
          if (next === "timeline") setChartMounted(true);
          setLayout(next);
        }} />
      </div>
    </header>
    {error && <div className="ha-row si-box ha-warning" role="alert">
      <span>{error === "denied" ? "Activity access unavailable." : "Could not verify activity. Try again."}</span>
      {error === "unavailable" && (filtered || query.period !== "24h") &&
        <button className="si-link" onClick={() => setQuery({ ...activityDefaults })}>Reset period and filters</button>}
      <button className="si-button" onClick={() => setQuery({ ...query })}>Try again</button>
    </div>}
    {!data && loading && <div role="status"><p>Loading activity…</p><HavenSkeletonCard hasHeader /></div>}
    {data && <>
      <div className="ha-row ha-tools">
        <div className="ha-dates"><PeriodControls data={data} query={query} update={update} /></div>
        <div className="ha-actions">
          <HavenSearchInput label="Search events" placeholder="Search events" value={query.search}
            onValueChange={value => update({ search: value.slice(0, 100) })} debounceMs={280} />
          <button className="si-button" aria-expanded={more} aria-controls="activity-fields" onClick={() => setMore(!more)}>
            <SlidersHorizontal size={15} />Filters
          </button>
          <button className="si-button ha-refresh" aria-label="Refresh" title="Refresh" disabled={loading}
            onClick={() => update({ asOf: "" })}><RefreshCw size={16} /></button>
        </div>
        <div id="activity-fields" className="ha-fields" hidden={!more}>
          {picker("category", security ? activityCategories.slice(0, -1) : activityCategories)}
          {picker("action", data.actions)}
          {picker("entity", data.entities)}
        </div>
        {filtered && <div className="ha-applied">
          {filters.map(({ key, label }) => <button className="si-button" key={key} aria-label={"Remove " + key + " filter, " + label}
            onClick={() => update({ [key]: "" })}>{label}<X size={14} /></button>)}
          <button className="si-link" onClick={() => update({ action: "", entity: "", search: "", category: "", queue: "all" })}>Clear filters</button>
        </div>}
      </div>
      <div className="ha-overview si-box" role="group" aria-label="Audit summary" aria-describedby="activity-summary-hint">
        <span id="activity-summary-hint" className="ha-sr">Totals for the full period before filters.</span>
        {queues.map(({ key, icon: Icon, hint, label }) =>
          <button key={key} title={hint} aria-pressed={query.queue === key}
            onClick={() => update({ queue: query.queue === key ? "all" : key })}>
            <Icon size={16} className={key === "failed" && data.counts.failed ? "ha-danger" : undefined} />
            <span>{label}</span><strong>{data.counts[key]}</strong>
          </button>)}
        {!timeline && <button className="ha-chart-toggle" aria-expanded={chart}
          onClick={() => { setChartMounted(true); setChart(!chart); }}><ChartSpline size={17} />Chart</button>}
      </div>
      {loading && <span role="status">Updating activity… Previous results shown.</span>}
      <div className="ha-results" aria-busy={loading}>
        {chartMounted && <div hidden={!showChart}><ActivityTimeline data={data} query={query} update={update} /></div>}
        <div className="ha-row ha-caption">
          <span role="status">{filtered ? data.total + (data.total === 1 ? " match" : " matches") + " · " : ""}Newest first · Recorded events only
            {security && " · Failed attempts alone do not establish a threat"}
            {!data.rolling && " · " + metadata}
            {!data.rolling && data.today === data.to && data.from !== data.to && " · " + data.recent + " in the last 24 hours"}
            {!data.rolling && " · " + data.actions.length + " action " + (data.actions.length === 1 ? "type" : "types")}
          </span>
          <span><Clock3 size={14} />Updated {formatHotelDateTime(data.asOf, data.zone)} · {data.zone}</span>
        </div>
        {data.rows.length ? <ActivityRecords key={JSON.stringify({ ...result.request, compare: "", page: 1, asOf: data.asOf })}
          data={data} role={role} layout={layout} initial={initial} busy={loading}
          navigate={(page, last) => update({ page, interval: query.interval }, last)} />
          : <div className="si-box si-empty"><h3>{filtered ? "No events match these filters" : "No recorded events in this period"}</h3>
            <p>{filtered ? "Clear filters or choose a different interval." : "Choose another period to review earlier activity."}</p></div>}
      </div>
    </>}
  </section>;
}
