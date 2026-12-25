"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Banknote, BedDouble, Check, CheckCheck, CircleCheck, Clock3, HandHelping, Inbox, ListChecks, Plus, RefreshCw, UserRound, Wrench } from "lucide-react";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatHotelDateTime } from "@/lib/format";
import { relativeTime } from "@/lib/notification-display";
import {
  canActOnHandover, departmentLabel, departments, handoverQueues, handoverState, queueLabels,
  sourceLabel, sourceLabels, type HandoverFeed, type HandoverQueue, type SourceType,
} from "@/lib/operational-handover";
import type { ShiftHandover } from "@/lib/operations";
import type { Role } from "@/lib/types";
import { HandoverDialog, type HandoverSource, type HandoverTask, type SaveAction } from "./handover-dialog";
import { ModuleSummaryCards } from "./module-summary-cards";
import { InboxEntry, StaffInbox } from "./staff-inbox";
import "./operational-handover.css";

export type { HandoverSource } from "./handover-dialog";
type Props = {
  role: Role; actorId: string; focusId?: string; initialSource?: HandoverSource;
  onOpenSource?: (type: string, id: string) => void;
};
const icons = { cash_shift: Banknote, reservation: BedDouble, guest_request: HandHelping, housekeeping: ListChecks, maintenance: Wrench };
const stages = {
  waiting: { label: "Needs acknowledgement", badge: "pending" },
  progress: { label: "Acknowledged", badge: "in_progress" },
  resolved: { label: "Resolved", badge: "resolved" },
};
const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const queueOptions = options(queueLabels);
const sourceOptions = options({ all: "All sources", ...sourceLabels });
const departmentOptions = options({ all: "All departments", ...departments });
const reference = (row: ShiftHandover) => sourceLabel(row.source_type) + " · " + row.source_id;
const jumpLabel = (row: ShiftHandover) => sourceLabel(row.source_type) + " · " + row.summary;
const endpoint = "/api/staff/handovers";

function Timeline({ row }: { row: ShiftHandover }) {
  const steps = [
    ["Submitted", row.submitted_at],
    [row.acknowledged_at ? "Acknowledged" : "Awaiting acknowledgement", row.acknowledged_at],
    [row.resolved_at ? "Resolved" : "Awaiting resolution", row.resolved_at],
  ];
  return <ol aria-label="Handover timeline" className="oh-timeline">
    {steps.map(([label, time]) => <li key={label} data-done={Boolean(time)}>
      <span>{time && <Check size={12} strokeWidth={3} aria-hidden="true" />}</span>
      <div><strong>{label}</strong>{time && <time dateTime={time}>{formatHotelDateTime(time)}</time>}</div>
    </li>)}
  </ol>;
}

export default function OperationalHandoverPanel(props: Props) {
  return <Workspace key={JSON.stringify([props.actorId, props.role, props.focusId, props.initialSource?.id])} {...props} />;
}

function Workspace({ role, actorId, focusId, initialSource, onOpenSource }: Props) {
  const [feed, setFeed] = useState<HandoverFeed | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [task, setTask] = useState<HandoverTask | null>(() =>
    initialSource && (role === "front_desk" || initialSource.type === "reservation") && !focusId ? { kind: "create", source: initialSource } : null);
  const [target, setTarget] = useState(focusId);
  const [queue, setQueue] = useState<HandoverQueue>(focusId ? "all" : "open");
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("all");
  const [department, setDepartment] = useState("all");
  const [now, setNow] = useState(() => new Date());
  const focused = useRef<string | null>(null);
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
      setLoadError(""); setError(""); setNow(new Date());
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
  const groups = useMemo(() => handoverQueues(feed?.handovers ?? [], actorId), [feed, actorId]);
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return groups[queue].filter(row =>
      (source === "all" || row.source_type === source) &&
      (department === "all" || row.department === department) &&
      (!term || [row.summary, row.resolution, reference(row), names.get(row.follow_up_user_id), names.get(row.submitted_by)]
        .some(field => field?.toLowerCase().includes(term))));
  }, [groups, queue, search, names, source, department]);
  const missing = target && feed && !groups.all.some(row => row.id === target);
  const filtered = queue !== "open" || Boolean(search || source !== "all" || department !== "all");
  const disabled = loading || busy || Boolean(loadError);
  const name = (id: string) => names.get(id) || "Name unavailable";
  useEffect(() => {
    if (!target || focused.current === target || loadError || loading) return;
    const record = document.getElementById("cash-follow-up-" + target);
    if (record) {
      record.focus({ preventScroll: true });
      record.scrollIntoView?.({ block: "nearest" });
      focused.current = target;
    }
  }, [target, feed, loading, loadError]);

  function reset(next?: string) {
    setTarget(next); setQueue(next ? "all" : "open");
    setSearch(""); setSource("all"); setDepartment("all"); setError("");
  }
  async function save(action: SaveAction) {
    if (disabled || saving.current) return;
    saving.current = true;
    setBusy(true); setMessage(""); setError("");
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
  function updateFilter(change: (value: string) => void) {
    return (value: string) => {
      setMessage(""); setError("");
      if (missing) setTarget(undefined);
      change(value);
    };
  }
  const changeQueue = updateFilter(value => setQueue(value as HandoverQueue));
  return <section className="si-workspace si-large oh-workspace">
    <header className="si-title">
      <div><small>{manager ? "All departments" : departmentLabel(role)}</small><h1>Operational handover</h1></div>
      <div className="oh-actions">
        <button type="button" className="si-button" disabled={busy || loading} aria-label="Refresh handovers" onClick={() => void load()}><RefreshCw size={16} /></button>
        <button type="button" className="si-button primary" disabled={disabled || !feed} onClick={() => setTask({ kind: "create" })}><Plus size={17} />New handover</button>
      </div>
    </header>
    {message && <div className="oh-success" role="status"><CircleCheck size={17} />{message}</div>}
    {error && <p className="oh-alert" role="alert">{error}</p>}
    {loadError && <div className="oh-alert si-box" role="alert"><span>{loadError} Follow-up status could not be confirmed.</span>
      <button type="button" className="si-button" disabled={loading} onClick={() => void load()}>Retry handovers</button>
    </div>}
    {loading && !feed && <p className="si-box si-empty" role="status">Loading handovers…</p>}
    {feed && <div className="oh-content" hidden={Boolean(loadError)} aria-busy={loading}>
      <ModuleSummaryCards layout="workload" ariaLabel="Handover queues" activeQueue={queue} onSelect={key => changeQueue(queue === key ? "open" : key)} cards={[
        { label: "Assigned to me", value: groups.mine.length, queue: "mine", hint: groups.mine.filter(row => !row.acknowledged_at).length + " to acknowledge", tone: "active", icon: UserRound },
        { label: "Needs acknowledgement", value: groups.waiting.length, queue: "waiting", hint: "Awaiting staff response", tone: "attention", icon: Clock3 },
        { label: "In progress", value: groups.progress.length, queue: "progress", hint: "Awaiting resolution", tone: "today", icon: ListChecks },
        { label: "Resolved", value: groups.resolved.length, queue: "resolved", hint: "Completed follow-ups", tone: "done", icon: CheckCheck },
      ]} />
      <div className="si-tools">
        <HavenSearchInput label="Search handovers" placeholder="Concern, reference or staff" debounceMs={0} value={search} onValueChange={updateFilter(setSearch)} />
        <HavenSelect ariaLabel="Handover status" value={queue} options={queueOptions} onChange={changeQueue} />
        <HavenSelect ariaLabel="Source" value={source} options={sourceOptions} onChange={updateFilter(setSource)} />
        {manager && <HavenSelect ariaLabel="Department" value={department} options={departmentOptions} onChange={updateFilter(setDepartment)} />}
        {filtered && <button type="button" className="si-link" onClick={() => reset()}>Clear filters</button>}
      </div>
      {missing ? <div className="si-box si-empty" role="status"><h3>Linked handover unavailable</h3>
        <p>This record is outside the latest 100 handovers you can view.</p>
        <button className="si-link" onClick={() => reset()}>Show unresolved handovers</button>
      </div> : !rows.length ? <div className="si-box si-empty" role="status"><h3>{filtered ? "No matching handovers" : "No unresolved handovers"}</h3>
        <p>{filtered ? "Adjust the filters or clear your search." : "No open follow-ups in the latest 100 records you can view."}</p>
      </div> : <StaffInbox key={target} initialId={target} rows={rows} name="handover" noun="handovers" title="Handover inbox"
        icon={Inbox} label={jumpLabel} hint={rows.length + " of " + groups.all.length}
        renderEntry={(row, selected, select) => {
          const Icon = icons[row.source_type as SourceType] ?? Inbox;
          return <InboxEntry selected={selected} onSelect={select} icon={<Icon aria-hidden="true" />}
            label={"Open " + reference(row) + " · " + row.summary}
            title={<span className="oh-preview">{row.summary}</span>}
            subtitle={sourceLabel(row.source_type) + " · " + (row.follow_up_user_id === actorId ? "You" : name(row.follow_up_user_id))}
            status={<><span data-stage={handoverState(row)}>{row.resolved_at ? "Resolved" : row.acknowledged_at ? "In progress" : "Pending"}</span>
              <time dateTime={row.submitted_at}>{relativeTime(row.submitted_at, now)}</time></>} />;
        }}>
        {row => {
          const stage = stages[handoverState(row)];
          const canAct = canActOnHandover(row, actorId, role);
          return <section className="si-box si-body oh-detail" role="region" aria-label="Shift follow-up" id={"cash-follow-up-" + row.id} tabIndex={-1}>
            <header className="si-record">
              <div><small>{departmentLabel(row.department || role)} · {relativeTime(row.submitted_at, now)}</small>
                <h2 tabIndex={-1}>{sourceLabel(row.source_type)}</h2></div>
              <StatusBadge status={stage.badge} label={stage.label} size="sm" showIcon={false} />
            </header>
            <p className="oh-reference">{row.source_id}</p>
            <p className="oh-concern">{row.summary}</p>
            <dl className="si-facts">
              <div><dt>Assigned to</dt><dd>{name(row.follow_up_user_id)}</dd></div>
              <div><dt>Submitted by</dt><dd>{name(row.submitted_by)}</dd></div>
            </dl>
            <div className="si-actions">
              {canAct && <button type="button" className="si-button primary" disabled={disabled} onClick={() => {
                if (row.acknowledged_at) setTask({ kind: "resolve", row });
                else void save({ action: "acknowledge", id: row.id, version: row.version })
                  .catch(cause => setError(userMessage(cause, "Unable to acknowledge. Refresh to try again.")));
              }}>{busy ? "Saving…" : row.acknowledged_at ? "Record resolution" : "Acknowledge"}</button>}
              {onOpenSource && <button type="button" className="si-button" disabled={busy} onClick={() => onOpenSource(row.source_type, row.source_id)}>Open source</button>}
            </div>
            <Timeline row={row} />
            {row.resolved_at && row.resolution && <div className="si-prompt"><h3>Resolution</h3><p>{row.resolution}</p></div>}
          </section>;
        }}
      </StaffInbox>}
      <small className="oh-scope">{loading ? "Refreshing handovers…" : "Latest 100 handovers you can view · Manila time"}</small>
    </div>}
    {task && feed && !loadError && <HandoverDialog task={task} role={role} staff={feed.staff} busy={busy} onClose={() => setTask(null)} onSave={save} />}
  </section>;
}
