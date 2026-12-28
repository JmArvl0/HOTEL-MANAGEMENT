"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignLeft, ArrowRight, ArrowUpRight, Check, CheckCheck, ChevronLeft, ChevronRight, CircleCheck,
  Clock3, History, Inbox, PencilLine, Plus, RefreshCw, SlidersHorizontal, UserRound, X,
} from "lucide-react";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { TablePagination, paginateTableRows } from "@/components/ui/table-pagination";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import { relativeTime } from "@/lib/notification-display";
import {
  canActOnHandover, departmentLabel, departments, handoverQueues, handoverState, queueLabels,
  sourceLabel, sourceLabels, type HandoverFeed, type HandoverQueue, type SourceType,
} from "@/lib/operational-handover";
import { canAccess } from "@/lib/permissions";
import type { ShiftHandover } from "@/lib/operations";
import type { Role } from "@/lib/types";
import { HandoverArt } from "./handover-art";
import { HandoverDialog, type HandoverSource, type HandoverTask, type SaveAction } from "./handover-dialog";
import { ModuleSummaryCards } from "./module-summary-cards";
import "./staff-inbox.css";
import "./operational-handover.css";

export type { HandoverSource } from "./handover-dialog";
type Props = {
  role: Role; actorId: string; focusId?: string; initialSource?: HandoverSource;
  onOpenSource?: (type: string, id: string) => void;
};
type Filters = { queue: HandoverQueue; source: string; department: string };
type ItemProps = { row: ShiftHandover; actorId: string; name: (id: string) => string; now: Date };
const defaults: Filters = { queue: "open", source: "all", department: "all" };
const endpoint = "/api/staff/handovers";
const reference = (row: ShiftHandover) => sourceLabel(row.source_type) + " · " + row.source_id;
const stages = {
  waiting: { label: "Needs acknowledgement", Icon: Clock3 },
  progress: { label: "In progress", Icon: CheckCheck },
  resolved: { label: "Resolved", Icon: CircleCheck },
};

function matches(row: ShiftHandover, term: string, name: ItemProps["name"]) {
  return !term || [row.summary, row.resolution, reference(row), name(row.follow_up_user_id), name(row.submitted_by),
    departmentLabel(row.department), stages[handoverState(row)].label].some(field => field?.toLowerCase().includes(term));
}

function Tags({ row, now, compact = false }: Pick<ItemProps, "row" | "now"> & { compact?: boolean }) {
  const state = handoverState(row);
  const { label, Icon } = stages[state];
  return <span className="oh-tags">
    <span data-stage={state}><Icon size={15} aria-hidden="true" />{compact && state === "waiting" ? "Unacknowledged" : label}</span>
    <time dateTime={row.submitted_at} title={formatHotelDateTime(row.submitted_at)}>{relativeTime(row.submitted_at, now)}</time>
  </span>;
}

function Pair({ row, name, actorId }: Omit<ItemProps, "now">) {
  function person(id: string, label: string) {
    const full = name(id);
    return <div className="oh-person">
      <span aria-hidden="true">{full.split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase()}</span>
      <div><small>{label}{actorId === id && " · You"}</small><strong>{full}</strong></div>
    </div>;
  }
  return <div className="oh-pair">
    {person(row.submitted_by, "From")}<ArrowRight size={18} aria-hidden="true" />{person(row.follow_up_user_id, "Assigned to")}
  </div>;
}

// The feed contains a single free-text note. Never invent a title, room number or location.
function Concern({ row }: { row: ShiftHandover }) {
  const summary = row.summary.trim();
  const start = summary.match(/^(.{3,65}?(?:[.!?](?=\s|$)|\n))/u);
  const headline = summary.length <= 74 && !summary.includes("\n") ? summary : start?.[1].trim();
  const source = sourceLabel(row.source_type);
  const department = departmentLabel(row.department);
  return <>
    <div className="oh-subject">
      <h2>{headline ?? source + " follow-up"}</h2>
      {headline ? <small>{source}{department !== source && " · " + department}</small> :
        department !== source && <small>{department}</small>}
    </div>
    <HandoverArt source={row.source_type} className="oh-art" />
    {headline !== summary && <p>{headline ? summary.slice(headline.length).trim() : summary}</p>}
  </>;
}

function Entry({ row, name, actorId, now, current, select }: ItemProps & { current?: boolean; select: (id: string) => void }) {
  return <button type="button" className="oh-entry" onClick={() => select(row.id)} aria-current={current || undefined}
    aria-label={["Open " + reference(row), row.summary, stages[handoverState(row)].label, name(row.follow_up_user_id)].join(" · ")}>
    <Tags row={row} now={now} compact />
    <span className="oh-entry-body">
      <HandoverArt source={row.source_type} className="oh-thumb" />
      <span><strong>{row.summary}</strong><small>{sourceLabel(row.source_type)} · {row.follow_up_user_id === actorId ? "You" : name(row.follow_up_user_id)}</small></span>
      <ChevronRight size={17} aria-hidden="true" />
    </span>
  </button>;
}

function Queue({ rows, row, name, actorId, now, select, close }: ItemProps & {
  rows: ShiftHandover[]; select: (id: string) => void; close: () => void;
}) {
  const [term, setTerm] = useState("");
  const [page, turn] = useState(() => Math.floor(rows.indexOf(row) / 6) + 1);
  const input = useRef<HTMLInputElement>(null);
  const key = term.trim().toLowerCase();
  const list = paginateTableRows(rows.filter(item => matches(item, key, name)), page, 6);
  return <Modal isOpen title="Handover queue" className="oh-dialog staff-task-dialog" initialFocusRef={input}
    onClose={close} confirmDiscard={false} footer={<div className="staff-task-actions oh-queue-foot">
      {list.pageCount > 1 && <TablePagination {...list} noun="handovers" onPageChange={turn} />}
      <ModalCloseButton />
    </div>}>
    <div className="oh-form">
      <label>Search this queue<input ref={input} type="search" value={term} placeholder="Note, name or reference"
        onChange={event => { setTerm(event.target.value); turn(1); }} /></label>
      <div className="oh-picker" key={list.page}>
        {list.rows.map(item => <Entry key={item.id} row={item} name={name} actorId={actorId} now={now} current={item.id === row.id} select={select} />)}
        {!list.total && <p role="status">No matching handovers.</p>}
      </div>
    </div>
  </Modal>;
}

function FilterDialog({ filters, manager, close, apply, clear }: {
  filters: Filters; manager: boolean; close: () => void; apply: (next: Filters) => void; clear: () => void;
}) {
  const [draft, edit] = useState(filters);
  const field = (key: keyof Filters, label: string, choices: Record<string, string>) =>
    <label>{label}<select value={draft[key]} onChange={event => edit({ ...draft, [key]: event.target.value })}>
      {Object.entries(choices).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>;
  return <Modal isOpen title="Filters" size="sm" className="oh-dialog staff-task-dialog" onClose={close} confirmDiscard={false}
    footer={<div className="staff-task-actions">
      <button type="button" className="btn btn-soft" onClick={clear}>Clear filters</button>
      <button type="button" className="btn btn-primary" onClick={() => apply(draft)}>Apply filters</button>
    </div>}>
    <div className="oh-form">
      {field("queue", "Queue", queueLabels)}
      {field("source", "Source", { all: "All sources", ...sourceLabels })}
      {manager && field("department", "Department", { all: "All departments", ...departments })}
    </div>
  </Modal>;
}

function RecordDialog({ row, name, actorId, role, history, close, create, onOpenSource }: Omit<ItemProps, "now"> & {
  role: Role; history: boolean; close: () => void; create: () => void; onOpenSource: Props["onOpenSource"];
}) {
  const type = row.source_type as SourceType;
  const access = {
    reservation: canAccess(role, "reservations"), guest_request: canAccess(role, "guest_requests"),
    housekeeping: canAccess(role, "housekeeping_tasks"), maintenance: canAccess(role, "maintenance_orders"),
    cash_shift: role === "front_desk" || role === "manager",
  }[type];
  const steps = [
    ["Submitted", row.submitted_at],
    [row.acknowledged_at ? "Acknowledged" : "Awaiting acknowledgement", row.acknowledged_at],
    [row.resolved_at ? "Resolved" : "Awaiting resolution", row.resolved_at],
  ];
  return <Modal isOpen title={history ? "Handover history" : sourceLabel(type)} className="oh-dialog staff-task-dialog"
    onClose={close} footer={<div className="staff-task-actions">
      {history || !access ? <ModalCloseButton /> : <>
        {(type !== "cash_shift" || role === "front_desk") && <button type="button" className="btn btn-soft" onClick={create}><Plus size={16} />New handover</button>}
        {onOpenSource && <button type="button" className="btn btn-primary" onClick={() => { close(); onOpenSource(type, row.source_id); }}>
          View record <ArrowUpRight size={16} />
        </button>}
      </>}
    </div>}>
    <div className="oh-form">
      <div className="oh-summary">
        <strong>{history ? sourceLabel(type) : "Handover"} · {stages[handoverState(row)].label}</strong>
        <small>{row.source_id}</small>
        <p>{row.summary}</p>
      </div>
      {history ? <>
        <Pair row={row} name={name} actorId={actorId} />
        <ol aria-label="Handover timeline" className="oh-timeline">
          {steps.map(([label, time]) => <li key={label} data-done={Boolean(time)}>
            <span>{time && <Check size={12} strokeWidth={3} aria-hidden="true" />}</span>
            <div><strong>{label}</strong>{time && <time dateTime={time}>{formatHotelDateTime(time)}</time>}</div>
          </li>)}
        </ol>
        {row.resolution && <p>{row.resolution}</p>}
      </> : !access && <p>Ask the responsible department for details. This record is outside your access.</p>}
    </div>
  </Modal>;
}

export default function OperationalHandoverPanel(props: Props) {
  if (!Object.hasOwn(departments, props.role)) return null;
  return <Workspace key={JSON.stringify([props.actorId, props.role, props.focusId, props.initialSource?.id])} {...props} />;
}

function Workspace({ role, actorId, focusId, initialSource, onOpenSource }: Props) {
  const [feed, setFeed] = useState<HandoverFeed | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [task, setTask] = useState<HandoverTask | null>(() =>
    initialSource && (role === "front_desk" || (role === "manager" && initialSource.type === "reservation")) && !focusId ? { kind: "create", source: initialSource } : null);
  const [dialog, show] = useState<"filters" | "queue" | "history" | "source" | null>(null);
  const [target, setTarget] = useState(focusId);
  const [filters, setFilters] = useState<Filters>({ ...defaults, queue: focusId ? "all" : "open" });
  const { queue, source, department } = filters;
  const [search, setSearch] = useState("");
  const [now, setNow] = useState(() => new Date());
  const saving = useRef(false);
  const manager = role === "manager";

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const response = await fetchPublic(endpoint, { cache: "no-store", signal });
      const body = await readResponse(response);
      if (!response.ok || !Array.isArray(body.data?.handovers) || !Array.isArray(body.data?.staff)) {
        throw new Error(body.error || "Unable to load handovers.");
      }
      if (signal?.aborted) return;
      setFeed(body.data);
      setLoadError(""); setNow(new Date());
    } catch (cause) {
      if (!signal?.aborted) setLoadError(userMessage(cause, "Unable to load handovers."));
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => { if (!controller.signal.aborted) void load(controller.signal); });
    const tick = setInterval(() => setNow(new Date()), 60000);
    return () => { controller.abort(); clearInterval(tick); };
  }, [load]);

  const names = useMemo(() => new Map(feed?.staff.map(person => [person.id, person.name])), [feed]);
  const groups = useMemo(() => {
    // Preserve the existing assignee and receipt priority. Break ties by longest wait.
    const items = feed?.handovers ?? [];
    const chronological = [...items].sort((a, b) => Date.parse(a.submitted_at) - Date.parse(b.submitted_at));
    const groups = handoverQueues(chronological, actorId);
    return { ...groups, all: [...groups.open, ...groups.resolved] };
  }, [feed, actorId]);
  const name = useCallback((id: string) => names.get(id) || "Name unavailable", [names]);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groups[queue].filter(row =>
      (source === "all" || row.source_type === source) &&
      (department === "all" || row.department === department) && matches(row, term, name));
  }, [groups, queue, search, name, source, department]);

  const missing = target && feed && !groups.all.some(item => item.id === target);
  const hasFilters = Boolean(search || source !== "all" || department !== "all" || queue === "resolved" || queue === "all");
  const disabled = loading || busy || Boolean(loadError);
  const row = rows.find(item => item.id === target) ?? rows[0];
  // Keep a selection stable across refreshes, including when an acknowledged item drops in rank.
  if (row && !missing && row.id !== target) setTarget(row.id);
  const index = rows.indexOf(row);
  const rest = rows.filter(item => item !== row).slice(0, 3);
  const teams = new Set(groups.open.map(item => item.department)).size;
  const oldest = groups.waiting.reduce<ShiftHandover | undefined>((first, item) =>
    !first || Date.parse(first.submitted_at) > Date.parse(item.submitted_at) ? item : first, undefined);
  const focusNext = useRef(Boolean(focusId));
  useEffect(() => {
    if (!target || !focusNext.current || loadError || loading) return;
    const record = document.getElementById("cash-follow-up-" + target);
    if (record) {
      record.focus({ preventScroll: true });
      record.scrollIntoView?.({ block: "nearest" });
      focusNext.current = false;
    }
  }, [target, loading, loadError, dialog]);

  function close() { show(null); }
  function select(id: string) {
    focusNext.current = true;
    setTarget(id); setMessage(""); close();
  }
  function reset(next?: string) {
    setTarget(next); setFilters(next ? { ...defaults, queue: "all" } : defaults);
    focusNext.current = Boolean(next);
    setSearch(""); close();
    if (!next) setMessage("");
  }
  function filter(next: Filters) {
    setMessage(""); setTarget(undefined); setFilters(next); close();
  }
  function changeQueue(next: string) {
    filter({ ...filters, queue: next === queue ? queue === "open" ? "all" : "open" : next as HandoverQueue });
  }
  async function save(action: SaveAction) {
    if (disabled || saving.current) return;
    saving.current = true;
    setBusy(true); setMessage("");
    try {
      const response = await fetchPublic(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error || "Unable to save. Your entries are preserved.");
      setTask(null);
      setMessage(action.action === "handover" ? "Handover created." :
        action.action === "acknowledge" ? "Handover acknowledged. Resolution is still pending." : "Follow-up resolved.");
      await load();
      if (action.action === "handover") reset(action.id);
    } finally { saving.current = false; setBusy(false); }
  }
  return <section className="si-workspace si-large oh-workspace">
    <header className="si-title oh-title">
      <h1>Operational Handover</h1>
      <div className="oh-actions">
        <HavenSearchInput label="Search handovers" placeholder="Search" debounceMs={0}
          value={search} onValueChange={value => { setSearch(value); setTarget(undefined); setMessage(""); }} />
        <button type="button" className="si-button oh-square" title="Filters" aria-label="Filters" aria-haspopup="dialog"
          onClick={() => show("filters")} disabled={!feed || disabled}><SlidersHorizontal size={18} /></button>
        <button type="button" className="si-button primary" aria-haspopup="dialog" aria-label="New handover"
          disabled={disabled || !feed} onClick={() => setTask({ kind: "create" })}><Plus size={17} />New<span> handover</span></button>
      </div>
    </header>
    {message && <div className="oh-success" role="status"><CircleCheck size={17} />{message}</div>}
    {loadError && <div className="oh-alert si-box" role="alert"><span>{loadError} Follow-up status could not be confirmed.</span>
      <button type="button" className="si-button" disabled={loading} onClick={() => void load()}>Retry handovers</button>
    </div>}
    {loading && !feed && <p className="si-box si-empty" role="status">Loading handovers…</p>}
    {feed && !loadError && <div className="oh-content" aria-busy={loading}>
      <ModuleSummaryCards layout="workload" ariaLabel="Handover queues" activeQueue={queue} onSelect={changeQueue} cards={[
        { label: "Unresolved", value: groups.open.length, queue: "open", icon: Inbox, tone: "active",
          hint: manager ? teams + (teams === 1 ? " team" : " teams") : departmentLabel(role) },
        { label: "Assigned to me", value: groups.mine.length, queue: "mine", icon: UserRound, tone: "active",
          hint: groups.mine.filter(item => !item.acknowledged_at).length + " to accept" },
        { label: "To acknowledge", value: groups.waiting.length, queue: "waiting", icon: Clock3, tone: "attention",
          hint: oldest && "Oldest · " + relativeTime(oldest.submitted_at, now) },
        { label: "In progress", value: groups.progress.length, queue: "progress", icon: CheckCheck, tone: "done",
          hint: groups.progress.filter(item => item.follow_up_user_id === actorId).length + " yours" },
      ]} />
      {hasFilters && <div className="oh-filter-state">
        <span role="status">{[rows.length + (rows.length === 1 ? " match" : " matches"), queueLabels[queue],
          source !== "all" && sourceLabel(source), department !== "all" && departmentLabel(department)].filter(Boolean).join(" · ")}</span>
        <button type="button" className="si-link" onClick={() => reset()}><X size={16} />Clear filters</button>
      </div>}
      {missing ? <div className="si-box si-empty" role="status"><h3>Linked handover unavailable</h3>
        <p>This record is outside the latest 100 handovers you can view.</p>
        <button className="si-link" onClick={() => reset()}>Show unresolved handovers</button>
      </div> : !row ? <div className="si-box si-empty" role="status">
        <h3>{hasFilters || queue !== "open" ? "No matching handovers" : "No unresolved handovers"}</h3>
        <p>{hasFilters ? "Adjust the filters or clear your search." : "Nothing in this queue among the latest 100 handovers."}</p>
        {queue !== "all" && <button type="button" className="si-link" onClick={() => { setSearch(""); filter({ ...defaults, queue: "all" }); }}>Show all</button>}
      </div> : <>
        {rest.length > 0 && <nav className="oh-nav" aria-label="Browse handovers">
          <button type="button" className="si-button oh-square" aria-label="Previous handover" disabled={!index} onClick={() => select(rows[index-1].id)}><ChevronLeft size={18} /></button>
          <button type="button" className="si-button" aria-haspopup="dialog" onClick={() => show("queue")}><AlignLeft size={16} />Queue · {index + 1} of {rows.length}</button>
          <button type="button" className="si-button oh-square" aria-label="Next handover" disabled={index === rows.length - 1} onClick={() => select(rows[index+1].id)}><ChevronRight size={18} /></button>
        </nav>}
        <section key={row.id} className="si-box oh-detail" role="region" aria-label="Shift follow-up" id={"cash-follow-up-" + row.id} tabIndex={-1}>
          <Tags row={row} now={now} />
          <Concern row={row} />
          <Pair row={row} name={name} actorId={actorId} />
          <div className="oh-buttons">
              <button type="button" className="si-link" aria-haspopup="dialog" onClick={() => show("history")}><History size={16} />History</button>
              <button type="button" className="si-button" disabled={busy} aria-haspopup="dialog" onClick={() => show("source")}>Open source<ArrowUpRight size={16} /></button>
              {canActOnHandover(row, actorId, role) && <button type="button" className="si-button primary" disabled={disabled}
                aria-haspopup="dialog" onClick={() => setTask({ kind: row.acknowledged_at ? "resolve" : "acknowledge", row })}>
                {row.acknowledged_at ? <><PencilLine size={16} />Record resolution</> : <><Check size={17} />Acknowledge</>}
              </button>}
          </div>
          {row.resolved_at && row.resolution && <div className="oh-result"><strong><CircleCheck size={17} />Resolution</strong><p>{row.resolution}</p></div>}
        </section>
        {!!rest.length && <section className="oh-next" aria-label="Up next">
          <header><h2>Up next</h2><button type="button" className="si-link" onClick={() => show("queue")} aria-haspopup="dialog">
            View all<ArrowUpRight size={16} /></button></header>
          <div className="oh-next-list">
            {rest.map(item => <Entry key={item.id} row={item} name={name} actorId={actorId} now={now} select={select} />)}
          </div>
        </section>}
      </>}
      <footer className="oh-scope">
        <small>{loading ? "Refreshing handovers…" : "Latest 100 handovers · Manila time"}</small>
        <button type="button" className="si-link" aria-pressed={queue === "resolved"} onClick={() => changeQueue("resolved")}>Resolved · {groups.resolved.length}</button>
        <button type="button" className="si-link" disabled={busy || loading} aria-label="Refresh handovers" onClick={() => void load()}><RefreshCw size={16} />Refresh</button>
      </footer>
      {dialog === "filters" && <FilterDialog filters={filters} manager={manager} close={close} apply={filter} clear={() => reset()} />}
      {dialog === "queue" && row && <Queue {...{ row, rows, name, actorId, now, close, select }} />}
      {(dialog === "history" || dialog === "source") && row && <RecordDialog {...{ row, name, actorId, role, close, onOpenSource }}
        history={dialog === "history"} create={() => {
          close(); setTask({ kind: "create", source: { type: row.source_type as SourceType, id: row.source_id, summary: "" } });
        }} />}
    </div>}
    {task && feed && !loadError && <HandoverDialog task={task} role={role} actorId={actorId} staff={feed.staff}
      busy={busy} onClose={() => setTask(null)} onSave={save} />}
  </section>;
}
