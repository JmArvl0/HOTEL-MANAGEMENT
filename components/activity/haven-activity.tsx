"use client";

import { useEffect, useState } from "react";
import { FileClock, RefreshCw, SlidersHorizontal, ShieldCheck, ShieldX, UserRoundCog } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenSearchInput, HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { activityCategories, activityDefaults, activityLabel, eventTitle, type ActivityData, type ActivityQuery,
  type ActivityRole, type ActivityView } from "@/lib/activity";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { ActivityRecords } from "./activity-records";
import { PeriodControls } from "./activity-period";
import { ActivityTimeline } from "./activity-timeline";
import "./haven-activity.css";

type Props = { role: ActivityRole; view: ActivityView; onView: (view: ActivityView) => void };
type Result = { request: ActivityQuery; data?: ActivityData; error?: string };

export function HavenActivity(props: Props) {
  return <Workspace key={props.role + props.view} {...props} />;
}

function Workspace({ role, view, onView }: Props) {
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
      setResult(previous => ({ request: query, data: denied ? undefined : previous?.data,
        error: denied ? "Activity access unavailable." : "Could not verify activity. Try again." }));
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

  return <section className="si-workspace si-large ha-workspace" aria-label="Haven Activity">
    <header className="si-title">
      <div><small>{role === "owner" ? "Owner" : "System Administrator"} · Read only</small>
        <h1>Haven Activity</h1>
        <small>{data ? "Updated " + formatHotelDateTime(data.asOf, data.zone) + " · " + data.zone : "Governance history"}</small>
      </div>
      <button className="si-button ha-refresh" aria-label="Refresh" disabled={loading} onClick={() => update({ asOf: "" })}><RefreshCw size={15} /><span>Refresh</span></button>
    </header>
    <div className="ha-row">
      <div className="ha-options" role="group" aria-label="Activity view">
        <button aria-pressed={!security} onClick={() => onView("audit")}>Audit trail</button>
        <button aria-pressed={security} onClick={() => onView("security")}>Security events</button>
      </div>
      {data && <PeriodControls data={data} query={query} update={update} />}
    </div>
    {error && <div className="ha-row si-box ha-warning" role="alert">
      <span>{error} {data && "Previous results are hidden until verified."}</span>
      <button className="si-button" onClick={() => setQuery({ ...query })}>Try again</button>
    </div>}
    {!data && loading && <div role="status"><p>Loading activity…</p><HavenSkeletonCard hasHeader /></div>}
    {data && <>
      <div className="ha-row">
        <h2>{security ? "Security and account events" : role === "admin" ? "Administrative audit" : "System audit"}</h2>
        {!error && <small>{metadata}{!data.rolling && data.today === data.to && data.from !== data.to && " · " + data.recent + " in the last 24 hours"} · {data.actions.length} action {data.actions.length === 1 ? "type" : "types"}</small>}
      </div>
      <div className="ha-results" aria-busy={loading} hidden={Boolean(error)}>
        <ModuleSummaryCards layout="workload" ariaLabel="Audit summary" activeQueue={query.queue}
          onSelect={value => update({ queue: query.queue === value ? "all" : value })}
          cards={[
            { label: "Recorded events", icon: FileClock, value: data.counts.all, queue: "all", hint: "Full period" },
            { label: "Privileged actions", icon: ShieldCheck, value: data.counts.privileged, queue: "privileged", hint: role === "owner" ? "Admin and Owner actions" : "Admin actions" },
            { label: "Failed sign-ins", icon: ShieldX, value: data.counts.failed, queue: "failed", hint: "Login and OTP attempts", tone: data.counts.failed ? "attention" : undefined },
            { label: "Account changes", icon: UserRoundCog, value: data.counts.accounts, queue: "accounts", hint: "Access and profile changes" },
          ]} />
      </div>
      <div className="si-tools">
        <HavenSearchInput label="Search events" placeholder="Search" value={query.search}
          onValueChange={value => update({ search: value.slice(0, 100) })} debounceMs={280} />
        <button className="si-button ha-more" aria-expanded={more} aria-controls="activity-fields" onClick={() => setMore(!more)}>
          <SlidersHorizontal size={15} />Filters{[query.category, query.action, query.entity].some(Boolean) && " applied"}
        </button>
        <div id="activity-fields" className="ha-fields" data-open={more}>
        {picker("category", security ? activityCategories.slice(0, -1) : activityCategories)}
        {picker("action", data.actions)}
        {picker("entity", data.entities)}
        </div>
        {filtered && <button className="si-button" onClick={() => update({ action: "", entity: "", search: "", category: "", queue: "all" })}>Clear filters</button>}
      </div>
      {loading && <span role="status">Updating activity… Previous results shown.</span>}
      {!error && <div className="ha-results" aria-busy={loading}>
        <ActivityTimeline data={data} query={query} update={update} />
        <div className="ha-row ha-caption">
          <strong role="status">{data.total} matching {data.total === 1 ? "event" : "events"}
            {query.interval && " · " + (data.bins.find(bin => bin.key === query.interval)?.label ?? "Selected interval")}</strong>
          <small>{security ? "Recorded events only. Failed attempts do not establish a threat." : "Recorded events only · History is read only."}</small>
        </div>
        {data.rows.length ? <ActivityRecords key={JSON.stringify({ ...result.request, compare: "", asOf: data.asOf })} data={data} initial={initial}
          busy={loading} navigate={(page, last) => update({ page, interval: query.interval }, last)} />
          : <div className="si-box si-empty"><h3>{filtered ? "No events match these filters" : "No recorded events in this period"}</h3>
            <p>{filtered ? "Clear filters or choose a different interval." : "Choose another period to review earlier activity."}</p></div>}
      </div>}
    </>}
  </section>;
}
