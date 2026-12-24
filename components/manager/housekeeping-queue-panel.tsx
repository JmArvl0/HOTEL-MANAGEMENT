"use client";

import { useMemo, useState } from "react";
import { BedDouble, Bell, BellRing, CalendarClock, Check, ClipboardCheck, ClipboardList, Clock3, Flag, Sparkles, SlidersHorizontal, UserRound, Wand2 } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenSelect } from "@/components/ui/haven-select";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { groupQueueTask as classifyTask, inspectionHint, inspectionWaitsForGuest, type QueueGroup } from "@/lib/housekeeping-queue";
import type { AssignmentSuggestion } from "@/lib/housekeeping-suggestions";
import { canHandOverHousekeeping } from "@/lib/permissions";
import type { RecordItem, Role } from "@/lib/types";
import WorkforcePanel from "@/components/manager/workforce-panel";
import "./housekeeping-queue.css";
import { InboxEntry, StaffInbox } from "./staff-inbox";

const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });
const manilaDate = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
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

export const roomChecklist = [
  { key: "bed_and_linen", label: "Bed made with clean linen" },
  { key: "bathroom", label: "Bathroom clean" },
  { key: "trash", label: "Trash removed" },
  { key: "amenities", label: "Towels and amenities restocked" },
] as const;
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

function arrival(item: RecordItem, today: string) {
  const key = day(item.next_arrival);
  if (!key) return "No arrival scheduled";
  const at = typeof item.next_arrival_time === "string" && /^([01]\d|2[0-3]):[0-5]\d/.test(item.next_arrival_time) ? item.next_arrival_time.slice(0, 5) : "";
  const date = key === today ? "today" : manilaDate.format(new Date(String(item.next_arrival)));
  return `Arrival ${date}${at ? " · " + at : ""}`;
}

const taskLabel = (item: RecordItem) => `Room ${label(item.room_number)} · ${label(item.task_type)}`;
function taskSignal(item: RecordItem) {
  if (item.maintenance_blocked) return { status: "maintenance", label: "Maintenance hold" };
  if (item.dnd_active) return { status: "pending", label: "Do Not Disturb" };
  if (item.inspection_status === "pending") return { status: "pending", label: "Inspection" };
  if (item.inspection_status === "failed") return { status: "failed", label: "Reclean" };
  if (item.status !== "completed" && ["high", "urgent"].includes(String(item.priority))) return { status: "urgent", label: "Urgent" };
  return { status: String(item.status), label: label(item.status).replace(/^./, first => first.toUpperCase()) };
}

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
  const floors = useMemo(() => [...new Set(allItems.flatMap(item => item.room_floor == null ? [] : [Number(item.room_floor)]))].sort((a, b) => a - b), [allItems]);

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
        && (floor === "all" || String(item.room_floor) === floor)
        && (workType === "all" || item.task_type === workType)
        && (workStatus === "all" || item.status === workStatus);
    }).sort((a, b) => byId.get(a.id)!.rank - byId.get(b.id)!.rank || queueTaskOrder(a, b));
  }, [items, workload, queue, floor, workType, workStatus]);
  const { totals, options } = workload;
  const advanced = workType !== "all" || workStatus !== "all" || floor !== "all";
  const showGuestStrip = canHousekeep && onOpenGuestRequests;
  function clear() {
    setSearch(""); setQueue("all"); setFloor("all"); setWorkType("all"); setWorkStatus("all");
  }
  const filters = <>
    {floors.length > 0 && <div className="haven-filter"><HavenSelect value={floor} onChange={setFloor} ariaLabel="Filter by floor" options={[{ value: "all", label: "All floors" }, ...floors.map(value => ({ value: String(value), label: `Floor ${value}` }))]} /></div>}
    <div className="haven-filter"><HavenSelect value={workType} onChange={setWorkType} ariaLabel="Filter by work type" options={[{ value: "all", label: "All work types" }, ...taskTypes.map((type) => ({ value: type, label: label(type) }))]} /></div>
    <div className="haven-filter"><HavenSelect value={workStatus} onChange={setWorkStatus} ariaLabel="Filter by task status" options={[{ value: "all", label: "All task statuses" }, ...workStatuses.map((status) => ({ value: status, label: label(status) }))]} /></div>
  </>;
  return <div className="si-workspace room-care">
    <header className="si-title">
      <div><small>Hotel operations</small><h1>{canHousekeep ? "Tasks" : "Housekeeping"}</h1></div>
      <span className="si-result">{blockedRooms !== undefined && `${blockedRooms} ${blockedRooms === 1 ? "room" : "rooms"} on maintenance hold · `}{totals.completed} completed today</span>
    </header>
    {stale && <div role="status" className="hk-shift-status">Couldn’t refresh this queue. The tasks shown are from the last successful load. {onRefresh && <button type="button" onClick={onRefresh}>Refresh tasks</button>}</div>}
    <ModuleSummaryCards layout="workload" ariaLabel="Housekeeping summary" activeQueue={queue}
      onSelect={value => setQueue(queue === value ? "all" : value)} cards={[
        { label: "Urgent", queue: "urgent", value: totals.urgent, hint: "High and urgent priority", icon: BellRing, tone: "attention" },
        { label: "Arrivals due", queue: "due", value: totals.due, hint: workload.early ? `${workload.early} with early arrivals` : "Tasks for today’s arrivals", icon: CalendarClock, tone: "today" },
        { label: "In progress", queue: "working", value: totals.working, hint: "Cleaning underway", icon: Sparkles, tone: "active" },
        { label: "Inspections", queue: "inspection", value: totals.inspection, hint: inspectionHint(workload.guestHeld, "Waiting for the Manager"), icon: ClipboardCheck, tone: "done" },
      ]} />
    <div className="si-tools">
      <HavenSearchInput value={search} onValueChange={setSearch} label="Search the room-care queue" placeholder="Room, attendant or task" />
      <HavenSelect value={queue} onChange={setQueue} ariaLabel="Room care filter" options={options} />
      <button type="button" className="si-button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
        <SlidersHorizontal size={15} />Filters{advanced && " (active)"}
      </button>
      {(search || queue !== "all" || advanced) && <button type="button" className="si-link" onClick={clear}>Clear filters</button>}
      <span className="si-result">{rows.length} of {totals.all} tasks</span>
      {filtersOpen && <div className="si-options">{filters}</div>}
    </div>
    {!rows.length && <div className="si-box si-empty"><h3>No current room work</h3><p>No matching room-care tasks are in this queue.</p></div>}
    <StaffInbox rows={rows} title="Room care queue" icon={ClipboardList} hint={canHousekeep ? "My tasks first" : "Priority first"}
      name="task" noun="tasks" label={taskLabel} renderEntry={(item, selected, select) =>
        <InboxEntry selected={selected} onSelect={select} icon={<BedDouble aria-hidden="true" />}
          title={`Room ${label(item.room_number)}`}
          subtitle={<>{arrival(item, today)} · <span>{label(item.task_type)}</span></>}
          status={<StatusBadge {...taskSignal(item)} showIcon={false} size="sm" />} />}>
      {item => <RoomHandoff item={item} today={today} controls={props} draft={drafts[item.id] ?? {}}
        onCheck={(key, checked) => setDrafts(prev => ({ ...prev, [item.id]: { ...prev[item.id], [key]: checked } }))} />}
    </StaffInbox>
    <small className="si-result">Summary counts cover all loaded tasks. Search and filters narrow the queue.</small>
    {liveSuggestions.length > 0 && <details className="si-box room-extra">
      <summary><Wand2 size={16} /> Suggested assignments ({liveSuggestions.length})</summary>
      <p>Review the suggested workload balance. Until you confirm, nothing is assigned automatically.</p>
      {liveSuggestions.map(suggestion => <article key={suggestion.taskId}>
        <strong>Room {suggestion.roomNumber} · {suggestion.taskType} · {suggestion.priority}</strong>
        <p>{suggestion.staffName} · {suggestion.reason}</p>
        {canApplySuggestion && applySuggestion && <button className="si-button" onClick={() => applySuggestion(suggestion)}>{canHousekeep ? "Assign to me" : `Assign to ${suggestion.staffName}`}</button>}
        {!canApplySuggestion && <small>Suggestion only — coordinate via Prioritize</small>}
      </article>)}
    </details>}
    {showGuestStrip && <section className="si-box room-requests" aria-label="Guest service requests">
      <Bell size={16} /><span>Guest service requests · {guestRequestOpen} open</span>
      <button type="button" className="si-button" onClick={onOpenGuestRequests}>Open Guest Requests</button>
    </section>}
    <details className="si-box room-extra"><summary>Workforce availability</summary><WorkforcePanel compact /></details>
  </div>;
}

function RoomHandoff({ item, today, controls, draft, onCheck }: {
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
  const state = maintenanceHold ? { label: "Maintenance hold", title: "Repair blocks room release", detail: "Maintenance must resolve the room hold before Housekeeping can release it.", owner: "Maintenance", tone: "hold" }
    : dndHold ? { label: "Do Not Disturb", title: "Guest privacy hold", detail: "Wait for the service instruction to clear before continuing room care.", owner: "Front Desk", tone: "hold" }
    : inspection === "failed" ? { label: "Reclean required", title: "Inspection failed", detail: "The failed inspection remains recorded. Complete the reclean task, then the Manager inspects again.", owner: "Housekeeping", tone: "watch" }
    : inspection === "pending" ? { label: "Inspection needed", title: canCoordinate ? "Inspect before release" : "Waiting for the Manager", detail: canCoordinate ? "Pass the inspection or record a reason for another clean." : "The Manager inspects this room before it is ready.", owner: "Manager", tone: "watch" }
    : ready ? { label: "Ready", title: "Ready for Front Desk", detail: "Housekeeping release is complete. Front Desk owns the arrival handoff.", owner: "Front Desk", tone: "ready" }
    : completed ? { label: "Task complete", title: "Room care recorded", detail: "Check the room state before assigning an arrival.", owner: "Housekeeping", tone: "pending" }
    : status === "in_progress" ? { label: "In progress", title: "Cleaning in progress", detail: type === "guest_request" ? "Complete the request when it is delivered." : "Finish the checklist to make the room ready.", owner: "Housekeeping", tone: "pending" }
    : { label: taskSignal(item).label, title: openTaskStatuses.includes(status) && type === "checkout_cleaning" ? "Turnover cleaning" : label(type), detail: "Check service notes before starting this task.", owner: "Housekeeping", tone: "pending" };
  // Only a room that is waiting for the Manager, or was inspected, has the inspection step.
  const steps = ["pending", "passed"].includes(inspection) ? ["Pending", "Cleaning", "Inspection", "Ready"] : ["Pending", "Cleaning", "Ready"];
  const progress = ready ? steps.length + 1 : completed || inspection === "pending" ? 3 : status === "in_progress" ? 2 : 1;
  const events: { date: unknown; text: string }[] = [];
  if (item.inspected_at) events.push({ date: item.inspected_at, text: `Inspection ${inspection}` });
  if (item.completed_at) events.push({ date: item.completed_at, text: "Cleaning completed" });
  if (item.started_at) events.push({ date: item.started_at, text: "Cleaning started" });
  if (item.created_at) events.push({ date: item.created_at, text: "Room-care task opened" });
  const checklist = canWork && type !== "guest_request" && type !== "inspection" && !completed && !maintenanceHold && !dndHold;
  const checked = roomChecklist.filter(field => draft[field.key]).length;
  const roomFacts = [item.room_floor != null ? `Floor ${item.room_floor}` : null, item.room_type && label(item.room_type), label(type)].filter(Boolean).join(" · ");
  return <section className="si-box si-body" aria-label="Selected room handoff">
    <header className="si-record">
      <div><small>{roomFacts}</small><h2 tabIndex={-1}>Room {label(item.room_number)}</h2></div>
      <StatusBadge status={ready ? "completed" : state.tone === "hold" ? "maintenance" : "pending"} label={state.label} size="sm" />
    </header>
    <dl className="si-facts">
      <div><dt><Clock3 size={14} />Next arrival</dt><dd>{arrival(item, today).replace(/^Arrival /, "")}</dd></div>
      <div><dt><UserRound size={14} />Attendant</dt><dd>{label(item.assigned_to ?? item.assignee ?? "Unassigned")}</dd></div>
      <div><dt><Flag size={14} />Priority</dt><dd className="room-priority">{label(item.priority ?? "normal")}</dd></div>
    </dl>
    <section className="si-prompt" data-state={state.tone} aria-label="Room readiness">
      <h3><ClipboardCheck size={18} />{state.title}</h3>
      <p>{state.detail}</p>
      {inspection === "failed" && item.inspection_reason && <p>{label(item.inspection_reason)}</p>}
      {Boolean(item.notes || item.task) && <p className="room-note">{label(item.notes || item.task)}</p>}
      {item.service_outcome && <p>Service outcome · {label(item.service_outcome)}{item.service_outcome_note ? ` · ${item.service_outcome_note}` : ""}</p>}
      <div className="si-actions">
        {canCoordinate && inspection === "pending" && !maintenanceHold && <>
          <button type="button" className="si-button primary" onClick={() => housekeepingAction(item, "inspect", "passed")}>Pass inspection</button>
          <button type="button" className="si-button" onClick={() => housekeepingAction(item, "inspect", "failed")}>Fail / reclean</button>
        </>}
        {canWork && status === "in_progress" && <button className="si-button primary" onClick={() => housekeepingAction(item, "complete", checklist ? draft : undefined)}>{type === "guest_request" ? "Complete request" : "Complete cleaning"}</button>}
        {canWork && openTaskStatuses.includes(status) && type !== "inspection" && !(dndHold && type === "stayover_cleaning") && <button className="si-button primary" onClick={() => housekeepingAction(item, "start")}>{type === "guest_request" ? "Start request" : "Start cleaning"}</button>}
        {canWork && openTaskStatuses.includes(status) && type !== "inspection" && !item.assigned_user_id && <button className="si-button" onClick={() => housekeepingAction(item, "assign")}>Claim</button>}
        {canMove && <button className="si-button" onClick={() => onHandOver(item)}>{canHousekeep ? "Hand over" : "Reassign"}</button>}
        {canWork && stayServiceTask && openTaskStatuses.includes(status) && !dndHold && item.active_reservation_id && onSetDnd && <button className="si-button" onClick={() => onSetDnd(item)}>Set DND</button>}
        {canWork && stayServiceTask && openTaskStatuses.includes(status) && !item.service_outcome && onServiceOutcome && <button className="si-button" onClick={() => onServiceOutcome(item, "service_declined")}>Guest declined</button>}
        {canWork && stayServiceTask && openTaskStatuses.includes(status) && !item.service_outcome && onServiceOutcome && <button className="si-button" onClick={() => onServiceOutcome(item, "late_service")}>Mark late</button>}
        {canWork && status === "in_progress" && ["stayover_cleaning", "guest_request"].includes(type) && <button className="si-button" onClick={() => housekeepingAction(item, "defer")}>Defer</button>}
        {canHousekeep && status !== "cancelled" && <button className="si-button" onClick={() => housekeepingAction(item, "maintenance")}>Report issue</button>}
        {item.maintenance_blocked === true && <button className="si-button" onClick={() => onViewMaintenance(item)}>View work order</button>}
        {canCoordinate && status !== "completed" && inspection !== "pending" && <button className="si-button" onClick={() => coordinate(item)}>Prioritize</button>}
        <button className="si-button" onClick={() => onViewRoom(item)}>Room Details</button>
        {canHousekeep && assignedElsewhere && ["pending", "assigned", "deferred", "in_progress"].includes(status) && <span>Assigned to another Housekeeping worker</span>}
        {!canHousekeep && !canCoordinate && !canMove && <span>View only</span>}
      </div>
    </section>
    {checklist && <fieldset className="room-checklist">
      <legend>Room checklist · {checked} of {roomChecklist.length}</legend>
      <small>{status === "in_progress" ? "Check every item before you complete the task." : "Start cleaning to check off tasks."}</small>
      {roomChecklist.map(({ key, label }) => <label key={key}>
        <input type="checkbox" checked={Boolean(draft[key])} disabled={status !== "in_progress"} onChange={event => onCheck(key, event.target.checked)} />
        {label}
      </label>)}
    </fieldset>}
    <div className="room-state">
      <span>Room state · {label(item.room_housekeeping)}</span>
      <span>Task · {label(status)}</span>
      {inspection !== "none" && <span>Inspection · {label(inspection)}</span>}
      <span>Team · {state.owner}</span>
    </div>
    {["checkout_cleaning", "maintenance_cleanup", "inspection"].includes(type) && (!completed || ready || inspection === "pending") &&
      <ol className="room-progress" aria-label="Room turnover progress">
        {steps.map((step, index) =>
          <li key={step} data-state={index + 1 < progress ? "done" : index + 1 === progress ? "current" : "upcoming"}>
            {index + 1 < progress && <Check size={14} />}{step}
          </li>)}
      </ol>}
    <details key={item.id} className="room-extra">
      <summary>Recorded activity</summary>
      <ol>{events.map(event => <li key={event.text}>{time(event.date) ?? label(event.date)} · {event.text}</li>)}</ol>
    </details>
  </section>;
}
