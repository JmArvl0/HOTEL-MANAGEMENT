"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { CalendarDays, CalendarRange, CalendarX2, List, Loader2, Plus, RefreshCw, Search, Ticket } from "lucide-react";
import { HavenEmptyState, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { Modal } from "@/components/ui/Modal";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { formatPeso } from "@/lib/format";
import type { Role } from "@/lib/types";
import { BookingRuleCalendar } from "./booking-rule-calendar";
import { RuleBrief, RuleDecision, RuleHistory, RuleTag, type Decision, type DetailAction } from "./booking-rule-brief";
import { describeRule, type Basis, type RuleList, type RuleRow } from "./booking-rule-model";
import { StayTest } from "./stay-test";
import "./booking-rule-brief.css";
import "./booking-rule-calendar.css";

export type ApprovalFormProps = {
  roomTypes: RuleList["roomTypes"]; today: string; initialDate?: string; initialField?: "book" | "stay";
  onClose: () => void; onCreated: (name: string) => void;
};
export type ApprovalPanelProps = {
  role: Role;
  navigation?: { tabs: ReactNode; calendar: boolean; setCalendar: (show: boolean) => void; day: string; setDay: (date: string) => void };
};

const FILTERS = [
  { value: "all", label: "All statuses" }, { value: "pending", label: "Pending" }, { value: "active", label: "Active" },
  { value: "scheduled", label: "Scheduled" }, { value: "ended", label: "Ended" },
];
const DONE = { approve: "approved", reject: "rejected", stop: "stopped" };

function BriefRow({ row, selected, onClick }: { row: RuleRow; selected: boolean; onClick: () => void }) {
  const Icon = "code" in row.item ? Ticket : row.item.kind === "min_stay" ? CalendarRange : CalendarX2;
  return <li>
    <button type="button" className="br-entry" aria-pressed={selected} onClick={onClick}>
      <span className="br-square"><Icon size={18} aria-hidden="true" /></span>
      <span className="br-name"><strong>{row.heading}</strong><small>{row.offer ? "Book " : "Arrive "}{row.period}</small></span>
      <span className="br-offer">{row.offer && <b>{row.offer}</b>}<RuleTag row={row} /></span>
    </button>
  </li>;
}

type Props = Pick<ApprovalPanelProps, "navigation"> & {
  kind: "promo" | "stay"; Form: ComponentType<ApprovalFormProps>; canCreate: boolean; canReview: boolean;
};

export function ApprovalPanel({ kind, navigation, Form, canCreate, canReview }: Props) {
  const promo = kind === "promo";
  const endpoint = promo ? "/api/catalog/promo-codes" : "/api/catalog/stay-rules";
  const one = promo ? "promo code" : "stay rule";
  const many = one + "s";
  const title = promo ? "Promo codes" : "Stay rules";
  const [calendarFallback, setCalendarFallback] = useState(false);
  const [dayFallback, setDayFallback] = useState("");
  const { calendar, setCalendar, day, setDay } = navigation ?? {
    calendar: calendarFallback, setCalendar: setCalendarFallback, day: dayFallback, setDay: setDayFallback,
  };
  const [basis, setBasis] = useState<Basis>("booking");
  const [loaded, setLoaded] = useState<RuleList | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [task, setTask] = useState<{ row: RuleRow; action: DetailAction } | null>(null);
  const [saving, setSaving] = useState(false);
  const [compact, setCompact] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toasts = useToasts();

  useEffect(() => {
    if (!root.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setCompact(entry.contentRect.width < 840));
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    setReading(true);
    try {
      const response = await fetchPublic(endpoint, { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !Array.isArray(body.data) || !Array.isArray(body.roomTypes) || !body.today) {
        setError(userMessage(body.error, `Unable to load ${many}.`)); return;
      }
      setLoaded(body as RuleList);
      setError("");
    } catch { if (!signal?.aborted) setError(`Unable to load ${many}.`); }
    finally { if (!signal?.aborted) setReading(false); }
  }, [endpoint, many]);
  useInitialLoad(load);

  const rows = useMemo(() => loaded ? loaded.data.map(item => describeRule(item, loaded))
    .sort((a, b) => Number(b.group === "pending") - Number(a.group === "pending")) : [], [loaded]);
  const totalSaved = useMemo(() => rows.reduce((sum, { item }) => sum + ("code" in item ? Number(item.discount_given || 0) : 0), 0), [rows]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(row => (filter === "all" || row.group === filter) && row.search.includes(term));
  }, [rows, search, filter]);
  const page = useTablePagination(visible, 8);
  const current = page.rows.find(row => row.item.id === selected) ?? page.rows[0];
  const detail = detailId ? rows.find(row => row.item.id === detailId) : undefined;
  const disabled = !!error || reading || saving;
  const date = day || loaded?.today || "";
  function resetList() { setSearch(""); setFilter("all"); page.setPage(1); setSelected(""); }

  async function decide(row: RuleRow, action: Decision, reason: string) {
    if (disabled || (action === "approve" && row.lapsed)) return;
    const { item, name } = row;
    setSaving(true);
    try {
      const response = await fetchPublic(`${endpoint}/${item.id}/${action === "stop" ? "retire" : "review"}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "stop" ? { reason } : { decision: action, reason }),
      });
      const body = await readResponse(response);
      const done = action === "stop" && item.status === "pending" ? "withdrawn" : DONE[action];
      if (response.ok) toasts.push({ title: `${name} ${done}.`, tone: "success" });
      else toasts.push({ title: userMessage(body.error, `Unable to review the ${one}.`), tone: "error", duration: 0 });
    } catch { toasts.push({ title: `Unable to confirm the ${one} decision. Check its status before trying again.`, tone: "error", duration: 0 }); }
    finally { setTask(null); setDetailId(null); await load(); setSaving(false); }
  }

  const brief = (row: RuleRow) => loaded && <RuleBrief key={row.item.id} row={row} list={loaded}
    canCreate={canCreate} canReview={canReview} disabled={disabled} open={action => setTask({ action, row })} />;

  return <div className="br-workspace" ref={root}>
    <header className="br-top">
      <h1>{navigation ? "Promos & stay rules" : title}</h1>
      {navigation?.tabs}
      <div className="br-switch" role="group" aria-label="View">
        <button type="button" aria-pressed={!calendar} onClick={() => setCalendar(false)}><List size={16} aria-hidden="true" />Brief</button>
        <button type="button" aria-pressed={calendar} onClick={() => setCalendar(true)}><CalendarDays size={16} aria-hidden="true" />Calendar</button>
      </div>
      <button type="button" className="br-button br-icon" aria-label={"Refresh " + many} title="Refresh" disabled={reading || saving} onClick={() => void load()}>
        <RefreshCw size={17} className={reading ? "spin" : ""} aria-hidden="true" />
      </button>
      {canCreate && loaded && <button type="button" className="br-button br-primary" disabled={disabled} onClick={() => setCreating(true)}>
        <Plus size={17} aria-hidden="true" />New {one}
      </button>}
    </header>

    {error && <div className="br-error br-line" role="alert">
      <span>{error}{loaded && " Showing the previous list. Refresh before making changes."}</span>
      <button type="button" className="br-button" disabled={reading} onClick={() => void load()}>Try again</button>
    </div>}
    {!loaded ? !error && <div className="br-loading" role="status"><Loader2 size={20} className="spin" aria-hidden="true" />Loading {many}…</div>
    : calendar ? <BookingRuleCalendar rows={rows} day={date} today={loaded.today} promo={promo} basis={basis} choose={setDay}
      setBasis={setBasis} open={row => setDetailId(row.item.id)} all={() => { resetList(); setCalendar(false); }} />
    : <div className="br-split" data-compact={compact || !current || undefined}>
      <section className="br-card br-queue" aria-label={title}>
        <div className="br-filters">
          <HavenSearchInput value={search} onValueChange={value => { setSearch(value); page.setPage(1); }} debounceMs={120}
            label={"Search " + many} placeholder="Search" />
          <HavenSelect ariaLabel="Status" value={filter} options={FILTERS} onChange={value => { setFilter(value); page.setPage(1); }} />
        </div>
        {current ? <ul>
          {page.rows.map(row => <BriefRow key={row.item.id} row={row} selected={!compact && current.item.id === row.item.id}
            onClick={() => { setSelected(row.item.id); if (compact) setDetailId(row.item.id); }} />)}
        </ul> : <HavenEmptyState icon={rows.length ? <Search /> : promo ? <Ticket /> : <CalendarRange />}
          title={rows.length ? "No matches" : `No ${many} yet`} body={rows.length ? "Try another search or filter." : canCreate
            ? "New proposals go to the Owner or Admin for approval." : "Manager proposals appear here."}
          action={rows.length ? <button type="button" className="br-button" onClick={resetList}>Clear filters</button> : undefined} />}
        {page.pageCount > 1 && <TablePagination {...page} onPageChange={page.setPage} noun={many} allTotal={rows.length} />}
        {totalSaved > 0 && <div className="br-total">Saved across all codes <b>{formatPeso(totalSaved)}</b></div>}
      </section>
      {!compact && current && <div className="br-card br-selected">{brief(current)}</div>}
    </div>}

    {creating && loaded && <Form roomTypes={loaded.roomTypes} today={loaded.today}
      initialDate={calendar && date >= loaded.today ? date : undefined} initialField={basis === "booking" ? "book" : "stay"}
      onClose={() => setCreating(false)} onCreated={name => {
        setCreating(false); resetList(); setCalendar(false);
        toasts.push({ title: `${name} sent for approval.`, tone: "success" }); void load();
      }} />}
    {detail && !task && <Modal isOpen title={promo ? "Promo details" : "Stay rule details"} onClose={() => setDetailId(null)}>{brief(detail)}</Modal>}
    {task && loaded && (task.action === "history" ? <RuleHistory row={task.row} close={() => setTask(null)} />
      : task.action === "test" ? <StayTest item={task.row.item} items={loaded.data} rooms={loaded.roomTypes} today={loaded.today} onClose={() => setTask(null)} />
      : <RuleDecision row={task.row} action={task.action} saving={saving} close={() => setTask(null)}
        onSubmit={reason => void decide(task.row, task.action as Decision, reason)} />)}
    <ToastStack controller={toasts} />
  </div>;
}
