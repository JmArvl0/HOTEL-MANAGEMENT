import { useState } from "react";
import { CarFront, ChevronDown, CircleCheck, Clock3, LogIn, LogOut } from "lucide-react";
import { deskTime, type DeskTask, type deskPlan } from "@/lib/haven-today";
import type { DeskControls } from "./haven-desk";

const filters = ["All", "Urgent", "Arrivals", "Departures", "Transfers"] as const;
const icons = { Arrival: LogIn, Departure: LogOut, Transport: CarFront };

type Context = { desk: DeskControls; approvals: () => void };

function PriorityRow({ row, desk, approvals }: Context & { row: DeskTask }) {
  const { stay, action, group, trips, reasons, details } = row;
  const Icon = icons[group];
  const arrival = stay && "hasRoom" in stay ? stay : null;
  const context = [
    group, arrival?.expectedArrival && deskTime(arrival.expectedArrival),
    stay?.roomNumber ? "Room " + stay.roomNumber : arrival?.roomType, stay?.reference,
  ].filter(Boolean).join(" · ");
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
  return <li className="ht-task" data-tone={tone}>
    <span className="ht-symbol"><Icon size={17} aria-hidden="true" /></span>
    <div className="ht-stay">
      <h3>{row.name}</h3>
      <div className="ht-sub">{context}</div>
      <div className="ht-reasons">{reasons.map((reason, i) => <span key={i}>{reason}</span>)}</div>
    </div>
    <div className="ht-options">
      <button type="button" className="si-button" disabled={desk.stale} onClick={open} aria-label={action + " · " + row.name}>{action}</button>
      {stay && action !== "Review booking" && <button type="button" className="si-link" onClick={() => onOpenReservation(row.id)}
        aria-label={"View booking · " + row.name}>View booking</button>}
    </div>
    {details.length > 0 && <details className="ht-notes">
      <summary><ChevronDown size={14} aria-hidden="true" />{trips.length ? "Trip & stay details" : "Guest notes"} ({details.length})</summary>
      <div>{details.map((detail, index) => <p key={index}>{detail}</p>)}
        {(stay || trips.length > 1) && trips.map(trip => <button key={trip.id} type="button" className="si-link"
          onClick={() => onOpenTransportation(trip.id)}>View transport{trips.length > 1 && " · " + trip.kind + " " + deskTime(trip.time)}</button>)}
      </div>
    </details>}
  </li>;
}

export function HavenPriorities({ plan, desk, approvals }: Context & { plan: ReturnType<typeof deskPlan> }) {
  const [filter, setFilter] = useState<typeof filters[number]>("All");
  const [limit, setLimit] = useState(5);
  const rows = plan.ordered.filter(row => {
    switch (filter) {
      case "Urgent": return row.rank <= 2;
      case "Transfers": return row.trips.length > 0;
      case "Arrivals": return row.group === "Arrival";
      case "Departures": return row.group === "Departure";
      default: return true;
    }
  });
  return <section className="si-box ht-priority" aria-labelledby="ht-priority">
    <div className="si-heading">
      <h2 id="ht-priority">Desk priorities <span className="ht-count">{rows.length}</span></h2>
      <small><Clock3 size={13} aria-hidden="true" /> By urgency &amp; time</small>
    </div>
    <div className="ht-filters" role="group" aria-label="Filter desk priorities">
      {filters.map(label => <button key={label} type="button" aria-pressed={filter === label}
        onClick={() => { setFilter(label); setLimit(5); }}>{label}{label === "Urgent" && plan.urgent > 0 && <span>{plan.urgent}</span>}</button>)}
    </div>
    {rows.length > 0 ? <ul className="ht-list">
      {rows.slice(0, limit).map(row => <PriorityRow key={row.id} row={row} desk={desk} approvals={approvals} />)}
    </ul> : <div className="ht-empty" role="status">
      {desk.stale ? "Refresh to check for new activity." : filter === "Transfers" && !desk.today?.transfers ? "Transfer schedule unavailable."
        : <><CircleCheck size={20} aria-hidden="true" />{filter === "All" ? "No arrivals, departures or transfers to review." : "Nothing in this view."}</>}
    </div>}
    {rows.length > 5 && <button type="button" className="si-link ht-more" onClick={() => setLimit(rows.length > limit ? limit + 5 : 5)}>
      {rows.length > limit ? "Show " + Math.min(rows.length - limit, 5) + " more · " + (rows.length - limit) + " remaining" : "Show fewer"}
    </button>}
  </section>;
}
