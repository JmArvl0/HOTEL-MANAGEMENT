import { SlidingRail } from "@/components/ui/sliding-rail";
import { useState, type ReactNode } from "react";
import { ActivityTimeline } from "@/components/activity/activity-timeline";
import { useRecords } from "@/components/ui/use-records";
import { activityDefaults, eventTitle, type ActivityData } from "@/lib/activity";
import { formatHotelDateTime } from "@/lib/format";
import type { AdminOverviewData } from "./admin-overview";
import "@/components/activity/haven-activity.css";

export function CommandActivity({ overview, openLog, lead, showEvents }: {
  lead?: ReactNode; overview: AdminOverviewData; openLog: () => void; showEvents: () => void;
}) {
  const [query, setQuery] = useState({ ...activityDefaults, asOf: overview.asOf ?? "" });
  const { period, compare, asOf, interval, category } = query;
  const params = new URLSearchParams({ section: "audit", period, compare, asOf, interval, category });
  const { data, failed, retry } = useRecords<ActivityData>("/api/admin/data?" + params, 0);
  const selected = data?.bins.find(bin => bin.key === interval);
  const events = data?.rows.map(row => ({ id: row.id, action: row.action, created_at: row.time })) ??
    (interval || category || overview.auditUnavailable ? [] : overview.recentAudit);
  return <div className={lead ? "dash-pair hc-feature" : "ha-workspace"}>
    {lead}<div className="ha-workspace">
    <div className="si-heading">
      <h2>Administrative activity</h2>
      <SlidingRail active={period} role="group" aria-label="Activity period">
        {["24h", "7"].map(key => <button key={key} aria-pressed={period === key}
          onClick={() => setQuery({ ...activityDefaults, asOf, period: key })}>{key === "7" ? "7 days" : "24 hours"}</button>)}
      </SlidingRail>
    </div>
    <div className={lead ? "hc-brief-chart" : "hc-split hc-history"}>
      {data ? <ActivityTimeline data={data} query={query} update={patch => {
        setQuery(prev => ({ ...prev, ...patch }));
        if (patch.interval || patch.category) showEvents();
      }} /> :
        <div className="si-box hc-pad" role="status">{failed ? <>Activity unavailable. <button className="si-button" onClick={retry}>Retry</button></> : "Loading activity…"}</div>}
      {!lead && <section className="si-box hc-pad" aria-label="Recent activity">
        <div className="si-heading"><h2>{selected ? selected.label : "Recent activity"}</h2>
          <button className="si-button" onClick={openLog}>View audit log</button></div>
        {category && <button className="si-button" onClick={() => setQuery({ ...query, category: "" })}>{category} · Clear filter</button>}
        {events.length ? events.slice(0, 4).map(event => <div className="hc-event" key={String(event.id)}>
          <strong>{eventTitle(String(event.action))}</strong>
          <small>{formatHotelDateTime(String(event.created_at), data?.zone)}</small>
        </div>) : <p>{data ? "No matching events in this period." : failed ? "Records unavailable." : "Checking records…"}</p>}
      </section>}
    </div></div>
  </div>;
}
