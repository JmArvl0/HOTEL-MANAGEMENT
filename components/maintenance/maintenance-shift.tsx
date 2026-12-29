"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, Check, List, MapPin, QrCode, TriangleAlert, Wrench } from "lucide-react";
import { Equipment } from "./equipment";
import { RepairDialog, type SaveRepair } from "@/components/maintenance/repair-dialog";
import { sendRepairStep } from "@/components/maintenance/save-repair";
import { DashboardSwitch, DashboardTimeline, type DashboardEvent, type DashboardView } from "@/components/shared/dashboard-views";
import { ShiftProgress } from "@/components/shift/shift-progress";
import { DoneMoment, Panel, ShiftNote, Stale, useFollow, useNow, useShiftSteps, type LostStep } from "@/components/shift/shift-kit";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { useLiveRecords } from "@/components/ui/use-live-records";
import { EARLIER_STEP_FAILED_MESSAGE } from "@/lib/error-messages";
import type { MaintenanceHome } from "@/lib/maintenance-home";
import { blocksRoom, isCritical, isFinished, isSeriousPlace, isUnchecked, isWaiting, nextAction, placeOf, priorityOf, SERIOUS_PLACE, sortRepairs, STATUS_TEXT, stepsDone, type Repair, type RepairAction } from "@/lib/repairs";
import { clockText, guestText, hotelDay, timeOf } from "@/lib/shift-time";
import "@/components/manager/staff-inbox.css";
import "@/components/manager/staff-task-dialog.css";
import "@/components/access/access.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "./haven-repairs.css";
import "./maintenance-shift.css";

const DO: Partial<Record<RepairAction, string>> = { assign: "Claim", start: "Start repair", diagnose: "Record the cause", resolve: "Mark fixed", close: "Close order" };
const SAID: Partial<Record<RepairAction, string>> = { assign: "is yours", start: "repair started", diagnose: "cause saved", resolve: "marked fixed", close: "closed", defer: "put on hold", progress: "update saved", cancel: "repair cancelled", handover: "handed over" };
const STEPS = ["Claim", "Start", "Diagnose", "Fix", "Close"];
const NONE: Repair[] = [];
const label = (order: Repair, action: RepairAction) => action === "start" && isWaiting(order) ? "Resume" : DO[action]!;
const repairs = (count: number) => `${count} ${count === 1 ? "repair" : "repairs"}`;
const days = (count: number) => `${count} ${count === 1 ? "day" : "days"}`;

/** The technician's home: one repair to do now, then the rest of the route floor by floor. */
export default function MaintenanceShift({ actorId, staffName, onOpenRepairs, onScan, onChanged, onLostStep }: {
  actorId: string; staffName?: string | null; onOpenRepairs: () => void; onScan: () => void;
  /** Lets the dashboard refresh its own counts after a step is saved. */
  onChanged?: () => void;
  /** Tells the person about a step that failed after they left this page. */
  onLostStep?: (step: LostStep) => void;
}) {
  const orders = useLiveRecords<Repair[]>("/api/resources/maintenance_orders");
  const check = useLiveRecords<MaintenanceHome>("/api/maintenance/home");
  const steps = useShiftSteps(orders.data ?? NONE, onLostStep);
  const [pin, setPin] = useState("");
  const [openId, setOpenId] = useState("");
  const now = useNow(), home = check.data;
  const facts = new Map(home?.orders.map(order => [order.id, order])), floors = new Map(home?.rooms.map(room => [room.number, room.floor]));
  const floorOf = (order: Repair) => order.room_number ? floors.get(order.room_number) ?? 0 : 0;

  const all = sortRepairs(steps.rows, home ? new Map(home.orders.map((order, index) => [order.id, index])) : null);
  const act = (order: Repair) => nextAction(order, "maintenance", actorId);
  const todo = all.filter(order => act(order) && !isWaiting(order));
  const top = todo.find(order => order.status !== "resolved") ?? todo[0];
  // Work already started stays on the card until it is finished or switched.
  const current = todo.find(order => order.id === pin) ?? todo.find(order => order.status === "in_progress") ?? top;
  const rest = todo.filter(order => order !== current);
  const comes = (order: Repair) => Boolean(facts.get(order.id)?.arrivalToday);
  const timeFor = (order: Repair) => facts.get(order.id)?.arrivalTime ?? null;
  const why = (order: Repair): { text: string; tone?: string } => {
    const arrival = comes(order) ? guestText(timeFor(order), now) : "";
    if (order.status === "resolved") return { text: arrival ? `Fixed. ${arrival}` : "Fixed. Close it after your last check", tone: "good" };
    if (arrival) return { text: arrival, tone: "bad" };
    if (facts.get(order.id)?.occupied) return { text: "Guest is staying in the room", tone: "warn" };
    if (blocksRoom(order)) return { text: isUnchecked(order) ? "Room is blocked until you check it" : order.room_number ? "Room cannot be sold until this is fixed" : "Cannot be used until this is fixed", tone: "bad" };
    if (isSeriousPlace(order)) return { text: SERIOUS_PLACE, tone: "bad" };
    return { text: !order.room_number ? "Shared area" : home ? "No guest waiting for this room" : "Guests not checked" };
  };

  const reload = async () => { await Promise.all([orders.reload(), check.reload()]); onChanged?.(); };
  const send = async (order: Repair, action: RepairAction, payload: Record<string, unknown> = {}) => {
    try { await sendRepairStep(order, action, payload); } catch (problem) { void reload(); throw problem; }
    await reload();
  };
  const said = (order: Repair, action: RepairAction) => `${placeOf(order)} ${SAID[action]}`;
  function step(order: Repair) {
    const action = act(order)!;
    if (action === "close") void steps.hold(said(order, action), {
      apply: rows => rows.map(row => row.id === order.id ? { ...row, status: "completed", completed_at: new Date().toISOString() } : row), run: () => send(order, action),
    }, `${placeOf(order)} is done`);
    else if (action === "assign" || action === "start") void steps.save(said(order, action), async () => { await send(order, action); if (action === "start" || order === current) setPin(order.id); });
    else setOpenId(order.id);
  }
  const saveDialog: SaveRepair = async (order, action, payload) => {
    if (!await steps.flush()) throw new Error(EARLIER_STEP_FAILED_MESSAGE);
    await send(order, action, payload);
    if (action === "start") setPin(order.id);
    steps.say(said(order, action), action === "close" ? `${placeOf(order)} is done` : undefined);
    setOpenId("");
  };

  const [dashboard, setDashboard] = useState<DashboardView>("brief");
  const heading = useFollow(!orders.data ? "" : current?.id ?? "clear");
  const title = (count?: ReactNode) => <header className="shift-top"><div><h1>{!orders.data || current ? "Your repairs today" : `All caught up${staffName?.trim() ? `, ${staffName.trim().split(/\s+/)[0]}` : ""}`}</h1>{count}</div>
    <DashboardSwitch value={dashboard} onChange={setDashboard} />
    <div className="shift-links"><button type="button" className="shift-btn" onClick={onScan}><QrCode size={17} aria-hidden />Scan QR</button><button type="button" className="shift-btn" onClick={onOpenRepairs}><List size={17} aria-hidden />All repairs</button></div></header>;
  if (!orders.data) return <div className="shift-kit maintenance-home">{title()}{orders.failed
    ? <Stale text="Your repairs could not be loaded." retry={() => void reload()} /> : <div role="status" aria-label="Loading your repairs"><HavenSkeletonCard hasHeader /></div>}</div>;

  // A critical problem first, then the floor you are already on, then floors with a guest coming, then the closest floor.
  const here = current ? floorOf(current) : 0;
  const route = [...new Set(rest.map(floorOf))].map(floor => ({ floor, list: rest.filter(order => floorOf(order) === floor) }))
    .sort((a, b) => Number(b.list.some(isCritical)) - Number(a.list.some(isCritical)) || Number(b.floor === here) - Number(a.floor === here) || Number(b.list.some(comes)) - Number(a.list.some(comes)) || Number(!a.floor) - Number(!b.floor) || Math.abs(a.floor - here) - Math.abs(b.floor - here));
  const held = all.filter(order => isWaiting(order) && (!order.assigned_user_id || order.assigned_user_id === actorId));
  const others = all.filter(order => !isFinished(order) && order.assigned_user_id && order.assigned_user_id !== actorId);
  const today = hotelDay(now);
  const closed = steps.rows.filter(order => order.status === "completed" && order.completed_at && order.assigned_user_id === actorId && hotelDay(new Date(order.completed_at)) === today).length;
  const coming = todo.filter(order => comes(order) && order.status !== "resolved").length;
  const services = home?.preventive ? [...home.preventive.overdue, ...home.preventive.dueSoon] : [];
  const opened = steps.rows.find(order => order.id === openId);
  const earlier = () => comes(top) && (!comes(current!) || (timeFor(top) ?? "99:99") < (timeFor(current!) ?? "99:99"));
  const sooner = current && top && top !== current && !isCritical(current) && (isCritical(top) || earlier()) ? top : null;
  const reached = current ? stepsDone(current) : 0, action = current && act(current);
  const good = (home?.repeats.length ?? 0) + services.length;

  const unassigned = todo.filter(order => !order.assigned_user_id).length;
  const timeline = () => [...todo, ...held]
    .map(order => ({ order, time: comes(order) ? timeOf(timeFor(order)) : null }))
    .sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"))
    .map<DashboardEvent>(({ order, time }) => {
      const { text, tone } = why(order);
      const priority = priorityOf(order);
      const urgent = ["critical", "urgent", "high"].includes(priority);
      return {
        id: order.id, title: `${placeOf(order)} · ${order.issue}`, icon: Wrench,
        time: time ? clockText(time, now) : undefined,
        detail: [text, isWaiting(order) && order.waiting_reason].filter(Boolean).join(" · "),
        status: urgent && order.status !== "resolved" ? `${priority[0].toUpperCase() + priority.slice(1)} · ${STATUS_TEXT[order.status]}` : STATUS_TEXT[order.status],
        tone: isCritical(order) || tone === "bad" ? "bad" : tone === "good" ? "good" : urgent || isWaiting(order) || tone === "warn" ? "warn" : "info",
        action: "Repair details", onOpen: () => setOpenId(order.id),
      };
    });

  return <div className="shift-kit maintenance-home">
    {title(<p>{current && <><b>{todo.length} to do</b>{coming > 0 && <>, {coming} before a guest arrives</>}. </>}{closed} closed today</p>)}
    {(orders.failed || check.failed) && <Stale text={orders.failed ? "Could not refresh. These are the last repairs loaded." : home ? "Guest arrivals could not be refreshed." : "Guest arrivals could not be checked, so repairs are sorted by priority and age."} retry={() => void reload()} />}

    {dashboard === "timeline" ? <DashboardTimeline title="Repair schedule" items={timeline()} /> : <div className="shift-pair">
    <section className="shift-now" aria-label="Do this now" data-clear={!current || undefined}>
      {current && action ? <div className="shift-now-body" key={current.id}>
        <div className="maintenance-lead">
          <div className="maintenance-tags">
            <span><Wrench size={14} aria-hidden />{STATUS_TEXT[current.status]}</span>
            <span data-grade={priorityOf(current)}>{["critical", "urgent", "high"].includes(priorityOf(current)) && <TriangleAlert size={14} aria-hidden />}{priorityOf(current)[0].toUpperCase() + priorityOf(current).slice(1)} priority</span>
          </div>
          <h2 ref={heading} tabIndex={-1}>{current.issue}</h2>
          <p className="maintenance-place"><MapPin size={16} aria-hidden />{placeOf(current)}{here ? ` · Floor ${here}` : ""}</p>
          <p className="shift-why" data-tone={why(current).tone}>{why(current).text}</p>
          {blocksRoom(current) && (comes(current) || facts.get(current.id)?.occupied) && <p className="shift-sub">Room blocked until the repair is cleared.</p>}
        </div>
        <Equipment equipment={current.equipment} issue={current.issue} category={current.category} className="maintenance-art" />
        <ol className="maintenance-steps shift-wide" aria-label="Repair progress">{STEPS.map((name, index) => <li key={name} aria-current={index === reached ? "step" : undefined} data-state={index < reached ? "done" : index === reached ? "next" : undefined}><i aria-hidden="true">{index < reached ? <Check size={15} /> : index + 1}</i>{name}{index < reached && <span className="sr-only">, done</span>}</li>)}</ol>
        {current.diagnosis && <p className="maintenance-cause shift-wide"><b>Cause:</b> {current.diagnosis}</p>}
        <div className="shift-acts shift-wide"><button type="button" className="shift-big" disabled={steps.busy} onClick={() => step(current)}>{steps.busy ? "Saving…" : label(current, action)}{action === "close" ? <Check size={20} aria-hidden /> : <ArrowRight size={20} aria-hidden />}</button>
          <button type="button" className="shift-more" onClick={() => setOpenId(current.id)}>{current.status === "in_progress" ? "Details, hold or hand over" : "Details"}</button></div>
        {sooner && <p className="maintenance-sooner shift-wide"><span>{placeOf(sooner)} is needed sooner. {why(sooner).text}.</span><button type="button" className="shift-btn" onClick={() => setPin(sooner.id)}>Switch</button></p>}
      </div> : <div className="shift-now-body"><div className="shift-plate"><Check size={52} strokeWidth={2.6} aria-hidden /></div><div><h2 ref={heading} tabIndex={-1}>Nothing left for you to repair</h2><p className="shift-sub">{held.length ? `${repairs(held.length)} on hold. Resume when the part is here.` : "New reports will show here first."}</p></div></div>}
      <DoneMoment moment={steps.moment} />
    </section>
    <ShiftProgress done={closed} open={todo.length - unassigned} held={held.length} available={unassigned} />
    </div>}
    <ShiftNote steps={steps} />

    <div className="shift-cols" data-flat={dashboard === "timeline" || !rest.length || undefined}>
      {dashboard === "brief" && rest.length > 0 && <Panel title="Then, floor by floor" hint={rest.some(isCritical) ? "Critical problems first." : current && here ? `Stay on floor ${here}, then floors with a guest arriving.` : undefined}>
        <ol className="maintenance-route">{route.map(({ floor, list }) => <li key={floor}>
          <div className="maintenance-stop"><b aria-hidden="true">{floor || <Wrench size={17} />}</b><span><strong>{floor ? `Floor ${floor}` : "Shared areas"}</strong>{current && floor > 0 && floor === here && <small>Same floor as {placeOf(current)}</small>}</span></div>
          <ul>{list.map(order => <li key={order.id}>
            <button type="button" className="maintenance-job" onClick={() => setOpenId(order.id)}><b>{order.room_number ?? placeOf(order)}</b><span><strong>{order.issue}</strong><small data-tone={why(order).tone}>{why(order).text}</small>{["critical", "urgent", "high"].includes(priorityOf(order)) && <small>{priorityOf(order)[0].toUpperCase()}{priorityOf(order).slice(1)} priority</small>}</span></button>
            <button type="button" className="shift-btn" disabled={steps.busy} aria-label={`${label(order, act(order)!)}, ${placeOf(order)}, ${order.issue}`} onClick={() => step(order)}>{label(order, act(order)!)}</button></li>)}</ul></li>)}</ol>
      </Panel>}
      <div className="shift-side">
        {held.length > 0 && <Panel title="On hold"><ul className="shift-lines">{held.map(order => <li key={order.id}><div><strong>{placeOf(order)}, {order.issue}</strong><small>{order.waiting_reason || STATUS_TEXT[order.status]}</small></div><button type="button" className="shift-btn" onClick={() => setOpenId(order.id)} aria-label={`Open ${placeOf(order)}, ${order.issue}`}>Open</button></li>)}</ul></Panel>}
        {others.length > 0 && <Panel title="With other technicians"><ul className="shift-lines">{others.slice(0, 6).map(order => <li key={order.id}><div><strong>{placeOf(order)}, {order.issue}</strong><small>{order.assignee || "Another technician"}, {STATUS_TEXT[order.status].toLowerCase()}</small></div></li>)}{others.length > 6 && <li><small>{others.length - 6} more in All repairs</small></li>}</ul></Panel>}
        {good > 0 && <Panel title="Good to know"><ul className="shift-lines">
          {home?.repeats.slice(0, 5).map(item => <li key={`${item.room}-${item.category}`}><div><strong>Room {item.room}, {item.category.toLowerCase()}</strong><small>Came back {item.orders} times in 90 days. Look for the root cause.</small></div></li>)}
          {services.slice(0, 5).map(item => <li key={item.id}><div><strong>{item.name}</strong><small>{item.place ?? "No place recorded"}</small></div><b data-tone={item.days < 0 ? "warn" : undefined}>{item.days < 0 ? `Service ${days(-item.days)} late` : item.days ? `Service in ${days(item.days)}` : "Service today"}</b></li>)}
          {(home!.repeats.length > 5 || services.length > 5) && <li><small>More in All repairs</small></li>}</ul></Panel>}
      </div>
    </div>
    {opened && <RepairDialog key={opened.id} order={opened} role="maintenance" actorId={actorId} impact={facts.get(opened.id)} now={now.getTime()} onClose={() => setOpenId("")} save={saveDialog} />}
  </div>;
}
