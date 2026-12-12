"use client";

import { ArrowRight, BedDouble, CalendarDays, CheckCircle2, ChevronDown, ClipboardCheck, ClipboardList, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { queueTaskOrder } from "@/components/manager/housekeeping-queue-panel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { comeBackLater, failedInspections, homeTime, lowSupplies, myGuestRequests, priorityReasons, withRequestProgress } from "@/lib/housekeeping-home";
import type { RecordItem } from "@/lib/types";

type ShiftData = { rows: RecordItem[] | null; error: boolean };
type ExtraData = { requests: RecordItem[]; inventory: RecordItem[]; failed: string[] };
const SUPPLY_LIMIT = 5;

async function loadRows(resource: string, signal: AbortSignal): Promise<RecordItem[]> {
  const response = await fetchPublic(`/api/resources/${resource}`, { cache: "no-store", signal });
  const { data } = await readResponse(response);
  if (!response.ok || !Array.isArray(data)) throw new Error("Records unavailable");
  return data;
}

function HomeSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <section className="hk-shift-priority" aria-labelledby={id}>
    <div className="hk-shift-section-heading"><h2 id={id}>{title}</h2></div>
    {children}
  </section>;
}

export default function HousekeepingShift({ userId, staffName, onOpenTasks, onStartTask, readiness }: {
  userId: string;
  staffName?: string | null;
  onOpenTasks: (room?: string) => void;
  onStartTask: (task: RecordItem) => Promise<void>;
  readiness: ReactNode;
}) {
  const [data, setData] = useState<ShiftData>({ rows: null, error: false });
  const [attempt, setAttempt] = useState(0);
  const [showReadiness, setShowReadiness] = useState(false);
  const [startingTask, setStartingTask] = useState<string | null>(null);
  const startPending = useRef(false);
  const [extra, setExtra] = useState<ExtraData>({ requests: [], inventory: [], failed: [] });
  const [busyRequest, setBusyRequest] = useState<string | null>(null);
  const requestPending = useRef(false);
  const [requestMessage, setRequestMessage] = useState<{ text: string; error: boolean } | null>(null);
  async function progressRequest(id: string, action: "start" | "complete") {
    if (requestPending.current) return;
    requestPending.current = true;
    setBusyRequest(id);
    setRequestMessage(null);
    try {
      const response = await fetchPublic(`/api/guest-requests/${id}/progress`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const body = await readResponse(response);
      if (!response.ok) { setRequestMessage({ text: body.error ?? "Unable to update this request.", error: true }); return; }
      setExtra(previous => ({ ...previous, requests: previous.requests.map(request => request.id === id
        ? { ...request, status: action === "start" ? "in_progress" : "completed", completed_at: action === "complete" ? new Date().toISOString() : null } : request) }));
      setRequestMessage({ text: action === "start" ? "Request started." : "Request completed.", error: false });
    } catch (cause) {
      setRequestMessage({ text: userMessage(cause, "Unable to update this request."), error: true });
    } finally {
      requestPending.current = false;
      setBusyRequest(null);
      setAttempt(value => value + 1);
    }
  }
  async function startTask(task: RecordItem) {
    if (startPending.current) return;
    startPending.current = true;
    setStartingTask(task.id);
    try {
      await onStartTask(task);
      setAttempt(value => value + 1);
    } finally {
      startPending.current = false;
      setStartingTask(null);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    // Requests and supplies support the room list; losing one never hides assigned work.
    async function refreshExtra() {
      const [requests, inventory] = await Promise.allSettled([loadRows("guest_requests", controller.signal), loadRows("inventory", controller.signal)]);
      if (controller.signal.aborted) return;
      setExtra(previous => ({
        requests: requests.status === "fulfilled" ? requests.value : previous.requests,
        inventory: inventory.status === "fulfilled" ? inventory.value : previous.inventory,
        failed: [...(requests.status === "rejected" ? ["guest requests"] : []), ...(inventory.status === "rejected" ? ["supplies"] : [])],
      }));
    }
    async function refresh() {
      void refreshExtra();
      try {
        const rows = await loadRows("housekeeping_tasks", controller.signal);
        if (!controller.signal.aborted) setData({ rows, error: false });
      } catch {
        if (!controller.signal.aborted) setData(previous => ({ ...previous, error: true }));
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("online", refresh);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener("online", refresh); };
  }, [attempt]);

  const rows = data.rows ? withRequestProgress(data.rows, extra.requests) : null;
  const tasks = rows?.filter(task => task.assigned_user_id === userId && task.status !== "cancelled");
  const inProgress = tasks?.filter(task => task.status === "in_progress");
  const pending = tasks?.filter(task => ["pending", "assigned", "deferred"].includes(String(task.status)));
  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });
  const date = today.format(now);
  const hour = Number(new Intl.DateTimeFormat("en-PH", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Manila" }).format(now));
  const completed = tasks?.filter(task => task.status === "completed" && typeof task.completed_at === "string"
    && today.format(new Date(task.completed_at)) === date);
  const counts = [pending?.length ?? 0, inProgress?.length ?? 0, completed?.length ?? 0];
  const firstName = staffName?.trim().split(/\s+/)[0];
  const total = counts[0] + counts[1] + counts[2];
  const progress = total ? Math.round(counts[2] / total * 100) : 0;
  const requests = myGuestRequests(data.rows ?? [], extra.requests, userId);
  const requestIds = new Set(requests.map(({ request }) => request.id));
  const dndRooms = comeBackLater(tasks ?? []);
  const recleans = failedInspections(rows ?? [], userId);
  const supplies = lowSupplies(extra.inventory);
  const priority = [...(inProgress ?? []), ...(pending ?? [])]
    .filter(task => task.task_type !== "inspection" && !requestIds.has(String(task.guest_request_id ?? "")) && task.maintenance_blocked !== true
      && !(task.dnd_active === true && task.task_type === "stayover_cleaning"))
    .sort((a, b) => Number(b.status === "in_progress") - Number(a.status === "in_progress") || queueTaskOrder(a, b))
    .slice(0, 2);

  return <>
    <section className="hk-shift" aria-labelledby="housekeeping-shift-heading">
      <div className="hk-shift-header">
        <h1 id="housekeeping-shift-heading" suppressHydrationWarning>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}{firstName ? `, ${firstName}` : ""}!</h1>
        <p suppressHydrationWarning><CalendarDays size={16} aria-hidden="true" />{new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric", timeZone: "Asia/Manila" }).format(now)}</p>
      </div>
      {data.error ? <p role="status" className="hk-shift-status">Couldn’t refresh assigned work. <button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>
        : !tasks ? <p role="status" className="hk-shift-status">Loading assigned room care…</p>
        : <>
          <div className="hk-shift-progress">
            <div><h2>Today’s progress</h2><ClipboardCheck size={20} aria-hidden="true" /></div>
            {total ? <>
              <div className="hk-progress-value"><strong>{counts[2]} <span>of {total}</span><small> tasks completed</small></strong><span>{progress}%</span></div>
              <progress value={counts[2]} max={total} aria-label="Completed today out of assigned workload" />
            </> : <p>No assigned work today</p>}
          </div>
          <dl className="hk-shift-counts">
            {([
              ["Pending", ClipboardList, "pending"], ["In progress", LoaderCircle, "active"], ["Completed", CheckCircle2, "done"],
            ] as const).map(([label, Icon, tone], index) => <div key={label} data-tone={tone}>
              <dt>{label}</dt><dd><Icon size={17} aria-hidden="true" /><span>{counts[index]}</span></dd>
            </div>)}
          </dl>
          <section className="hk-shift-priority" aria-labelledby="hk-priority-heading">
            <div className="hk-shift-section-heading">
              <h2 id="hk-priority-heading">Priority tasks</h2>
              <button type="button" className="hk-shift-link" onClick={() => onOpenTasks("")}>View all <ArrowRight size={14} aria-hidden="true" /></button>
            </div>
            {priority.length ? priority.map((task, index) => {
              const active = task.status === "in_progress";
              const type = task.task_type === "checkout_cleaning" ? "Departure cleaning"
                : task.task_type === "stayover_cleaning" ? "Stayover cleaning"
                : String(task.task_type ?? "Room care").replaceAll("_", " ");
              return <article className="hk-shift-next" key={String(task.id)}>
                <div className="hk-shift-room">
                  <span className="hk-shift-room-icon"><BedDouble size={20} aria-hidden="true" /></span>
                  <div><h3>{task.room_number ? `Room ${task.room_number}` : "Room-care task"}</h3><p>{task.room_floor != null && `Floor ${task.room_floor} · `}{type}</p></div>
                  {task.priority && task.priority !== "normal" ? <StatusBadge status={String(task.priority)} />
                    : active && <StatusBadge status="in_progress" />}
                </div>
                <ul className="hk-shift-reasons" aria-label="Why this is a priority">
                  {priorityReasons(task, now).map(reason => <li key={reason.text} data-tone={reason.tone}>{reason.text}</li>)}
                </ul>
                <button type="button" className={index === 0 ? "hk-shift-primary" : "hk-shift-link hk-shift-secondary"}
                  disabled={!active && startingTask !== null}
                  onClick={() => active ? onOpenTasks(String(task.room_number ?? "")) : void startTask(task)}>
                  {active ? "Continue cleaning" : startingTask === task.id ? "Starting…" : "Start cleaning"}<ArrowRight size={17} aria-hidden="true" />
                </button>
              </article>;
            }) : <p className="hk-shift-status">No assigned rooms are ready to work. Check Tasks for the full queue.</p>}
          </section>
          {recleans.length > 0 && <HomeSection id="hk-reclean-heading" title="Needs re-cleaning">
            {recleans.map(({ task, reason, mine }) => <article className="hk-shift-next hk-shift-row" key={task.id}>
              <div><h3>Room {String(task.room_number ?? "")}</h3><p><b>Inspector’s reason:</b> {reason}</p>{!mine && <p>Not assigned yet</p>}</div>
              <button type="button" className="hk-shift-link" aria-label={`Open re-clean for room ${task.room_number}`} onClick={() => onOpenTasks(String(task.room_number ?? ""))}>Open task <ArrowRight size={14} aria-hidden="true" /></button>
            </article>)}
          </HomeSection>}
          {(requests.length > 0 || requestMessage) && <HomeSection id="hk-requests-heading" title="My guest requests">
            {requestMessage && <p role={requestMessage.error ? "alert" : "status"} className="hk-shift-status">{requestMessage.text}</p>}
            {requests.map(({ request, taskStarted, room }) => {
              const started = request.status === "in_progress";
              const due = homeTime(request.due_at, now);
              const name = `${String(request.request)}${room ? `, room ${room}` : ""}`;
              return <article className="hk-shift-next hk-shift-row" key={request.id}>
                <div><h3>{String(request.request)}</h3><p>{room && `Room ${room}`}{due && ` · Due ${due}`}{started && " · In progress"}</p></div>
                {taskStarted ? <button type="button" className="hk-shift-link" aria-label={`Finish in Tasks: ${name}`} onClick={() => onOpenTasks(room)}>Finish in Tasks <ArrowRight size={14} aria-hidden="true" /></button>
                  : <button type="button" className="table-action" aria-label={`${started ? "Complete" : "Start"}: ${name}`} disabled={busyRequest !== null}
                    onClick={() => void progressRequest(String(request.id), started ? "complete" : "start")}>{busyRequest === request.id ? "Saving…" : started ? "Complete" : "Start"}</button>}
              </article>;
            })}
          </HomeSection>}
          {dndRooms.length > 0 && <HomeSection id="hk-dnd-heading" title="Come back later">
            {dndRooms.map(task => {
              const since = homeTime(task.dnd_set_at, now);
              return <article className="hk-shift-next hk-shift-row" key={task.id}>
                <div><h3>Room {String(task.room_number ?? "")}</h3><p>Do Not Disturb{since ? ` since ${since}` : " is on"}</p></div>
                <button type="button" className="hk-shift-link" aria-label={`Open task for room ${task.room_number}`} onClick={() => onOpenTasks(String(task.room_number ?? ""))}>Open task <ArrowRight size={14} aria-hidden="true" /></button>
              </article>;
            })}
          </HomeSection>}
          {supplies.length > 0 && <HomeSection id="hk-supplies-heading" title="Low supplies">
            <ul className="hk-shift-next hk-shift-supplies">
              {supplies.slice(0, SUPPLY_LIMIT).map(item => <li key={item.id} data-out={Number(item.quantity) <= 0}>
                <span>{String(item.name)}</span><b>{Number(item.quantity) <= 0 ? "Out of stock" : `${Number(item.quantity)} ${String(item.unit ?? "")} left`}</b>
              </li>)}
              {supplies.length > SUPPLY_LIMIT && <li><span>{supplies.length - SUPPLY_LIMIT} more in Inventory</span></li>}
            </ul>
          </HomeSection>}
          {extra.failed.length > 0 && <p role="status" className="hk-shift-status">Couldn’t refresh {extra.failed.join(" and ")}. <button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button></p>}
        </>}
    </section>
    <div className="hk-shift-readiness">
      <button type="button" className="hk-readiness-toggle" aria-expanded={showReadiness} aria-controls="hk-shift-readiness"
        onClick={() => setShowReadiness(value => !value)}>Room readiness <ChevronDown size={18} aria-hidden="true" /></button>
      <div id="hk-shift-readiness" data-expanded={showReadiness}>{readiness}</div>
    </div>
  </>;
}
