"use client";

import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  AlarmClock, ArrowUpRight, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  CircleAlert, Clock3, Layers, ListChecks, MoonStar, PanelsTopLeft, PanelLeft,
  ShieldCheck, Brush, UserRound, Wrench,
} from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { paginateTableRows, TablePagination } from "@/components/ui/table-pagination";
import { clockText, hotelDay, timeOf } from "@/lib/shift-time";
import { homeTime } from "@/lib/housekeeping-home";
import { isAwaitingInspection } from "@/lib/housekeeping-queue";
import type { RecordItem } from "@/lib/types";
import "./housekeeping-views.css";

const modes = [
  { value: "split", label: "Split", icon: PanelLeft },
  { value: "floors", label: "Floors", icon: Layers },
  { value: "focus", label: "Focus", icon: PanelsTopLeft },
] as const;
export type CareView = typeof modes[number]["value"];

const phone = () => typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 760px)") : null;
function observePhone(change: () => void) {
  const mq = phone();
  mq?.addEventListener?.("change", change);
  return () => mq?.removeEventListener?.("change", change);
}
export function useCarePhone() {
  return useSyncExternalStore(observePhone, () => phone()?.matches ?? false, () => false);
}

export function CareSwitch({ value, onChange, floors = true }: {
  value: CareView; onChange: (value: CareView) => void; floors?: boolean;
}) {
  return <div className="care-switch" role="group" aria-label="Housekeeping layout">
    {modes.filter(mode => floors || mode.value !== "floors").map(({ value: key, label, icon: Icon }) =>
      <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>
        <Icon size={17} aria-hidden />{label}
      </button>)}
  </div>;
}

const shortDay = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
const numberOrder = new Intl.Collator("en", { numeric: true });
export const roomName = (item: RecordItem) => item.room_number != null && String(item.room_number).trim()
  ? "Room " + item.room_number : "No room assigned";
export const taskName = (item: RecordItem) => String(item.task_type || item.task || "Room care").replaceAll("_", " ");
export const floorName = (item: RecordItem) => item.room_floor == null || !String(item.room_floor).trim()
  ? "No floor set" : "Floor " + item.room_floor;
export function careArrival(item: RecordItem, today: string) {
  const value = new Date(String(item.next_arrival));
  if (!item.next_arrival || !Number.isFinite(value.getTime())) return null;
  const at = timeOf(item.next_arrival_time);
  const date = hotelDay(value) === today ? (at ? "" : "Today") : shortDay.format(value);
  return [date, at && clockText(at, value)].filter(Boolean).join(" · ");
}
export function careDue(item: RecordItem) {
  const due = item.service_due_at || item.due;
  if (!due || item.status === "completed") return null;
  const raw = String(due).trim();
  if (/^\d{4}-\d\d-\d\d$/.test(raw) && Number.isFinite(Date.parse(raw))) return shortDay.format(new Date(raw));
  const at = timeOf(raw);
  if (at) return clockText(at, new Date());
  return /^\d{4}-\d\d-\d\dT/.test(raw) ? homeTime(raw, new Date()) : raw;
}

export function RoomSignal({ item }: { item: RecordItem }) {
  const status = String(item.status);
  const [text, Icon, tone] = item.maintenance_blocked ? ["Maintenance hold", Wrench, "red"] as const
    : item.dnd_active ? ["Do Not Disturb", MoonStar, "amber"] as const
    : item.overdue === true ? ["Overdue", AlarmClock, "red"] as const
    : isAwaitingInspection(item) ? ["Inspection", ShieldCheck, "purple"] as const
    : item.inspection_status === "failed" ? ["Reclean required", CircleAlert, "amber"] as const
    : status === "completed" ? ["Completed", CheckCircle2, "green"] as const
    : item.priority === "urgent" ? ["Urgent", AlarmClock, "red"] as const
    : status === "in_progress" ? ["In progress", Brush, "blue"] as const
    : status === "deferred" ? ["Deferred", Clock3, "amber"] as const
    : item.priority === "high" ? ["High priority", CircleAlert, "amber"] as const
    : item.assignment_unknown ? [status === "assigned" ? "Assigned" : "Pending", ListChecks, "quiet"] as const
    : !item.assigned_user_id && status !== "assigned" ? ["Unassigned", UserRound, "quiet"] as const
    : ["Assigned", ListChecks, "quiet"] as const;
  return <span className="care-signal" data-tone={tone}><Icon size={15} aria-hidden />{text}</span>;
}

type RowProps = { grouped?: boolean; item: RecordItem; today: string; selected: boolean; onSelect: (id: string) => void };
function TaskRow({ item, today, selected, onSelect, grouped }: RowProps) {
  const arrival = careArrival(item, today);
  const due = careDue(item);
  const who = item.assigned_user_id && item.assigned_to ? String(item.assigned_to) : grouped ? null : floorName(item);
  return <button type="button" className="care-task" aria-current={selected || undefined} onClick={() => onSelect(item.id)}>
    <strong>{roomName(item)}</strong>
    <RoomSignal item={item}/>
    {due && <span className="care-due">Due {due}</span>}
    <span className="care-type">{taskName(item)}</span>
    {(arrival || who) && <span className="care-for">{arrival ? (item.next_arrival_early ? "Early arrival " : "Arrival ") + arrival : who}</span>}
  </button>;
}

function Floors({ rows, ...rest }: { rows: RecordItem[] } & Omit<RowProps, "item" | "selected"> & { id: string }) {
  const levels = new Map<string, RecordItem[]>();
  for (const item of rows) {
    const name = floorName(item);
    const group = levels.get(name) ?? [];
    group.push(item);
    levels.set(name, group);
  }
  return <div className="care-levels">{Array.from(levels.keys()).sort(numberOrder.compare).map(name => {
    const tasks = levels.get(name)!;
    return <details open key={name} className="care-floor">
      <summary><Layers size={17} aria-hidden />{name}<span>{tasks.length} {tasks.length === 1 ? "task" : "tasks"}</span><ChevronDown size={17} aria-hidden /></summary>
      <div>{tasks.sort((a,b) => numberOrder.compare(roomName(a), roomName(b))).map(item =>
        <TaskRow grouped key={item.id} {...rest} item={item} selected={rest.id === item.id} />)}</div>
    </details>;
  })}</div>;
}

const taskLabel = (item: RecordItem) => roomName(item) + " · " + taskName(item);
export function CareTasks({ rows, today, view, mobile, children }: {
  rows: RecordItem[]; today: string; view: CareView; mobile: boolean;
  children: (item: RecordItem, dialog: boolean) => ReactNode;
}) {
  const [id, setId] = useState("");
  const [opened, setOpened] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const index = Math.max(0, rows.findIndex(item => item.id === id));
  const current = rows[index];
  // Pin the first selection as well. A poll must not swap tasks under a worker's hand.
  if (current && current.id !== id) setId(current.id);
  const popup = view === "floors" || (mobile && view === "split");
  if (opened && (!popup || opened !== current?.id)) setOpened(null);
  if (!current) return null;
  const page = paginateTableRows(rows, Math.floor(index / 5) + 1, 5);
  function select(next: string) {
    setId(next);
    if (popup) setOpened(next);
    else if (view === "focus" || (container.current && container.current.clientWidth < 760)) requestAnimationFrame(() => {
      container.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
      container.current?.scrollIntoView?.({ block: "start" });
    });
  }
  const start = Math.floor(index / 50) * 50;
  const choices = rows.slice(start, start + 50).map(row => ({ value: row.id, label: taskLabel(row) }));
  if (start) choices.unshift({ value: rows[start - 1].id, label: "Earlier tasks" });
  if (rows[start + 50]) choices.push({ value: rows[start + 50].id, label: "More tasks" });
  const jump = <nav className="care-jump" aria-label="Browse tasks">
    <button type="button" className="care-btn" aria-label="Previous task" disabled={!index} onClick={() => select(rows[index - 1].id)}><ChevronLeft size={18}/></button>
    <HavenSelect value={current.id} ariaLabel="Jump to task" options={choices} onChange={select}/>
    <button type="button" className="care-btn" aria-label="Next task" disabled={!rows[index + 1]} onClick={() => select(rows[index + 1].id)}><ChevronRight size={18}/></button>
  </nav>;
  const row = (item: RecordItem) => <TaskRow item={item} key={item.id} today={today} selected={!popup && item.id === current.id} onSelect={select}/>;
  const next = rows.slice(index+1,index+4);
  return <div className={"care-layout care-" + view} ref={container}>
    {view === "split" && <section className="care-queue" aria-label="Room care queue">
      <h2>Room care queue</h2>
      {page.rows.map(row)}
      <TablePagination {...page} noun="tasks" onPageChange={n => setId(rows[(n - 1)*5].id)} />
    </section>}
    {view === "floors" && <Floors rows={rows} id={current.id} today={today} onSelect={select} />}
    {!popup && <div className="care-reading">
      {view === "focus" && jump}
      {children(current, false)}
      {view === "split" && rows.length > 1 && jump}
      {view === "focus" && next.length > 0 && <section className="care-next"><h3>Up next <ArrowUpRight size={17} aria-hidden/></h3>
        <div>{next.map(row)}</div></section>}
    </div>}
    {popup && opened === current.id && <Modal isOpen className="care-sheet" size="lg" title={roomName(current)}
      titleSuffix={<RoomSignal item={current}/>} onClose={() => setOpened(null)} confirmDiscard={false}>
      <div className="care-surface">{children(current, true)}</div>
    </Modal>}
  </div>;
}
