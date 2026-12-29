import { useState } from "react";
import { ArrowRight, CarFront, ChevronDown, CircleCheck, LogIn, LogOut } from "lucide-react";
import { DashboardArt } from "@/components/shared/dashboard-views";
import { FocusTabs } from "@/components/ui/staff-focus";
import { deskTime, type DeskTask, type deskPlan } from "@/lib/haven-today";
import type { DeskControls } from "./haven-desk";

const filters = ["All", "Urgent", "Arrivals", "Departures", "Transfers"] as const;
const icons = { Arrival: LogIn, Departure: LogOut, Transport: CarFront };

type Context = { desk: DeskControls; approvals: () => void };

/** The task in words, and the existing workflow its button opens. */
function readTask(row: DeskTask, { desk, approvals }: Context) {
  const { stay, action, group, trips } = row;
  const arrival = stay && "hasRoom" in stay ? stay : null;
  const context = [
    group, arrival?.expectedArrival && deskTime(arrival.expectedArrival),
    stay?.roomNumber ? "Room " + stay.roomNumber : arrival?.roomType, stay?.reference,
  ].filter(Boolean);
  const { onOpenReservation, onPayment, onCheckOut, onOpenTransportation, onCheckIn } = desk.actions;
  const open = () => {
    if (action === "View approvals") return approvals();
    if (!stay || action === "View transport") return onOpenTransportation(trips[0].id);
    const item = { id: stay.id, guest_name: stay.guestName, confirmation_number: stay.reference, balance: stay.balance };
    if (action === "Review booking") return onOpenReservation(stay.id);
    if (action === "Take payment") return onPayment(item);
    if (action === "Check out") return onCheckOut(item);
    onCheckIn(item);
  };
  const tone = row.rank < 2 ? "risk" : row.rank === 2 ? "soon" : action === "Check in" || action === "Check out" ? "clear" : undefined;
  return { context, tone, open };
}

function TaskNotes({ row, desk }: { row: DeskTask; desk: DeskControls }) {
  const { stay, trips, details } = row;
  if (!details.length) return null;
  return <details className="ht-notes">
    <summary><ChevronDown size={16} aria-hidden="true" />{trips.length ? "Trip & stay details" : "Guest notes"} ({details.length})</summary>
    <div>{details.map((detail, index) => <p key={index}>{detail}</p>)}
      {(stay || trips.length > 1) && trips.map(trip => <button key={trip.id} type="button" className="si-link"
        onClick={() => desk.actions.onOpenTransportation(trip.id)}>View transport{trips.length > 1 && " · " + trip.kind + " " + deskTime(trip.time)}</button>)}
    </div>
  </details>;
}

const Reasons = ({ row }: { row: DeskTask }) => <div className="ht-reasons">{row.reasons.map((reason, i) => <span key={i}>{reason}</span>)}</div>;

/** The one task to do now: which room, who, why, and a single main button. */
export function NextTask({ row, onSkip, ...context }: Context & { row: DeskTask; onSkip?: () => void }) {
  const { desk } = context;
  const { context: parts, tone, open } = readTask(row, context);
  const { stay, action, group } = row;
  return <article className="ht-next dash-lead" data-tone={tone} aria-label="Do this next">
    <div className="ht-next-main">
      <DashboardArt icon={icons[group]} />
      <div className="dash-kicker">{(stay?.reference ? parts.slice(0, -1) : parts).join(" · ")}</div>
      <h2>{row.name}</h2>
      <Reasons row={row} />
      {stay && <div className="ht-sub">{!stay.roomNumber && "No room · "}{stay.reference}</div>}
    </div>
    <TaskNotes row={row} desk={desk} />
    <div className="ht-next-actions">
      <button type="button" className="dash-next" disabled={desk.stale} onClick={open} aria-label={action + " · " + row.name}>{action}<ArrowRight size={16} aria-hidden /></button>
      {stay && action !== "Review booking" && <button type="button" className="si-button" onClick={() => desk.actions.onOpenReservation(row.id)}
        aria-label={"View booking · " + row.name}>View booking</button>}
      {onSkip && <button type="button" className="si-link" onClick={onSkip}>Skip for now</button>}
    </div>
  </article>;
}

function PriorityRow({ row, ...context }: Context & { row: DeskTask }) {
  const { desk } = context;
  const { context: parts, tone, open } = readTask(row, context);
  const Icon = icons[row.group];
  return <li className="ht-task" data-tone={tone}>
    <span className="ht-symbol"><Icon size={19} aria-hidden="true" /></span>
    <div className="ht-stay">
      <h3>{row.name}</h3>
      <Reasons row={row} />
      <div className="ht-sub">{parts.map((part, i) => <span key={i}>{part}</span>)}</div>
    </div>
    <div className="ht-options">
      <button type="button" className="si-button" disabled={desk.stale} onClick={open} aria-label={row.action + " · " + row.name}>{row.action}</button>
      {row.stay && row.action !== "Review booking" && <button type="button" className="si-link" onClick={() => desk.actions.onOpenReservation(row.id)}
        aria-label={"View booking · " + row.name}>View booking</button>}
    </div>
    <TaskNotes row={row} desk={desk} />
  </li>;
}

// A skipped task comes back to the front when its step or urgency changes.
const skipKey = (row: DeskTask) => [row.id, row.action, row.rank].join("|");

/** The desk's order: most urgent first, tasks the clerk skipped last. */
export function useDeskOrder(plan: ReturnType<typeof deskPlan> | null) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [next, ...rest] = [...plan?.ordered ?? []].sort((a, b) => skipped.indexOf(skipKey(a)) - skipped.indexOf(skipKey(b)));
  const skip = () => setSkipped(keys => [...keys.filter(key => key !== skipKey(next)), skipKey(next)]);
  return { next: next as DeskTask | undefined, rest, skip: rest.length ? skip : undefined };
}

export function HavenPriorities({ tasks, desk, approvals, title = "Then" }: Context & { tasks: DeskTask[]; title?: string }) {
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [limit, setLimit] = useState(5);
  const rows = tasks.filter(row => {
    switch (filter) {
      case "Urgent": return row.rank <= 2;
      case "Transfers": return row.trips.length > 0;
      case "Arrivals": return row.group === "Arrival";
      case "Departures": return row.group === "Departure";
      default: return true;
    }
  });
  const urgent = tasks.filter(row => row.rank <= 2).length;
  return <section className="ht-priority" aria-labelledby="ht-priority">
    <h2 id="ht-priority">{title} <span className="ht-count">{rows.length}</span></h2>
    <FocusTabs label="Filter the next tasks" value={filter} onChange={value => { setFilter(value); setLimit(5); }}
      options={filters.map(value => ({ value, label: value, count: value === "Urgent" && urgent ? urgent : undefined }))} />
    <div className="si-box">
      {rows.length > 0 ? <ul className="ht-list">
        {rows.slice(0, limit).map(row => <PriorityRow key={row.id} row={row} desk={desk} approvals={approvals} />)}
      </ul> : <div className="ht-empty" role="status">
        {filter === "Transfers" && !desk.today?.transfers ? "Transfer schedule unavailable." : <><CircleCheck size={20} aria-hidden="true" />Nothing in this view.</>}
      </div>}
      {rows.length > 5 && <button type="button" className="si-link ht-more" onClick={() => setLimit(rows.length > limit ? limit + 5 : 5)}>
        {rows.length > limit ? "Show " + Math.min(rows.length - limit, 5) + " more · " + (rows.length - limit) + " remaining" : "Show fewer"}
      </button>}
    </div>
  </section>;
}
