"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Bell, CheckCheck, ClipboardCheck, Clock3, Inbox, ListChecks, RefreshCw, ShieldCheck, SlidersHorizontal, UserCheck, X } from "lucide-react";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { waitingSince } from "@/lib/approval-display";
import { approvalLabel, approvalRow, approvalTypes, orderApprovals, queues, type ApprovalQueue, type ApprovalRow, type SaveApproval } from "@/lib/approval-workflow";
import type { RecordItem, Role } from "@/lib/types";
import { ModuleSummaryCards, type ModuleSummaryCard } from "./module-summary-cards";
import { StaffInbox, InboxEntry } from "./staff-inbox";
import { ApprovalContext } from "./approval-context";
import { ApprovalDecision, type ApprovalTask } from "./approval-decision";
import "./approval-workspace.css";

const clear = { status: "", type: "", department: "", severity: "", scope: "" };
type Filter = keyof typeof clear;
const labels: Record<Filter, string> = { status: "Status", type: "Request type", department: "Department", severity: "Severity", scope: "Requester" };
const defaults: Record<Filter, string> = { status: "All statuses", type: "All types", department: "All departments", severity: "All severities", scope: "All requests" };
const options = (values: string[]) => values.map(value => ({ value, label: approvalLabel(value) }));
const jump = (row: ApprovalRow) => row.title + " · " + row.reference;

function cardsFor(role: Role, rows: ApprovalRow[]) {
  function card(queue: ApprovalQueue, label: string, hint: string, icon: ModuleSummaryCard["icon"], tone: ModuleSummaryCard["tone"]): ModuleSummaryCard {
    return { queue, label, hint, icon, tone, value: rows.filter(queues[queue]).length };
  }
  const owner = card("owner", "Awaiting Owner", "Escalated for decision", ShieldCheck, "today");
  if (role === "manager") return [
    card("review", "Needs review", "Your decisions", ClipboardCheck, "active"),
    card("urgent", "High priority", "High or critical", AlertTriangle, "attention"),
    card("escalations", "Guest escalations", "Issues to review", Bell, "active"), owner,
  ];
  const pending = card("pending", "Awaiting decision", "Manager or Owner", Clock3, "attention");
  if (role === "front_desk") return [
    pending, card("ready", "Ready to execute", "Approved for Front Desk", ListChecks, "active"),
    card("acceptance", "Guest acceptance needed", "Paid room upgrades", UserCheck, "attention"),
    card("completed", "Completed", "No action remaining", CheckCheck, "done"),
  ];
  return [pending, owner, card("decided", "Closed", "Your past escalations", CheckCheck, "done"),
    card("all", "My requests", "All submitted issues", Inbox, "today")];
}

type Props = {
  items: RecordItem[]; role: Role; actorId: string; search: string; setSearch: (text: string) => void;
  onSave: SaveApproval; refresh: () => Promise<void>; stale: boolean;
  openArrival: (item: RecordItem) => Promise<boolean>;
};

export function ManagerApprovalView({ items, role, actorId, search, setSearch, onSave, openArrival, refresh, stale }: Props) {
  const [queue, setQueue] = useState<ApprovalQueue>("all");
  const [filters, setFilters] = useState(clear);
  const [expanded, setExpanded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [decision, setDecision] = useState<ApprovalTask>();
  const all = useMemo(() => {
    const scoped = role === "front_desk" || role === "manager" ? items : items.filter(item => item.requested_by === actorId);
    return scoped.map(item => approvalRow(item, role, actorId)).sort(orderApprovals);
  }, [items, role, actorId]);
  const cards = useMemo(() => cardsFor(role, all), [role, all]);
  const financial = useMemo(() => role === "manager" ? all.filter(queues.financial).length : 0, [all, role]);
  const active = (Object.keys(filters) as Filter[]).filter(key => filters[key]);
  const narrowed = active.length > 0 || Boolean(search.trim()) || queue !== "all";
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return all.filter(row => queues[queue](row)
      && (!filters.scope || row.item.requested_by === actorId)
      && (!filters.status || row.item.status === filters.status)
      && (!filters.department || row.item.department === filters.department)
      && (!filters.severity || row.item.severity === filters.severity)
      && (!filters.type || row.type === filters.type)
      && (!term || row.search.includes(term) || String(row.item.reservation_id ?? "").toLowerCase() === term));
  }, [all, actorId, filters, search, queue]);
  const choices = useMemo(() => {
    const types = new Set(all.map(row => row.type));
    const departments = new Set(all.map(row => String(row.item.department || "")).filter(Boolean));
    return {
      department: options([...departments].sort()), severity: options(["critical", "high", "normal"]),
      status: options(["pending", "approved", "rejected", "expired", "cancelled"]),
      scope: [{ value: "mine", label: "My requests" }],
      type: approvalTypes.map(([label, values]) => ({ label, options: options(values.filter(value => types.has(value))) })).filter(group => group.options.length),
    };
  }, [all]);
  function update(key: Filter, value: string) {
    if (key === "status" && value) setQueue("all");
    setFilters(current => ({ ...current, [key]: value }));
  }
  function reset() { setQueue("all"); setFilters(clear); setSearch(""); }
  function selectQueue(key: string) {
    update("status", "");
    setQueue(key === queue ? "all" : key as ApprovalQueue);
  }
  async function reload() {
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  }
  const selected = decision && all.find(row => row.id === decision.row.id);
  const changed = decision && (!selected || selected.item.version !== decision.row.item.version ||
    selected.step !== decision.row.step || selected.command !== decision.row.command);
  const hint = visible.length + " of " + all.length;
  return <section className="si-workspace si-large ap-workspace">
    <header className="si-title">
      <div><small>{approvalLabel(role)}</small><h1>Approvals &amp; escalations</h1></div>
      <button className="si-button" aria-label="Refresh approvals" disabled={refreshing} onClick={() => void reload()}>
        <RefreshCw size={15} /><span>{refreshing ? "Refreshing…" : "Refresh"}</span>
      </button>
    </header>
    {stale && <div className="si-box ap-warning" role="alert">These requests may be out of date. Refresh before taking action.</div>}
    <ModuleSummaryCards layout="workload" ariaLabel="Approvals queue summary" cards={cards} activeQueue={queue}
      onSelect={selectQueue}/>
    <div className="si-tools">
      <HavenSearchInput label="Search approvals" placeholder="Search requests" value={search} onValueChange={setSearch} debounceMs={180}/>
      <button className="si-button" aria-expanded={expanded} aria-controls="approval-filters" onClick={() => setExpanded(!expanded)}>
        <SlidersHorizontal size={15}/> Filters{active.length ? " (" + active.length + ")" : ""}
      </button>
      {financial > 0 && <button className="si-link" aria-pressed={queue === "financial"} onClick={() => selectQueue("financial")}>
        Financial follow-up ({financial})
      </button>}
      <span className="si-result" role="status">{hint} requests</span>
      <div id="approval-filters" hidden={!expanded} className="ap-filters">
        {expanded && (Object.keys(filters) as Filter[]).map(key => {
          if (key === "scope" && role !== "front_desk" || key === "department" && choices.department.length < 2) return null;
          const empty = { label: defaults[key], value: "" };
          return <div key={key}><span>{labels[key]}</span>
            <HavenSelect ariaLabel={"Filter by " + labels[key].toLowerCase()} value={filters[key]} onChange={value => update(key, value)}
              {...(key === "type" ? { groups: [{ label: "All", options: [empty] }, ...choices.type] }
                : { options: [empty, ...choices[key]] })}/>
          </div>;
        })}
      </div>
      {narrowed && <div className="ap-chips">
        {queue !== "all" && <button onClick={() => setQueue("all")}>{queue === "financial" ? "Financial follow-up" : cards.find(card => card.queue === queue)?.label}<X size={13}/></button>}
        {active.map(key => <button key={key} onClick={() => update(key, "")}>{key === "scope" ? "My requests" : approvalLabel(filters[key])}<X size={13}/></button>)}
        <button className="si-link" onClick={reset}>Clear filters</button>
      </div>}
    </div>
    {!visible.length ? <section className="si-box si-empty" role="status">
      <h3>{!all.length ? "No requests yet" : queue === "review" && !active.length && !search.trim() ? "No approvals need your review" : "No requests match these filters"}</h3>
      <p>{narrowed ? "Clear filters to return to all requests." : "Your permitted requests will appear here."}</p>
    </section> : <StaffInbox rows={visible} name="request" noun="requests" title="Request inbox" icon={Inbox} hint={hint} label={jump}
      renderEntry={(row, selected, select) => <InboxEntry selected={selected} onSelect={select}
        title={row.title} subtitle={<>{row.reference}{row.item.reservation_reference && row.item.guest_name ? " · " + row.item.guest_name : ""}
          <span className="ap-stage" data-action={Boolean(row.review || row.command)}>{row.step}</span></>}
        status={row.pending ? <><StatusBadge status={String(row.item.severity)} label={approvalLabel(row.item.severity)} size="sm" showIcon={false}/>
          <small>{waitingSince(row.item.requested_at)}</small></> : null}
        icon={row.escalation ? <Bell/> : <ClipboardCheck/>} />}>
      {row => <ApprovalContext row={row} disabled={stale || refreshing || Boolean(decision)} decide={command => {
        if (command === "execute" && row.type === "room_type_exception") void openArrival(row.item);
        else setDecision({ row, command });
      }}/>}
    </StaffInbox>}
    {decision && <ApprovalDecision task={decision} stale={Boolean(changed || stale)} onClose={() => setDecision(undefined)} onSave={onSave}/>}
  </section>;
}
