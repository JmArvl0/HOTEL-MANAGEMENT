"use client";

import { useCallback, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Loader2, Plus, Search, type LucideIcon } from "lucide-react";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { ModalRows, SideTicket } from "@/components/ui/modal-parts";
import { HavenEmptyState, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { FocusHeading, FocusTabs, FocusTag, type FocusTone } from "@/components/ui/staff-focus";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import "./approval-panel.css";

type Action = "approve" | "reject" | "stop";
type Item = { id: string; status: "pending" | "active" | "rejected" | "retired"; reason: string; decision_reason: string | null };
export type ApprovalList<T> = { data: T[]; roomTypes: { id: string; name: string }[]; today: string };
export type ApprovalFormProps = { roomTypes: { id: string; name: string }[]; today: string; onClose: () => void; onCreated: (name: string) => void };
export type ApprovalConfig<T extends Item> = {
  /** Also takes POST, `/[id]/review` and `/[id]/retire`. */
  endpoint: string;
  title: string; one: string; many: string; icon: LucideIcon;
  subtitle: { create: string; review: string };
  empty: { create: string; review: string };
  messages: Record<Action, string>;
  describe: (item: T, loaded: ApprovalList<T>) => {
    heading: string; text: string; state: { label: string; tone: string };
    /** Tells two items apart in buttons and messages. Defaults to the heading. */
    name?: string; facts: [label: string, value: ReactNode][];
    /** The torn-off end of the ticket: what it gives or does, and a few words under it. */
    stub: [value: string, label: string];
    /** How much of a limit is used up. */
    meter?: { used: number; max: number };
  };
  /** One line under the title once the list has loaded. Falls back to the subtitle. */
  total?: (items: T[]) => string | undefined;
  /** What the decision is about, shown in the approve, reject and stop dialogs. */
  review?: (item: T, loaded: ApprovalList<T>) => ReactNode;
  Form: ComponentType<ApprovalFormProps>;
};

const FILTERS = [["all", "All"], ["pending", "Waiting"], ["active", "Active"], ["closed", "Ended"]] as const;
type Filter = (typeof FILTERS)[number][0];
const TONES: Record<Exclude<Filter, "all">, FocusTone> = { pending: "warning", active: "ok", closed: "plain" };
const DECIDED = { pending: "Reason", active: "Approved", rejected: "Rejected", retired: "Stopped" };
const ACTIONS = { approve: ["Approve", "approved"], reject: ["Reject", "rejected"], stop: ["Stop", "stopped"] } as const;
const reasonCheck = (value: string) => value.trim().length < 3 ? "Enter a reason (at least 3 characters)." : null;

/** Shared screen for things a Manager creates, Owner or Admin approves, and any of them can stop. */
export function ApprovalPanel<T extends Item>({ config, canCreate, canReview }: { config: ApprovalConfig<T>; canCreate: boolean; canReview: boolean }) {
  const { endpoint, one, many, icon: Icon, describe, Form } = config;
  const dialogs = useActionDialogs();
  const toasts = useToasts();
  const [loaded, setLoaded] = useState<ApprovalList<T> | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic(endpoint, { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok) { setError(userMessage(body.error, `Unable to load ${many}.`)); return; }
      setLoaded(body as ApprovalList<T>);
      setError("");
    } catch { if (!signal?.aborted) setError(`Unable to load ${many}.`); }
  }, [endpoint, many]);
  useInitialLoad(load);

  const rows = useMemo(() => (loaded?.data ?? []).map(item => {
    const shown = describe(item, loaded!);
    const group: Exclude<Filter, "all"> = item.status === "pending" ? "pending" : shown.state.tone === "active" ? "active" : "closed";
    return { item, group, ...shown, name: shown.name ?? shown.heading };
    // Items that need a decision come first. Array.sort keeps the newest-first order within each group.
  }).sort((a, b) => Number(b.group === "pending") - Number(a.group === "pending")), [describe, loaded]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(row => (filter === "all" || row.group === filter) && (!term || `${row.heading} ${row.text} ${row.item.reason}`.toLowerCase().includes(term)));
  }, [rows, search, filter]);
  const page = useTablePagination(visible);

  async function decide(item: T, name: string, action: Action) {
    const [verb, done] = ACTIONS[action];
    const reason = await dialogs.askPrompt({
      title: `${verb} ${name}?`, message: config.messages[action], label: "Your reason", required: true, validation: reasonCheck,
      submitText: verb, variant: action === "approve" ? "default" : "danger",
      aside: value => <><h3>What the Manager will see</h3><SideTicket to={name} level={done[0].toUpperCase() + done.slice(1)} tone={action === "approve" ? "ok" : "bad"} text={value} empty="Your reason shows here" /></>,
      summary: <>
        {config.review ? config.review(item, loaded!) : <p>{describe(item, loaded!).text}</p>}
        <ModalRows rows={[["Manager's reason", item.reason]]} />
      </>,
    });
    if (!reason?.trim()) return;
    setBusyId(item.id);
    try {
      const response = await fetchPublic(`${endpoint}/${item.id}/${action === "stop" ? "retire" : "review"}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "stop" ? { reason: reason.trim() } : { decision: action, reason: reason.trim() }),
      });
      const body = await readResponse(response);
      if (response.ok) toasts.push({ title: `${name} ${done}.`, tone: "success" });
      else toasts.push({ title: userMessage(body.error, `Unable to review the ${one}.`), tone: "error", duration: 0 });
      await load();
    } catch { toasts.push({ title: `Unable to review the ${one}.`, tone: "error", duration: 0 }); }
    finally { setBusyId(""); }
  }

  const waiting = rows.filter(row => row.group === "pending").length;
  const title = !loaded ? config.title : !waiting ? `No ${one} is waiting` : `${waiting} ${waiting === 1 ? `${one} waits` : `${many} wait`} for approval`;
  const total = loaded && config.total?.(loaded.data);

  return <div className="si-workspace si-large">
    <FocusHeading title={title} text={total || (canReview ? config.subtitle.review : config.subtitle.create)}>
      {canCreate && loaded && <button type="button" className="si-button primary" onClick={() => setCreating(true)}><Plus size={18} aria-hidden="true" />New {one}</button>}
    </FocusHeading>
    <div className="ticket-tools">
      <HavenSearchInput value={search} onValueChange={value => { setSearch(value); page.setPage(1); }} label={`Search ${many}`} placeholder={`Search ${many}`} />
      <FocusTabs label="Status" value={filter} onChange={value => { setFilter(value); page.setPage(1); }}
        options={FILTERS.map(([value, label]) => ({ value, label, count: !loaded ? undefined : value === "all" ? rows.length : rows.filter(row => row.group === value).length }))} />
    </div>
    {error && !loaded ? <HavenEmptyState icon={<Icon />} title={`${config.title} unavailable`} body={error}
      action={<button type="button" className="btn btn-soft" onClick={() => void load()}>Try again</button>} />
    : !loaded ? <div className="empty" role="status"><Loader2 className="spin" aria-hidden="true" /><h3>Loading {many}…</h3></div>
    : !visible.length ? <HavenEmptyState icon={rows.length ? <Search /> : <Icon />} title={rows.length ? `No ${many} match` : `No ${many} yet`}
      body={rows.length ? "Try another search or filter." : canCreate ? config.empty.create : config.empty.review} />
    : <>
      <ul className="ticket-list">
        {page.rows.map(({ item, group, heading, name, state, text, facts, stub, meter }) => <li key={item.id} className="ticket" data-group={group} aria-busy={busyId === item.id || undefined}>
          <div className="ticket-stub"><b>{stub[0]}</b><span>{stub[1]}</span></div>
          <div className="ticket-main">
            <h3>{heading} <FocusTag tone={TONES[group]}>{state.label}</FocusTag></h3>
            <p>{text}</p>
            {meter && <div className="ticket-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, meter.used / meter.max * 100)}%` }} data-low={meter.used / meter.max >= .8 || undefined} /></div>}
            <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            <p>{item.decision_reason ? `${DECIDED[item.status]}: ${item.decision_reason}` : `Reason: ${item.reason}`}</p>
          </div>
          <div className="ticket-actions">
            {item.status === "pending" && canReview && <>
              <button type="button" className="si-button primary" disabled={Boolean(busyId)} onClick={() => void decide(item, name, "approve")}>Approve{" "}<span className="sr-only">{name}</span></button>
              <button type="button" className="si-button danger" disabled={Boolean(busyId)} onClick={() => void decide(item, name, "reject")}>Reject{" "}<span className="sr-only">{name}</span></button>
            </>}
            {(item.status === "active" || item.status === "pending" && canCreate) && <button type="button" className="si-button danger" disabled={Boolean(busyId)} onClick={() => void decide(item, name, "stop")}>Stop{" "}<span className="sr-only">{name}</span></button>}
          </div>
        </li>)}
      </ul>
      {page.pageCount > 1 && <TablePagination {...page} onPageChange={page.setPage} noun={many} allTotal={rows.length} />}
    </>}
    {creating && loaded && <Form roomTypes={loaded.roomTypes} today={loaded.today} onClose={() => setCreating(false)}
      onCreated={name => { setCreating(false); toasts.push({ title: `${name} sent for approval.`, tone: "success" }); void load(); }} />}
    {dialogs.view}
    <ToastStack controller={toasts} />
  </div>;
}
