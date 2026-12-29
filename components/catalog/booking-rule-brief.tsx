import { useState, type FormEvent } from "react";
import { CalendarRange, CalendarX2, Check, CircleCheck, CircleX, Clock3, Eye, History, TimerOff } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { formatHotelDateTime, formatPeso } from "@/lib/format";
import { promoRows } from "@/lib/promo-codes";
import { StayExample } from "./stay-test";
import type { RuleList, RuleRow } from "./booking-rule-model";

export type Decision = "approve" | "reject" | "stop";
export type DetailAction = Decision | "test" | "history";

const latest = { pending: "Pending", active: "Approved", retired: "Stopped", rejected: "Rejected" };

export function RuleTag({ row }: { row: RuleRow }) {
  const Icon = row.item.status === "rejected" ? CircleX : row.group === "active" ? CircleCheck
    : row.group === "ended" ? TimerOff : row.group === "scheduled" ? CalendarRange : Clock3;
  return <span className="br-tag" data-state={row.item.status === "rejected" ? "rejected" : row.group}>
    <Icon size={14} aria-hidden="true" />{row.label}
  </span>;
}

function Terms({ row }: { row: RuleRow }) {
  const { item, rooms, conditions, period } = row;
  return <dl className="br-terms">
    {"code" in item ? <>
      {promoRows(item).map(([key, value]) => <div key={key}>
        <dt>{key === "Stay" ? "Stay nights" : key}</dt>
        <dd>{key === "Stay" ? conditions : key === "Book" ? period : value}</dd>
      </div>)}
    </> : <>
      <div><dt>Check-in</dt><dd>{period}</dd></div>
      <div><dt>Days</dt><dd>{conditions}</dd></div>
      <div><dt>Stay</dt><dd>{item.kind === "closed_to_arrival" ? "No new arrivals. Stays can continue." : `At least ${item.min_nights} nights`}</dd></div>
    </>}
    <div><dt>Rooms</dt><dd>{rooms}</dd></div>
  </dl>;
}

export function RuleBrief({ row, list, canCreate, canReview, disabled, open }: {
  row: RuleRow; list: RuleList; canCreate: boolean; canReview: boolean; disabled: boolean;
  open: (action: DetailAction) => void;
}) {
  const { item, name, heading, offer } = row;
  const pending = item.status === "pending";
  const promo = "code" in item;
  const canStop = canCreate && pending || (canCreate || canReview) && item.status === "active";
  const stopLabel = pending ? "Withdraw" : "Stop";
  return <article className="br-detail" aria-label={promo ? "Promo details" : "Stay rule details"}>
    <div className="br-ticket">
      <div>
        <div className="br-line"><span className="br-kicker">{promo ? "Online promo" : "Online arrivals"}</span><RuleTag row={row} /></div>
        <h2>{heading}</h2>
        {promo && <span>Room charge only</span>}
      </div>
      <strong>{promo ? offer : item.kind === "closed_to_arrival" ? <CalendarX2 size={36} aria-hidden="true" /> : <CalendarRange size={36} aria-hidden="true" />}</strong>
    </div>
    <Terms row={row} />
    {promo && (item.uses > 0 || item.discount_given > 0) && <div className="br-usage">
      <div className="br-line"><b>{item.uses}{item.max_uses ? " of " + item.max_uses : ""} {item.max_uses === 1 || !item.max_uses && item.uses === 1 ? "use" : "uses"}</b>
        <span>{formatPeso(item.discount_given)} saved</span></div>
      {item.max_uses && <progress value={item.uses} max={item.max_uses} aria-label="Promo uses" />}
    </div>}
    {row.lapsed ? <p className="br-impact">The dates have passed. This proposal can no longer be approved.</p>
      : !disabled && <StayExample item={item} items={list.data} today={list.today} rooms={list.roomTypes} onClick={() => open("test")} />}
    <div className="br-reason"><b>{item.decision_reason ? latest[item.status] : "Manager’s reason"}</b><p>{item.decision_reason || item.reason}</p></div>
    <div className="br-actions">
      <button className="br-button br-history" type="button" onClick={() => open("history")}><History size={16} aria-hidden="true" />History</button>
      <button className="br-button" type="button" disabled={disabled} onClick={() => open("test")}><Eye size={16} aria-hidden="true" />Test stay</button>
      {pending && canReview && <>
        <button className="br-button br-danger" type="button" aria-label={"Reject " + name} disabled={disabled} onClick={() => open("reject")}>Reject</button>
        <button className="br-button br-primary" type="button" aria-label={"Approve " + name} disabled={disabled || row.lapsed} onClick={() => open("approve")}><Check size={16} aria-hidden="true" />Approve</button>
      </>}
      {canStop && <button className="br-button br-danger" type="button" aria-label={stopLabel + " " + name} disabled={disabled} onClick={() => open("stop")}>{stopLabel}</button>}
    </div>
  </article>;
}

export function RuleHistory({ row, close }: { row: RuleRow; close: () => void }) {
  const { item } = row;
  return <Modal isOpen title={row.heading + " · History"} onClose={close}>
    <div className="br-sheet br-events">
      {item.status !== "pending" && <div><h3>{latest[item.status]}</h3>
        {item.decided_at && <time dateTime={item.decided_at}>{formatHotelDateTime(item.decided_at)}</time>}
        {item.decision_reason && <p>{item.decision_reason}</p>}</div>}
      <div><h3>Proposed by Manager</h3>
        <time dateTime={item.created_at}>{formatHotelDateTime(item.created_at)}</time><p>{item.reason}</p></div>
    </div>
  </Modal>;
}

export function RuleDecision({ row, action, onSubmit, close, saving }: {
  row: RuleRow; action: Decision; onSubmit: (reason: string) => void; close: () => void; saving: boolean;
}) {
  const [reason, setReason] = useState("");
  const [invalid, setInvalid] = useState(false);
  const { item } = row;
  const promo = "code" in item;
  const withdrawing = action === "stop" && item.status === "pending";
  const verb = withdrawing ? "Withdraw" : action === "stop" ? "Stop" : action === "approve" ? "Approve" : "Reject";
  const impact = action === "approve"
    ? promo ? "Guests can use this online for eligible stays." : "New online bookings will follow this arrival rule."
    : action === "reject" ? "This proposal will not go live. The Manager can see your reason."
    : withdrawing ? "This proposal will leave the approval queue." : promo ? "Guests can no longer use this discount." : "New bookings will no longer follow this rule.";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (reason.trim().length < 3) return setInvalid(true);
    onSubmit(reason.trim());
  };
  return <Modal isOpen title={verb + " " + row.name + "?"} onClose={() => { if (!saving) close(); }} showCloseButton={!saving}
    footer={<div className="br-sheet br-actions">
      <button type="button" disabled={saving} className="br-button" onClick={close}>Cancel</button>
      <button type="submit" form="br-decision" disabled={saving} className={"br-button " + (action === "approve" ? "br-primary" : "br-danger")}>{saving ? "Saving…" : verb}</button>
    </div>}>
    <form id="br-decision" className="br-sheet br-decision" onSubmit={submit} noValidate>
      <div className="br-impact">{promo && <strong>{row.offer} the room charge</strong>}{impact}
        {(action === "approve" || action === "stop" && !withdrawing) && " Existing bookings and holds stay unchanged."}</div>
      <Terms row={row} />
      <div className="br-reason"><b>Manager’s reason</b><p>{item.reason}</p></div>
      <label htmlFor="br-reason">Your reason</label>
      <textarea id="br-reason" required rows={3} maxLength={1000} disabled={saving} value={reason} aria-invalid={invalid} aria-describedby={invalid ? "br-invalid" : undefined}
        onChange={event => { setReason(event.target.value); setInvalid(false); }} />
      {invalid && <span id="br-invalid" role="alert">Enter a reason of at least 3 characters.</span>}
    </form>
  </Modal>;
}
