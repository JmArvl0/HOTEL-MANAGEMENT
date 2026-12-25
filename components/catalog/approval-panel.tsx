"use client";

import { useCallback, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Check, Loader2, Plus, Search, X, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { ModalRows, SideTicket } from "@/components/ui/modal-parts";
import { HavenDataToolbar, HavenEmptyState, HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { StatusBadge } from "@/components/ui/StatusBadge";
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
  };
  /** What the decision is about, shown in the approve, reject and stop dialogs. */
  review?: (item: T, loaded: ApprovalList<T>) => ReactNode;
  Form: ComponentType<ApprovalFormProps>;
};

const FILTERS = [["all", "All"], ["pending", "Waiting"], ["active", "Active"], ["closed", "Ended"]] as const;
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
  const [filter, setFilter] = useState("all");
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
    const group = item.status === "pending" ? "pending" : shown.state.tone === "active" ? "active" : "closed";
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

  return <>
    <PageHeader variant="band" eyebrow="Pricing" title={config.title} subtitle={canReview ? config.subtitle.review : config.subtitle.create}
      actions={canCreate && loaded ? <button type="button" className="btn btn-accent" onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" /><span>New {one}</span></button> : undefined} />
    <HavenDataToolbar label={`Search and filter ${many}`}
      search={<HavenSearchInput value={search} onValueChange={value => { setSearch(value); page.setPage(1); }} label={`Search ${many}`} placeholder={`Search ${many}...`} />}
      quickFilters={<HavenFilterBadges label="Status" value={filter} onChange={value => { setFilter(value); page.setPage(1); }}
        options={FILTERS.map(([value, label]) => ({ value, label, count: !loaded ? undefined : value === "all" ? rows.length : rows.filter(row => row.group === value).length }))} />}
      resultCount={loaded ? visible.length : undefined} resultNoun={many} hasActiveFilters={search.trim() !== "" || filter !== "all"}
      onClearFilters={() => { setSearch(""); setFilter("all"); }} />
    {error && !loaded ? <HavenEmptyState icon={<Icon />} title={`${config.title} unavailable`} body={error}
      action={<button type="button" className="btn btn-soft" onClick={() => void load()}>Try again</button>} />
    : !loaded ? <div className="empty" role="status"><Loader2 className="spin" aria-hidden="true" /><h3>Loading {many}…</h3></div>
    : !visible.length ? <HavenEmptyState icon={rows.length ? <Search /> : <Icon />} title={rows.length ? `No ${many} match` : `No ${many} yet`}
      body={rows.length ? "Try another search or filter." : canCreate ? config.empty.create : config.empty.review} />
    : <div className="data-panel">
      <ul className="approval-list">
        {page.rows.map(({ item, heading, name, state, text, facts }) => <li key={item.id} className="approval-row" aria-busy={busyId === item.id || undefined}>
          <div className="approval-row-main">
            <h3>{heading} <StatusBadge status={state.tone} label={state.label} size="sm" /></h3>
            <p>{text}</p>
            <p className="muted">{item.decision_reason ? `${DECIDED[item.status]}: ${item.decision_reason}` : `Reason: ${item.reason}`}</p>
          </div>
          <dl className="approval-row-usage">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <div className="approval-row-actions">
            {item.status === "pending" && canReview && <>
              <button type="button" className="table-action view-action" disabled={Boolean(busyId)} onClick={() => void decide(item, name, "approve")}><Check size={14} aria-hidden="true" /> Approve{" "}<span className="sr-only">{name}</span></button>
              <button type="button" className="table-action danger-action" disabled={Boolean(busyId)} onClick={() => void decide(item, name, "reject")}><X size={14} aria-hidden="true" /> Reject{" "}<span className="sr-only">{name}</span></button>
            </>}
            {(item.status === "active" || item.status === "pending" && canCreate) && <button type="button" className="table-action danger-action" disabled={Boolean(busyId)} onClick={() => void decide(item, name, "stop")}>Stop{" "}<span className="sr-only">{name}</span></button>}
          </div>
        </li>)}
      </ul>
      <TablePagination {...page} onPageChange={page.setPage} noun={many} allTotal={rows.length} />
    </div>}
    {creating && loaded && <Form roomTypes={loaded.roomTypes} today={loaded.today} onClose={() => setCreating(false)}
      onCreated={name => { setCreating(false); toasts.push({ title: `${name} sent for approval.`, tone: "success" }); void load(); }} />}
    {dialogs.view}
    <ToastStack controller={toasts} />
  </>;
}
