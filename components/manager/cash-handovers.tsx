"use client";

import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { ArrowUpRight, CheckCheck, ChevronDown, ChevronRight, CircleDot, ClipboardCheck, Clock3, History, Inbox, Mail, Plus, UserRound, Wallet } from "lucide-react";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { cashDate, cashDifference, cashMoney, selectCashShifts, type CashRecord } from "@/lib/cash-shift-display";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { initials } from "@/lib/format";
import { relativeTime } from "@/lib/notification-display";
import { canActOnHandover, handoverQueues, handoverState, queueLabels, type HandoverFeed, type HandoverQueue } from "@/lib/operational-handover";
import type { ShiftHandover } from "@/lib/operations";
import type { Role } from "@/lib/types";
import CashCloseNextSteps from "./cash-close-next-steps";
import { InboxEntry, StaffInbox } from "./staff-inbox";
import "./staff-inbox.css";
import "./cash-handovers.css";

type Props = {
  actorId: string;
  role: Role;
  shifts: readonly CashRecord[];
  now: number;
  preview: boolean;
  onOpen: (id?: string) => void;
  onCreateHandover: (shift: CashRecord) => void;
  onOpenReport: (date: string) => void;
  onViewShift: (id: string) => void;
  onViewHandovers?: () => void;
  onViewHistory?: () => void;
};

const statuses = {
  waiting: { icon: Clock3, tone: "warn", label: queueLabels.waiting },
  progress: { icon: CircleDot, tone: "info", label: queueLabels.progress },
  resolved: { icon: CheckCheck, tone: "good", label: queueLabels.resolved },
};
const filters = Object.entries(queueLabels).map(([value, label]) => ({ value, label }));
const reference = (row: ShiftHandover) => "Shift #" + row.source_id.slice(0, 8);

function HandoverDetail({ row, name, actorId, role, now, shifts, onViewShift, onOpen }: Pick<Props,
  "actorId" | "role" | "now" | "shifts" | "onViewShift" | "onOpen"> & {
    row: ShiftHandover; name: (id: string) => string;
  }) {
  const { icon: Icon, tone, label } = statuses[handoverState(row)];
  const linked = shifts.some(shift => shift.id === row.source_id);
  const canAct = canActOnHandover(row, actorId, role);
  const action = row.resolved_at ? "View resolution" : canAct && !row.acknowledged_at ? "Review to acknowledge" : "View follow-up";
  return <article aria-label="Selected handover" className="si-box cash-hd-detail">
    <div><span className="cash-tag" data-tone={tone}><Icon size={15} aria-hidden="true" />{label}</span></div>
    <h2 tabIndex={-1}>{row.summary}</h2>
    <p><UserRound size={16} aria-hidden="true" /><span>Assigned to {name(row.follow_up_user_id)}{row.follow_up_user_id === actorId && " (you)"}</span></p>
    {row.resolved_at && row.resolution && <div className="cash-hd-resolution"><strong>Resolution</strong><p>{row.resolution}</p></div>}
    <details>
      <summary>Handover history<ChevronDown size={16} aria-hidden="true" /></summary>
      <dl>
        <div><dt>Source</dt><dd>{reference(row)}</dd></div>
        <div><dt>Submitted by</dt><dd>{name(row.submitted_by)} · {relativeTime(row.submitted_at, new Date(now))}</dd></div>
        <div><dt>Sent (Manila)</dt><dd>{cashDate(row.submitted_at)}</dd></div>
        {row.acknowledged_at && <div><dt>Acknowledged</dt><dd>{cashDate(row.acknowledged_at)}</dd></div>}
        {row.resolved_at && <div><dt>Resolved</dt><dd>{cashDate(row.resolved_at)}</dd></div>}
      </dl>
    </details>
    {!linked && <p>The linked drawer is unavailable.</p>}
    <div className="cash-hd-links">
      {linked && <button type="button" className="cash-button" onClick={() => onViewShift(row.source_id)}>
        <Wallet size={16} aria-hidden="true" />View shift
      </button>}
      <button type="button" className="cash-button cash-primary" onClick={() => onOpen(row.id)}>
        {action}<ArrowUpRight size={16} aria-hidden="true" />
      </button>
    </div>
  </article>;
}

function PreviewNote({ featured, actorId, limited, onOpen, onViewHandovers }: Pick<Props, "actorId" | "onOpen" | "onViewHandovers"> & {
  featured?: ShiftHandover; limited: boolean;
}) {
  const description = useId();
  const label = useId();
  const summary = useId();
  if (!featured) return <button type="button" className="cash-hd-row" onClick={onViewHandovers ?? (() => onOpen())}
    aria-labelledby={label} aria-describedby={summary}>
    <span className="cash-hd-icon"><Inbox size={18} aria-hidden="true" /></span>
    <span><strong id={label}>View handovers</strong><small id={summary}>No open cash handovers{limited && " in the latest 100 notes"}</small></span>
    <ChevronRight size={16} aria-hidden="true" />
  </button>;
  return <button type="button" className="cash-hd-row" onClick={() => onOpen(featured.id)} aria-labelledby={label} aria-describedby={description + " " + summary}>
    <span className="cash-hd-icon" data-warn={!featured.acknowledged_at}><Mail size={18} aria-hidden="true" /></span>
    <span>
      <strong id={label}>View follow-up</strong>
      <span id={description} className="cash-hd-state">{!featured.acknowledged_at && featured.follow_up_user_id === actorId
        ? "Awaiting your acknowledgement" : statuses[handoverState(featured)].label}</span>
      <small id={summary} className="cash-hd-clip">{featured.summary}</small>
    </span>
    <ChevronRight size={16} aria-hidden="true" />
  </button>;
}

export function CashHandovers(props: Props) {
  if (props.role !== "front_desk" && props.role !== "manager") return null;
  return <CashFollowUp key={`${props.role}:${props.actorId}`} {...props} />;
}

function CashFollowUp({ actorId, role, shifts, now, preview, onOpen, onOpenReport, onCreateHandover, onViewShift, onViewHandovers, onViewHistory }: Props) {
  const [feed, setFeed] = useState<HandoverFeed | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [queue, setQueue] = useState<HandoverQueue>("open");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic("/api/staff/handovers", { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (!response.ok || !Array.isArray(body.data?.handovers) || !Array.isArray(body.data?.staff)) {
          throw new Error(body.error || "Unable to load cash handovers.");
        }
        if (!controller.signal.aborted) setFeed(body.data);
      } catch (cause) {
        if (!controller.signal.aborted) setError(userMessage(cause, "Unable to load handovers."));
      }
    }
    void load();
    return () => controller.abort();
  }, [retry]);

  const groups = useMemo(() => {
    // The feed is newest first. Within each priority, surface the oldest cash concern first.
    const notes = (feed?.handovers ?? []).filter(row => row.source_type === "cash_shift")
      .sort((a, b) => Date.parse(a.submitted_at) - Date.parse(b.submitted_at) || a.id.localeCompare(b.id));
    const queues = handoverQueues(notes, actorId);
    return { ...queues, all: [...queues.open, ...queues.resolved] };
  }, [feed, actorId]);
  const names = useMemo(() => new Map(feed?.staff.map(person => [person.id, person.name])), [feed]);
  const { active, latestClosed } = useMemo(() => selectCashShifts(shifts), [shifts]);
  const source = latestClosed ?? active;
  const front = role === "front_desk";
  const limited = (feed?.handovers.length ?? 0) >= 100;
  const create = front && source && <button type="button" className={preview ? "cash-text-action" : "cash-button cash-primary"}
    onClick={() => onCreateHandover(source)}><Plus size={16} aria-hidden="true" />New handover</button>;
  let notice: ReactNode = null;
  if (error) notice = <div className="cash-hd-system" role="alert">
    <span>Cash follow-up could not be confirmed. {error}</span>
    <button type="button" className="cash-text-action" onClick={() => { setError(""); setRetry(n => n + 1); }}>Retry handovers</button>
  </div>;
  else if (!feed) notice = <div className="cash-hd-system" role="status">Loading handovers…</div>;

  if (preview) {
    const pending = !front && selectCashShifts(shifts.filter(shift => shift.status === "closed")).latestClosed;
    const difference = pending && cashDifference(pending.variance);
    return <section className="cash-hd-preview" aria-label={front ? "Shift follow-up" : "Drawer review"}>
      <header><h2>{front ? "Shift follow-up" : "Drawer review"}</h2>{create}</header>
      {pending && difference && <button type="button" className="cash-hd-row" onClick={() => onViewShift(String(pending.id))}>
        <span className="cash-hd-icon" data-warn="true"><ClipboardCheck size={18} aria-hidden="true" /></span>
        <span><strong>Review closed drawer</strong>
          <small>{String(pending.staff_name || cashDate(pending.closed_at))} · {difference.label}{difference.amount ? " " + cashMoney(difference.amount) : ""}</small>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
      {notice ?? <PreviewNote featured={groups.open[0]} actorId={actorId} limited={limited}
        onOpen={onOpen} onViewHandovers={onViewHandovers} />}
      {front && latestClosed && <CashCloseNextSteps shift={latestClosed} role={role} compact onOpenReport={onOpenReport}
        onCreateHandover={onCreateHandover} onOpenHandovers={onOpen} />}
      {!front && onViewHistory && <button type="button" className="cash-hd-row" onClick={onViewHistory}>
        <span className="cash-hd-icon"><History size={18} aria-hidden="true" /></span>
        <span><strong>Shift history</strong><small>Review earlier counts</small></span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
    </section>;
  }

  const name = (id: string) => names.get(id) || "Name unavailable";
  const term = query.trim().toLowerCase();
  const rows = groups[queue].filter(row => !term ||
    [row.summary, row.resolution, reference(row), row.source_id, names.get(row.submitted_by), names.get(row.follow_up_user_id)]
      .some(field => field?.toLowerCase().includes(term)));
  return <section aria-label="Shift follow-up" className="cash-hd-screen si-workspace" data-single={rows.length === 1}>
    <div className="cash-hd-tools">
      <HavenSearchInput label="Search cash handovers" placeholder="Find a note or teammate" value={query} onValueChange={setQuery} debounceMs={0} />
      <HavenSelect ariaLabel="Handover status" value={queue} onChange={key => setQueue(key as HandoverQueue)}
        options={front ? filters : filters.filter(item => item.value !== "mine")} />
      {create}
    </div>
    {notice ?? (!rows.length ? <div className="si-box cash-hd-none">
      <Inbox size={24} aria-hidden="true" />
      <p role="status">{term ? "No matching handovers" : queue === "open" ? "No unresolved handovers" :
        queue === "all" ? "No cash handovers" : "No handovers in this view"}</p>
      {(queue !== "all" || term) && <button type="button" className="cash-button" onClick={() => { setQuery(""); setQueue("all"); }}>Show all handovers</button>}
    </div> : <StaffInbox key={queue + ":" + term} rows={rows} name="handover" noun="handovers" title="Cash handovers" icon={Inbox}
      hint="" label={row => row.summary} renderEntry={(row, selected, select) => <InboxEntry selected={selected} onSelect={select}
        icon={<span aria-hidden="true" className="cash-hd-avatar">{names.get(row.follow_up_user_id) ? initials(name(row.follow_up_user_id)) : <UserRound size={16} />}</span>}
        title={row.summary} subtitle={(row.follow_up_user_id === actorId ? "You" : name(row.follow_up_user_id)) + " · " + statuses[handoverState(row)].label}
        status={<ChevronRight size={16} aria-hidden="true" />} />}>
      {row => <HandoverDetail key={row.id} row={row} role={role} actorId={actorId} name={name} shifts={shifts}
        now={now} onOpen={onOpen} onViewShift={onViewShift} />}
    </StaffInbox>)}
    <footer>
      {limited && <small>Cash notes in the latest 100 handovers</small>}
      <button type="button" className="cash-text-action" onClick={() => onOpen()}>Open handover log<ArrowUpRight size={16} aria-hidden="true" /></button>
    </footer>
  </section>;
}
