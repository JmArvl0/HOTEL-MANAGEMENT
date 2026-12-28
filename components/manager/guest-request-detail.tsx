import { RequestRepair } from "@/components/maintenance/request-repair";
import { useState } from "react";
import { AlertTriangle, ArrowRight, Boxes, CheckCircle2, Clock3, History, MessageSquareText, X } from "lucide-react";
import { BookingReference } from "@/components/front-desk/booking-reference";
import { RoomPopover } from "@/components/front-desk/room-presentation";
import type { Role } from "@/lib/types";
import { activity, approvalLabels, display, hotelTime, stockLabels, type RequestLine, type StaffRequest, type Submission } from "@/lib/request-workspace";
import { ServiceImage, SubmissionImage, workLabel } from "./guest-request-queue";
import type { RequestTask } from "./guest-request-decision";

function StockHint({ line, loading }: { line: RequestLine; loading: boolean }) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const stock = line.supply;
  if (!stock || stock.state === "unavailable") return <span className="rq-tone" data-tone="low">{loading ? "Checking stock…" : "Stock unavailable"}</span>;
  const short = Number(line.quantity) > Number(stock.quantity);
  return <div className="rq-stock-hint">
    <button type="button" className="rq-link" data-tone={short ? "out" : stock.state}
      aria-expanded={Boolean(anchor)} aria-haspopup="dialog" onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
      <Boxes size={14} aria-hidden />{stockLabels[stock.state]} · {stock.quantity} {stock.unit}
    </button>
    {short && stock.state !== "out" && <small data-tone="low">Requested quantity exceeds stock</small>}
    {anchor && <RoomPopover anchor={anchor} label="Stock details" onClose={() => setAnchor(null)}>
      <div className="rq-between"><strong>{stock.inventoryName}</strong>
        <button type="button" className="rq-icon" aria-label="Close stock details" onClick={() => { setAnchor(null); anchor.focus(); }}><X size={16} /></button>
      </div>
      <div>{stock.quantity} {stock.unit} on hand · Reorder at {stock.reorderPoint}</div>
      <small>Stock is deducted on completion.</small>
    </RoomPopover>}
  </div>;
}

export function RequestDetail({ batch, role, decide, progress, canEscalate, disabled, showStock, stockLoading, saving, onSupplies, onApprovals }: {
  onSupplies?: (inventoryItemId?: string) => void;
  onApprovals?: () => void;
  batch: Submission;
  role: Role;
  decide: (task: RequestTask) => void;
  progress: (item: StaffRequest, action: "start" | "complete") => void;
  canEscalate: boolean;
  disabled: boolean;
  showStock: boolean;
  stockLoading: boolean;
  saving: string;
}) {
  const pending = batch.pending.length;
  const review = role === "front_desk" && batch.approval === "pending" && pending > 0;
  const archived = batch.lines.filter(line => line.item.approval_status === "withdrawn");
  const decisionNote = batch.active.find(line => line.item.approval_note)?.item.approval_note;
  const stamp = batch.items[0].created_at;
  const events = activity(batch);
  const autoReason = batch.active.find(line => line.open && line.item.priority === batch.priority && line.item.priority_reason)?.item.priority_reason;
  const due = batch.approved.length;
  const [history, expand] = useState(false);
  const label = workLabel(batch);
  const urgent = batch.priority === "urgent" || batch.priority === "critical";
  return <section className="rq-detail" aria-label="Selected submission">
    <div className="rq-body">
      <div className="rq-lead">
        <div className="rq-identity">
          <div className="rq-meta">
            <span className="rq-badge" data-tone={batch.queue === "service" ? "service" : batch.fulfilled ? "in_stock" : batch.pending.length ? "service" : batch.approval}>
              {batch.fulfilled ? <CheckCircle2 size={14} /> : <Clock3 size={14} />} {label}
            </span>
            {batch.highPriority && <span className="rq-badge" data-tone={urgent ? "out" : "low"}>
              <AlertTriangle size={14} />{display(batch.priority)} priority
            </span>}
            <time dateTime={stamp} data-tone={batch.overdue ? "out" : ""}>{batch.overdue && "Overdue · "}{batch.age}</time>
          </div>
          <h2 aria-live="polite" tabIndex={-1}>{batch.room}</h2>
          {batch.guest && <strong>{batch.guest}</strong>}
        </div>
        <span className="rq-hero"><SubmissionImage batch={batch} /></span>
      </div>
      {autoReason && <p className="rq-reason">{autoReason}</p>}
      {batch.notes.map(note => <div key={note} className="rq-note">
        <MessageSquareText size={18} aria-label="Guest instructions" /><p>{note}</p>
      </div>)}
      {decisionNote && <div className="rq-note"><strong>Message to guest</strong><p>{decisionNote}</p></div>}
      {batch.active.length > 0 && <section className="rq-items" aria-label="Requested services">
        {due > 0 && <div className="rq-between">
          <span className="rq-approval">{approvalLabels[batch.approval]}</span>
          <span className="rq-done">{batch.done} of {due} done</span>
        </div>}
        {batch.active.map(line => {
          const { item, title, quantity, open } = line;
          const routed = item.approval_status === "approved";
          const work = open && routed && item.department === role && ["housekeeping", "maintenance", "front_desk"].includes(role);
          const escalate = canEscalate && open && routed && item.escalation_status !== "escalated";
          const blocked = line.supply?.state === "out";
          return <article className="rq-item" key={item.id}>
            <div className="rq-service">
              {batch.active.length > 1 && <span className="rq-thumb"><ServiceImage line={line} /></span>}
              <div className="rq-service-name">
                <strong>{title}{quantity && <span className="rq-count">×{quantity}</span>}</strong>
                <small>{display(item.department)}{routed && " · " + display(item.status)}{open && item.due_at && " · Due " + hotelTime.format(Date.parse(item.due_at))}</small>
              </div>
              {showStock && open && item.inventory_item_id && <StockHint line={line} loading={stockLoading} />}
            </div>
            {item.department === "maintenance" && <RequestRepair id={item.id} issue={item.request} repair={item.repair} priority={item.priority} review={review && item.approval_status === "pending"} />}
            {blocked && <div className="rq-short" data-tone="out">
              <small>Restock before completing this service.</small>
              {onSupplies && <button className="rq-link" type="button" onClick={() => onSupplies(item.inventory_item_id ?? undefined)}>Check supplies <ArrowRight size={15} /></button>}
            </div>}
            {item.escalation_status === "escalated" ? <div className="rq-short" data-tone="low">
              <small>Escalated to Manager</small>
              {onApprovals && <button className="rq-link" type="button" onClick={onApprovals}>Review escalations <ArrowRight size={15} /></button>}
            </div>
              : item.manager_resolution && <small>Manager’s answer: {item.manager_resolution}</small>}
            {(work || escalate) && <div className="rq-actions">
              {work && item.status === "open" && <button type="button" className="rq-button" disabled={disabled}
                onClick={() => progress(item, "start")}>{saving === item.id + "-start" ? "Starting…" : "Start"}</button>}
              {work && <button type="button" className="rq-button rq-primary" disabled={disabled || blocked}
                onClick={() => progress(item, "complete")}>{saving === item.id + "-complete" ? "Saving…" : "Complete"}</button>}
              {escalate && <button type="button" className="rq-link" disabled={disabled}
                onClick={() => decide({ batch, line, action: "escalate" })}>Escalate</button>}
            </div>}
          </article>;
        })}
      </section>}
      {archived.length > 0 && <div className="rq-archived">
        <strong>Withdrawn by guest</strong>
        {archived.map(line => <div key={line.item.id}>{line.title}{line.quantity && " ×" + line.quantity}</div>)}
      </div>}
    </div>
    <footer className="rq-footer">
      <button type="button" className="rq-link" aria-expanded={history} onClick={() => expand(!history)}><History size={16} />History</button>
      {review && <div className="rq-actions">
        <button type="button" className="rq-link" disabled={disabled} onClick={() => decide({ batch, action: "reject" })}>Decline</button>
        <button type="button" className="rq-button rq-primary" disabled={disabled} onClick={() => decide({ batch, action: "approve" })}>
          {pending > 1 ? "Approve together" : "Approve"}<ArrowRight size={17} />
        </button>
      </div>}
    </footer>
    {history && <div className="rq-history">
      <div className="rq-between"><strong>Activity history</strong><BookingReference code={batch.code} /></div>
      {batch.booking && <div className="rq-between"><span>Booking</span><strong>{batch.booking}</strong></div>}
      {batch.guest && batch.items[0].reservation?.room_type && <div className="rq-between"><span>Room type</span><strong>{batch.items[0].reservation.room_type}</strong></div>}
      {events.map(event => <div className="rq-between" key={event.label + event.at}>
        <span>{event.label}</span><time>{hotelTime.format(event.at)}</time>
      </div>)}
    </div>}
  </section>;
}
