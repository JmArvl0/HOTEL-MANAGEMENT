"use client";

import { DashboardLead, DashboardSwitch, DashboardTimeline, type DashboardView } from "@/components/shared/dashboard-views";
import { eventTitle } from "@/lib/activity";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { useRef, useState } from "react";
import { Activity, DoorOpen, LockKeyhole, RefreshCw, Server, ShieldCheck, Users } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { formatHotelDateTime } from "@/lib/format";
import { buildAdminReviewSignals, type AdminReviewSignal } from "@/lib/admin-overview";
import type { RecordItem } from "@/lib/types";
import type { SystemHealth } from "@/lib/system-health";
import { services } from "./pulse/services";
import { CommandActivity } from "./command-activity";
import "@/components/manager/staff-inbox.css";
import "./admin-overview.css";

export type AdminOverviewData = {
  metrics: Record<string, number>; roleCounts: Record<string, number>; recentAudit: RecordItem[];
  asOf?: string; auditUnavailable?: boolean;
};
export type AdminOverviewDestination = "users" | "security" | "system" | "audit" | "rooms" | "security_config";
const filters = { all: "All", access: "Access", security: "Security", system: "System" };
const categoryIcon = { access: Users, security: LockKeyhole, system: Server };
const sourceLabel = { users: "Users & Staff", security: "Security events", system: "System Health" };

export default function AdminOverview({ data, system, systemState, onNavigate, onRefresh }: {
  data: AdminOverviewData;
  system: SystemHealth | null;
  systemState: "loading" | "ready" | "error";
  onNavigate: (section: AdminOverviewDestination) => void;
  onRefresh?: () => void;
}) {
  const [view, setView] = useState<DashboardView>("brief");
  const [filter, setFilter] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const detail = useRef<HTMLElement>(null);
  const current = systemState === "ready" ? system : null;
  const checks = current ? services(current) : [];
  const issues = checks.filter(check => check.state === "critical" || check.state === "attention");
  const signals = buildAdminReviewSignals(data.metrics, current);
  for (const issue of issues) {
    if (signals.some(signal => signal.id === issue.key)) continue;
    signals.push({ id: issue.key, category: "system", source: "system", priority: issue.state === "critical" ? "high" : "medium",
      title: issue.name + " · " + issue.status, summary: issue.impact,
      evidence: issue.facts.map(([name, value]) => name + " · " + value), next: "Inspect the latest check in System Health." });
  }
  const rank = (s: AdminReviewSignal) => s.id === "database" ? 0 : s.priority === "high" ? 1 : 2;
  const visible = signals.filter(item => filter === "all" || item.category === filter).sort((a,b) => rank(a) - rank(b));
  const selected = visible.find(item => item.id === selectedId) ?? visible[0];
  const state = systemState === "error" ? "System checks unavailable" : "Checking system health…";
  const m = data.metrics;
  const choose = (key: string) => {
    if (key === "accounts") return onNavigate("users");
    setFilter(key);
    setSelectedId("");
  };
  const first = signals.slice().sort((a,b) => rank(a) - rank(b))[0];
  const lead = first ? <DashboardLead label={first.priority === "high" ? "High priority" : "Needs review"}
    title={first.title} icon={categoryIcon[first.category]} action="Review evidence"
    onOpen={() => {
      setFilter(first.category);
      setSelectedId(first.id);
      requestAnimationFrame(() => detail.current?.focus());
    }}>{first.summary}</DashboardLead>
    : <DashboardLead label="Administration" icon={ShieldCheck} title={current ? "No open review items" : state}
      action={current ? "View audit log" : "Open System Health"} onOpen={() => onNavigate(current ? "audit" : "system")}>
      {current ? "Check recent account and service activity." : "Account checks are clear. Service status is unverified."}
    </DashboardLead>;
  const summary = <ModuleSummaryCards layout="workload" ariaLabel="Governance summary" activeQueue={filter} onSelect={choose} cards={[
    { queue: "accounts", label: "Active accounts", value: m.activeUsers, icon: Users, tone: "active", hint: "View Users & Staff" },
    { queue: "access", label: "Accounts to review", value: m.attention, icon: ShieldCheck, tone: m.attention ? "attention" : "done", hint: "Suspended or need recovery" },
    { queue: "security", label: "Failed sign-ins", value: m.failedAuthEvents24h, icon: LockKeyhole, tone: m.failedAuthEvents24h ? "attention" : "done", hint: "Login and OTP · 24 hours" },
    { queue: "system", label: "Service alerts", value: current ? issues.length : "—", icon: Activity, tone: issues.length ? "danger" : "today", hint: current ? checks.filter(c => c.state === "unknown").length + " unverified checks" : state },
  ]}/>;
  return <div className="si-workspace hc hc-admin">
    <header className="si-title">
      <h1 className="sr-only">Haven Command</h1>
      <DashboardSwitch value={view} onChange={setView}/>
      {data.asOf && <small>{formatHotelDateTime(data.asOf, current?.zone)}</small>}
      <div className="si-actions">
        <button className="si-button" onClick={() => onNavigate("rooms")}><DoorOpen size={16}/>Room configuration</button>
        <button className="si-button" onClick={() => onNavigate("security_config")}><ShieldCheck size={16}/>Security settings</button>
        {onRefresh && <button className="si-button" onClick={onRefresh}><RefreshCw size={15}/>Refresh</button>}
      </div>
    </header>
    {view === "timeline" && !data.asOf && <DashboardTimeline title="Recent activity" clock={false}
      empty={data.auditUnavailable ? "Audit history unavailable." : "No recent activity."}
      items={data.auditUnavailable ? [] : data.recentAudit.map(event => ({
        id: String(event.id), title: eventTitle(String(event.action)), time: event.created_at ? formatHotelDateTime(String(event.created_at), current?.zone) : undefined,
        status: "Audit log", action: "View audit log", icon: Activity, onOpen: () => onNavigate("audit"),
      }))} />}
    {data.asOf ? <CommandActivity key={data.asOf} overview={data} openLog={() => onNavigate("audit")} showEvents={() => setView("timeline")}
      lead={view === "brief" ? <div className="dash-overview">{lead}{summary}</div> : undefined}/> : view === "brief" && lead}
    {(!data.asOf || view === "timeline") && summary}
    <div className="si-box hc-split">
      <section className="hc-pad" aria-labelledby="hc-queue">
        <div className="si-heading"><h2 id="hc-queue">Review queue · {visible.length}</h2>
          <SlidingRail active={filter} role="group" aria-label="Review category">
            {Object.entries(filters).map(([key, label]) => <button key={key} aria-pressed={filter === key} onClick={() => choose(key)}>{label}</button>)}
          </SlidingRail>
        </div>
        {visible.map(item => {
          const Icon = categoryIcon[item.category];
          return <button className="hc-issue" key={item.id} aria-pressed={selected.id === item.id} aria-controls="hc-details"
            onClick={() => { setSelectedId(item.id); if (detail.current?.parentElement?.clientWidth && detail.current.parentElement.clientWidth < 820) detail.current.focus(); }}>
            <Icon size={18}/><strong>{item.title}</strong><small data-alert={item.priority === "high"}>{item.priority === "high" ? "High priority" : "Review"}</small>
          </button>;
        })}
        {!visible.length && <p>{!current && filter === "all" ? "No account or security signals were found. " + (systemState === "error" ? "System checks are unavailable." : state)
          : !current && filter === "system" ? state : "No items to review in this view."}</p>}
      </section>
      <section className="hc-pad hc-detail" id="hc-details" ref={detail} tabIndex={-1} aria-labelledby="hc-subject">
        {selected ? <>
          <small>{filters[selected.category]} · Recommended action</small>
          <h2 id="hc-subject" aria-live="polite">{selected.title}</h2>
          <p>{selected.summary}</p>
          <ul>{selected.evidence.map(point => <li key={point}>{point}</li>)}</ul>
          <p>{selected.next}</p>
          <button className="si-button primary" onClick={() => onNavigate(selected.source)}>Open {sourceLabel[selected.source]}</button>
        </> : <>
          <h2 id="hc-subject">{current ? "Review history" : state}</h2>
          <button className="si-button" onClick={() => onNavigate(current ? "audit" : "system")}>{current ? "View audit log" : "Open System Health"}</button>
        </>}
      </section>
    </div>
    <section className="si-box hc-pad" aria-label="System status">
      <div className="si-heading"><div><h2>Haven Pulse</h2><small>{current ? "Checked " + formatHotelDateTime(current.db.checkedAt, current.zone) : state}</small></div>
        <button className="si-button" onClick={() => onNavigate("system")}>View system health</button></div>
      {current && <div className="hc-services">{checks.map(({ key, icon: Icon, name, state, status }) =>
        <div key={key}><Icon size={17}/><strong>{name}</strong><small data-alert={state === "critical" || state === "attention"}>{status}</small></div>)}</div>}
    </section>
  </div>;
}
