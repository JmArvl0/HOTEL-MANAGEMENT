import { Check, Clock3, History } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDetail, waitingSince } from "@/lib/approval-display";
import { approvalLabel, type ApprovalCommand, type ApprovalRow } from "@/lib/approval-workflow";
import { cashCountVariance, cashMoney } from "@/lib/cash-shift-display";
import { formatHotelDateTime, formatStayDate, HOTEL_TIME_ZONE } from "@/lib/format";
import { clockLabel, feeOutcomeLabel, stayTimeLength } from "@/lib/stay-time";
import { financialDifference, roomTypeChangeReasonLabel } from "@/lib/room-type-change-reasons";

const date = (value: string) => value && Number.isFinite(Date.parse(value)) ? formatStayDate(value) : "—";
type Policy = { policySnapshot?: { checkInTime?: string; checkOutTime?: string }; normalPolicyRefund?: number; settledDeposit?: number };

function requestedTime(value: string | undefined, zone: string) {
  if (!value) return "Not recorded";
  if (/^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(value)) return formatHotelDateTime(value, zone);
  return value.replace("T", " ");
}

export function ChangeSummary({ row, timeZone = HOTEL_TIME_ZONE }: { row: ApprovalRow; timeZone?: string }) {
  const { item, proposal, financials: fin, extension, roomChange, type } = row;
  const details = formatDetail(proposal);
  const policy = item.normal_policy_result as (Policy & { checkIn?: string; checkOut?: string; roomType?: string }) | null;
  if (type === "reservation_modification") {
    const proposed = item.requested_action as { checkIn?: string; checkOut?: string; roomType?: string } | null;
    const stay = (value: typeof proposed | undefined) => <>
      {value?.roomType || "Type not recorded"}<br/>
      {value?.checkIn ? date(value.checkIn) : "—"} – {value?.checkOut ? date(value.checkOut) : "—"}
    </>;
    return <dl className="ap-compare">
      <div><dt>Stay at request</dt><dd>{stay(policy)}</dd></div>
      <div><dt>Requested stay</dt><dd>{stay(proposed)}</dd></div>
    </dl>;
  }
  if (type === "late_checkout" || type === "early_check_in") {
    const late = type === "late_checkout";
    const original = late ? policy?.policySnapshot?.checkOutTime : policy?.policySnapshot?.checkInTime;
    const terms = proposal.stayTime;
    if (terms) return <>
      <dl className="ap-compare">
        <div><dt>Normal {late ? "checkout" : "check-in"}</dt><dd>{clockLabel(terms.standardTime)}</dd></div>
        <div><dt>Requested time</dt><dd>{clockLabel(terms.time)} ({stayTimeLength(terms.minutes)} {late ? "late" : "early"})</dd></div>
      </dl>
      <dl className="ap-values">
        {terms.roomNumber && <div><dt>Room at request</dt><dd>Room {terms.roomNumber}</dd></div>}
        <div><dt>Fee</dt><dd>{terms.feeAmount > 0 && <><strong>{cashMoney(terms.feeAmount)}</strong> · </>}{feeOutcomeLabel[terms.feeOutcome]}</dd></div>
        {Number(terms.waivedAmount) > 0 && <div><dt>Guest agreed to pay</dt><dd>{cashMoney(terms.feeAmount - Number(terms.waivedAmount))}</dd></div>}
        {terms.waiverReason && <div><dt>Why waive it</dt><dd>{terms.waiverReason}</dd></div>}
      </dl>
      {terms.feeAmount > 0 && <p className="ap-muted">{terms.feeOutcome === "waiver_requested" ? `Approving this also waives ${cashMoney(terms.waivedAmount ?? terms.feeAmount)} of the fee.` : terms.postToBill ? "The fee goes on the guest bill once this is used." : "The fee is recorded only. It is not added to the bill."}</p>}
      {terms.feeState === "no_rate" && <p className="ap-muted">This booking has no saved nightly rate, so nothing will be charged.</p>}
      <p className="ap-muted">The room is checked again when this is approved and when it is applied.</p>
    </>;
    const requested = late ? proposal.requestedUntil : proposal.requestedTime;
    return <dl className="ap-compare">
      <div><dt>Standard {late ? "checkout" : "check-in"}</dt><dd>{original?.slice(0, 5) || "Not recorded"}</dd></div>
      <div><dt>Requested time</dt><dd>{requestedTime(requested, timeZone)}</dd></div>
    </dl>;
  }
  if (type === "refund_exception") return <>
    <dl className="ap-compare">
      <div><dt>Policy refund</dt><dd>{cashMoney(policy?.normalPolicyRefund)}</dd></div>
      <div><dt>Requested refund</dt><dd>{cashMoney(proposal.amount)}</dd></div>
    </dl>
    <dl className="ap-values">
      <div><dt>Difference from policy</dt><dd>{cashMoney(cashCountVariance(proposal.amount, policy?.normalPolicyRefund))}</dd></div>
      <div><dt>Settled deposit</dt><dd>{cashMoney(policy?.settledDeposit)}</dd></div>
    </dl>
  </>;
  if (extension) return <>
    <dl className="ap-compare">
      <div><dt>Current checkout</dt><dd>{date(extension.currentCheckOut)}</dd></div>
      <div><dt>Requested checkout</dt><dd>{date(extension.requestedCheckOut)}</dd></div>
    </dl>
    <dl className="ap-values">
      <div><dt>Room at request</dt><dd>Room {extension.roomNumber} · {extension.roomType}</dd></div>
      <div><dt>{extension.nights} added {extension.nights === 1 ? "night" : "nights"}</dt>
        <dd>{extension.rate != null && <>{cashMoney(extension.rate)} × {extension.nights} = </>}<strong>{cashMoney(extension.additionalAmount)}</strong></dd></div>
      <div><dt>Projected folio total</dt><dd>{cashMoney(extension.projectedTotal)}</dd></div>
    </dl>
    {extension.rate == null && extension.nightlyRates?.length ? <details><summary>Nightly rates</summary>
      <dl className="ap-values">{extension.nightlyRates.map(night => <div key={night.date}><dt>{date(night.date)}</dt><dd>{cashMoney(night.rate)}</dd></div>)}</dl>
    </details> : null}
    {extension.roomConflict ? <p className="ap-warning"><strong>Conflict during added nights.</strong> At the time of the request, Room {extension.roomNumber} was taken. Availability is checked again before extending. A same-type room move may be needed.</p>
      : <p className="ap-muted">Room available at the time of the request. Availability is checked again before extending.</p>}
  </>;
  if (roomChange) return <>
    <dl className="ap-compare">
      <div><dt>{policy?.roomType ? "Room type at request" : "Current room"}</dt>
        <dd>{policy?.roomType || item.current_room_type || "Type unavailable"}{!policy?.roomType && item.current_room && " · " + item.current_room}</dd></div>
      <div><dt>Requested room</dt><dd>{proposal.requestedRoomType || proposal.roomType || "Type unavailable"}{proposal.requestedRoomNumber && " · " + proposal.requestedRoomNumber}</dd></div>
    </dl>
    {fin ? <>
      <dl className="ap-values">
        <div><dt>Responsibility</dt><dd>{fin.responsibility === "hotel" ? "Hotel absorbs the difference" : fin.responsibility === "guest" ? "Guest pays the difference" : "Not recorded"}</dd></div>
        {fin.reasonCode && <div><dt>Reason</dt><dd>{roomTypeChangeReasonLabel(fin.reasonCode)}</dd></div>}
        <div><dt>Original total</dt><dd>{cashMoney(fin.originalTotal)}</dd></div>
        <div><dt>Target stay total</dt><dd>{fin.targetRate != null && fin.nights != null && <>{cashMoney(fin.targetRate)} × {fin.nights} = </>}{cashMoney(fin.targetTotal)}</dd></div>
        <div><dt>Difference</dt><dd><strong>{cashMoney(fin.difference)}</strong></dd></div>
      </dl>
      {financialDifference(fin) < 0 && <p className="ap-warning">A negative difference does not trigger an automatic refund.</p>}
    </> : <p>{details}</p>}
  </>;
  if (type === "guest_compensation") return <dl className="ap-compare">
    <div><dt>Requested folio credit</dt><dd>{cashMoney(proposal.amount)}</dd></div>
    <div><dt>Financial action</dt><dd>{row.completed ? "Completed" : row.pending ? "Separate after approval" : row.step}</dd></div>
  </dl>;
  return <section className="ap-request"><h3>Requested action</h3><p>{details || (row.escalation ? "Manager coordination requested." : "Details unavailable")}</p></section>;
}

export function Timeline({ row, timeZone = HOTEL_TIME_ZONE }: { row: ApprovalRow; timeZone?: string }) {
  const { item: r } = row;
  const events = [
    { label: "Submitted", time: r.requested_at, by: r.requester_name || approvalLabel(r.department) },
    { label: "Escalated to Owner", time: r.owner_escalated_at, by: r.escalator_name, note: r.owner_escalation_reason },
    { label: approvalLabel(r.status), time: r.owner_reviewed_at || r.reviewed_at, by: r.reviewer_name || (r.owner_reviewed_at ? "Owner" : "Manager"), note: r.decision_reason },
    { label: "Guest acceptance recorded", time: r.guest_accepted_at },
    { label: row.escalation ? "Coordination recorded" : "Executed", time: r.executed_at, by: r.executor_name },
  ].filter(event => event.time).sort((a, b) => Date.parse(String(a.time)) - Date.parse(String(b.time)));
  return <section className="ap-history">
    <h3><History size={16}/>Activity <small>{timeZone === HOTEL_TIME_ZONE ? "Manila time" : timeZone}</small></h3>
    <ol>{events.map(event => <li key={event.label}>
      <Check size={14} aria-hidden="true"/><div><strong>{event.label}</strong>{event.by && " · " + event.by}
        {event.note && <p>{event.note}</p>}</div><time>{formatHotelDateTime(String(event.time), timeZone)}</time>
    </li>)}
    {(row.pending || r.execution_status === "awaiting_execution") && <li><Clock3 size={14}/><strong>{row.step}</strong></li>}</ol>
  </section>;
}

export function ApprovalContext({ row, decide, disabled }: {
  row: ApprovalRow; decide: (command: ApprovalCommand) => void; disabled: boolean;
}) {
  const { item, pending, command, review, owner } = row;
  const policy = formatDetail(item.normal_policy_result);
  const reason = item.reason || "No reason supplied";
  const next = owner ? "Only the Owner can decide this request."
    : review && row.overLimit ? "This credit is above your limit of " + cashMoney(item.manager_limit) + ". The Owner must decide it and apply it."
    : review ? "Approval authorizes the request. Any required operational or financial action is separate."
    : pending ? "The Manager will review this request."
    : command === "record-acceptance" ? "Confirm the guest agreed to the extra charge. Recording acceptance posts it to the folio."
    : command === "execute" ? "Front Desk must apply this approved change. Current conditions will be checked again."
    : command === "financial-execute" ? "Confirm the credit before applying it to the guest folio."
    : row.step === "With Owner" ? "Approved, but this credit is above your limit of " + cashMoney(item.manager_limit) + ". The Owner must apply it."
    : item.execution_status === "awaiting_execution" ? "Approved. The responsible team still needs to complete the action." : "";
  return <article className="si-box si-body ap-detail" aria-label="Request details">
    <header className="si-record">
      <div><small>{row.escalation ? "Escalation" : "Approval"} · {approvalLabel(item.department)}{pending && " · Waiting " + waitingSince(item.requested_at)}</small>
        <h2 tabIndex={-1}>{row.title}</h2></div>
      <div className="ap-badges"><StatusBadge status={String(item.severity)} label={approvalLabel(item.severity)} size="sm" showIcon={false}/>
        <StatusBadge status={String(item.status)} label={owner ? "Awaiting Owner" : approvalLabel(item.status)} size="sm"/></div>
    </header>
    <p className="ap-identity"><strong>{item.guest_name || "Operational issue"}</strong>
      {item.reservation_reference && " · " + item.reservation_reference}{item.reservation_status && " · " + approvalLabel(item.reservation_status)}</p>
    {item.stay_dates && <small>{item.stay_dates}</small>}
    <p className="ap-reason">{reason}</p>
    <ChangeSummary row={row}/>
    {row.missingSnapshot && <p className="ap-warning">{row.roomChange ? "This request predates reason-coded financial responsibility." : "The original extension figures are unavailable."}
      {pending && " It cannot be approved. Request a new submission."}</p>}
    {policy && <details className="ap-policy"><summary>Policy at request</summary><p>{policy}</p></details>}
    {item.guest_accepted_at && <p className="ap-accepted"><Check size={15}/>Guest acceptance recorded</p>}
    {next && <section className="si-prompt">
      <h3>{row.step}</h3><p>{next}</p>
      {(review || command) && <div className="si-actions">
        {review && <>
          {!row.missingSnapshot && !row.overLimit && <button className="si-button primary" disabled={disabled} onClick={() => decide("approve")}>Approve {row.type === "room_upgrade" ? "upgrade" : row.type === "late_checkout" ? "late checkout" : "request"}</button>}
          {row.canEscalate && <button className={"si-button" + (row.overLimit ? " primary" : "")} disabled={disabled} onClick={() => decide("escalate-owner")}>{row.overLimit ? "Send to Owner" : "Escalate to Owner"}</button>}
          <button className="si-button danger" disabled={disabled} onClick={() => decide("reject")}>Reject</button>
        </>}
        {command && <button className="si-button primary" disabled={disabled} onClick={() => decide(command)}>{row.action}</button>}
      </div>}
    </section>}
    <Timeline row={row}/>
  </article>;
}
