import { useState, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Check, CheckCircle2, CircleOff, Clock3, FileClock, History, Info, MessageSquareText, ShieldCheck, TriangleAlert } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatDetail, waitingSince } from "@/lib/approval-display";
import { approvalLabel, type ApprovalCommand, type ApprovalRow } from "@/lib/approval-workflow";
import { cashMoney } from "@/lib/cash-shift-display";
import { formatHotelDateTime, HOTEL_TIME_ZONE } from "@/lib/format";
import { ApprovalArt } from "./approval-art";
import { ChangeSummary, Facts, MissingTerms } from "./approval-impact";
import styles from "./staff-booking-dialog.module.css";

export function identity(row: ApprovalRow) {
  const { current_room: room, guest_name: guest } = row.item;
  return [room && "Room " + room, guest].filter(Boolean).join(" · ");
}

export function CaseFlag({ row, priority }: { row: ApprovalRow; priority?: boolean }) {
  if (priority) return row.urgent ? <span className="ab-flag" data-tone={row.item.severity === "critical" ? "red" : "amber"}>
    <TriangleAlert size={14}/>{approvalLabel(row.item.severity)}</span> : null;
  const closed = !row.pending && !row.completed && row.item.execution_status !== "awaiting_execution";
  const active = row.review || row.command || row.step === "Awaiting decision";
  const Icon = row.completed ? CheckCircle2 : closed ? CircleOff : active ? FileClock : Clock3;
  const text = row.escalation && row.completed ? "Coordinated" : row.step;
  return <span className="ab-flag" data-tone={row.completed ? "green" : active ? "blue" : undefined}>
    <Icon size={14}/>{text}</span>;
}

function Timeline({ row, timeZone, tracking }: { row: ApprovalRow; timeZone: string; tracking: boolean }) {
  const { item: r } = row;
  const events = [
    { label: "Submitted", time: r.requested_at, by: tracking ? "You" : r.requester_name || approvalLabel(r.department) },
    { label: "Escalated to Owner", time: !tracking && r.owner_escalated_at, by: r.escalator_name, note: r.owner_escalation_reason },
    { label: approvalLabel(r.status), time: r.owner_reviewed_at || r.reviewed_at,
      by: tracking ? null : r.reviewer_name || (r.owner_reviewed_at ? "Owner" : "Manager"), note: r.decision_reason },
    { label: "Guest acceptance recorded", time: !tracking && r.guest_accepted_at },
    { label: row.escalation ? "Coordination recorded" : "Executed", time: r.executed_at, by: tracking ? null : r.executor_name },
  ].filter(event => event.time).sort((a, b) => Date.parse(String(a.time)) - Date.parse(String(b.time)));
  return <section className="ab-history">
    <h3>Activity <small>{timeZone === HOTEL_TIME_ZONE ? "Manila time" : timeZone}</small></h3>
    <ol>{events.map(event => <li key={event.label}>
      <Check size={14} aria-hidden="true"/><div><strong>{event.label}</strong>{event.by && " · " + event.by}
        {event.note && <p>{event.note}</p>}</div><time>{formatHotelDateTime(String(event.time), timeZone)}</time>
    </li>)}
    {(row.pending || r.execution_status === "awaiting_execution") && <li><Clock3 size={14}/><strong>{row.step}</strong></li>}</ol>
  </section>;
}

function nextAction(row: ApprovalRow, tracking: boolean) {
  if (tracking) return "";
  if (row.owner) return "Only the Owner can decide this request.";
  if (row.review && row.overLimit)
    return "This credit is above your limit of " + cashMoney(row.item.manager_limit) + ". The Owner must decide it and apply it.";
  if (row.pending && !row.review) return "Awaiting a Manager decision.";
  if (row.review) {
    if (row.escalation) return "The team receives your decision. Service fulfillment stays with the team.";
    if (row.type === "refund_exception") return "Approval queues the refund. Payment is a separate step.";
    if (row.type === "guest_compensation") return "Apply the credit separately after approval.";
    if (row.financials?.responsibility === "guest" && Number(row.financials.difference) > 0)
      return row.type === "room_type_exception" ? "Front Desk records guest acceptance and settles the charge before check-in."
        : "Front Desk must record guest acceptance before applying the paid change.";
    return row.roomChange ? "Front Desk confirms availability and assigns the room." : "Front Desk applies the approved change separately.";
  }
  if (row.command === "record-acceptance") return "Confirm the guest agreed to pay. The charge posts when the room is assigned.";
  if (row.command === "financial-execute") return "This credit is approved. Apply it to reduce the guest’s bill.";
  if (row.command === "execute") {
    if (row.type === "checkout_exception") return "Confirm the guest has left. The unpaid balance stays on the folio.";
    if (row.type === "room_type_exception") return "Continue check-in using the exact room that was approved.";
    return "The change is approved. Availability and policy will be checked again.";
  }
  if (row.step === "With Owner") return "This approved credit is above your limit. The Owner must apply it.";
  return "";
}

export function ApprovalContext({ row, queue, decide, disabled, tracking = false, ownerView, timeZone = HOTEL_TIME_ZONE, now, onSource }: {
  row: ApprovalRow; queue?: ReactNode; disabled: boolean;
  tracking?: boolean; timeZone?: string; now?: number;
  onSource?: (row: ApprovalRow) => void;
} & ({ ownerView: { guide: string; actions: ReactNode }; decide?: never } | { ownerView?: never; decide: (command: ApprovalCommand) => void })) {
  const [history, show] = useState(false);
  const { item, command, review } = row;
  const policy = tracking ? "" : formatDetail(item.normal_policy_result);
  const guide = ownerView ? ownerView.guide : nextAction(row, tracking);
  const wait = waitingSince(ownerView ? item.owner_escalated_at : item.requested_at, now);
  const subtitle = tracking ? "Filed by you" : identity(row) || row.reference;
  const historyLabel = ownerView ? "Case review" : "Request details";
  const approver = ownerView && !item.owner_escalated_at && !row.pending ? "Approved by the Manager" : "Decision";
  return <article className="ab-paper ab-case" aria-label={historyLabel}>
    <header className="ab-head">
      <div className="ab-tags">
        <CaseFlag row={row}/><CaseFlag row={row} priority />
        {row.pending && wait !== "—" && <small>{wait === "just now" ? "Just now" : "Waiting " + wait}</small>}
      </div>
      <div className="ab-identity"><h2 tabIndex={-1}>{row.title}</h2><p>{subtitle}</p></div>
      <ApprovalArt row={row}/>
    </header>
    {!tracking && <><ChangeSummary row={row} timeZone={timeZone}/><MissingTerms row={row}/></>}
    <div className="ab-note"><MessageSquareText size={17}/><div>
      <strong>{tracking ? "Your report" : [item.requester_name, approvalLabel(item.department)].filter(Boolean).join(" · ") || "Request"}</strong>
      <p>{item.reason || "No reason supplied"}</p>
    </div></div>
    {!tracking && (item.owner_escalation_reason || ownerView && row.pending) && <div className="ab-note">
      <ArrowUpRight size={17}/><div><strong>Sent to Owner{item.escalator_name && " · " + item.escalator_name}</strong>
        <p>{item.owner_escalation_reason || "Escalation reason not recorded"}</p></div></div>}
    {!row.pending && (item.decision_reason || ownerView) && <div className="ab-note">
      <ShieldCheck size={17}/><div><strong>{approver}</strong><p>{item.decision_reason || "Decision reason not recorded"}</p></div></div>}
    {!tracking && item.guest_accepted_at && <span className="ab-accepted"><Check size={15}/>Guest acceptance recorded</span>}
    {guide && !(row.pending && row.missingSnapshot) && <p className={row.overLimit ? "ab-warning" : "ab-guide"}><Info size={16}/>{guide}</p>}
    <footer className="ab-actions">
      <button type="button" className="ab-link" aria-haspopup="dialog" onClick={() => show(true)}><History size={16}/>Case history</button>{queue}
      {ownerView ? ownerView.actions : <div className="ab-buttons">
        {onSource && <button type="button" className="ab-button" onClick={() => onSource(row)}>Guest Requests<ArrowUpRight size={16}/></button>}
        {review && <>
          <button type="button" className="ab-button ab-reject" disabled={disabled} onClick={() => decide("reject")}>Reject</button>
          {row.canEscalate && <button type="button" className={row.overLimit ? "ab-button ab-primary" : "ab-button"} disabled={disabled}
            onClick={() => decide("escalate-owner")}>{row.overLimit ? "Send to Owner" : "Escalate to Owner"}<ArrowUpRight size={16}/></button>}
          {!row.missingSnapshot && !row.overLimit && <button type="button" className="ab-button ab-primary" disabled={disabled}
            onClick={() => decide("approve")}>Approve<ArrowRight size={16}/></button>}
        </>}
        {command && <button type="button" className="ab-button ab-primary" disabled={disabled}
          onClick={() => decide(command)}>{row.action}<ArrowRight size={16}/></button>}
      </div>}
    </footer>
    {history && <Modal isOpen title="Case history" description={row.title + " · " + subtitle}
      onClose={() => show(false)} className={styles.dialog + " " + styles.editor + " desk-sheet ab-sheet"}>
      <div className={styles.form} tabIndex={0} role="region" aria-label="Case timeline">
        <Facts rows={[
          ["Reference", !tracking && item.reservation_reference !== item.reservation_id ? item.reservation_reference : null],
          ["Department", approvalLabel(item.department)], ["Priority", approvalLabel(item.severity)],
          ["Reservation", tracking ? null : approvalLabel(item.reservation_status)], ["Stay", tracking ? null : item.stay_dates],
        ]}/>
        {policy && <details className="ab-more"><summary>Policy at request</summary><p>{policy}</p></details>}
        <Timeline row={row} timeZone={timeZone} tracking={tracking}/>
      </div>
    </Modal>}
  </article>;
}
