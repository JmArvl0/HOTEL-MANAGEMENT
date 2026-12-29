"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, ArrowLeft, ChevronRight, CircleAlert, CircleCheck, CircleHelp, Clock3, Copy, CreditCard, FileClock, Layers, Network, OctagonAlert, RefreshCw } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { Modal } from "@/components/ui/Modal";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { formatHotelDateTime } from "@/lib/format";
import type { SystemHealth } from "@/lib/system-health";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { PaymentHealthPanel, SystemHealthLedger } from "../system-health-ledger";
import { Automations } from "./automations";
import { diagnostic, labels, services, type State } from "./services";
import "@/components/manager/staff-inbox.css";
import "./pulse.css";

type Props = {
  data?: SystemHealth; checking?: boolean; stale?: boolean;
  onRefresh: () => void | Promise<unknown>;
  notify?: (message: string, tone?: "info" | "success" | "warning" | "error") => void;
  goSection?: (section: "security_config" | "audit" | "insights" | "integration_status") => void;
  openPayments?: boolean;
  onPaymentsOpened?: () => void;
};
const presentation = {
  critical: { icon: OctagonAlert, tone: "danger", hint: "Action required" },
  attention: { icon: CircleAlert, tone: "attention", hint: "Review needed" },
  unknown: { icon: CircleHelp, tone: "active", hint: "Not verified" },
  healthy: { icon: CircleCheck, tone: "done", hint: "Checks passed" },
} as const;
const groups = [
  { name: "Guest experience", ids: ["email", "storage", "gateway", "domain"] },
  { name: "Infrastructure", ids: ["database", "migrations", "deployment", "application"] },
];
const tools = [
  ["migrations", "Migration ledger", Layers],
  ["payment", "Payment configuration", CreditCard],
  ["audit", "Audit trail", FileClock],
] as const;
type Tool = typeof tools[number][0];

export function SystemHealthView({ data, checking, stale, onRefresh, notify, goSection, openPayments, onPaymentsOpened }: Props) {
  const [filter, setFilter] = useState("");
  const [selection, select] = useState("");
  const [testing, setTesting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tool, setTool] = useState<Tool | "">(openPayments ? "payment" : "");
  const [manualCopy, setManualCopy] = useState("");
  const back = useRef<HTMLButtonElement>(null);
  const showAll = useRef<HTMLButtonElement>(null);
  const paymentButton = useRef<HTMLButtonElement>(null);
  const showingPayments = tool === "payment";
  const ready = !!(data?.db?.checkedAt && data.migrations && data.activity);
  if (openPayments && !showingPayments) setTool("payment");
  // Policy navigation may arrive before the first snapshot. Keep its destination through retries.
  useEffect(() => {
    if (openPayments && ready) onPaymentsOpened?.();
  }, [openPayments, ready, onPaymentsOpened]);
  useEffect(() => {
    if (showingPayments && ready) back.current?.focus();
  }, [showingPayments, ready]);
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
  function showTool(next: Tool) {
    select("");
    setTool(next);
  }
  if (!data?.db?.checkedAt || !data.migrations || !data.activity) return stale ?
    <div className="si-workspace"><div className="si-box si-empty" role="alert">System checks unavailable. <button className="si-button" disabled={busy} onClick={refresh}>Retry</button></div></div> : <HavenSkeletonCard hasHeader />;

  const items = services(data);
  const count = (state: State) => items.filter(item => item.state === state).length;
  const visible = items.filter(item => !filter || item.state === filter);
  // A refresh can change severity during a test. Keep the same open service.
  const current = items.find(item => item.key === selection);
  const events = current?.events ? data.recentProbes?.filter(row => current.events?.test(row.action + " " + row.entity)).slice(0,2) : null;
  const stamp = formatHotelDateTime(data.db.checkedAt, data.zone);
  const blocked = !!stale || !data.db.live;
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); notify?.("Copied to clipboard.", "success"); }
    catch { setManualCopy(text); }
  }
  return <>
    {showingPayments && <section aria-label="Payment configuration" className="hp-payment">
      <div className="si-workspace"><div className="si-title">
        <button ref={back} className="si-button" onClick={() => {
          setTool("");
          requestAnimationFrame(() => paymentButton.current?.focus());
        }}><ArrowLeft size={16}/>Back to services</button>
        {(!data.payments || blocked) && <button className="si-button" onClick={refresh} disabled={busy}>Run checks</button>}
      </div></div>
      {!data.payments || blocked ? <p role="alert">Refresh checks to verify payment configuration.</p> :
        <PaymentHealthPanel payments={data.payments} gateway={data.gateway} notify={notify} onRefresh={() => void onRefresh()}/>}
    </section>}
    <div hidden={showingPayments}>
      <section className="si-workspace hp" aria-label="System health">
        <header className="si-title">
          <h1 className="sr-only">System health</h1>
          <div className="hp-checked" title="Updates every minute while visible">
            <Clock3 size={16} aria-hidden="true"/>{stale ? "Last successful refresh" : "Last checked"} · {stamp}
            <span className="sr-only">Updates every minute while visible</span>
          </div>
          <div className="si-options">
            <button className="si-link" onClick={() => goSection?.("audit")}><Activity size={16}/>Open activity</button>
            <button className="si-button primary" onClick={refresh} disabled={busy}><RefreshCw size={16} className={busy ? "hp-spin" : ""}/>{busy ? "Checking…" : "Run checks"}</button>
          </div>
        </header>
        {blocked && <div className="hp-warning si-box" role="alert"><CircleAlert size={18}/>{stale ? "Refresh failed · Previous results. Run checks before making changes." : "Database unreachable. Updates are paused."}</div>}
        <ModuleSummaryCards layout="workload" ariaLabel="Filter services" activeQueue={filter}
          onSelect={key => setFilter(filter === key ? "" : key)}
          cards={(Object.keys(presentation) as State[]).map(key => {
            const total = count(key);
            return { queue: key, label: labels[key], value: total, ...presentation[key],
              hint: total === 1 ? items.find(item => item.state === key)?.name :
                total ? presentation[key].hint : key === "critical" ? "No outages" : "No services" };
          })} />
        {data.issues?.filter(text => !/Database unreachable|local migrations? (is|are) not applied/i.test(text)).map(text => <p key={text} className="si-box hp-note">{text}</p>)}
        {filter && <div className="hp-filter"><span>{labels[filter as State]} · {visible.length} of {items.length}</span>
          <button ref={showAll} className="si-button" onClick={() => setFilter("")}>Show all</button></div>}
        {!visible.length && <div className="si-box si-empty"><h2>No services in this group</h2></div>}
        <div className="hp-groups">
          {groups.map(group => {
            const members = visible.filter(item => group.ids.includes(item.key));
            return members.length > 0 && <section key={group.name} className="si-box hp-group" aria-label={group.name}>
              <h2>{group.name}</h2>
              <div className="hp-tiles">{members.map(item => {
                const Mark = presentation[item.state].icon;
                return <button key={item.key} type="button" className="hp-service" data-tone={item.state}
                  aria-haspopup="dialog" onClick={() => { setManualCopy(""); select(item.key); }}>
                  <span className="hp-icon"><item.icon size={19} aria-hidden="true"/></span>
                  <ChevronRight className="hp-chevron" size={17} aria-hidden="true"/>
                  <strong>{item.name}</strong>
                  <span className="hp-impact">{item.summary}</span>
                  <span className="hp-status"><Mark size={14} aria-hidden="true"/>{item.status}</span>
                </button>;
              })}</div>
            </section>;
          })}
        </div>
        <div className="hp-tools si-box" role="group" aria-label="System health tools" onKeyDown={event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          const all = Array.from(event.currentTarget.querySelectorAll("button"));
          const index = all.indexOf(event.target as HTMLButtonElement);
          const next = { ArrowRight: (index + 1) % all.length, ArrowLeft: (index + all.length - 1) % all.length,
            Home: 0, End: all.length - 1 }[event.key];
          if (next !== undefined) { event.preventDefault(); all[next].focus(); }
        }}>
          {tools.map(([key, name, Icon]) => <button key={key} type="button" onClick={() => showTool(key)}
            aria-haspopup={key === "payment" ? undefined : "dialog"} ref={key === "payment" ? paymentButton : undefined}>
            <Icon size={18} aria-hidden="true"/>{name}<ChevronRight size={16} aria-hidden="true"/></button>)}
        </div>
        <Automations viewAccuracy={() => goSection?.("insights")} data={data} stale={blocked} refresh={() => void onRefresh()} />
        <div><button className="si-link" onClick={() => goSection?.("integration_status")}><Network size={16}/>Integration status</button></div>
      </section>
    </div>
    {current && <Modal isOpen className="staff-task-dialog hp-confirm" title={current.name} onClose={() => select("")}
      returnFocusRef={filter && current.state !== filter ? showAll : undefined}
      description={(stale ? "Previous result" : "Last checked") + " · " + stamp}
      footer={<div className="staff-task-actions">
        <button className="btn btn-soft" onClick={() => copy(diagnostic(data,current,!!stale))}><Copy size={16}/>Copy diagnostic</button>
        <button className="btn btn-primary" onClick={() => select("")}>Done</button>
      </div>}>
      <div className="hp-detail">
        <div className="hp-line" data-tone={current.state}><span className="hp-icon"><current.icon size={20}/></span>
          <strong>{current.summary}</strong><span className="hp-status">{current.status}</span></div>
        <p>{current.impact}</p>
        {stale && <p role="alert">Refresh failed. Run checks again before making changes.</p>}
        <dl>{current.facts.map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
        <div className="hp-detail-actions">
          {current.key === "email" && <>
            <button className="btn btn-primary" onClick={verify} disabled={testing || blocked || data.email?.status !== "configured"}>{testing ? "Testing…" : "Test connection"}</button>
            <button className="btn btn-soft" onClick={() => { select(""); goSection?.("security_config"); }}>Open security</button>
          </>}
          {current.key === "migrations" && <button className="btn btn-primary" onClick={() => showTool("migrations")}>Compare versions</button>}
          {current.key === "gateway" && <button className="btn btn-primary" onClick={() => showTool("payment")}>Payment configuration</button>}
          {current.key === "deployment" && data.deployment?.deploymentId && <button className="btn btn-soft" onClick={() => copy(data.deployment!.deploymentId!)}>Copy deployment ID</button>}
          {current.key === "database" && <button className="btn btn-primary" onClick={() => showTool("audit")}>Review audit trail</button>}
        </div>
        {!!events?.length && <div className="hp-events"><div className="hp-line"><h3>Related activity</h3>
          <button className="btn btn-soft" onClick={() => showTool("audit")}>View trail</button></div>
          {events.map((row,i) => <p key={i}>{row.action.replaceAll("_"," ")} · {formatHotelDateTime(row.at, data.zone)}</p>)}
        </div>}
        {manualCopy && <label>Copy manually<textarea readOnly autoFocus value={manualCopy} rows={5} onFocus={event => event.target.select()}/></label>}
      </div>
    </Modal>}
    <SystemHealthLedger data={data} checked={stamp} onProbe={() => void onRefresh()} notify={notify} stale={blocked}
      tab={tool === "payment" ? "" : tool} onTab={setTool} openActivity={() => goSection?.("audit")}/>
  </>;
}
