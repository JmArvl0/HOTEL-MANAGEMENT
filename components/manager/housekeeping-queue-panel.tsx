"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { ArrowUpRight, BedDouble, Bell, CalendarClock, Check, ChevronDown, ClipboardCheck, Clock3, Flag, History, NotepadText, SlidersHorizontal, UserRound, UsersRound, UserRoundPlus, Wrench } from "lucide-react";
import { roomPhotosFor } from "@/lib/room-images";
import { Modal } from "@/components/ui/Modal";
import { CareSwitch, CareTasks, RoomSignal, careArrival, careDue, floorName, roomName, taskName, useCarePhone, type CareView } from "./housekeeping-views";
import { HavenSelect } from "@/components/ui/haven-select";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { roomChecklist } from "@/lib/room-checklist";
import { groupQueueTask as classifyTask, inspectionHint, inspectionWaitsForGuest, type QueueGroup } from "@/lib/housekeeping-queue";
import type { AssignmentSuggestion } from "@/lib/housekeeping-suggestions";
import { canHandOverHousekeeping } from "@/lib/permissions";
import type { RecordItem, Role } from "@/lib/types";
import WorkforcePanel from "@/components/manager/workforce-panel";
import "./housekeeping-queue.css";

const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });
const label = (value: unknown) => String(value ?? " ").replaceAll("_", " ");
const day = (value: unknown) => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : manilaDay.format(date);
};
const time = (value: unknown) => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
};

const priorityRank: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const openTaskStatuses = ["pending", "assigned", "deferred"];

// Keep the shared workload rules. In the worker's own view an urgent
// assignment also belongs in My tasks, ahead of unclaimed work.
export function groupQueueTask(item: RecordItem, userId: string, today: string): QueueGroup | null {
  const group = classifyTask(item, userId, today);
  return group === "needs_attention" && userId && item.assigned_user_id === userId ? "my_tasks" : group;
}

export const queueTaskOrder = (a: RecordItem, b: RecordItem): number =>
  (priorityRank[String(a.priority)] ?? 3) - (priorityRank[String(b.priority)] ?? 3)
  || String(a.next_arrival ?? "9999").localeCompare(String(b.next_arrival ?? "9999"))
  || String(a.next_arrival_time ?? "99:99").localeCompare(String(b.next_arrival_time ?? "99:99"))
  || String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));

export type CleaningDraft = Partial<Record<typeof roomChecklist[number]["key"], boolean>>;

type QueueProps = {
  role: Role;
  userId: string;
  items: RecordItem[];
  /** Unfiltered load for the summary snapshot; the queue below renders `items`. */
  allItems?: RecordItem[];
  search: string;
  setSearch: (value: string) => void;
  housekeepingAction: (item: RecordItem, action: "assign" | "start" | "complete" | "inspect" | "defer" | "maintenance", choice?: "passed" | "failed" | CleaningDraft) => void;
  coordinate: (item: RecordItem) => void;
  /** Moves a task to another worker: Housekeeping for its own tasks, the Manager and Owner for anyone's. */
  onHandOver?: (item: RecordItem) => void;
  /** Applies an advisory assignment suggestion through the audited assign route. Housekeeping self-assigns; Owner assigns the suggested teammate. */
  applySuggestion?: (suggestion: AssignmentSuggestion) => void;
  /** Advisory plan from /api/housekeeping/assignment-suggestions — the parent owns data fetching, this panel stays presentational. */
  suggestions?: AssignmentSuggestion[];
  /** Rooms Maintenance has blocked, the same count as the dashboard. Tasks cannot give it: a blocked room may have none open. */
  blockedRooms?: number;
  onViewMaintenance: (item: RecordItem) => void;
  onViewRoom: (item: RecordItem) => void;
  /** Open approved guest-service items routed to Housekeeping (parent's live badge metric) — display only; work happens in Guest Requests. */
  guestRequestOpen?: number;
  /** Navigates to the Guest Requests module. Rendered only for the housekeeping role. */
  onOpenGuestRequests?: () => void;
  onServiceOutcome?: (item: RecordItem, outcome: "service_declined" | "late_service") => void;
  onSetDnd?: (item: RecordItem) => void;
  stale?: boolean;
  onRefresh?: () => void;
};

function taskInfo(item: RecordItem, mine: string, today: string) {
  const group = groupQueueTask(item, mine, today);
  const active = group !== null && group !== "completed_today";
  const urgent = active && !item.maintenance_blocked && ["high", "urgent"].includes(String(item.priority));
  const due = active && day(item.next_arrival) === today;
  const working = item.status === "in_progress";
  const early = due && item.next_arrival_early === true;
  const rank = group === "my_tasks" ? (working ? 0 : 1) : !active ? 5 : group === "blocked" ? 4 : urgent ? 2 : 3;
  const held = group !== null && item.maintenance_blocked === true;
  return { group, urgent, due, working, rank, early, held };
}

export default function HousekeepingQueuePanel(props: QueueProps) {
  const { role, userId, items, allItems = items, search, setSearch, applySuggestion, suggestions = [],
    guestRequestOpen = 0, blockedRooms, onOpenGuestRequests, stale = false, onRefresh } = props;
  const mobile = useCarePhone();
  const [selectedView,setView] = useState<CareView | null>(null);
  const view = selectedView ?? (mobile ? "focus" : "split");
  const [plan,setPlan] = useState(false);
  const canCoordinate = role === "manager";
  const [workType, setWorkType] = useState("all");
  const [workStatus, setWorkStatus] = useState("all");
  const [floor, setFloor] = useState("all");
  const [queue, setQueue] = useState("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, CleaningDraft>>({});
  const today = manilaDay.format(new Date());
  const mine = role === "housekeeping" ? userId : "";
  const canHousekeep = role === "housekeeping";
  // Advisory assignment plan — Housekeeping sees it to claim, Manager to
  // coordinate, Owner to assign. Front Desk keeps its read-only queue.
  const canSeeSuggestions = ["housekeeping", "manager", "owner"].includes(role);
  const canApplySuggestion = canHousekeep || role === "owner";

  const liveSuggestions = useMemo(() => {
    if (!canSeeSuggestions || !suggestions.length) return [];
    const open = new Set(items.filter(item => !item.assigned_user_id && !item.assignee && openTaskStatuses.includes(String(item.status))).map(item => item.id));
    return suggestions.filter(entry => open.has(entry.taskId));
  }, [canSeeSuggestions, suggestions, items]);
  const taskTypes = useMemo(() => Array.from(new Set(allItems.map((item) => String(item.task_type ?? "")).filter(Boolean))).sort(), [allItems]);
  const workStatuses = useMemo(() => Array.from(new Set(allItems.map((item) => String(item.status ?? "")).filter(Boolean))).sort(), [allItems]);
  const floors = useMemo(() => [...new Set(allItems.flatMap(item => item.room_floor == null ? [] : [String(item.room_floor).trim()]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true })), [allItems]);

  // All cards and menu counts share the same classification. Search is applied by the parent.
  const workload = useMemo(() => {
    const byId = new Map(allItems.map(item => [item.id, taskInfo(item, mine, today)]));
    const tasks = [...byId.values()].filter(info => info.group !== null);
    const choices = [
      { value: "all", label: "All tasks", matches: () => true },
      ...(canHousekeep ? [{ value: "my_tasks", label: "My tasks", matches: (t: ReturnType<typeof taskInfo>) => t.group === "my_tasks" }] : []),
      { value: "urgent", label: "Urgent", matches: t => t.urgent },
      { value: "due", label: "Arrivals due", matches: t => t.due },
      { value: "working", label: "In progress", matches: t => t.working },
      { value: "inspection", label: "Inspections", matches: t => t.group === "waiting_inspection" },
      { value: "attention", label: "Needs attention", matches: t => t.group === "needs_attention" },
      { value: "blocked", label: "Maintenance holds", matches: t => t.held },
      { value: "completed", label: "Completed today", matches: t => t.group === "completed_today" },
    ] satisfies { value: string; label: string; matches: (t: ReturnType<typeof taskInfo>) => boolean }[];
    const totals = Object.fromEntries(choices.map(option => [option.value, tasks.filter(option.matches).length]));
    const options = choices.map(option => ({ ...option, label: `${option.label} (${totals[option.value]})` }));
    const guestHeld = allItems.filter(item => byId.get(item.id)?.group === "waiting_inspection" && inspectionWaitsForGuest(item.room_status)).length;
    return { options, totals, byId, guestHeld, early: tasks.filter(task => task.early).length };
  }, [allItems, mine, today, canHousekeep]);
  const rows = useMemo(() => {
    const { options, byId } = workload;
    const active = options.find(option => option.value === queue) ?? options[0];
    return items.filter(item => {
      const info = byId.get(item.id);
      return info?.group && active.matches(info)
        && (floor === "all" || String(item.room_floor).trim() === floor)
        && (workType === "all" || item.task_type === workType)
        && (workStatus === "all" || item.status === workStatus);
    }).sort((a, b) => byId.get(a.id)!.rank - byId.get(b.id)!.rank || queueTaskOrder(a, b));
  }, [items, workload, queue, floor, workType, workStatus]);
  const { totals, options } = workload;
  const advanced = workType !== "all" || workStatus !== "all" || floor !== "all";
  const showGuestStrip = canHousekeep && onOpenGuestRequests;
  const filtered = search || queue !== "all" || advanced;
  function clear() {
    setSearch(""); setQueue("all"); setFloor("all"); setWorkType("all"); setWorkStatus("all");
  }
  const filters = <>
    {floors.length > 0 && <div className="haven-filter"><HavenSelect value={floor} onChange={setFloor} ariaLabel="Filter by floor" options={[{ value: "all", label: "All floors" }, ...floors.map(value => ({ value: String(value), label: `Floor ${value}` }))]} /></div>}
    <div className="haven-filter"><HavenSelect value={workType} onChange={setWorkType} ariaLabel="Filter by work type" options={[{ value: "all", label: "All work types" }, ...taskTypes.map((type) => ({ value: type, label: label(type) }))]} /></div>
    <div className="haven-filter"><HavenSelect value={workStatus} onChange={setWorkStatus} ariaLabel="Filter by task status" options={[{ value: "all", label: "All task statuses" }, ...workStatuses.map((status) => ({ value: status, label: label(status) }))]} /></div>
  </>;
  return <div className="care-surface care-workspace">
    <header className="care-heading">
      <div><h1>{canHousekeep ? "Tasks" : "Housekeeping"}</h1>
        <p>{blockedRooms !== undefined && (mobile ? `${blockedRooms} on hold · ` : `${blockedRooms} ${blockedRooms === 1 ? "room" : "rooms"} on maintenance hold · `)}{totals.completed} completed today</p>
      </div>
      <CareSwitch value={view} onChange={setView}/>
    </header>
    {stale && <div role="status" className="care-warning">Refresh failed. Showing the last loaded tasks.
      {onRefresh && <button type="button" className="care-btn" onClick={onRefresh}>Refresh tasks</button>}</div>}
    <div className="care-tools">
      {(!mobile || filtersOpen) && <div className="care-summary" role="group" aria-label="Housekeeping summary">
        {[
          { value: "urgent", title: "Urgent", hint: "High and urgent priority" },
          { value: "due", title: "Arrivals due", hint: workload.early ? `${workload.early} with early arrivals` : "Today’s arrivals" },
          { value: "working", title: "In progress", hint: "Work underway" },
          { value: "inspection", title: "Inspections", hint: inspectionHint(workload.guestHeld, "Waiting for the Manager") },
        ].map(({value, title, hint}) => <button type="button" key={value} aria-pressed={queue === value}
          title={hint} onClick={() => setQueue(queue === value ? "all" : value)}>
          <span>{title}</span><b>{totals[value]}</b>
        </button>)}
      </div>}
      <div className="care-find">
        <HavenSearchInput value={search} onValueChange={setSearch} label="Search the room-care queue" placeholder="Room, attendant or task" />
        {(!mobile || filtersOpen || queue !== "all") && <HavenSelect value={queue} onChange={setQueue} ariaLabel="Room care filter" options={options} />}
        <button type="button" className="care-btn" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
          <SlidersHorizontal size={16}/>Filters{advanced && " (active)"}
        </button>
      </div>
      {filtersOpen && <div className="care-filters">{filters}</div>}
    </div>
    <div className="care-strip">
      {(!mobile || filtered) && <span role="status">{rows.length} of {totals.all} tasks</span>}
      {filtered && <button type="button" className="care-link" onClick={clear}>Clear filters</button>}
      {liveSuggestions.length > 0 && <button type="button" className="care-link" onClick={() => setPlan(true)}><UserRoundPlus size={16}/>{mobile ? "Suggestions" : "Suggested assignments"} ({liveSuggestions.length})</button>}
      {showGuestStrip && <section aria-label="Guest service requests"><button type="button" className="care-link" aria-label="Open Guest Requests" onClick={onOpenGuestRequests}>
        <Bell size={16}/>Guest requests · {guestRequestOpen}{!mobile && " open"}</button></section>}
    </div>
    {!rows.length && <div className="care-empty"><BedDouble size={26}/><h3>{search || advanced || queue !== "all" ? "No matching tasks" : "No current room work"}</h3></div>}
    <CareTasks view={view} mobile={mobile} rows={rows} today={today}>
      {(item, dialog) => <RoomHandoff item={item} dialog={dialog} today={today} controls={props} draft={drafts[item.id] ?? {}}
        onCheck={(key, checked) => setDrafts(prev => ({ ...prev, [item.id]: { ...prev[item.id], [key]: checked } }))} />}
    </CareTasks>
    {plan && <Modal isOpen title="Suggested assignments" className="care-sheet" onClose={() => setPlan(false)}>
      <div className="care-surface care-plan">
        <p>Review the workload first. Nothing is assigned automatically.</p>
        {!liveSuggestions.length && <p role="status">No open suggestions.</p>}
        {liveSuggestions.map(suggestion => <article key={suggestion.taskId}>
          <div><strong>Room {suggestion.roomNumber} · {label(suggestion.taskType)}</strong>
            <p>{suggestion.priority} priority · {suggestion.staffName}</p>
            <small>{suggestion.reason}</small>
          </div>
          {canApplySuggestion && applySuggestion && <button className="care-btn" onClick={() => { setPlan(false); applySuggestion(suggestion); }}>{canHousekeep ? "Assign to me" : `Assign to ${suggestion.staffName}`}</button>}
          {canCoordinate && <button type="button" className="care-btn" onClick={() => {
            const item = items.find(i => i.id === suggestion.taskId);
            if (item) { setPlan(false); props.coordinate(item); }
          }}>Update impact</button>}
        </article>)}
      </div>
    </Modal>}
    <details className="care-staff"><summary><UsersRound size={18}/>Workforce availability</summary><WorkforcePanel compact /></details>
  </div>;
}

function RoomHandoff({ item, today, controls, draft, onCheck, dialog }: {
  dialog: boolean;
  item: RecordItem;
  today: string;
  controls: QueueProps;
  draft: CleaningDraft;
  onCheck: (key: keyof CleaningDraft, checked: boolean) => void;
}) {
  const { role, userId, housekeepingAction, coordinate, onHandOver, onViewRoom, onViewMaintenance, onServiceOutcome, onSetDnd } = controls;
  const canHousekeep = role === "housekeeping";
  const canCoordinate = role === "manager";
  const status = String(item.status);
  const type = String(item.task_type);
  const assignedElsewhere = Boolean(item.assigned_user_id) && item.assigned_user_id !== userId;
  const canWork = canHousekeep && !assignedElsewhere;
  const canMove = onHandOver && canHandOverHousekeeping(role) && Boolean(item.assigned_user_id) && !(canHousekeep && assignedElsewhere)
    && item.task_type !== "inspection" && ["assigned", "deferred", "in_progress"].includes(String(item.status));
  const stayServiceTask = ["stayover_cleaning", "guest_request"].includes(type);
  const inspection = String(item.inspection_status ?? "none").replace("not_required", "none");
  const maintenanceHold = item.maintenance_blocked === true;
  const dndHold = item.dnd_active === true;
  const completed = String(item.status) === "completed";
  const ready = completed && !maintenanceHold && !dndHold && ["passed", "none"].includes(inspection)
    && String(item.room_housekeeping) === "clean" && String(item.room_status) === "available";
  const state = maintenanceHold ? { label: "Maintenance hold", title: "Repair blocks room release", detail: "Check the work order with Maintenance.", owner: "Maintenance", tone: "hold" }
    : dndHold ? { label: "Do Not Disturb", title: "Guest privacy hold", detail: "Wait for the service instruction to clear before continuing room care.", owner: "Front Desk", tone: "hold" }
    : inspection === "failed" ? { label: "Reclean required", title: "Inspection failed", detail: "Clean again before the Manager reinspects.", owner: "Housekeeping", tone: "watch" }
    : inspection === "pending" ? { label: "Inspection needed", title: canCoordinate ? "Inspect before release" : "Waiting for the Manager", detail: canCoordinate ? "Pass the inspection or record a reason for another clean." : "Keep the room off the arrival list until it passes.", owner: "Manager", tone: "watch" }
    : ready ? { label: "Ready", title: "Ready for Front Desk", detail: "", owner: "Front Desk", tone: "ready" }
    : completed ? { label: "Task complete", title: "Room care recorded", detail: "Check the room state before assigning an arrival.", owner: "Housekeeping", tone: "pending" }
    : status === "in_progress" ? { label: "In progress", title: type === "guest_request" ? "Guest request" : "Cleaning in progress", detail: type === "guest_request" ? "Complete the request when it is delivered." : "", owner: "Housekeeping", tone: "pending" }
    : { label: label(status), title: openTaskStatuses.includes(status) && type === "checkout_cleaning" ? "Turnover cleaning" : label(type), detail: "Check service notes before starting this task.", owner: "Housekeeping", tone: "pending" };
  // Only a room that is waiting for the Manager, or was inspected, has the inspection step.
  const steps = ["pending", "passed"].includes(inspection) ? ["Pending", "Cleaning", "Inspection", "Ready"] : ["Pending", "Cleaning", "Ready"];
  const progress = ready ? steps.length + 1 : inspection === "passed" ? 4 : completed || inspection === "pending" ? 3 : status === "in_progress" ? 2 : 1;
  const events: { date: unknown; text: string }[] = [];
  if (item.inspected_at) events.push({ date: item.inspected_at, text: `Inspection ${inspection}` });
  if (item.completed_at) events.push({ date: item.completed_at, text: type === "guest_request" ? "Request completed" : "Cleaning completed" });
  if (item.started_at) events.push({ date: item.started_at, text: type === "guest_request" ? "Request started" : "Cleaning started" });
  if (item.created_at) events.push({ date: item.created_at, text: "Room-care task opened" });
  if (item.deferred_at) events.push({ date: item.deferred_at, text: "Service deferred" });
  if (item.service_outcome_at) events.push({ date: item.service_outcome_at, text: label(item.service_outcome) });
  events.sort((a,b) => Date.parse(String(b.date)) - Date.parse(String(a.date)));
  const checklist = canWork && type !== "guest_request" && type !== "inspection" && !completed && !maintenanceHold && !dndHold;
  const checked = roomChecklist.filter(field => draft[field.key]).length;
  const checks = checklist && <fieldset className="care-checklist">
    <legend>Cleaning checklist <span aria-live="polite">{checked} of {roomChecklist.length}</span></legend>
    {roomChecklist.map(({ key, label }) => <label key={key}>
      <input type="checkbox" checked={Boolean(draft[key])} disabled={status !== "in_progress"} onChange={event => onCheck(key, event.target.checked)} />
      {label}
    </label>)}
  </fieldset>;
  const roomType = String(item.room_type ?? "");
  const photo = roomType && roomPhotosFor(undefined, roomType, { localSamples: true })[0];
  const due = careDue(item);
  const arrives = careArrival(item, today);
  const att = canHousekeep && item.assigned_user_id === userId ? "You" : String(item.assigned_to || item.assignee || "Unassigned");
  const waitForGuest = inspectionWaitsForGuest(item.room_status);
  const hasStep = ["checkout_cleaning", "maintenance_cleanup", "inspection", "reclean"].includes(type) && !maintenanceHold && !dndHold && inspection !== "failed" && (!completed || ready || inspection === "pending");
  const task = String(item.task || "").trim();
  const notes = String(item.notes || "").trim();
  const genericTask = type === "checkout_cleaning" && /^(turnover|checkout) clean(ing)?$/i.test(task);
  const showTask = task && !genericTask && task.toLowerCase() !== taskName(item).toLowerCase() && task !== notes;
  const history = <details key={item.id} className="care-history">
    <summary><History size={16}/>Recorded activity</summary>
    <div className="care-state">
      {genericTask && <span>{task}</span>}
      {item.room_housekeeping && <span>Room state · {label(item.room_housekeeping)}</span>}
      <span>Task · {label(status)}</span>
      {inspection !== "none" && <span>Inspection · {label(inspection)}</span>}
      <span>Team · {state.owner}</span>
      {item.dnd_active && !!item.dnd_set_at && <span>Do Not Disturb · {time(item.dnd_set_at)}</span>}
    </div>
    <ol>{events.map(event => <li key={event.text}>{time(event.date) ?? label(event.date)} · {event.text}</li>)}</ol>
  </details>;
  return <section className="care-detail" aria-label="Selected room handoff">
    <div className="care-context">
      <header className="care-header">
        <div>
          {!dialog && <div className="care-name"><h2 tabIndex={-1}>{roomName(item)}</h2>
            {ready ? <span className="care-signal" data-tone="green"><Check size={15}/>Ready</span> : <RoomSignal item={item}/>}
          </div>}
          <p>{[roomType, item.room_floor != null && floorName(item)].filter(Boolean).join(" · ")}</p>
          {!!item.room_id && <button type="button" className="care-link" onClick={() => onViewRoom(item)}>Room Details <ArrowUpRight size={16}/></button>}
        </div>
        {photo && <figure><Image src={photo} width={240} height={130} alt="" unoptimized/><figcaption>Illustrative photo</figcaption></figure>}
      </header>
      <dl className="care-facts">
        <div><dt>{due ? <Clock3 size={15}/> : <Flag size={15}/>}{due ? "Due by" : "Priority"}</dt><dd>{due || label(item.priority || "normal")}</dd></div>
        <div><dt><CalendarClock size={15}/>{item.next_arrival_early ? "Early arrival" : "Next arrival"}</dt><dd>{arrives || "None scheduled"}</dd></div>
        <div><dt><UserRound size={15}/>Attendant</dt><dd>{att}</dd></div>
      </dl>
    </div>
    <section className="care-work" aria-label="Room readiness">
      <div className="care-work-title"><h3>{taskName(item)}</h3>{due && <span>{label(item.priority || "normal")} priority</span>}</div>
      {Boolean(item.priority_reason) && <p>Queue priority · {String(item.priority_reason)}</p>}
      {showTask && <p>{task}</p>}
      {notes && notes !== "Created from authoritative Guest Request" && <p className="care-note"><NotepadText size={17}/>{notes}</p>}
      {(maintenanceHold || dndHold || completed || inspection === "pending" || inspection === "failed" || type === "guest_request" && status === "in_progress") &&
        <div className="care-notice" data-tone={state.tone}>
          <ClipboardCheck size={19}/><div><strong>{state.title}</strong>
          {state.detail && <p>{state.detail}</p>}
          {inspection === "failed" && !!item.inspection_reason && <p>{String(item.inspection_reason)}</p>}
          {inspection === "pending" && waitForGuest && <p>Wait until the room is vacant before inspecting.</p>}
          {maintenanceHold && dndHold && <p>Do Not Disturb is active.</p>}
          </div>
        </div>}
      {!!item.service_outcome && <p>Service outcome · {label(item.service_outcome)}{item.service_outcome_note ? ` · ${item.service_outcome_note}` : ""}</p>}
      {status === "deferred" && !!item.deferred_reason && <p>Deferred · {String(item.deferred_reason)}</p>}
      {status === "in_progress" ? checks : checks && <details key={item.id + "-checks"} className="care-preview">
        <summary>Preview cleaning checklist</summary>{checks}
      </details>}
      {hasStep && <ol className="care-progress" aria-label="Room turnover progress">
        {steps.map((step, index) => <li key={step} aria-current={index + 1 === progress ? "step" : undefined}
          data-state={index + 1 < progress ? "done" : index + 1 === progress ? "current" : "upcoming"}>
          {index + 1 < progress && <Check size={14} aria-label="Completed" />}{step}
        </li>)}
      </ol>}
      {canHousekeep && assignedElsewhere && !completed && <p>Assigned to another Housekeeping worker</p>}
      {!canHousekeep && !canCoordinate && !canMove && <p>View only</p>}
      {history}
      <div className="care-actions">
        {canCoordinate && inspection === "pending" && !waitForGuest && <>
          {!maintenanceHold && <button type="button" className="care-btn main" onClick={() => housekeepingAction(item, "inspect", "passed")}>Pass inspection</button>}
          <button type="button" className="care-btn" onClick={() => housekeepingAction(item, "inspect", "failed")}>Fail / reclean</button>
        </>}
        {canWork && status === "in_progress" && type !== "inspection" && <button type="button" className="care-btn main" onClick={() => housekeepingAction(item, "complete", checklist ? draft : undefined)}>{type === "guest_request" ? "Complete request" : "Complete cleaning"}</button>}
        {canWork && openTaskStatuses.includes(status) && type !== "inspection" && !(dndHold && type === "stayover_cleaning") && <button type="button" className="care-btn main" onClick={() => housekeepingAction(item, "start")}>{type === "guest_request" ? "Start request" : "Start cleaning"}</button>}
        {canWork && openTaskStatuses.includes(status) && type !== "inspection" && !item.assigned_user_id && <button type="button" className="care-btn" onClick={() => housekeepingAction(item, "assign")}>Claim</button>}
        {canMove && <button type="button" className="care-btn" onClick={() => onHandOver(item)}>{canHousekeep ? "Hand over" : "Reassign"}</button>}
        {canHousekeep && status !== "cancelled" && <button type="button" className="care-btn" onClick={() => housekeepingAction(item, "maintenance")}><Wrench size={16}/>Report issue</button>}
        {maintenanceHold && <button type="button" className="care-btn" onClick={() => onViewMaintenance(item)}>View work order</button>}
        {canCoordinate && !completed && inspection !== "pending" && <button type="button" className="care-btn main" onClick={() => coordinate(item)}>Update impact</button>}
        {canWork && stayServiceTask && openTaskStatuses.includes(status) && ((!dndHold && item.active_reservation_id && onSetDnd) || (!item.service_outcome && onServiceOutcome)) &&
          <details className="care-service" key={item.id}><summary className="care-btn">Service options <ChevronDown size={16}/></summary>
            <div>
              {!dndHold && item.active_reservation_id && onSetDnd && <button type="button" className="care-btn" onClick={() => onSetDnd(item)}>Set DND</button>}
              {!item.service_outcome && onServiceOutcome && <>
                <button type="button" className="care-btn" onClick={() => onServiceOutcome(item, "service_declined")}>Guest declined</button>
                <button type="button" className="care-btn" onClick={() => onServiceOutcome(item, "late_service")}>Mark late</button>
              </>}
            </div>
          </details>}
        {canWork && status === "in_progress" && stayServiceTask && <button type="button" className="care-btn" onClick={() => housekeepingAction(item, "defer")}>Defer</button>}
      </div>
    </section>
  </section>;
}
