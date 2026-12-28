import { useRef, useState } from "react";
import { ArrowLeftRight, ArrowRight, ArrowUpRight, CalendarClock, Check, ChevronLeft, ChevronRight, CircleCheck, Clock3, DoorClosed, MapPin, TriangleAlert, UserRound, Wrench } from "lucide-react";
import type { HomeOrder } from "@/lib/maintenance-home";
import type { Role } from "@/lib/types";
import { ageText, blocksRoom, isFinished, isWaiting, nextAction, otherActions, placeOf, priorityOf, STATUS_TEXT, stepsDone, type Repair } from "@/lib/repairs";
import { clockText } from "@/lib/shift-time";
import { iconFor } from "./repair-map";
import { Equipment } from "./equipment";
import { RepairHistory } from "./repair-history";

type View = {
  order: Repair; orders: Repair[]; actorId: string; role: Role; now: number; facts: Map<string, HomeOrder> | null;
  floors: Map<string,string>; edit: (order: Repair) => void; onRoom?: (order: Repair) => void; pick: (id: string) => void;
};
const pageSize = 5;
const steps = ["Claim", "Start", "Diagnose", "Fix", "Close"];
const major = (order: Repair) => ["critical", "urgent", "high"].includes(priorityOf(order)) && !isFinished(order);
function Tag({ order, priority = false }: { order: Repair; priority?: boolean }) {
  const waiting = isWaiting(order), done = isFinished(order) || order.status === "resolved";
  const Icon = priority ? TriangleAlert : done ? CircleCheck : waiting ? Clock3 : order.assigned_user_id ? Wrench : UserRound;
  const tone = priority ? priorityOf(order) === "critical" ? "red" : "amber" : waiting ? "amber" : done ? "green" : order.assigned_user_id ? "blue" : "muted";
  return <span className="rd-tag" data-color={tone}><Icon size={14} aria-hidden />{priority ? priorityOf(order)[0].toUpperCase() + priorityOf(order).slice(1) : STATUS_TEXT[order.status]}</span>;
}

function arrival(info: HomeOrder, now: number) {
  return info.arrivalTime ? clockText(info.arrivalTime, new Date(now)) : "Today";
}
function actionLabel(order: Repair, view: View) {
  switch (nextAction(order, view.role, view.actorId)) {
    case "assign": return "Claim";
    case "escalate": return "Raise priority";
    case "start": return isWaiting(order) ? "Resume repair" : "Start repair";
    case "diagnose": return "Record cause";
    case "resolve": return "Mark fixed";
    case "close": return "Close order";
    default: return "";
  }
}

function SelectedRepair({ view, route, controls }: { view: View; route?: boolean; controls?: React.ReactNode }) {
  const { order, role, actorId, facts, now, edit, floors, onRoom } = view;
  const info = facts?.get(order.id), floor = floors.get(order.room_number ?? "");
  const primary = actionLabel(order, view), done = isFinished(order), progress = stepsDone(order);
  const other = otherActions(order, role, actorId);
  const blocked = blocksRoom(order), mine = order.assigned_user_id === actorId;
  const room = !!order.room_number;
  const place = <p className="rd-address"><MapPin size={16} aria-hidden />{placeOf(order)}{floor && " · Floor " + floor}</p>;
  const art = <Equipment equipment={order.equipment} issue={order.issue} category={order.category} className="rd-art" />;
  return <article className="si-box rd-details" aria-label="Selected repair">
    {route && <div className="rd-route-banner">{place}{art}</div>}
    <div className="rd-inner" key={order.id}>
      <header className="rd-hero">
        <div className="rd-intro">
          <div className="rd-tags"><Tag order={order} />{major(order) && <Tag order={order} priority />}{controls}</div>
          <h2>{order.issue}</h2>
          {!route && place}
        </div>
        {!route && art}
      </header>
      <dl className="rd-facts">
        <div><dt><DoorClosed size={15} aria-hidden />{room ? "Room access" : "Facility"}</dt>
          <dd data-blocked={blocked}>{blocked ? room ? "Room blocked" : "Out of use" : "No repair hold"}</dd></div>
        {room && !done ? <div><dt><CalendarClock size={15} aria-hidden />{info?.arrivalToday ? "Guest arrival" : "Guest impact"}</dt>
          <dd>{info?.arrivalToday ? arrival(info, now) : info?.occupied ? "Guest in room" : info ? "No arrival due" : "Not checked"}</dd></div>
          : <div><dt><CalendarClock size={15} aria-hidden />Reported</dt><dd>{new Date(order.created_at).toLocaleDateString("en-PH", { month: "short", day:"numeric", timeZone:"Asia/Manila" })}</dd></div>}
        <div><dt><UserRound size={15} aria-hidden />Technician</dt><dd>{mine ? "You" : order.assignee || (order.assigned_user_id ? "Assigned" : "Unclaimed")}</dd></div>
      </dl>
      {!done && <ol aria-label="Repair progress" className="rd-progress">{steps.map((step, i) =>
        <li key={step} data-done={i < progress} aria-current={i === progress ? "step" : undefined}><span>{i < progress ? <Check size={15} aria-label="Done" /> : i + 1}</span>{step}</li>)}</ol>}
      {isWaiting(order) && order.waiting_reason && <p className="rd-wait">{order.waiting_reason}</p>}
      {(order.resolution || order.diagnosis || order.notes) && <p className="rd-note">{order.resolution || order.diagnosis || order.notes}</p>}
      {blocked && order.serviceability_reason && <p className="rd-warning">{order.serviceability_reason}</p>}
      <div className="rd-decision">
        <button type="button" className={primary ? "si-button primary" : "si-button"} onClick={() => edit(order)}>
          {primary || (other.includes("handover") && role === "manager" ? "Review reassignment" : "View details")}<ArrowRight size={16} aria-hidden />
        </button>
        {room && onRoom && <button className="si-link" type="button" onClick={() => onRoom(order)}>Room details <ArrowUpRight size={16} aria-hidden /></button>}
      </div>
      <RepairHistory orderId={order.id} canAdd={role === "maintenance" && mine && !done} />
    </div>
  </article>;
}

export function Dispatch(view: View & { select: (order: Repair) => void }) {
  const { orders, order, facts, now, select, pick } = view;
  const start = Math.floor(orders.findIndex(item => item.id === order.id) / pageSize) * pageSize;
  return <div className="rd-split">
    <section className="si-box rd-queue" aria-label="Repairs">
      <header><h2>Work orders</h2><small>{orders.length > pageSize ? `${start + 1}–${Math.min(start + pageSize, orders.length)} of ${orders.length}` : orders.length + " found"}</small></header>
      {orders.slice(start, start + pageSize).map(item => {
        const Icon = iconFor(item), info = facts?.get(item.id);
        const showPriority = major(item) && !isWaiting(item) && item.status !== "resolved";
        const technician = item.assigned_user_id === view.actorId ? "You" : item.assignee ?? (item.assigned_user_id ? "Assigned" : "Unclaimed");
        return <button type="button" key={item.id} className="rd-row" aria-current={item.id === order.id || undefined} onClick={() => select(item)}>
          <span className="rd-symbol"><Icon size={20} aria-hidden /></span><span className="rd-description">
            <span className="rd-between"><strong>{placeOf(item)}</strong><Tag order={item} priority={showPriority} /></span>
            <span className="rd-issue">{item.issue}</span>
            <span className="rd-between rd-meta"><span>{showPriority ? STATUS_TEXT[item.status] : technician}</span>
              <span>{info?.arrivalToday ? <><Clock3 size={14} aria-hidden />{arrival(info, now)} arrival</> : info?.occupied ? "Occupied" : blocksRoom(item) ? item.room_number ? "Blocked" : "Out of use" : !isFinished(item) && ageText(item, now)}</span></span>
          </span></button>;
      })}
      {orders.length > pageSize && <div className="rd-pager">
        <button className="si-link" disabled={!start} onClick={() => pick(orders[start-pageSize].id)}><ChevronLeft size={16} aria-hidden />Previous</button>
        <button className="si-link" disabled={start + pageSize >= orders.length} onClick={() => pick(orders[start + pageSize].id)}>Next<ChevronRight size={16} aria-hidden /></button>
      </div>}
    </section>
    <SelectedRepair view={view} />
  </div>;
}

export function RouteView(view: View) {
  const [byFloor, sortByFloor] = useState(false);
  const { orders, order, floors, pick, facts, now } = view;
  const start = useRef<HTMLDivElement>(null);
  const floor = (o: Repair) => floors.get(o.room_number ?? "") ?? "Unlisted";
  const list = byFloor ? [...orders].sort((a,b) => floor(a).localeCompare(floor(b), "en", { numeric:true }) || placeOf(a).localeCompare(placeOf(b), "en", {numeric:true})) : orders;
  const index = list.findIndex(o => o.id === order.id);
  const rest = [...list.slice(index + 1), ...list.slice(0, index)];
  function jump(o: Repair) {
    pick(o.id);
    start.current?.focus({preventScroll:true});
    start.current?.scrollIntoView?.({block:"nearest"});
  }
  const controls = <div className="rd-arrows">
    <button className="si-button" disabled={!index} aria-label="Previous stop" onClick={() => jump(list[index - 1])}><ChevronLeft size={18} /></button>
    <button className="si-button" disabled={!rest.length} aria-label="Next stop" onClick={() => jump(rest[0])}><ChevronRight size={18} /></button>
  </div>;
  return <div className="rd-route">
    <div tabIndex={-1} ref={start}><SelectedRepair view={view} route controls={controls} /></div>
    <section className="si-box rd-itinerary" aria-label="Other repairs">
      <header><h2>Up next</h2><button type="button" className="si-link" aria-pressed={byFloor} onClick={() => sortByFloor(!byFloor)}><ArrowLeftRight size={15} aria-hidden />{byFloor ? "By floor" : "By priority"}</button></header>
      {!rest.length && <p>No other repairs in this view.</p>}
      {rest.map((item, i) => {
        const info = facts?.get(item.id);
        return <button key={item.id} type="button" className="rd-stop" onClick={() => jump(item)}>
          <span className="rd-marker">{i + 1}</span><span className="rd-description">
            <span className="rd-between"><strong>{placeOf(item)}</strong><small>{info?.arrivalToday ? arrival(info, now) : priorityOf(item)}</small></span>
            <span className="rd-issue">{item.issue}</span><small>{actionLabel(item, view) || STATUS_TEXT[item.status]}</small>
          </span><ChevronRight size={17} aria-hidden />
        </button>;
      })}
    </section>
  </div>;
}
