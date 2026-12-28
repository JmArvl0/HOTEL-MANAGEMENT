"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Inbox } from "lucide-react";
import { ApprovalDecision } from "@/components/manager/approval-decision";
import { ApprovalBrief, BriefTools } from "@/components/manager/approval-brief";
import { ApprovalContext } from "@/components/manager/approval-context";
import { ChangeSummary, MissingTerms } from "@/components/manager/approval-impact";
import { HavenSelect } from "@/components/ui/haven-select";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatHotelDateTime } from "@/lib/format";
import { approvalLabel, type SaveApproval } from "@/lib/approval-workflow";
import { afterAuthorization, blankFilters, decisionIndex, decisionQueues, decisionReceipt, filterDecisions,
  type DecisionData, type DecisionQueue, type DecisionRow } from "@/lib/owner-decisions";

type OwnerDecision = { row: DecisionRow; command: "approve" | "reject" | "financial-execute" };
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

  const disabled = busy || stale || Boolean(task);
  function start(row: DecisionRow, command: OwnerDecision["command"]) {
    if (disabled || (command === "financial-execute" ? !row.canApplyCredit : !row.canDecide || command === "approve" && row.missingSnapshot)) return;
    setNotice("");
    setTask({ row, command });
  }
  return <section className="ab-workspace" aria-label="Owner-level exceptions">
    <BriefTools owner title="Owner decisions" subtitle={"Updated " + formatHotelDateTime(data.at, data.timeZone) + " · " + data.timeZone}
      loading={busy} refresh={() => void refresh()} queueLabel="Owner decision queues" active={queue}
      options={(Object.keys(decisionQueues) as DecisionQueue[]).map(value => ({ value, label: decisionQueues[value], count: index[value].length }))}
      select={key => choose(key as DecisionQueue)} query={search} changeQuery={setSearch} filterCount={active}
      reset={() => { setFilters(blankFilters); setSearch(""); }} results={hint + " · " + decisionQueues[queue]}
      filters={<>
        {(Object.keys(fields) as (keyof typeof fields)[]).map(key => {
          if ((key === "execution" || key === "status") && queue !== "history" || key === "severity" && queue === "critical") return null;
          return <div key={key}><span>{fields[key]}</span><HavenSelect ariaLabel={fields[key]} value={filters[key]}
            options={[{ label: "All", value: "" }, ...choices[key]]}
            onChange={value => setFilters(current => ({ ...current, [key]: value }))}/></div>;
        })}
        {(["from", "to"] as const).map(key => <label key={key}>{history ? "Decided" : "Escalated"} {key}
          <input type="date" value={filters[key]} aria-invalid={invalid}
            onChange={event => setFilters({ ...filters, [key]: event.target.value })}/></label>)}
      </>}>
      {notice && <div className="ab-guide" role="status">{notice}</div>}
      {stale && !busy && !task && <div className="ab-warning" role="alert">
        {error ? "Refresh failed. Showing the last successful update. " + error : "This queue needs an update."} Refresh before deciding.
      </div>}
    </BriefTools>
    {invalid ? <p className="ab-warning" role="alert">Choose an end date on or after the start date.</p>
      : !visible.length ? <section className="ab-paper ab-empty" role="status">
        <Inbox size={20}/><h2>{active || search ? "No matching exceptions" : empty[queue]}</h2>
      </section> : <ApprovalBrief rows={visible} now={data.at} key={actorId}>
        {(row, jump) => <ApprovalContext queue={jump} key={row.id} row={row} now={data.at} timeZone={data.timeZone} disabled={disabled}
          ownerView={{
            guide: row.pending ? row.canDecide ? afterAuthorization(row) : "This account cannot decide this request or its version is missing."
              : row.awaiting ? "Authorized · " + row.step : "",
            actions: <div className="ab-buttons">
              {row.canDecide && <>
                <button type="button" className="ab-button ab-reject" disabled={disabled} onClick={() => start(row, "reject")}>Reject</button>
                {!row.missingSnapshot && <button type="button" className="ab-button ab-primary" disabled={disabled} onClick={() => start(row, "approve")}>
                  Authorize exception<ArrowRight size={16}/></button>}
              </>}
              {row.canApplyCredit && <button type="button" className="ab-button ab-primary" disabled={disabled}
                onClick={() => start(row, "financial-execute")}>Apply credit to the bill<ArrowRight size={16}/></button>}
            </div>,
          }}/>}
      </ApprovalBrief>}
    {task && <ApprovalDecision task={task} stale={Boolean(changed || error)} onSave={save} onClose={() => setTask(undefined)}
      confirmation={{ action: crediting ? "Apply credit" : task.command === "approve" ? "Authorize exception" : "Reject exception",
        message: crediting ? "This takes the amount off the guest’s bill now." : task.command === "approve" ? afterAuthorization(task.row) : "Rejecting closes this request. Your reason will be recorded.",
        summary: <><ChangeSummary row={task.row} timeZone={data.timeZone}/><MissingTerms row={task.row}/></> }}/>}
  </section>;
}
