"use client";

import { useMemo, useState } from "react";
import { BedDouble, Bell, CalendarClock, Clock3, History, Inbox, Receipt, RefreshCw, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { ApprovalDecision } from "@/components/manager/approval-decision";
import { StaffInbox, InboxEntry } from "@/components/manager/staff-inbox";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatHotelDateTime } from "@/lib/format";
import { waitingSince } from "@/lib/approval-display";
import { approvalLabel, type SaveApproval } from "@/lib/approval-workflow";
import { afterAuthorization, blankFilters, decisionIndex, decisionQueues, decisionReceipt, filterDecisions,
  type DecisionData, type DecisionQueue, type DecisionRow } from "@/lib/owner-decisions";
import { DecisionReview, DecisionSummary, type OwnerDecision } from "./decision-review";
import "../manager/approval-workspace.css";
import "./owner-decisions.css";

type Props = {
  data: DecisionData; actorId: string; busy: boolean; error: string; refresh: () => Promise<void>;
};
const jump = (r: DecisionRow) => r.title + " · " + r.reference;
const fields = { department: "Department", type: "Request type", severity: "Severity", status: "Decision", execution: "Execution" };
const display = (value: string) => value === "approved" ? "Authorized" : approvalLabel(value);
const empty = { pending: "No exceptions awaiting your decision", critical: "No critical decisions waiting",
  execution: "No authorized requests awaiting execution", history: "No past decisions yet" };

export function OwnerDecisions({ data, actorId, busy, error, refresh }: Props) {
  const [queue, setQueue] = useState<DecisionQueue>("pending");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(blankFilters);
  const [expanded, setExpanded] = useState(false);
  const [task, setTask] = useState<OwnerDecision>();
  const [notice, setNotice] = useState("");
  const [blockedAt, block] = useState<number>();
  const stale = Boolean(error) || blockedAt === data.at;
  const index = useMemo(() => decisionIndex(data, actorId), [data, actorId]);
  const rows = index[queue];
  const history = queue === "history" || queue === "execution";
  const active = Object.values(filters).filter(Boolean).length;
  const invalid = Boolean(filters.to && filters.from > filters.to);
  const visible = useMemo(() => filterDecisions(rows, filters, search), [rows, filters, search]);
  const choices = useMemo(() => {
    const values = (key: string) => [...new Set(data.items.map(item => String(item[key] || "")).filter(Boolean))]
      .sort().map(value => ({ value, label: display(value) }));
    return { department: values("department"), type: values("request_type"), severity: values("severity"),
      status: values("status").filter(option => option.value !== "pending"),
      execution: values("execution_status").filter(option => option.value !== "pending_review") };
  }, [data]);
  const crediting = task?.command === "financial-execute";
  const selected = task && (crediting ? index.execution : index.pending).find(row => row.id === task.row.id);
  const changed = task && (!(crediting ? selected?.canApplyCredit : selected?.canDecide) || selected?.item.version !== task.row.item.version);
  const hint = visible.length + " of " + rows.length;

  function choose(key: DecisionQueue) {
    if (queue === key) return;
    setQueue(key);
    setFilters(current => ({ ...current, execution: "", status: "", from: "", to: "",
      severity: key === "critical" ? "" : current.severity }));
    setNotice("");
  }

  const save: SaveApproval = async (item, command, reason) => {
    if (!task || task.command !== command || task.row.item !== item || stale || changed || busy)
      return { error: "Refresh and review the latest request first.", uncertain: true };
    const expected = crediting ? "executed" : command === "approve" ? "approved" : "rejected";
    try {
      const id = encodeURIComponent(item.id);
      const response = crediting ? await fetchPublic("/api/manager/approvals/" + id + "/financial-execute", { method: "POST" })
        : await fetchPublic("/api/owner/exceptions/" + id + "/review", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ decision: command, reason, version: item.version }),
        });
      const body = await readResponse(response);
      if (!response.ok && body.outcome !== "unknown") {
        const recheck = [401, 403, 409].includes(response.status);
        if (recheck) block(data.at);
        return { error: body.message || "Review the entered reason and try again.", uncertain: recheck };
      }
      if (!response.ok || body.data?.status !== expected || !crediting && body.data?.ownerReviewed !== true)
        throw new Error("Unconfirmed decision");
      setNotice(jump(task.row) + " · " + (crediting
        ? "Credit applied." + (body.data.folioBalance == null ? "" : " Bill balance " + cashMoney(body.data.folioBalance) + ".")
        : decisionReceipt(task.row, expected, body.data.executionStatus)));
      block(data.at);
      await refresh();
    } catch {
      block(data.at);
      return { error: "Decision unconfirmed. Close and refresh the inbox before trying again.", uncertain: true };
    }
  };

  return <section className="si-workspace ap-workspace hd" aria-label="Owner-level exceptions">
    <header className="si-title">
      <div><small>Owner Exceptions · Governance</small><h1>Haven Decisions</h1>
        <small>Updated {formatHotelDateTime(data.at, data.timeZone)} · {data.timeZone}</small></div>
      <button type="button" className="si-button" disabled={busy} aria-label="Refresh decisions" onClick={() => void refresh()}>
        <RefreshCw size={16} aria-hidden="true"/><span>{busy ? "Refreshing…" : "Refresh"}</span>
      </button>
    </header>
    {notice && <div className="hd-notice" role="status">{notice}</div>}
    {stale && !busy && !task && <div className="ap-warning" role="alert">
      {error ? "Refresh failed. Showing the last successful update. " + error : "This queue needs an update."} Refresh before deciding.
    </div>}
    <ModuleSummaryCards layout="workload" ariaLabel="Owner decision queues" activeQueue={queue}
      onSelect={key => choose(key as DecisionQueue)} cards={[
        { label: decisionQueues.pending, queue: "pending", value: index.pending.length, hint: "All pending requests", icon: Inbox, tone: "active" },
        { label: decisionQueues.critical, queue: "critical", value: index.critical.length, hint: "Pending · Highest risk", icon: TriangleAlert, tone: "danger" },
        { label: decisionQueues.execution, queue: "execution", value: index.execution.length, hint: "Authorized, still open", icon: Clock3, tone: "today" },
        { label: decisionQueues.history, queue: "history", value: index.history.length, hint: "All past outcomes", icon: History, tone: "done" },
      ]}/>
    <div className="si-tools">
      <HavenSearchInput label="Search exceptions" value={search} onValueChange={setSearch} debounceMs={160}
        placeholder="Search cases"/>
      <button className="si-button" aria-expanded={expanded} aria-controls="hd-filters" onClick={() => setExpanded(!expanded)}>
        <SlidersHorizontal size={15} aria-hidden="true"/>Filters{active > 0 && " (" + active + ")"}
      </button>
      {(active > 0 || search) && <button className="si-button" onClick={() => { setFilters(blankFilters); setSearch(""); }}>Clear filters</button>}
      <span role="status" className="si-result">{hint} · {decisionQueues[queue]}</span>
      <div id="hd-filters" className="ap-filters" hidden={!expanded}>
        {expanded && (Object.keys(fields) as (keyof typeof fields)[]).map(key => {
          if ((key === "execution" || key === "status") && queue !== "history" || key === "severity" && queue === "critical") return null;
          return <div key={key}><span>{fields[key]}</span><HavenSelect ariaLabel={fields[key]} value={filters[key]}
            options={[{ label: "All", value: "" }, ...choices[key]]}
            onChange={value => setFilters(current => ({ ...current, [key]: value }))}/></div>;
        })}
        {(["from", "to"] as const).map(key => <label key={key}>{history ? "Decided" : "Escalated"} {key}
          <input type="date" value={filters[key]} aria-invalid={invalid}
            onChange={event => setFilters({ ...filters, [key]: event.target.value })}/></label>)}
      </div>
    </div>
    {invalid ? <p className="ap-warning" role="alert">Choose an end date on or after the start date.</p>
      : !visible.length ? <section className="si-box si-empty" role="status">
        <h3>{active || search ? "No matching exceptions" : empty[queue]}</h3>
        <p>{active || search ? "Clear filters to see the full queue." : history ? "Updates will appear here after review." : "Requests that a Manager sends to you appear here."}</p>
      </section> : <StaffInbox rows={visible} title={history ? decisionQueues[queue] : "Decision inbox"} label={jump}
        hint={history ? "Latest decisions first" : "Critical first · Longest wait first"} name="exception" noun="exceptions" icon={history ? History : Inbox}
        renderEntry={(row, selected, select) => <InboxEntry selected={selected} onSelect={select} title={row.title}
          icon={row.roomChange ? <BedDouble/> : row.escalation ? <Bell/> : row.type === "refund_exception" || row.type === "guest_compensation" ? <Receipt/> : <CalendarClock/>}
          subtitle={<>{row.reference}<span className="ap-stage">{row.pending ? approvalLabel(row.item.department) : row.step}</span></>}
          status={row.pending ? <><StatusBadge status={String(row.item.severity)} label={approvalLabel(row.item.severity)} size="sm" showIcon={false}/>
            <small>{waitingSince(row.item.owner_escalated_at, data.at)}</small></> : <small>{row.day || "Undated"}</small>}/>}>
        {row => <DecisionReview key={row.id} row={row} now={data.at} zone={data.timeZone} disabled={busy || stale || Boolean(task)}
          decide={next => { setNotice(""); setTask(next); }}/>}
      </StaffInbox>}
    {task && <ApprovalDecision task={task} stale={Boolean(changed || error)} onSave={save} onClose={() => setTask(undefined)}
      confirmation={{ action: crediting ? "Apply credit" : task.command === "approve" ? "Authorize exception" : "Reject exception",
        message: crediting ? "This takes the amount off the guest’s bill now." : task.command === "approve" ? afterAuthorization(task.row) : "Rejecting closes this request. Your reason will be recorded.",
        summary: <DecisionSummary row={task.row} zone={data.timeZone}/> }}/>}
  </section>;
}
