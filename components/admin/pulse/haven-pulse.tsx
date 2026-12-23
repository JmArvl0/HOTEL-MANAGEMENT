"use client";

import { useRef, useState } from "react";
import { Activity, CircleAlert, CircleCheck, CircleHelp, Copy, OctagonAlert, RefreshCw } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenSelect } from "@/components/ui/haven-select";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { formatHotelDateTime } from "@/lib/format";
import type { SystemHealth } from "@/lib/system-health";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { SystemHealthLedger } from "../system-health-ledger";
import { Automations } from "./automations";
import { diagnostic, labels, services, type State } from "./services";
import "@/components/manager/staff-inbox.css";
import "./pulse.css";

type Props = {
  data?: SystemHealth; checking?: boolean; stale?: boolean;
  onRefresh: () => void | Promise<unknown>;
  notify?: (message: string, tone?: "info" | "success" | "warning" | "error") => void;
  goSection?: (section: "security_config" | "audit" | "insights") => void;
};
const presentation = {
  healthy: { icon: CircleCheck, tone: "done", hint: "Checks passed" },
  attention: { icon: CircleAlert, tone: "attention", hint: "Review needed" },
  critical: { icon: OctagonAlert, tone: "danger", hint: "Action required" },
  unknown: { icon: CircleHelp, tone: "active", hint: "Not verified" },
} as const;

export function SystemHealthView({ data, checking, stale, onRefresh, notify, goSection }: Props) {
  const [filter, setFilter] = useState("");
  const [selection, select] = useState("");
  const [testing, setTesting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const evidence = useRef<HTMLDivElement>(null);
  const busy = refreshing || checking;
  async function refresh() {
    if (busy) return;
    setRefreshing(true);
    try {
      const result = await onRefresh();
      if (result === true) notify?.("System checks updated.", "success");
      if (result === false) notify?.("Refresh failed. Check your connection and retry.", "warning");
    } catch { notify?.("Refresh failed. Check your connection and retry.", "error"); }
    finally { setRefreshing(false); }
  }
  async function verify() {
    if (testing) return;
    setTesting(true);
    try {
      const res = await fetchPublic("/api/admin/email-delivery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify" }) });
      const body = await readResponse(res);
      notify?.(res.ok ? "SMTP connection passed." : body.message ?? body.error ?? "Check unconfirmed.", res.ok ? "success" : "error");
      await onRefresh();
    } catch { notify?.("Check unconfirmed. Review recent tests.", "warning"); }
    finally { setTesting(false); }
  }
  function showLedger(tab: string) {
    const target = evidence.current?.querySelector<HTMLButtonElement>("#sys-tab-" + tab);
    target?.click();
    target?.focus({ preventScroll: true });
    evidence.current?.scrollIntoView?.({ block: "start" });
  }
  if (!data?.db?.checkedAt || !data.migrations || !data.activity) return stale ?
    <div className="si-workspace"><div className="si-box si-empty" role="alert">System checks unavailable. <button className="si-button" disabled={busy} onClick={refresh}>Retry</button></div></div> : <HavenSkeletonCard hasHeader />;

  const items = services(data);
  const count = (state: State) => items.filter(item => item.state === state).length;
  const visible = items.filter(item => !filter || item.state === filter);
  const current = visible.find(item => item.key === selection) ?? visible[0];
  const events = current?.events ? data.recentProbes?.filter(row => current.events?.test(row.action + " " + row.entity)).slice(0,2) : null;
  const stamp = formatHotelDateTime(data.db.checkedAt, data.zone);
  const verdict = count("critical") ? "Critical issue" : count("attention") ? "Review needed" : count("unknown") ? "No confirmed issues" : "All checks passed";
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); notify?.("Copied to clipboard.", "success"); }
    catch { notify?.("Copy unavailable. Select the details manually.", "warning"); }
  }
  return <section className="si-workspace hp" aria-label="Haven Pulse">
    <header className="si-title">
      <div><small>Haven Pulse · System administration</small><h1>System health</h1></div>
      <div className="si-options"><button className="si-button" onClick={() => goSection?.("audit")}><Activity size={16}/>Open activity</button>
        <button className="si-button primary" onClick={refresh} disabled={busy}><RefreshCw size={16} className={busy ? "hp-spin" : ""}/>{busy ? "Checking…" : "Run checks"}</button></div>
    </header>
    <div className="hp-verdict" role={stale || !data.db.live ? "alert" : "status"}>
      <strong data-tone={stale ? "attention" : items[0].state}>{stale ? "Refresh failed · Previous results" : !data.db.live ? "Database unreachable" : verdict}</strong>
      <span>{stale ? "Last successful refresh" : "Last checked"} · {stamp}</span>
      <span>Updates every minute while visible</span>
    </div>
    <ModuleSummaryCards layout="workload" ariaLabel="Filter services" activeQueue={filter}
      onSelect={key => { setFilter(filter === key ? "" : key); select(""); }}
      cards={(Object.keys(presentation) as State[]).map(key => ({ queue: key, label: labels[key], value: count(key), ...presentation[key] }))} />
    {data.issues?.filter(text => !/Database unreachable|local migrations? (is|are) not applied/i.test(text)).map(text => <p key={text} className="si-box hp-note">{text}</p>)}
    <div className="si-box hp-explorer">
      <div className="hp-list"><div className="hp-head"><h2>Services <span>{visible.length}</span></h2>
        {filter && <button className="si-button" onClick={() => setFilter("")}>Show all</button>}</div>
        {current && <><div className="hp-choices" role="group" aria-label="Service directory">{visible.map(item => {
          const Icon = item.icon;
          return <button key={item.key} aria-pressed={item.key === current.key} onClick={() => select(item.key)}>
            <Icon size={17}/><strong>{item.name}</strong><span data-tone={item.state}>{item.status}</span></button>;
        })}</div>
        <div className="hp-compact"><HavenSelect ariaLabel="Choose service" value={current.key} onChange={select}
          options={visible.map(item => ({ value: item.key, label: item.name + " · " + item.status }))} /></div></>}
      </div>
      {!current ? <div className="si-empty"><h3>No services in this group</h3><p>Show all to review the remaining checks.</p></div> :
        <article className="hp-detail" aria-label="Service details" aria-live="polite">
          <div className="hp-head"><h2><current.icon size={21}/>{current.name}</h2><strong data-tone={current.state}>{current.status}</strong></div>
          <p>{current.impact}</p>
          <dl>{current.facts.map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
          {!!events?.length && <div className="hp-events"><h3>Related activity</h3>{events.map((row,i) =>
            <p key={i}>{row.action.replaceAll("_"," ")} · {formatHotelDateTime(row.at, data.zone)}</p>)}</div>}
          <div className="si-actions">
            {current.key === "email" && <>
              <button className="si-button primary" onClick={() => goSection?.("security_config")}>Open security</button>
              <button className="si-button" onClick={verify} disabled={testing || stale || !data.db.live || data.email?.status !== "configured"}>{testing ? "Testing…" : "Test connection"}</button>
            </>}
            {current.key === "migrations" && <button className="si-button primary" onClick={() => showLedger("migrations")}>Compare versions</button>}
            {current.key === "gateway" && <button className="si-button primary" onClick={() => showLedger("payment")}>Payment configuration</button>}
            {current.key === "deployment" && data.deployment?.deploymentId && <button className="si-button" onClick={() => copy(data.deployment!.deploymentId!)}>Copy deployment ID</button>}
            {current.key === "database" && <button className="si-button" onClick={() => showLedger("audit")}>Review audit trail</button>}
            <button className="si-button" onClick={() => copy(diagnostic(data,current,!!stale))}><Copy size={15}/>Copy diagnostic</button>
          </div>
        </article>}
    </div>
    <Automations viewAccuracy={() => goSection?.("insights")} data={data} stale={!!stale || !data.db.live} refresh={() => void onRefresh()} />
    <div ref={evidence} className="hp-evidence"><SystemHealthLedger data={data} checked={stamp} onProbe={() => void onRefresh()} notify={notify} stale={stale}/></div>
  </section>;
}
