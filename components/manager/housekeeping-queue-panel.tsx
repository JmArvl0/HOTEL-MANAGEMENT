"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { AlertCircle, BedDouble, Bell, Check, ChevronDown, ClipboardCheck, Clock3, Search, Sparkles, Wand2, Wrench } from "lucide-react";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenSelect } from "@/components/ui/haven-select";
import { HavenDataToolbar, HavenSearchInput } from "@/components/ui/haven-data-controls";
import type { AssignmentSuggestion } from "@/lib/housekeeping-suggestions";
import type { RecordItem, Role } from "@/lib/types";
import WorkforcePanel from "@/components/manager/workforce-panel";
import "./housekeeping-premerge.css";
import "./housekeeping-worker-dashboard.css";

// Operational queue for the housekeeping workflow. Renders the same
// authoritative housekeeping_tasks rows the previous table showed (same
// payload, same RPC actions) grouped by what the room needs next — never a
// derived "available" claim: cards show the room's recorded state only.
// Guest-service requests are worked in the Guest Requests module; this queue
// carries only a compact link strip there, never duplicate completion buttons.

const label = (value: unknown) => String(value ?? " ").replaceAll("_", " ");
const when = (value: unknown) => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? label(value) : date.toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" });
};
const day = (value: unknown) => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(date);
};
const time = (value: unknown) => {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" });
};

const priorityRank: Record<string, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const openTaskStatuses = ["pending", "assigned", "deferred"];

// Pure grouping + ordering so vitest can verify the queue's answer to
// "what should I clean next" without a rendered page. One group per task:
// the first match wins, so a card never appears twice.
export type QueueGroup = "blocked" | "needs_attention" | "my_tasks" | "in_progress" | "waiting_inspection" | "completed_today" | "other_open";

export function groupQueueTask(item: RecordItem, userId: string, today: string): QueueGroup | null {
  const status = String(item.status);
  if (status === "cancelled") return null;
  if (status === "completed") {
    if (String(item.inspection_status) === "pending") return "waiting_inspection";
    if (day(item.completed_at) === today) return "completed_today";
    return null; // older history — the room detail modal owns it
  }
  const open = openTaskStatuses.includes(status);
  if (item.maintenance_blocked === true && (open || status === "in_progress")) return "blocked";
  if (userId && item.assigned_user_id === userId && (open || status === "in_progress")) return "my_tasks";
  if (open && (!item.assigned_user_id || (priorityRank[String(item.priority)] ?? 3) <= 1)) return "needs_attention";
  if (status === "in_progress") return "in_progress";
  return "other_open";
}

// Worker quick filters: the stat strip and chips share one state. "all" keeps
// the full queue visible; the others narrow it to one handoff concern.
export type QuickFilter = "all" | "mine" | "arrival" | "inspection" | "blocked";
export function matchesQuickFilter(item: RecordItem, filter: QuickFilter, userId: string): boolean {
  const status = String(item.status);
  const open = openTaskStatuses.includes(status) || status === "in_progress";
  if (filter === "mine") return userId !== "" && item.assigned_user_id === userId && open;
  if (filter === "arrival") return Boolean(item.next_arrival) && status !== "completed" && status !== "cancelled";
  if (filter === "inspection") return String(item.inspection_status) === "pending";
  if (filter === "blocked") return item.maintenance_blocked === true;
  return true;
}

export const queueTaskOrder = (a: RecordItem, b: RecordItem): number =>
  (priorityRank[String(a.priority)] ?? 3) - (priorityRank[String(b.priority)] ?? 3)
  || String(a.next_arrival ?? "9999").localeCompare(String(b.next_arrival ?? "9999"))
  || String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));

type GroupSpec = { key: QueueGroup; title: string; hint: string; icon: typeof BedDouble };

export default function HousekeepingQueuePanel({ role, userId, items, allItems, search, setSearch, housekeepingAction, coordinate, applySuggestion, suggestions = [], onViewMaintenance, onViewRoom, guestRequestOpen = 0, onOpenGuestRequests, onServiceOutcome, onSetDnd }: {
  role: Role;
  userId: string;
  items: RecordItem[];
  /** Unfiltered load for the summary snapshot; the queue below renders `items`. */
  allItems?: RecordItem[];
  search: string;
  setSearch: (value: string) => void;
  housekeepingAction: (item: RecordItem, action: "assign" | "start" | "complete" | "inspect" | "defer" | "maintenance", inspectionResult?: "passed" | "failed", reason?: string) => void;
  coordinate: (item: RecordItem) => void;
  /** Applies an advisory assignment suggestion through the audited assign route. Housekeeping self-assigns; Owner assigns the suggested teammate. */
  applySuggestion?: (suggestion: AssignmentSuggestion) => void;
  /** Advisory plan from /api/housekeeping/assignment-suggestions — the parent owns data fetching, this panel stays presentational. */
  suggestions?: AssignmentSuggestion[];
  onViewMaintenance: () => void;
  onViewRoom: (item: RecordItem) => void;
  /** Open approved guest-service items routed to Housekeeping (parent's live badge metric) — display only; work happens in Guest Requests. */
  guestRequestOpen?: number;
  /** Navigates to the Guest Requests module. Rendered only for the housekeeping role. */
  onOpenGuestRequests?: () => void;
  onServiceOutcome?: (item: RecordItem, outcome: "service_declined" | "late_service") => void;
  onSetDnd?: (item: RecordItem) => void;
}) {
  const [showCompleted, setShowCompleted] = useState(false);
  const [workType, setWorkType] = useState("all");
  const [workStatus, setWorkStatus] = useState("all");
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const layoutRef = useRef<HTMLDivElement>(null);
  const previousDetailOpen = useRef(false);
  useEffect(() => {
    if (previousDetailOpen.current === detailOpen) return;
    previousDetailOpen.current = detailOpen;
    if (typeof window.matchMedia !== "function" || !window.matchMedia("(max-width: 1100px)").matches) return;
    const frame = window.requestAnimationFrame(() => layoutRef.current?.querySelector(detailOpen ? ".hk-handoff" : ".hk-queue")?.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [detailOpen]);
  const today = useMemo(() => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()), []);
  const mine = role === "housekeeping" ? userId : "";
  const canHousekeep = role === "housekeeping";
  const canCoordinate = role === "manager";
  // Advisory assignment plan — Housekeeping sees it to claim, Manager to
  // coordinate, Owner to assign. Front Desk keeps its read-only queue.
  const canSeeSuggestions = ["housekeeping", "manager", "owner"].includes(role);
  const canApplySuggestion = canHousekeep || role === "owner";

  // Keep the plan honest against the live queue: a row disappears the moment
  // its task is no longer open unassigned work (claimed, reassigned, done).
  const liveSuggestions = useMemo(
    () => (canSeeSuggestions ? suggestions.filter((suggestion) => items.some((item) => String(item.id) === suggestion.taskId && !item.assigned_user_id && !item.assignee && openTaskStatuses.includes(String(item.status)))) : []),
    [canSeeSuggestions, suggestions, items]
  );

  const taskTypes = useMemo(() => Array.from(new Set(items.map((item) => String(item.task_type ?? "")).filter(Boolean))).sort(), [items]);
  const workStatuses = useMemo(() => Array.from(new Set(items.map((item) => String(item.status ?? "")).filter(Boolean))).sort(), [items]);
  const queueItems = useMemo(() => items.filter((item) =>
    (workType === "all" || String(item.task_type) === workType)
    && (workStatus === "all" || String(item.status) === workStatus)
    && (!canHousekeep || matchesQuickFilter(item, quickFilter, mine))
  ), [items, workType, workStatus, canHousekeep, quickFilter, mine]);
  const visibleItems = queueItems.filter((item) => groupQueueTask(item, mine, today) !== null);
  const queueTotal = visibleItems.length;
  const selected = visibleItems.find((item) => String(item.id) === selectedTaskId) ?? visibleItems[0] ?? null;

  const groups = useMemo(() => {
    const grouped: Record<QueueGroup, RecordItem[]> = { blocked: [], needs_attention: [], my_tasks: [], in_progress: [], waiting_inspection: [], completed_today: [], other_open: [] };
    for (const item of queueItems) {
      const group = groupQueueTask(item, mine, today);
      if (group) grouped[group].push(item);
    }
    for (const key of Object.keys(grouped) as QueueGroup[]) {
      grouped[key].sort(key === "my_tasks" ? (a, b) =>
        Number(b.status === "in_progress") - Number(a.status === "in_progress") || queueTaskOrder(a, b)
      : queueTaskOrder);
    }
    return grouped;
  }, [queueItems, mine, today]);
  // Summary cards always describe the whole loaded queue — filters narrow the
  // sections below, never the snapshot above.
  const totals = useMemo(() => {
    const grouped: Record<QueueGroup, number> = { blocked: 0, needs_attention: 0, my_tasks: 0, in_progress: 0, waiting_inspection: 0, completed_today: 0, other_open: 0 };
    let inProgress = 0;
    for (const item of allItems ?? items) {
      const group = groupQueueTask(item, mine, today);
      if (group) grouped[group] += 1;
      if (item.status === "in_progress") inProgress += 1;
    }
    return { ...grouped, in_progress: inProgress };
  }, [allItems, items, mine, today]);

  const myTasks: GroupSpec = { key: "my_tasks", title: "My Tasks", hint: "Your assigned room work", icon: BedDouble };
  const specs: GroupSpec[] = [
    ...(canHousekeep ? [myTasks] : []),
    { key: "needs_attention", title: "Needs attention", hint: "Unassigned or urgent open work — the next rooms to clean", icon: ClipboardCheck },
    { key: "in_progress", title: "Cleaning in progress", hint: "Active work by the rest of the team", icon: BedDouble },
    { key: "waiting_inspection", title: "Waiting for inspection", hint: "Cleaned — the room is not sellable until inspection passes", icon: Sparkles },
    { key: "blocked", title: "Blocked by Maintenance", hint: "A work order holds these rooms; Maintenance owns the repair", icon: Wrench },
    { key: "other_open", title: "Scheduled open work", hint: "Assigned routine work", icon: ClipboardCheck },
  ];

  // The first non-empty work group is the primary action target — rendered
  // with emphasis so active work dominates the page.
  const hasActiveFilters = Boolean(search.trim()) || workType !== "all" || workStatus !== "all";
  const primaryKey = specs.find(({ key }) => ["my_tasks", "needs_attention", "in_progress"].includes(key) && groups[key].length > 0)?.key ?? null;
  const actionable = specs.filter(({ key }) => groups[key].length > 0 || (key === "my_tasks" && !hasActiveFilters));
  const completed = groups.completed_today;
  // Cards collapsed behind the completed-today toggle are counted by the
  // queue but not visible: the footer reports visible-of-total so the two
  // numbers on screen can never disagree.
  const visibleCount = queueTotal - (showCompleted ? 0 : completed.length);
  const showGuestStrip = role === "housekeeping" && onOpenGuestRequests;
  // Worker dashboard: the priority banner and stat strip read the whole load,
  // so a chip never hides the room that needs attention first.
  const priorityItem = canHousekeep ? [...(allItems ?? items)].filter((item) => {
    const group = groupQueueTask(item, mine, today);
    return ["high", "urgent"].includes(String(item.priority)) && group !== null && group !== "completed_today" && group !== "blocked";
  }).sort(queueTaskOrder)[0] ?? null : null;
  const quickStats: { key: QuickFilter; label: string; value: number; hint: string; icon: typeof BedDouble }[] = [
    { key: "mine", label: "Assigned to me", value: totals.my_tasks, hint: "Open work this shift", icon: ClipboardCheck },
    { key: "arrival", label: "Arrival watch", value: (allItems ?? items).filter((item) => matchesQuickFilter(item, "arrival", mine)).length, hint: "Arrival scheduled", icon: Clock3 },
    { key: "inspection", label: "Awaiting inspection", value: totals.waiting_inspection, hint: "Cleaning complete", icon: Search },
    { key: "blocked", label: "Blocked rooms", value: totals.blocked, hint: "Need coordination", icon: Wrench },
  ];
  const quickChips: { key: QuickFilter; label: string }[] = [
    { key: "all", label: "All rooms" }, { key: "mine", label: "My work" }, { key: "arrival", label: "Arrival watch" },
    { key: "inspection", label: "Inspection" }, { key: "blocked", label: "Blocked" },
  ];

  const summary = <>
    <ModuleSummaryCards cards={[
      { label: "Needs attention", value: totals.needs_attention, hint: "Unassigned or urgent", icon: ClipboardCheck, tone: "attention" },
      { label: "In progress", value: totals.in_progress, hint: "Cleaning started", icon: BedDouble, tone: "today" },
      { label: "Waiting for inspection", value: totals.waiting_inspection, hint: "Not sellable until passed", icon: Sparkles, tone: "active" },
      { label: "Blocked by Maintenance", value: totals.blocked, hint: "Work order holds the room", icon: Wrench, tone: "attention" },
      { label: "Completed today", value: totals.completed_today, hint: "Finished this hotel day", icon: ClipboardCheck, tone: "done" },
    ]} ariaLabel="Housekeeping summary"/>
    <p className="hk-scope-note">Summary counts cover all loaded tasks. Search and filters narrow the room-care queue.</p>
  </>;
  const suggestionsPanel = liveSuggestions.length > 0 && <div className="data-panel hk-queue" aria-label="Suggested assignments">
      <section className="hk-queue-group">
        <header><h3><Wand2 size={14} aria-hidden="true" />Suggested assignments<i>{liveSuggestions.length}</i></h3><p>Suggestion — you decide. A balanced plan from open tasks and current workloads; nothing is assigned automatically.</p></header>
        {liveSuggestions.map((suggestion) => <article key={suggestion.taskId} className="hk-queue-card">
          <div className="hk-queue-main">
            <header>
              <b>Room {suggestion.roomNumber}</b>
              <span className="hk-queue-type">{suggestion.taskType}</span>
              <StatusBadge status={suggestion.priority} label={suggestion.priority} />
            </header>
            <p className="hk-queue-service"><strong>{suggestion.staffName}</strong></p>
            <small>{suggestion.reason}</small>
          </div>
          <div className="hk-queue-actions">
            {canApplySuggestion && applySuggestion && <button className="table-action action-primary" onClick={() => applySuggestion(suggestion)}>{canHousekeep ? "Assign to me" : `Assign to ${suggestion.staffName}`}</button>}
            {!canApplySuggestion && <span>Suggestion only — coordinate via Prioritize</span>}
          </div>
        </article>)}
      </section>
    </div>;
  const filters = <>
    <div className="haven-filter"><HavenSelect value={workType} onChange={setWorkType} ariaLabel="Filter by work type" options={[{ value: "all", label: "All work types" }, ...taskTypes.map((type) => ({ value: type, label: label(type) }))]} /></div>
    <div className="haven-filter"><HavenSelect value={workStatus} onChange={setWorkStatus} ariaLabel="Filter by task status" options={[{ value: "all", label: "All task statuses" }, ...workStatuses.map((status) => ({ value: status, label: label(status) }))]} /></div>
  </>;

  const content = <>
    <div className="hk-hero">
      <div><p className="hk-eyebrow">Hotel operations / Room care</p><h1>Housekeeping</h1><p>{canHousekeep ? "Find rooms to clean and inspect this shift." : "Track each room from cleaning to inspection and Front Desk readiness."}</p></div>
    </div>
    {canHousekeep && <>
      {priorityItem && <section className="hkw-priority" aria-label="Next priority">
        <span className="hkw-priority-icon" aria-hidden="true"><AlertCircle size={22} /></span>
        <div className="hkw-priority-copy"><span>NEXT PRIORITY</span><h2>{`Room ${label(priorityItem.room_number)} ${priorityItem.next_arrival ? `needs to be ready for a ${day(priorityItem.next_arrival)} arrival.` : "is the next urgent turnover."}`}</h2><p>{`${label(priorityItem.task)} · ${priorityItem.assigned_user_id === userId ? "Assigned to you" : `Assigned to ${label(priorityItem.assigned_to ?? "Unassigned")}`}`}</p></div>
        <button type="button" onClick={() => { setQuickFilter("all"); setSelectedTaskId(String(priorityItem.id)); setDetailOpen(true); }}>Open room {label(priorityItem.room_number)}</button>
      </section>}
      <div className="hkw-stats" role="group" aria-label="Shift snapshot">
        {quickStats.map(({ key, label: text, value, hint, icon: Icon }) => <button type="button" key={key} aria-pressed={quickFilter === key} onClick={() => { setQuickFilter(quickFilter === key ? "all" : key); setDetailOpen(false); }}>
          <span className="hkw-stat-icon" aria-hidden="true"><Icon size={18} /></span><span className="hkw-stat-label">{text}</span><strong>{value}</strong><small>{hint}</small>
        </button>)}
      </div>
    </>}
    {!canHousekeep && <>{summary}{suggestionsPanel}</>}
    <div ref={layoutRef} className={`hk-handoff-layout${detailOpen ? " hk-handoff-detail-open" : ""}`}>
    <section className="data-panel hk-queue" aria-label="Room care queue">
      <header className="hk-queue-head"><div><span className="hk-eyebrow">Room turnover</span><h2>Shared room queue <small>{visibleCount}</small></h2></div><p>Select a room to review its handoff.</p></header>
      <HavenDataToolbar
        label="Search and filter the room-care queue"
        filtersLayout="compact"
        search={<HavenSearchInput value={search} onValueChange={setSearch} label="Search the room-care queue" placeholder="Search room or staff" />}
        advancedFilters={<details className="hk-disclosure hk-filters">
          <summary>Filters{workType !== "all" || workStatus !== "all" ? " (active)" : ""}</summary>
          <div>{filters}</div>
        </details>}
        hasActiveFilters={hasActiveFilters}
        onClearFilters={() => { setSearch(""); setWorkType("all"); setWorkStatus("all"); }}
      />
      {canHousekeep && <div className="hkw-chips" role="group" aria-label="Quick filters">{quickChips.map(({ key, label: text }) => <button type="button" key={key} aria-pressed={quickFilter === key} onClick={() => setQuickFilter(key)}>{text}</button>)}</div>}
      {queueTotal === 0 && <div className="empty"><Search /><h3>No current room work</h3><p>No matching room-care tasks are in the active queue.</p></div>}
      {actionable.map(({ key, title, hint, icon: Icon }) => <section key={key} className={`hk-queue-group${key === primaryKey ? " hk-group-primary" : ""}`} aria-label={title}>
        <header><h3><Icon size={14} aria-hidden="true" />{title}<i>{groups[key].length}</i></h3>{(key !== "my_tasks" || groups[key].length > 0) && <p>{hint}</p>}</header>
        {key === "my_tasks" && groups[key].length === 0 && <p className="hk-my-tasks-empty">No rooms assigned to you. Check Needs attention for work to pick up.</p>}
        {groups[key].map((item) => <QueueCard key={String(item.id)} item={item} userId={userId} canHousekeep={canHousekeep} canCoordinate={canCoordinate} housekeepingAction={housekeepingAction} coordinate={coordinate} onViewMaintenance={onViewMaintenance} onViewRoom={onViewRoom} onServiceOutcome={onServiceOutcome} onSetDnd={onSetDnd} onSelect={() => { setSelectedTaskId(String(item.id)); setDetailOpen(true); }} selected={String(item.id) === String(selected?.id)} />)}
      </section>)}
      {completed.length > 0 && <section className="hk-queue-group" aria-label="Completed today">
        <header><button className="hk-queue-toggle" aria-expanded={showCompleted} onClick={() => setShowCompleted((value) => !value)}><h3><ClipboardCheck size={14} aria-hidden="true" />Completed today<i>{completed.length}</i><ChevronDown size={14} aria-hidden="true" className={showCompleted ? "open" : ""} /></h3></button><p>Finished work, with inspection outcome. Full history lives in the room detail.</p></header>
        {showCompleted && completed.map((item) => <QueueCard key={String(item.id)} item={item} userId={userId} canHousekeep={canHousekeep} canCoordinate={false} housekeepingAction={housekeepingAction} coordinate={coordinate} onViewMaintenance={onViewMaintenance} onViewRoom={onViewRoom} onServiceOutcome={onServiceOutcome} onSetDnd={onSetDnd} onSelect={() => { setSelectedTaskId(String(item.id)); setDetailOpen(true); }} selected={String(item.id) === String(selected?.id)} />)}
      </section>}
      {queueTotal > 0 && <div className="table-footer">Showing {visibleCount} of {queueTotal} task{queueTotal !== 1 ? "s" : ""}<span>Readiness is decided by the audited housekeeping workflow, not by this view.</span></div>}
    </section>
    {selected && <RoomHandoff key={String(selected.id)} item={selected} canHousekeep={canHousekeep} housekeepingAction={housekeepingAction} onBack={() => setDetailOpen(false)} />}
    </div>
    <details className="data-panel hk-disclosure hk-workforce"><summary>Workforce availability <span>Shift and assignment connection</span></summary><WorkforcePanel compact /></details>
    {canHousekeep && <>
      {showGuestStrip && <section className="data-panel hk-guest-strip" aria-label="Guest service requests">
        <span className="hk-guest-icon" aria-hidden="true"><Bell size={16} /></span>
        <div><b>Guest service requests assigned to Housekeeping</b><small>{guestRequestOpen} open — start and complete them in Guest Requests</small></div>
        <button type="button" className="table-action action-neutral" onClick={onOpenGuestRequests}>Open Guest Requests</button>
      </section>}
      <details className="data-panel hk-disclosure hk-overview">
        <summary>Queue overview</summary>
        <div className="hk-overview-content">{summary}</div>
      </details>
      {suggestionsPanel && <details className="data-panel hk-disclosure hk-overview">
        <summary>Suggested assignments ({liveSuggestions.length})</summary>
        <div className="hk-overview-content">{suggestionsPanel}</div>
      </details>}
    </>}
    <ol className="hk-flow" aria-label="Typical room-care path">
      <li>Pending</li><li>In progress</li><li>Inspection</li><li>Ready</li>
    </ol>
  </>;
  return <div className={canHousekeep ? "housekeeping-workspace hk-worker-queue hkw" : "housekeeping-workspace"}>{content}</div>;
}

function RoomHandoff({ item, canHousekeep, housekeepingAction, onBack }: {
  item: RecordItem;
  canHousekeep: boolean;
  housekeepingAction: (item: RecordItem, action: "inspect", inspectionResult: "passed" | "failed", reason?: string) => void;
  onBack: () => void;
}) {
  const [recleanOpen, setRecleanOpen] = useState(false);
  const [recleanReason, setRecleanReason] = useState("");
  const inspection = String(item.inspection_status ?? "none");
  const maintenanceHold = item.maintenance_blocked === true;
  const dndHold = item.dnd_active === true;
  const completed = String(item.status) === "completed";
  const ready = completed && !maintenanceHold && !dndHold && ["passed", "none"].includes(inspection)
    && String(item.room_housekeeping) === "clean" && String(item.room_status) === "available";
  const state = maintenanceHold ? { label: "Maintenance hold", title: "Repair blocks room release", detail: "Maintenance must resolve the room hold before Housekeeping can release it.", owner: "Maintenance", tone: "hold" }
    : dndHold ? { label: "Do Not Disturb", title: "Guest privacy hold", detail: "Wait for the service instruction to clear before continuing room care.", owner: "Front Desk", tone: "hold" }
    : inspection === "failed" ? { label: "Reclean required", title: "Inspection failed", detail: "The failed inspection remains recorded; the reclean task must be completed and inspected.", owner: "Housekeeping", tone: "watch" }
    : inspection === "pending" ? { label: "Inspection needed", title: "Inspection is the release gate", detail: "Pass to release the room, or fail to request reclean.", owner: "Housekeeping", tone: "watch" }
    : ready ? { label: "Ready", title: "Ready for Front Desk", detail: "Housekeeping release is complete. Front Desk owns the arrival handoff.", owner: "Front Desk", tone: "ready" }
    : { label: "Release pending", title: "Room care in progress", detail: "Cleaning and any required inspection must finish before the room is ready.", owner: "Housekeeping", tone: "pending" };
  const cleaningDone = completed || Boolean(item.completed_at);
  const progress = ready ? 5 : cleaningDone ? 3 : 2;
  const events: { date: unknown; text: string }[] = [];
  if (item.inspected_at) events.push({ date: item.inspected_at, text: `Inspection ${inspection}` });
  if (item.completed_at) events.push({ date: item.completed_at, text: "Cleaning completed" });
  if (item.started_at) events.push({ date: item.started_at, text: "Cleaning started" });
  if (item.created_at) events.push({ date: item.created_at, text: "Room-care task opened" });
  return <section className="hk-handoff" aria-label="Selected room handoff">
    <button type="button" className="hk-handoff-back" onClick={onBack}>Back to rooms</button>
    <header className="hk-handoff-head"><div><span>ROOM HANDOFF</span><h2>Room {label(item.room_number)}</h2><p>{label(item.room_type)} · {label(item.task_type)}</p></div><strong className={`hk-handoff-status hk-handoff-status-${state.tone}`}>{state.label}</strong></header>
    <div className="hk-handoff-body">
      <div className="hk-handoff-summary">
        <section className={`hk-handoff-decision hk-handoff-decision-${state.tone}`} aria-label="Room readiness"><h3>{state.title}</h3><p>{state.detail}</p></section>
        <section className="hk-handoff-arrival" aria-label="Next arrival"><span>NEXT ARRIVAL</span><strong>{day(item.next_arrival) ?? "Not scheduled"}</strong></section>
      </div>
      {["checkout_cleaning", "maintenance_cleanup", "inspection"].includes(String(item.task_type)) && <ol className="hk-handoff-progress" aria-label="Room turnover progress">{["Checkout", "Cleaning", "Inspection", "Ready"].map((step, index) => <li key={step} data-state={index + 1 < progress ? "done" : index + 1 === progress ? "current" : "upcoming"}><span className="hk-handoff-progress-mark" aria-hidden="true">{index + 1 < progress ? <Check size={15} /> : null}</span><strong>{step}</strong></li>)}</ol>}
      <dl className="hk-handoff-facts"><div><dt>Responsible team</dt><dd>{state.owner}</dd></div><div><dt>Task assignee</dt><dd>{label(item.assigned_to ?? item.assignee ?? "Unassigned")}</dd></div></dl>
      <section className="hk-handoff-note" aria-label="Service notes"><h3>Service notes</h3><p>{label(item.notes ?? item.task)}</p></section>
      <section className="hk-handoff-history" aria-label="Recorded activity"><h3>Recorded activity</h3><ol>{events.map((event, index) => <li key={`${String(event.date)}-${index}`}>{time(event.date) ?? label(event.date)} · {event.text}</li>)}</ol></section>
    </div>
    <footer className="hk-handoff-foot">{canHousekeep && inspection === "pending" && !maintenanceHold && <>
      <button type="button" className="table-action action-primary" onClick={() => housekeepingAction(item, "inspect", "passed")}>Pass inspection</button>
      <button type="button" className="table-action" aria-expanded={recleanOpen} onClick={() => setRecleanOpen(!recleanOpen)}>Needs reclean</button>
      {recleanOpen && <div className="hkw-reclean">
        <label htmlFor={`hkw-reclean-${String(item.id)}`}>Reason for reclean</label>
        <textarea id={`hkw-reclean-${String(item.id)}`} value={recleanReason} onChange={(event) => setRecleanReason(event.target.value)} placeholder="Describe what needs correcting" />
        <div>
          <button type="button" onClick={() => { setRecleanOpen(false); setRecleanReason(""); }}>Cancel</button>
          <button type="button" disabled={!recleanReason.trim()} onClick={() => housekeepingAction(item, "inspect", "failed", recleanReason.trim())}>Request reclean</button>
        </div>
      </div>}
    </>}</footer>
  </section>;
}

function QueueCard({ item, userId, canHousekeep, canCoordinate, housekeepingAction, coordinate, onViewMaintenance, onViewRoom, onServiceOutcome, onSetDnd, onSelect, selected }: {
  item: RecordItem;
  userId: string;
  canHousekeep: boolean;
  canCoordinate: boolean;
  housekeepingAction: (item: RecordItem, action: "assign" | "start" | "complete" | "inspect" | "defer" | "maintenance") => void;
  coordinate: (item: RecordItem) => void;
  onViewMaintenance: () => void;
  onViewRoom: (item: RecordItem) => void;
  onServiceOutcome?: (item: RecordItem, outcome: "service_declined" | "late_service") => void;
  onSetDnd?: (item: RecordItem) => void;
  onSelect: () => void;
  selected: boolean;
}) {
  const status = String(item.status);
  const type = String(item.task_type);
  const assignedElsewhere = Boolean(item.assigned_user_id) && item.assigned_user_id !== userId;
  const canWork = canHousekeep && !assignedElsewhere;
  const dndActive = item.dnd_active === true;
  const stayServiceTask = ["stayover_cleaning", "guest_request"].includes(type);
  const isTurnover = type === "checkout_cleaning";
  const created = isTurnover ? `Checked out ${when(item.created_at) ?? "recently"}` : `Created ${time(item.created_at) ?? "recently"}`;
  const arrival = item.next_arrival ? `Arrival ${day(item.next_arrival)}` : "No arrival scheduled";
  return <article className="hk-queue-card" aria-label={`Room ${label(item.room_number)}`} data-selected={selected}>
    <div className="hk-queue-main">
      <header>
        <div className="hk-queue-room"><b>Room {label(item.room_number)}</b><span className="hk-queue-type">{label(item.room_type)} · {label(type)}</span></div>
        <div className="hk-queue-state"><StatusBadge status={status} label={label(status)} />{["high", "urgent"].includes(String(item.priority)) && <StatusBadge status={String(item.priority)} label={label(item.priority)} />}</div>
        {item.maintenance_blocked === true && <span className="badge maintenance">maintenance</span>}
        {dndActive && <span className="badge attention">Do Not Disturb</span>}
      </header>
      <p className="hk-queue-service">{label(item.task)}</p>
      <div className="hk-queue-meta"><span>{arrival}</span><span>{item.assigned_to && item.assigned_to !== "Unassigned" ? label(item.assigned_to) : "Unassigned"}</span></div>
      <small>{created}{item.started_at ? ` · Started ${when(item.started_at)}` : ""}{item.completed_at ? ` · Completed ${when(item.completed_at)}` : ""}</small>
      <small>Room state: <StatusBadge status={String(item.room_housekeeping)} label={label(item.room_housekeeping)} />{String(item.inspection_status) === "pending" ? " · awaiting inspection" : ""}{String(item.inspection_status) === "failed" ? ` · inspection failed: ${label(item.inspection_reason)}` : ""}{String(item.inspection_status) === "passed" ? " · inspection passed" : ""}</small>
      {item.service_outcome && <small>Service outcome: {label(item.service_outcome)}{item.service_outcome_note ? ` · ${item.service_outcome_note}` : ""}</small>}
    </div>
    <div className="hk-queue-actions">
      {canWork && status === "in_progress" && <button className="table-action action-primary" onClick={() => housekeepingAction(item, "complete")}>Complete Task</button>}
      {canHousekeep && String(item.inspection_status) === "pending" && <button className="table-action action-primary" onClick={() => housekeepingAction(item, "inspect")}>Inspect</button>}
      {canWork && openTaskStatuses.includes(status) && type !== "inspection" && !(dndActive && type === "stayover_cleaning") && <button className="table-action action-primary" onClick={() => housekeepingAction(item, "start")}>Start cleaning</button>}
      {canWork && openTaskStatuses.includes(status) && type !== "inspection" && <button className="table-action" onClick={() => housekeepingAction(item, "assign")}>{item.assigned_user_id ? "Reassign" : "Claim"}</button>}
      {canWork && stayServiceTask && openTaskStatuses.includes(status) && !dndActive && item.active_reservation_id && onSetDnd && <button className="table-action" onClick={() => onSetDnd(item)}>Set DND</button>}
      {canWork && stayServiceTask && openTaskStatuses.includes(status) && !item.service_outcome && onServiceOutcome && <button className="table-action" onClick={() => onServiceOutcome(item, "service_declined")}>Guest declined</button>}
      {canWork && stayServiceTask && openTaskStatuses.includes(status) && !item.service_outcome && onServiceOutcome && <button className="table-action" onClick={() => onServiceOutcome(item, "late_service")}>Mark late</button>}
      {canWork && status === "in_progress" && ["stayover_cleaning", "guest_request"].includes(type) && <button className="table-action" onClick={() => housekeepingAction(item, "defer")}>Defer</button>}
      {canHousekeep && status !== "cancelled" && <button className="table-action" onClick={() => housekeepingAction(item, "maintenance")}>Report Issue</button>}
      {item.maintenance_blocked === true && <button className="table-action" onClick={onViewMaintenance}>View work order</button>}
      {canCoordinate && status !== "completed" && <button className="table-action" onClick={() => coordinate(item)}>Prioritize</button>}
      <button className="table-action" onClick={() => onViewRoom(item)}>Room Details</button>
      <button className="table-action hk-queue-open" onClick={onSelect}>{selected ? "Viewing handoff" : "View handoff"}</button>
      {canHousekeep && assignedElsewhere && ["pending", "assigned", "deferred", "in_progress"].includes(status) && <span>Assigned to another Housekeeping worker</span>}
      {!canHousekeep && !canCoordinate && <span>View only</span>}
    </div>
  </article>;
}
