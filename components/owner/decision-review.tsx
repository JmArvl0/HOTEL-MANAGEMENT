import { CheckCircle2, ShieldCheck } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ChangeSummary, Timeline } from "@/components/manager/approval-context";
import { approvalLabel } from "@/lib/approval-workflow";
import { formatDetail, waitingSince } from "@/lib/approval-display";
import { afterAuthorization, type DecisionRow } from "@/lib/owner-decisions";

export type OwnerDecision = { row: DecisionRow; command: "approve" | "reject" | "financial-execute" };

export function DecisionSummary({ row, zone }: { row: DecisionRow; zone: string }) {
  return <div className="ap-detail hd-summary">
    <ChangeSummary row={row} timeZone={zone}/>
    {row.missingSnapshot && <p className="ap-warning">Original {row.roomChange ? "rate and payer" : "extension"} details unavailable.
      {row.pending && " Ask for a new request before authorizing."}</p>}
  </div>;
}

export function DecisionReview({ row, now, zone, disabled, decide }: {
  row: DecisionRow; now: number; zone: string; disabled: boolean; decide: (task: OwnerDecision) => void;
}) {
  const { item, pending } = row;
  const policy = formatDetail(item.normal_policy_result);
  const status = pending ? "Awaiting decision" : item.status === "approved" ? "Authorized" : approvalLabel(item.status);
  return <article className="si-box si-body ap-detail hd-review" aria-label="Case review">
    <header className="si-record">
      <div><small>{approvalLabel(item.department)}{pending && row.escalated !== null && " · With Owner for " + waitingSince(item.owner_escalated_at, now)}</small>
        <h2 tabIndex={-1}>{row.title}</h2></div>
      <div className="ap-badges">
        <StatusBadge status={String(item.severity)} label={approvalLabel(item.severity)} size="sm" showIcon={false}/>
        <StatusBadge status={String(item.status)} label={status} size="sm"/>
      </div>
    </header>
    <div className="hd-stay"><strong>{row.reference}</strong>
      {item.reservation_reference && item.guest_name && <span>{item.guest_name}</span>}
      {item.current_room && <span>Room {item.current_room}</span>}
      {item.reservation_status && <span>{approvalLabel(item.reservation_status)}</span>}
    </div>
    {item.owner_escalated_at || pending ? <section className="hd-why">
      <h3>Why this was escalated{item.escalator_name && " · " + item.escalator_name}</h3>
      <p>{item.owner_escalation_reason || "Escalation reason not recorded"}</p>
      <small>{item.requester_name || "Original request"} · {item.reason || "Original reason not recorded"}</small>
    </section> : <section className="hd-why">
      <h3>Approved by the Manager</h3>
      <p>{item.reason || "Original reason not recorded"}</p>
    </section>}
    <DecisionSummary row={row} zone={zone}/>
    {policy && <details className="ap-policy"><summary>Policy at request</summary><p>{policy}</p></details>}
    {pending ? <section className="hd-verdict">
      <h3><ShieldCheck size={17} aria-hidden="true"/>Owner decision</h3>
      {!row.canDecide ? <p>This request cannot be reviewed by this account or has no valid version.</p> : <>
        {!row.missingSnapshot && <p>{afterAuthorization(row)}</p>}
        <div className="si-actions">
          <button className="si-button danger" disabled={disabled} onClick={() => decide({ row, command: "reject" })}>Reject</button>
          {!row.missingSnapshot && <button className="si-button primary" disabled={disabled}
            onClick={() => decide({ row, command: "approve" })}>Authorize exception</button>}
        </div>
      </>}
    </section> : <section className="hd-verdict">
      <h3><CheckCircle2 size={16} aria-hidden="true"/>{row.awaiting ? "Authorized · " + row.step : row.step}</h3>
      <p>{item.decision_reason || "Decision reason not recorded"}</p>
      {row.canApplyCredit && <div className="si-actions"><button className="si-button primary" disabled={disabled}
        onClick={() => decide({ row, command: "financial-execute" })}>Apply credit to the bill</button></div>}
    </section>}
    <Timeline row={row} timeZone={zone}/>
  </article>;
}
