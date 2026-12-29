"use client";
import { ReportProblemDialog } from "@/components/maintenance/report-problem-dialog";

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, BedDouble, Check, ChevronRight, Clock3, DoorOpen, Handshake, Layers, List, QrCode, Search, Brush, Wrench, type LucideIcon } from "lucide-react";
import { finishedChecklist, roomChecklist } from "@/lib/room-checklist";
import { queueTaskOrder, type CleaningDraft } from "@/components/manager/housekeeping-queue-panel";
import { DashboardArt, DashboardSwitch, DashboardTimeline, type DashboardEvent, type DashboardView } from "@/components/shared/dashboard-views";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { ShiftProgress } from "@/components/shift/shift-progress";
import { DoneMoment, Panel, ShiftNote, Stale, useFollow, useNow, useShiftSteps, type LostStep } from "@/components/shift/shift-kit";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import { Modal } from "@/components/ui/Modal";

import { useLiveRecords } from "@/components/ui/use-live-records";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { EARLIER_STEP_FAILED_MESSAGE } from "@/lib/error-messages";
import { userMessage } from "@/lib/errors";
import type { ArrivalsToday } from "@/lib/housekeeping-arrivals";
import { comeBackLater, failedInspections, homeTime, lowSupplies, myGuestRequests, priorityReasons, roomLook, withRequestProgress, type RoomLook } from "@/lib/housekeeping-home";
import { isAwaitingInspection } from "@/lib/housekeeping-queue";
import { clockText, hotelDay, timeOf, untilText } from "@/lib/shift-time";
import type { RecordItem } from "@/lib/types";
import "@/components/manager/staff-task-dialog.css";
import "@/components/admin/haven-governance.css";
import "@/components/catalog/haven-services.css";
import "@/components/maintenance/haven-repairs.css";
import "./housekeeping-home.css";

type RoomState = RoomLook | "unknown";
const LOOK: Record<RoomState, { text: string; icon: LucideIcon }> = {
  unknown: { text: "Status unavailable", icon: Search },
  dirty: { text: "Needs cleaning", icon: BedDouble }, cleaning: { text: "Being cleaned", icon: Brush }, inspect: { text: "Manager checks it", icon: Search },
  ready: { text: "Ready", icon: Check }, held: { text: "With Maintenance", icon: Wrench }, guest: { text: "Guest staying", icon: DoorOpen },
};
const TONE = { overdue: "bad", attention: "warn", info: undefined } as const;
const NONE: RecordItem[] = [];
const SUPPLY_LIMIT = 5;
const roomOf = (task: RecordItem) => String(task.room_number ?? "");
const place = (task: RecordItem) => task.room_number ? `Room ${task.room_number}` : "Room-care task";
const isOpen = (task: RecordItem) => ["pending", "assigned", "deferred"].includes(String(task.status));
const isRequest = (task: RecordItem) => task.task_type === "guest_request";
const isStay = (task: RecordItem) => task.task_type === "stayover_cleaning";
const resting = (task: RecordItem) => task.dnd_active === true && isStay(task);
const workable = (task: RecordItem) => task.task_type !== "inspection" && !task.maintenance_blocked && !resting(task);
const jobText = (task: RecordItem, request?: RecordItem) => isRequest(task) ? String(request?.request ?? "Guest request") : isAwaitingInspection(task) ? "The Manager checks the room"
  : task.task_type === "reclean" ? "Reclean" : isStay(task) ? "Stayover clean" : task.task_type === "checkout_cleaning" ? "Checkout clean"
    : task.task_type === "maintenance_cleanup" ? "Repair cleanup"
    : String(task.task || task.task_type || "Room care").replaceAll("_", " ").replace(/^./, first => first.toUpperCase());
const onHold = (task: RecordItem) => task.maintenance_blocked ? "Maintenance must finish the repair before this room can be released."
  : isAwaitingInspection(task) ? "It had a serious repair, so the Manager checks it before a guest stays."
    : resting(task) && task.status !== "completed" ? "Front Desk clears Do Not Disturb before this room can be cleaned." : "";

type Data = { tasks: RecordItem[]; rooms: RecordItem[] };
type SheetKind = "room" | "finish" | "damage" | "report" | "defer";
type Step = "assign" | "start" | "complete" | "defer" | "maintenance";

async function post(url: string, body: Record<string, unknown>) {
  const response = await fetchPublic(url, { method: "POST", keepalive: !body.photo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = await readResponse(response);
  if (!response.ok) throw new Error(result.error);
  return typeof result.warning==="string"? result.warning:undefined;
}

/** Housekeeping's home: the one room to do now, then which rooms must be ready before a guest arrives. */
export default function HousekeepingHome({ userId, onOpenTasks, onScan, onReport, onHandOver, onChanged, onLostStep }: {
  userId: string; staffName?: string | null; onOpenTasks: (room?: string) => void; onScan: () => void;
  /** Reports a problem that is not in one of my rooms, such as the lobby. */
  onReport?: () => void;
  /** Asks who takes the task. Resolves with what to say once it is saved, or nothing when cancelled. */
  onHandOver?: (task: RecordItem) => Promise<string | undefined>;
  /** Lets the dashboard refresh its own counts after a step is saved. */
  onChanged?: () => void;
  /** Tells the worker about a step that failed after they left this page. */
  onLostStep?: (step: LostStep) => void;
}) {
  const tasks = useLiveRecords<RecordItem[]>("/api/resources/housekeeping_tasks"), rooms = useLiveRecords<RecordItem[]>("/api/resources/rooms");
  const requests = useLiveRecords<RecordItem[]>("/api/resources/guest_requests"), inventory = useLiveRecords<RecordItem[]>("/api/resources/inventory", 300_000);
  const arrivals = useLiveRecords<ArrivalsToday>("/api/housekeeping/arrivals");
  const feeds = { tasks, rooms, requests, inventory, arrivals };
  const steps = useShiftSteps<Data>({ tasks: withRequestProgress(tasks.data ?? NONE, requests.data ?? NONE), rooms: rooms.data ?? NONE }, onLostStep);
  const [checks, setChecks] = useState<Record<string, CleaningDraft>>({});
  const [view, setView] = useState<"time" | "floor">("time");
  const [sheet, setSheet] = useState<{ kind: SheetKind; id: string } | null>(null);
  const now = useNow(), today = hotelDay(now);
  const list = steps.rows.tasks.filter(task => task.status !== "cancelled"), mine = (task: RecordItem) => task.assigned_user_id === userId;
  const requestFor = (task: RecordItem) => requests.data?.find(item => item.id === task.guest_request_id);

  // A request only counts when it is approved, open and mine. A guest waiting for towels has a time too, so it is sorted like an arrival.
  const myRequests = new Set(myGuestRequests(list, requests.data ?? NONE, userId).map(({ request }) => request.id));
  const doable = (task: RecordItem) => workable(task) && (!isRequest(task) || myRequests.has(String(task.guest_request_id)));
  const timed = (task: RecordItem) => { const due = isRequest(task) && requestFor(task)?.due_at, at = due ? new Date(String(due)) : null;
    return at && !Number.isNaN(at.getTime()) ? { ...task, next_arrival: hotelDay(at), next_arrival_time: at.toLocaleTimeString("en-GB", { timeZone: "Asia/Manila", hour: "2-digit", minute: "2-digit" }) } as RecordItem : task; };
  const order = (a: RecordItem, b: RecordItem) => Number(a.status === "deferred") - Number(b.status === "deferred") || queueTaskOrder(timed(a), timed(b));
  const started = list.filter(task => mine(task) && task.status === "in_progress" && doable(task)).sort(order);
  const queue = [...started, ...list.filter(task => mine(task) && isOpen(task) && doable(task)).sort(order)];
  const free = list.filter(task => isOpen(task) && !task.assigned_user_id && !isRequest(task) && workable(task)).sort(order);
  const line = [...queue, ...free], current = line[0], next = line[1];

  const reload = async () => { await Promise.all([tasks.reload(), rooms.reload(), requests.reload(), arrivals.reload()]); onChanged?.(); };
  const sendWithWarning = async (task: RecordItem, step: Step, payload: Record<string, unknown> = {}) => {
    const request = isRequest(task) && (step === "start" || step === "complete") && task.guest_request_id;
    let warning:string|undefined;
    try { warning=await (request ? post(`/api/guest-requests/${request}/progress`, { action: step }) : post(`/api/housekeeping/tasks/${task.id}/${step}`, payload)); }
    catch (problem) { void reload(); throw problem; }
    await reload();
    return warning;
  };
  const send = async (task: RecordItem, step:Step, payload: Record<string,unknown>={})=>{ await sendWithWarning(task,step,payload); };
  const show = (task: RecordItem, fields: Record<string, unknown>) => (data: Data): Data => ({
    ...data, tasks: data.tasks.map(item => item.id === task.id ? { ...item, ...fields } as RecordItem : item),
  });
  const check = (task: RecordItem, key: keyof CleaningDraft, on: boolean) => setChecks(old => ({ ...old, [task.id]: { ...old[task.id], [key]: on } }));
  const save = (text: string, run: () => Promise<void>, done?: string) => { setSheet(null); void steps.save(text, run, done); };
  const checked = (task: RecordItem) => roomChecklist.every(({ key }) => checks[task.id]?.[key]);
  function finish(task: RecordItem) {
    setSheet(null);
    // Only the server knows if the room is ready or the Manager checks it first, so the room itself waits for the saved answer.
    void steps.hold(`${place(task)} finished`, { apply: show(task, { status: "completed", completed_at: new Date().toISOString() }), run: () => send(task, "complete", finishedChecklist(false)) }, `${place(task)} is clean`);
  }
  const canHandOver = (task: RecordItem) => Boolean(onHandOver) && mine(task) && task.task_type !== "inspection" && (isOpen(task) || task.status === "in_progress");
  async function handOver(task: RecordItem) {
    setSheet(null);
    if (!await steps.flush()) return;
    const said = await onHandOver?.(task);
    if (!said) return;
    // The next person ticks the list again, so old ticks must not come back with the room.
    setChecks(old => ({ ...old, [task.id]: {} }));
    steps.say(said);
    await reload();
  }
  const main = (task: RecordItem): { text: string; run: () => void } | null => {
    if (!workable(task) || isAwaitingInspection(task) || isRequest(task) && !myRequests.has(String(task.guest_request_id))) return null;
    if (task.status === "in_progress" && mine(task)) return { text: isRequest(task) ? "Mark as done" : `Finish ${place(task).toLowerCase()}`, run: () =>
      isRequest(task) ? save(`${place(task)} request done`, () => send(task, "complete"), `${place(task)} done`) : setSheet({ kind: "finish", id: task.id }) };
    if (!isOpen(task)) return null;
    if (!task.assigned_user_id) return { text: `Take ${place(task).toLowerCase()}`, run: () => save(`${place(task)} is on your list`, () => send(task, "assign", { reason: "Self-claimed from Housekeeping home" })) };
    return mine(task) ? { text: isRequest(task) ? "Start request" : `Start ${place(task).toLowerCase()}`, run: () => save(`${place(task)} started`, () => send(task, "start")) } : null;
  };
  const reasonsOf = (task: RecordItem) => { const due = isRequest(task) && homeTime(requestFor(task)?.due_at, now);
    return due ? [{ text: `Needed by ${due}`, tone: "attention" as const }] : resting(task) ? [{ text: `Do Not Disturb${homeTime(task.dnd_set_at, now) ? ` since ${homeTime(task.dnd_set_at, now)}` : " is on"}`, tone: "info" as const }] : priorityReasons(task, now); };

  // The rooms a guest is coming to today. The room record says how ready each one is.
  const byNumber = new Map(steps.rows.rooms.map(room => [String(room.number), room]));
  const taskFor = (number: string) => { const here = list.filter(task => roomOf(task) === number); return here.find(task => task.status === "in_progress") ?? here.filter(isOpen).sort(order)[0] ?? here.find(isAwaitingInspection); };
  const lookOf = (number: string): RoomState => { const room = byNumber.get(number); return room ? roomLook(room) : "unknown"; };
  const who = (number: string) => { const look = lookOf(number), task = taskFor(number);
    if (look === "cleaning" && task?.status === "in_progress") return mine(task) ? "You are cleaning" : `${String(task.assigned_to ?? "Someone").split(" ")[0]} is cleaning`;
    if (look === "dirty" && task && isOpen(task)) return mine(task) ? "On your list" : task.assigned_user_id ? `With ${String(task.assigned_to ?? "a teammate").split(" ")[0]}` : "Nobody yet";
    return LOOK[look].text; };
  const race = arrivals.data && rooms.data ? arrivals.data.arrivals : [], ready = race.filter(item => lookOf(item.room) === "ready").length;
  const slots = [...new Set(race.map(item => item.time))].map(time => ({ time, list: race.filter(item => item.time === time) }));
  const nextSlot = slots.find(slot => slot.time && slot.list.some(item => lookOf(item.room) !== "ready"));

  const [dashboard, setDashboard] = useState<DashboardView>("brief");
  const heading = useFollow(!tasks.data ? "" : current?.id ?? "clear");
  const title = (count?: ReactNode) => <header className="shift-top"><div><h1>My shift</h1>{count}</div>
    <DashboardSwitch value={dashboard} onChange={setDashboard} />
    <div className="shift-links"><button type="button" className="shift-btn" onClick={onScan}><QrCode size={17} aria-hidden />Scan QR</button><button type="button" className="shift-btn" onClick={() => onOpenTasks("")}><List size={17} aria-hidden />All tasks</button>{onReport && <button type="button" className="shift-btn" onClick={onReport}><Wrench size={17} aria-hidden />Report another place</button>}</div></header>;
  if (!tasks.data) return <div className="shift-kit hk-home">{title()}{tasks.failed
    ? <Stale text="Your rooms could not be loaded." retry={() => void reload()} /> : <div role="status" aria-label="Loading your rooms"><HavenSkeletonCard hasHeader /></div>}</div>;

  const finished = list.filter(task => mine(task) && task.status === "completed" && task.completed_at && hotelDay(new Date(String(task.completed_at))) === today).length;
  const later = comeBackLater(list.filter(mine));
  const held = list.filter(task => mine(task) && task.maintenance_blocked && !later.includes(task) && (isOpen(task) || task.status === "in_progress"));
  const managerChecks = failedInspections(list, userId);
  const recleans = managerChecks.filter(item => item.task !== current && item.task !== next && !held.includes(item.task)), supplies = lowSupplies(inventory.data ?? NONE);
  const others = line.slice(2).filter(task => !recleans.some(item => item.task === task));
  const opened = sheet && list.find(task => task.id === sheet.id), action = current && main(current), reasons = current ? reasonsOf(current) : [];
  const cleaning = current?.status === "in_progress" && !isRequest(current), draft = current ? checks[current.id] ?? {} : {}, ticked = roomChecklist.filter(item => draft[item.key]).length;
  const failed = (["tasks", "rooms", "arrivals", "requests", "inventory"] as const).filter(name => feeds[name].failed).map(name => ({ tasks: "your rooms", rooms: "room status", arrivals: "arrivals", requests: "guest requests", inventory: "supplies" })[name]);
  const activeRooms = steps.rows.rooms.filter(room => room.administratively_active !== false);
  const floorOf = (room: RecordItem) => room.floor != null && String(room.floor).trim() ? String(room.floor) : "Unlisted";
  const floors = [...new Set(activeRooms.map(floorOf))].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

  const roomButton = (number: string, className?: string) => { const look = lookOf(number), Icon = LOOK[look].icon, task = taskFor(number), text = who(number);
    const inside = className ? <><Icon size={18} aria-hidden /><b>Room {number}</b><small>{text}</small></> : <><Icon size={15} aria-hidden /><b>{number}</b></>;
    return task ? <button type="button" className={className} data-look={look} data-mine={className && mine(task) && (look === "cleaning" || look === "dirty") || undefined} aria-label={`Room ${number}: ${text}`} onClick={() => setSheet({ kind: "room", id: task.id })}>{inside}</button>
      : <span className={className} data-look={look}>{inside}{!className && <span className="sr-only">, {text}</span>}</span>; };

  const nextButton = (task: RecordItem) => <button key={task.id} type="button" className="hk-home-next" aria-label={`Open ${place(task)} · ${jobText(task, requestFor(task))}`}
    onClick={() => setSheet({ kind: "room", id: task.id })}>
    <span><b>{place(task)}</b><small>{jobText(task, requestFor(task))}</small>
      {task.task_type === "reclean" && <small>{managerChecks.find(item => item.task === task)?.reason}</small>}</span>
    <span>{!task.assigned_user_id ? "Unassigned" : task.status === "in_progress" ? "In progress" : task.priority === "urgent" ? "Urgent" : "Assigned to you"}
      {task.next_arrival === today && timeOf(task.next_arrival_time) && <small>Arrival {clockText(timeOf(task.next_arrival_time)!, now)}</small>}
      {isRequest(task) && homeTime(requestFor(task)?.due_at, now) && <small>Due {homeTime(requestFor(task)?.due_at, now)}</small>}</span>
    <ChevronRight size={18} aria-hidden />
  </button>;

  const timeline = () => [...line, ...held, ...later]
    .map(task => {
      const due = timed(task);
      return { task, time: due.next_arrival === today ? timeOf(due.next_arrival_time) : null };
    })
    .sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"))
    .map<DashboardEvent>(({ task, time }) => {
      const reasons = reasonsOf(task);
      const paused = resting(task) || task.maintenance_blocked;
      const overdue = reasons.some(reason => reason.tone === "overdue")
        || (isRequest(task) && Date.parse(String(requestFor(task)?.due_at)) < now.getTime());
      return {
        id: task.id, title: `${place(task)} · ${jobText(task, requestFor(task))}`,
        time: time ? clockText(time, now) : undefined,
        status: paused ? "On hold" : overdue ? "Overdue" : task.priority === "urgent" ? "Urgent"
          : task.status === "in_progress" ? "In progress" : mine(task) ? "Assigned to you" : "Unassigned",
        detail: onHold(task) || reasons.map(reason => reason.text).join(" · "),
        tone: overdue || task.priority === "urgent" ? "bad" : paused || reasons.some(reason => reason.tone === "attention") ? "warn" : "info",
        icon: task.maintenance_blocked ? Wrench : Brush,
        action: "Room details", onOpen: () => setSheet({ kind: "room", id: task.id }),
      };
    });

  return <div className="shift-kit hk-home">
    {title(<p>{finished} finished today{nextSlot && <> · <b>Next guest {clockText(nextSlot.time!, now)}</b>, {untilText(nextSlot.time!, now)}</>}</p>)}
    {failed.length > 0 && <Stale text={`Could not refresh ${failed.join(", ")}.`} retry={() => { void reload(); void inventory.reload(); }} />}

    {dashboard === "timeline" ? <DashboardTimeline title="Room care schedule" items={timeline()} /> : <div className="shift-pair">
    <section className="shift-now" aria-label="Do this now" data-clear={!current || undefined}>
      {current && action ? <div className="shift-now-body" key={current.id}>
        <div className="hk-home-lead">
          <DashboardArt icon={isRequest(current) ? Brush : BedDouble} />
          <div className="hk-home-label">{current.status === "in_progress" ? "In progress" : mine(current) ? "Assigned to you" : "Available to claim"}</div>
          <h2 ref={heading} tabIndex={-1}>{current.room_number ? <>Room <b>{roomOf(current)}</b></> : "Room care"}</h2>
          <p>{[current.room_type, current.room_floor != null && `Floor ${current.room_floor}`].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="hk-home-job"><h3>{jobText(current, requestFor(current))}</h3>
          {reasons.filter(reason => !["Already started", "Next in your assigned work"].includes(reason.text)).map(reason =>
            <p key={reason.text} className="hk-home-reason" data-tone={TONE[reason.tone]}>{reason.text}</p>)}
        </div>
        {cleaning && <Checks legend={`Cleaning checklist · ${ticked} of ${roomChecklist.length}`} disabled={steps.busy} draft={draft} onCheck={(key, on) => check(current, key, on)} />}
        <div className="shift-acts shift-wide"><button type="button" className="shift-big" disabled={steps.busy} onClick={action.run}>{steps.busy ? "Saving…" : action.text}{current.status === "in_progress" ? <Check size={20} aria-hidden /> : <ArrowRight size={20} aria-hidden />}</button>
          <button type="button" className="shift-more" onClick={() => setSheet({ kind: "room", id: current.id })}>Room details <ChevronRight size={16} aria-hidden /></button>
          <button type="button" className="shift-more" onClick={() => setSheet({ kind: "report", id: current.id })}><Wrench size={17} aria-hidden />Report a problem</button>
          {(isStay(current) || isRequest(current)) && current.status === "in_progress" && mine(current) && <button type="button" className="shift-more" onClick={() => setSheet({ kind: "defer", id: current.id })}>Do later</button>}
          {canHandOver(current) && <button type="button" className="shift-more" onClick={() => void handOver(current)}><Handshake size={17} aria-hidden />Hand over</button>}</div>
      </div> : <div className="shift-now-body"><div className="shift-plate"><Check size={52} strokeWidth={2.6} aria-hidden /></div><div><h2 ref={heading} tabIndex={-1}>Nothing left for you right now</h2><p className="shift-sub">{later.length ? `${place(later[0])} still asks not to be disturbed. New rooms will show here first.` : "New rooms will show here first."}</p></div></div>}
      <DoneMoment moment={steps.moment} />
    </section>
    <ShiftProgress done={finished} open={queue.length} available={free.length} held={held.length + later.length} />
    </div>}
    <ShiftNote steps={steps} />
    <div className="hk-home-grid" data-flat={!next || dashboard === "timeline" || undefined}>
    {dashboard === "brief" && next && <section className="shift-panel hk-home-up" aria-label="Up next"><h2>Up next</h2>{nextButton(next)}
      {others.length > 0 && <details><summary>More tasks ({others.length})</summary>{others.map(nextButton)}</details>}</section>}
      <div className="shift-side">
      <section className="shift-panel" aria-label="Rooms today">
        <header className="hk-home-head"><div><h2>{view === "time" ? "Today’s arrivals" : "Rooms by floor"}</h2>
          {race.length > 0 && <p>{ready} of {race.length} arriving rooms ready</p>}</div>
          <SlidingRail className="hk-home-switch" role="group" aria-label="Show rooms" active={view}>
            <button type="button" aria-pressed={view === "time"} onClick={() => setView("time")}><Clock3 size={16} aria-hidden />By time</button>
            <button type="button" aria-pressed={view === "floor"} onClick={() => setView("floor")}><Layers size={16} aria-hidden />By floor</button>
          </SlidingRail></header>
        {!rooms.data || view === "time" && !arrivals.data ? <p className="hk-home-empty" role="status">{rooms.failed || arrivals.failed ? "Not available right now. Try again above." : "Loading rooms…"}</p>
          : view === "time" ? <>{slots.length ? <ol className="hk-home-slots">{slots.map(slot => { const left = slot.list.filter(item => lookOf(item.room) !== "ready").length;
            return <li key={slot.time ?? "none"} data-clear={!left || undefined}><div><strong>{slot.time ? clockText(slot.time, now) : "Any time"}</strong><small>{!left ? "All ready" : slot.time ? untilText(slot.time, now) : "No time given"}</small></div><ul>{slot.list.map(item => <li key={item.room}>{roomButton(item.room, "hk-home-chip")}</li>)}</ul></li>; })}</ol> : <p className="hk-home-empty">No assigned room has a guest arriving today.</p>}
            {arrivals.data!.withoutRoom > 0 && <p className="hk-home-empty">{arrivals.data!.withoutRoom} more {arrivals.data!.withoutRoom === 1 ? "arrival has" : "arrivals have"} no room yet. Front Desk chooses it.</p>}</>
          : <><ol className="hk-home-floors">{floors.map(floor => { const here = activeRooms.filter(room => floorOf(room) === floor).map(room => String(room.number)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
            const left = here.filter(number => !["ready", "guest"].includes(lookOf(number))).length;
            return <li key={floor}><div><strong>Floor {floor}</strong><small>{left ? `${left} not ready` : "Clear"}</small></div><ul>{here.map(number => <li key={number}>{roomButton(number)}</li>)}</ul></li>; })}</ol>
            <ul className="hk-home-key" aria-label="Room status">{(Object.keys(LOOK) as RoomState[]).filter(key => activeRooms.some(room => roomLook(room) === key)).map(key => {
              const Icon = LOOK[key].icon;
              return <li key={key} data-look={key}><Icon size={16} aria-hidden />{LOOK[key].text}</li>;
            })}</ul></>}
      </section>
        {(later.length > 0 || held.length > 0 || recleans.length > 0) && <Panel title="Holds and recleans"><ul className="shift-lines">
          {held.map(task => <li key={task.id}><div><strong>{place(task)} · Repair hold</strong><small>{onHold(task)}</small></div>
            <button type="button" className="shift-btn" onClick={() => setSheet({ kind: "room", id: task.id })}>Details</button></li>)}
          {recleans.map(({ task, reason, mine: own }) => <li key={task.id}><div><strong>{place(task)} needs another clean</strong><small>{reason}. {own ? "It is on your list" : "Nobody has it yet"}</small></div><button type="button" className="shift-btn" onClick={() => setSheet({ kind: "room", id: task.id })} aria-label={`Open ${place(task).toLowerCase()}`}>Open</button></li>)}
          {later.map(task => <li key={task.id}><div><strong>{place(task)}</strong><small>{reasonsOf(task)[0].text}</small></div><button type="button" className="shift-btn" onClick={() => setSheet({ kind: "room", id: task.id })}>Details</button></li>)}</ul></Panel>}
        {supplies.length > 0 && <Panel title="Running low"><ul className="shift-lines">{supplies.slice(0, SUPPLY_LIMIT).map(item => <li key={item.id}><div><strong>{String(item.name)}</strong></div><b data-tone={Number(item.quantity) <= 0 ? "bad" : "warn"}>{Number(item.quantity) <= 0 ? "Out of stock" : `${Number(item.quantity)} ${String(item.unit ?? "")} left`}</b></li>)}
          {supplies.length > SUPPLY_LIMIT && <li><small>{supplies.length - SUPPLY_LIMIT} more in Hotel Supplies</small></li>}</ul></Panel>}
      </div>
    </div>

    {opened && sheet.kind === "room" && <Modal isOpen onClose={() => setSheet(null)} confirmDiscard={false} title={place(opened)} description={[opened.room_floor != null && `Floor ${opened.room_floor}`, opened.room_type].filter(Boolean).join(", ")} className="staff-task-dialog hk-home-dialog"
      footer={<div className="staff-task-actions">{main(opened) ? <button type="button" className="btn btn-accent" disabled={steps.busy} onClick={main(opened)!.run}>{main(opened)!.text}</button> : <button type="button" className="btn btn-soft" onClick={() => setSheet(null)}>Close</button>}</div>}>
      <div className="shift-form"><dl className="hk-home-facts"><div><dt>Now</dt><dd>{isRequest(opened) ? opened.status === "in_progress" ? "Started" : "Not started" : who(roomOf(opened))}</dd></div><div><dt>Job</dt><dd>{jobText(opened, requestFor(opened))}</dd></div>
        {opened.assigned_user_id && <div><dt>{opened.status === "completed" ? "Cleaned by" : "Assigned to"}</dt><dd>{mine(opened) ? "You" : String(opened.assigned_to ?? "A teammate")}</dd></div>}
        {reasonsOf(opened).map(reason => <div key={reason.text}><dt>Why</dt><dd>{reason.text}</dd></div>)}</dl>
        {onHold(opened) && <p className="hk-home-hold">{onHold(opened)}</p>}
        <div className="hk-home-links"><button type="button" className="hk-home-link" onClick={() => setSheet({ kind: "report", id: opened.id })}><Wrench size={16} aria-hidden />Report a problem in this room</button>
          {(isStay(opened) || isRequest(opened)) && opened.status === "in_progress" && mine(opened) && <button type="button" className="hk-home-link" onClick={() => setSheet({ kind: "defer", id: opened.id })}><Clock3 size={16} aria-hidden />Do later</button>}
          {canHandOver(opened) && <button type="button" className="hk-home-link" onClick={() => void handOver(opened)}><Handshake size={16} aria-hidden />Hand over to a teammate</button>}
          <button type="button" className="hk-home-link" onClick={() => onOpenTasks(roomOf(opened))}><List size={16} aria-hidden />Open in Tasks</button></div></div></Modal>}
    {opened && sheet.kind === "finish" && <Modal isOpen onClose={() => setSheet(null)} confirmDiscard={false} title={`Finish ${place(opened).toLowerCase()}`} className="staff-task-dialog hk-home-dialog"
      footer={<div className="staff-task-actions"><button type="button" className="btn btn-soft" disabled={!checked(opened)} onClick={() => setSheet({ kind: "damage", id: opened.id })}>Yes, report it</button><button type="button" className="btn btn-accent" disabled={!checked(opened)} onClick={() => finish(opened)}>No damage, finish</button></div>}>
      <div className="shift-form hk-home-finish"><Checks legend={checked(opened) ? "All four checked" : "Tick every item first"} draft={checks[opened.id] ?? {}} onCheck={(key, on) => check(opened, key, on)} />
        <p role="status">{checked(opened) ? "Did you find any damage in the room?" : "Then say if you found any damage."}</p></div></Modal>}
    {opened && (sheet.kind === "damage" || sheet.kind === "report") && <ReportProblemDialog key={sheet.kind}
      lockedRoom={String(opened.room_number || place(opened))} role="housekeeping" title={sheet.kind==="damage"?"Report damage":"Report a problem"}
      submitLabel={sheet.kind==="damage"?"Report and finish":"Send to Maintenance"} onClose={()=>setSheet(null)}
      onReport={async report=>{
        if (!await steps.flush()) throw new Error(EARLIER_STEP_FAILED_MESSAGE);
        const warning=await sendWithWarning(opened,"maintenance",report);
        if (sheet.kind === "damage") await send(opened,"complete",finishedChecklist(true));
        steps.say(warning || (sheet.kind === "damage" ? place(opened)+" finished, and the damage was sent to Maintenance" : "Problem in "+place(opened).toLowerCase()+" sent to Maintenance"));
        setSheet(null);
      }}/>}
    {opened && sheet.kind==="defer" && <NoteSheet room={place(opened)} onClose={()=>setSheet(null)} onSave={async reason=>{
      if (!await steps.flush()) throw new Error(EARLIER_STEP_FAILED_MESSAGE);
      await send(opened,"defer",{reason});
      steps.say(place(opened)+" moved to later");setSheet(null);
    }}/>}
  </div>;
}

/** The four things that must be done before a room is finished. */
function Checks({ legend, draft, disabled, onCheck }: { legend: string; draft: CleaningDraft; disabled?: boolean; onCheck: (key: keyof CleaningDraft, on: boolean) => void }) {
  return <fieldset className="hk-home-checks shift-wide" disabled={disabled}><legend>{legend}</legend>{roomChecklist.map(({ key, label }) => <label key={key} data-on={draft[key] || undefined}>
    <input type="checkbox" checked={Boolean(draft[key])} onChange={event => onCheck(key, event.target.checked)} /><i aria-hidden="true"><Check size={16} strokeWidth={3} /></i>{label}</label>)}</fieldset>;
}

function NoteSheet({room,onClose,onSave}:{room:string;onClose:()=>void;onSave:(note:string)=>Promise<void>}){
  const [note,setNote]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  async function submit(event: FormEvent){
    event.preventDefault();
    if(busy)return;
    if(note.trim().length<3){ setError("Write a short note first.");document.getElementById("hk-home-note")?.focus();return; }
    setBusy(true);setError("");
    try{await onSave(note.trim())}catch(problem){setError(userMessage(problem,"Not saved. Keep your note and try again."));setBusy(false)}
  }
  return <Modal isOpen onClose={()=>{if(!busy)onClose()}} title={room+" will be done later"} className="staff-task-dialog hk-home-dialog ax-dialog hs-dialog"
    footer={<div className="staff-task-actions"><button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" form="hk-home-form" className="btn btn-accent" disabled={busy}>{busy?"Saving…":"Do later"}</button></div>}>
    <form id="hk-home-form" className="hs-form hr-form shift-form" onSubmit={submit}>
      <label className="hs-field">Why later?<textarea id="hk-home-note" rows={3} maxLength={500} placeholder="Guest asked for 4 PM" value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label>
      {error&&<p role="alert">{error}</p>}
    </form>
  </Modal>
}
