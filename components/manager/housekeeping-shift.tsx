"use client";

import { ArrowRight, BedDouble, CalendarDays, CheckCircle2, ChevronDown, ClipboardCheck, ClipboardList, Clock3, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { queueTaskOrder } from "@/components/manager/housekeeping-queue-panel";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { RecordItem } from "@/lib/types";

type ShiftData = { rows: RecordItem[] | null; error: boolean };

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
    async function refresh() {
      try {
        const response = await fetchPublic("/api/resources/housekeeping_tasks", { cache: "no-store", signal: controller.signal });
        const { data: rows } = await readResponse(response);
        if (!response.ok || !Array.isArray(rows)) throw new Error("Room care unavailable");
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

  const tasks = data.rows?.filter(task => task.assigned_user_id === userId && task.status !== "cancelled");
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
  const priority = [...(inProgress ?? []), ...(pending ?? [])]
    .filter(task => task.task_type !== "inspection" && task.maintenance_blocked !== true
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
              const arrivalTime = typeof task.next_arrival_time === "string" && /^\d{2}:\d{2}/.test(task.next_arrival_time)
                ? task.next_arrival_time.slice(0, 5) : null;
              return <article className="hk-shift-next" key={String(task.id)}>
                <div className="hk-shift-room">
                  <span className="hk-shift-room-icon"><BedDouble size={20} aria-hidden="true" /></span>
                  <div><h3>{task.room_number ? `Room ${task.room_number}` : "Room-care task"}</h3><p>{task.room_floor != null && `Floor ${task.room_floor} · `}{type}</p></div>
                  {task.priority && task.priority !== "normal" ? <StatusBadge status={String(task.priority)} />
                    : active && <StatusBadge status="in_progress" />}
                </div>
                {index === 0 && task.next_arrival && <p className="hk-shift-arrival"><Clock3 size={14} aria-hidden="true" />{task.next_arrival === date ? "Arrival today" : `Arrival ${task.next_arrival}`}{arrivalTime ? ` · ${arrivalTime}` : ""}</p>}
                <button type="button" className={index === 0 ? "hk-shift-primary" : "hk-shift-link hk-shift-secondary"}
                  disabled={!active && startingTask !== null}
                  onClick={() => active ? onOpenTasks(String(task.room_number ?? "")) : void startTask(task)}>
                  {active ? "Continue cleaning" : startingTask === task.id ? "Starting…" : "Start cleaning"}<ArrowRight size={17} aria-hidden="true" />
                </button>
              </article>;
            }) : <p className="hk-shift-status">No assigned rooms are ready to work. Check Tasks for the full queue.</p>}
          </section>
        </>}
    </section>
    <div className="hk-shift-readiness">
      <button type="button" className="hk-readiness-toggle" aria-expanded={showReadiness} aria-controls="hk-shift-readiness"
        onClick={() => setShowReadiness(value => !value)}>Room readiness <ChevronDown size={18} aria-hidden="true" /></button>
      <div id="hk-shift-readiness" data-expanded={showReadiness}>{readiness}</div>
    </div>
  </>;
}
