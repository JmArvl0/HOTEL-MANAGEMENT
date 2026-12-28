"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Inbox } from "lucide-react";
import { ApprovalBrief, BriefTools } from "./approval-brief";
import { HavenSelect } from "@/components/ui/haven-select";
import { approvalLabel, approvalRow, approvalTypes, orderApprovals, queues, type ApprovalQueue, type ApprovalRow, type SaveApproval } from "@/lib/approval-workflow";
import type { RecordItem, Role } from "@/lib/types";
import { ApprovalContext } from "./approval-context";
import { ApprovalDecision, type ApprovalTask } from "./approval-decision";

const clear = { status: "", type: "", department: "", severity: "", scope: "" };
type Filter = keyof typeof clear;
const labels: Record<Filter, string> = { status: "Status", type: "Request type", department: "Department", severity: "Severity", scope: "Requester" };
const defaults: Record<Filter, string> = { status: "All statuses", type: "All types", department: "All departments", severity: "All severities", scope: "All requests" };
const options = (values: string[]) => values.map(value => ({ value, label: approvalLabel(value) }));
function queuesFor(role: Role, rows: ApprovalRow[]) {
  function option(value: ApprovalQueue, label: string) {
    return { value, label, count: rows.filter(queues[value]).length };
  }
  const all = { value: "all", label: "All" };
  const pending = option("pending", "Awaiting decision");
  if (role === "manager") return [all, option("review", "Needs review"), option("urgent", "High priority"),
    option("escalations", "Guest escalations"), option("owner", "Awaiting Owner"), option("financial", "Financial")];
  if (role === "front_desk") return [all, option("ready", "Ready to execute"),
    option("acceptance", "Guest acceptance needed"), pending, option("completed", "Completed")];
  return [option("all", "My requests"), pending, option("decided", "Decided")];
}

type Props = {
  items: RecordItem[]; role: Role; actorId: string; search: string; setSearch: (text: string) => void;
  onSave: SaveApproval; refresh: () => Promise<void>; stale: boolean;
  openSource?: (source: "reservations" | "guest_requests", search?: string) => void;
  openArrival: (item: RecordItem) => Promise<boolean>;
};

export function ManagerApprovalView({ items, role, actorId, search, setSearch, onSave, openArrival, refresh, stale, openSource }: Props) {
  const [queue, setQueue] = useState<ApprovalQueue>("all");
  const [filters, setFilters] = useState(clear);
  const tracking = role === "housekeeping" || role === "maintenance";
  const [refreshing, setRefreshing] = useState(false);
  const [decision, setDecision] = useState<ApprovalTask>();
  const all = useMemo(() => {
    const scoped = role === "front_desk" || role === "manager" ? items : items.filter(item => item.requested_by === actorId);
    return scoped.map(item => approvalRow(item, role, actorId)).sort(orderApprovals);
  }, [items, role, actorId]);
  const cards = useMemo(() => queuesFor(role, all), [role, all]);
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
  return <section className="ab-workspace">
    <BriefTools title="Approvals & escalations" loading={refreshing} refresh={() => void reload()}
      queueLabel="Approvals queue summary" options={cards} active={queue} select={selectQueue}
      query={search} changeQuery={setSearch} filterCount={active.length} reset={reset} results={hint + " requests"}
      extra={openSource && (role === "front_desk" || role === "housekeeping") && <button type="button"
        className="ab-button ab-primary" onClick={() => openSource(role === "front_desk" ? "reservations" : "guest_requests")}>
        <ArrowUpRight size={17}/>{role === "front_desk" ? "Reservations" : "Guest Requests"}
      </button>}
      filters={(Object.keys(filters) as Filter[]).map(key => {
          if (key === "scope" && role !== "front_desk" || key === "department" && choices.department.length < 2) return null;
          const empty = { label: defaults[key], value: "" };
          return <div key={key}><span>{labels[key]}</span>
            <HavenSelect ariaLabel={"Filter by " + labels[key].toLowerCase()} value={filters[key]} onChange={value => update(key, value)}
              {...(key === "type" ? { groups: [{ label: "All", options: [empty] }, ...choices.type] }
                : { options: [empty, ...choices[key]] })}/>
          </div>;
        })}
    >
      {stale && <p role="alert" className="ab-warning">These requests may be out of date. Refresh before taking action.</p>}
    </BriefTools>
    {!visible.length ? <section className="ab-paper ab-empty" role="status">
      <Inbox size={20}/>
      <h2>{!all.length ? "No requests yet" : queue === "review" && !active.length && !search.trim() ? "No approvals need your review" : "No requests match these filters"}</h2>
      {narrowed && !search && !active.length && <button type="button" className="ab-link" onClick={reset}>Clear filters</button>}
    </section> : <ApprovalBrief key={role + actorId} rows={visible} tracking={tracking}>
      {(row, jump) => <ApprovalContext queue={jump} key={row.id} row={row} tracking={tracking} disabled={stale || refreshing || Boolean(decision)}
        onSource={row.escalation && !tracking && openSource ? request => openSource("guest_requests", String(request.item.reservation_reference || request.item.guest_name || "")) : undefined}
        decide={command => {
          if (command === "execute" && row.type === "room_type_exception") void openArrival(row.item);
          else setDecision({ row, command });
        }}/>}
    </ApprovalBrief>}
    {decision && <ApprovalDecision task={decision} stale={Boolean(changed || stale)} onClose={() => setDecision(undefined)} onSave={onSave}/>}
  </section>;
}
