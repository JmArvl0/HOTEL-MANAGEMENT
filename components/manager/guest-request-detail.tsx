import { RequestRepair } from "@/components/maintenance/request-repair";
import { useState } from "react";
import { Boxes, CheckCircle2, Clock3, History, MessageSquareText, X } from "lucide-react";
import { BookingReference } from "@/components/front-desk/booking-reference";
import { RoomPopover } from "@/components/front-desk/room-presentation";
import type { Role } from "@/lib/types";
import { activity, approvalLabels, display, hotelTime, stockLabels, type RequestLine, type StaffRequest, type Submission } from "@/lib/request-workspace";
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

export function RequestSignals({ batch }: { batch: Submission }) {
  if (!batch.attention && !batch.blocked) return null;
  return <span className="rq-signals">
    {batch.overdue && <span data-tone="out">Overdue</span>}
    {batch.escalated && <span data-tone="low">Escalated</span>}
    {batch.highPriority && <span data-tone="out">{display(batch.priority)} priority</span>}
    {batch.blocked && <span data-tone="out">Out of stock</span>}
  </span>;
}

export function RequestDetail({ batch, role, decide, progress, canEscalate, disabled, showStock, stockLoading, saving }: {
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
  const next = batch.approval === "unknown" ? "Review status unavailable" : pending ? (review ? pending === 1 ? "Review request" : "Review together" : "Awaiting Front Desk review") :
    batch.fulfilled ? "Fulfilled" : batch.queue === "done" ? "No further action" :
    batch.blocked ? "Replenish before completion" : batch.working ? batch.working + " in progress" : "Ready for service";
  return <section className="rq-detail" aria-label="Selected submission">
    <div className="rq-body">
      <div className="rq-identity">
        <div className="rq-room">
          <h2 aria-live="polite" tabIndex={-1}>{batch.room}</h2>
          <span className="rq-approval" data-tone={batch.approval}>{approvalLabels[batch.approval]}</span>
          <RequestSignals batch={batch} />
        </div>
        {autoReason && <p>Queue priority · {autoReason}</p>}
        {batch.guest && <p><strong>{batch.guest}</strong> <small>{batch.items[0].reservation?.room_type}</small></p>}
        <div className="rq-meta">
          <BookingReference code={batch.code} />
          <span><Clock3 size={13} aria-hidden />{hotelTime.format(Date.parse(stamp))}</span>
        </div>
      </div>
      {batch.notes.length > 0 && <div className="rq-note">
        <strong><MessageSquareText size={15} />Guest instructions</strong>
        {batch.notes.map(note => <p key={note}>{note}</p>)}
      </div>}
      {decisionNote && <div className="rq-note"><strong>Message to guest</strong><p>{decisionNote}</p></div>}
      {batch.active.length > 0 && <section className="rq-items">
        <div className="rq-between"><h3>Requested services</h3>
          {due > 0 && <span className="rq-done"><CheckCircle2 size={15} />{batch.done} of {due} done</span>}
        </div>
        {batch.active.map(line => {
          const { item, title, quantity, open } = line;
          const routed = item.approval_status === "approved";
          const work = open && routed && item.department === role && ["housekeeping", "maintenance", "front_desk"].includes(role);
          const escalate = canEscalate && open && routed && item.escalation_status !== "escalated";
          const blocked = line.supply?.state === "out";
          return <article className="rq-item" key={item.id}>
            {item.department === "maintenance" && <RequestRepair id={item.id} issue={item.request} repair={item.repair} priority={item.priority} review={role==="front_desk" && item.approval_status==="pending"} />}
            <div className="rq-between">
              <div>
                <strong>{title}{quantity && <span className="rq-count">×{quantity}</span>}</strong>
                <small>{display(item.department)}{routed && " · " + display(item.status)}{open && item.due_at && " · Due " + hotelTime.format(Date.parse(item.due_at))}</small>
              </div>
              {showStock && open && item.inventory_item_id && <StockHint line={line} loading={stockLoading} />}
            </div>
            {blocked && <small data-tone="out">Restock this item before marking it complete.</small>}
            {item.escalation_status === "escalated" ? <small data-tone="low">Escalated to Manager</small>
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
      <details className="rq-history">
        <summary><History size={15} />Activity history</summary>
        {batch.booking && <div className="rq-between"><span>Booking</span><strong>{batch.booking}</strong></div>}
        {events.map(event => <div className="rq-between" key={event.label + event.at}>
          <span>{event.label}</span><time>{hotelTime.format(event.at)}</time>
        </div>)}
      </details>
    </div>
    <footer className="rq-footer">
      <div><strong>{next}</strong>{pending > 0 && <small>{pending} {pending === 1 ? "item" : "items"} pending</small>}</div>
      {review && <div className="rq-actions">
        <button type="button" className="rq-button" disabled={disabled} onClick={() => decide({ batch, action: "reject" })}>Decline</button>
        <button type="button" className="rq-button rq-primary" disabled={disabled} onClick={() => decide({ batch, action: "approve" })}>Approve</button>
      </div>}
    </footer>
  </section>;
}
