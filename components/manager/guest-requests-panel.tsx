"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowUpRight, BookOpen, Boxes, ChevronDown, ClipboardList, Inbox, Plus, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenFilterBadges, HavenSearchInput, HavenSkeletonList } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { ServiceArt } from "@/components/shared/service-art";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { askRepairNote } from "@/components/maintenance/repair-note";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import { ERROR_COPY, userMessage } from "@/lib/errors";
import { canAccess } from "@/lib/permissions";
import { clockTime, display, priorityLevels, queueCounts, queueLabels, requestQueue, stockIndex, stockLabels,
  type Queue, type StaffRequest, type StockFeed } from "@/lib/request-workspace";
import type { Role } from "@/lib/types";
import { useHotelResource } from "./hotel-operations-client";
import { DeskSheet } from "@/components/front-desk/desk-finance";
import { RequestSummary } from "./guest-request-summary";
import styles from "./staff-booking-dialog.module.css";
import { RequestDecision, type Escalation, type RequestTask } from "./guest-request-decision";
import { RequestDetail } from "./guest-request-detail";
import { RequestRow, RequestQueue } from "./guest-request-queue";
import { RequestIntake } from "./guest-request-intake";
import "./guest-requests.css";

const queues: Queue[] = ["all", "review", "service", "done"];
const alerts = [
  { value: "", label: "All conditions" },
  { value: "highPriority", label: "High priority or higher" },
  { value: "overdue", label: "Overdue" },
  { value: "blocked", label: "Out of stock" },
  { value: "escalated", label: "Escalated" },
] as const;
type AlertFilter = (typeof alerts)[number]["value"];
const priorities = [...priorityLevels].reverse();
const emptyRequests: StaffRequest[] = [];

async function submitRequest(url: string, payload: unknown) {
  const response = await fetchPublic(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const body = await readResponse(response);
  if (!response.ok || !("data" in body)) {
    const message = body.message ?? body.error;
    if (body.outcome === "unknown" || response.ok) throw new Error(ERROR_COPY.unknown);
    throw new Error(message === ERROR_COPY.fields ? (url.endsWith("/review") ? "Unable to review this submission." : "Unable to update this request.") : message);
  }
}

function stockAttention(data: StockFeed | null) {
  return data?.requestable.filter(item => item.state !== "in_stock").length ?? 0;
}

function StockPanel({ data, error, retry, onClose, onSupplies }: { onSupplies?: () => void; data: StockFeed | null; error: string; retry: () => void; onClose: () => void }) {
  const items = data?.requestable ?? [];
  const attention = stockAttention(data);
  const description = error || !data ? undefined : attention
    ? attention + (attention === 1 ? " item needs attention" : " items need attention") : items.length + " linked items";
  return <DeskSheet title="Requestable stock" description={description} busy={false} onClose={onClose}
    className={styles.dialog + " " + styles.editor + " rq-sheet"}
    footer={<div className={styles.footer}>{onSupplies ? <button type="button" className={styles.back} onClick={onSupplies}>Hotel supplies ↗</button> : <small>Stock is deducted on completion.</small>}
      <button type="button" className="btn desk-primary" onClick={onClose}>Done</button></div>}>
    <div className={styles.form + " rq-stock"}>
      {error ? <div className="rq-empty" role="alert"><strong>Stock unavailable</strong>{error}
        <button className="btn" type="button" onClick={retry}>Retry stock</button></div>
        : !data ? <HavenSkeletonList /> : !items.length ? <div className="rq-empty">No active request types linked to inventory.</div>
        : items.map(stock => <article key={stock.requestType} className="rq-supply">
          <ServiceArt kind={stock.label} />
          <div>
            <strong>{stock.label}</strong>
            <small>{stock.inventoryName ?? "Inventory link unavailable"} · Reorder at {stock.reorderPoint ?? "—"}</small>
          </div>
          <div>
            <span><b>{stock.quantity ?? "—"}</b> {stock.unit}</span>
            <span className="rq-state" data-tone={stock.state}>{stockLabels[stock.state]}</span>
          </div>
        </article>)}
    </div>
  </DeskSheet>;
}

export default function GuestRequestsPanel({ role, onEscalate, onTypes, onSupplies, onApprovals, initialSearch }: {
  onTypes?: () => void;
  onSupplies?: (inventoryItemId?: string) => void;
  onApprovals?: () => void;
  initialSearch?: string;
  role: Role;
  onEscalate?: (request: StaffRequest, draft: Escalation) => void | Promise<void>;
}) {
  const openSupplies = role === "manager" || role === "housekeeping" ? onSupplies : undefined;
  const showInventory = canAccess(role, "guest_requests") && canAccess(role, "inventory");
  const feed = useHotelResource<StaffRequest[]>("/api/resources/guest_requests");
  const stock = useHotelResource<StockFeed>(showInventory ? "/api/staff/guest-request-stock" : null);
  const { refresh: reload } = feed;
  const { refresh: reloadStock } = stock;
  const refresh = useCallback(() => Promise.all([reload(), reloadStock()]), [reload, reloadStock]);
  useVisibleRefresh(refresh);

  const [queue, setQueue] = useState<Queue>("all");
  const [search, setSearch] = useState(initialSearch ?? "");
  const [priority, setPriority] = useState("");
  const [condition, setCondition] = useState<AlertFilter>("");
  const [department, setDepartment] = useState("");
  const [filters, setFilters] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [selection, setSelection] = useState<string | { reviewed: string }>("");
  const [intake, setIntake] = useState(false);
  const [picker, setPicker] = useState(false);
  const [task, setTask] = useState<RequestTask | null>(null);
  const [saving, setSaving] = useState("");
  const working = useRef(false);
  const host = useRef<HTMLDivElement>(null);
  const feedback = useToasts();
  const dialogs = useActionDialogs();

  const inventory = useMemo(() => stockIndex(stock.error ? null : stock.data), [stock.data, stock.error]);
  const rows = useMemo(() => requestQueue(feed.data ?? emptyRequests, role, inventory, feed.updatedAt ?? 0),
    [feed.data, feed.updatedAt, role, inventory]);
  const departments = useMemo(() => [...new Set(rows.flatMap(row => row.items.map(item => item.department)))].sort(), [rows]);
  const departmental = role === "housekeeping" || role === "maintenance";
  const matching = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter(row => (!condition || row[condition]) && row.search.includes(query) && (row.active.length ? row.active : row.lines).some(({ item }) =>
      (!department || department === item.department) && (!priority || priority === item.priority)));
  }, [rows, search, priority, department, condition]);
  const results = useMemo(() => queueCounts(matching), [matching]);
  const visible = useMemo(() => matching.filter(row => queue === "all" || row.queue === queue), [matching, queue]);
  // A confirmed review advances after refresh. Browsing never changes queue order.
  const selectedId = typeof selection === "string" ? selection :
    visible.find(row => row.approval === "pending" && row.pending.length)?.key ?? selection.reviewed;
  const current = visible.find(row => row.key === selectedId) ?? visible[0];
  if (!task && selection && selection !== current?.key) setSelection(current?.key ?? "");
  const others = visible.filter(row => row !== current).slice(0, 4);
  const advanced = Boolean(priority || department || condition);
  const filtered = Boolean(search || advanced || queue !== "all");
  const loading = !feed.data && feed.loading;
  const attention = stockAttention(stock.data);

  function resetSelection() {
    setSelection("");
  }
  function clear() {
    setQueue("all");
    setSearch("");
    setDepartment("");
    setPriority("");
    setCondition("");
    resetSelection();
  }
  function openRequest(key: string) {
    setPicker(false);
    setSelection(key);
    requestAnimationFrame(() => {
      host.current?.scrollIntoView?.({ block: "start" });
      host.current?.querySelector("h2")?.focus({ preventScroll: true });
    });
  }

  function success(title: string) {
    // Replace the last confirmation so consecutive actions don't cover the guest.
    feedback.dismiss("request-success");
    feedback.push({ id: "request-success", title, tone: "success", duration: 2600 });
  }

  async function decide(task: RequestTask, draft: Escalation) {
    try {
      if (task.action === "escalate") {
        if (!onEscalate) throw new Error("Escalation is unavailable.");
        await onEscalate(task.line.item, draft);
      } else {
        await submitRequest("/api/front-desk/guest-requests/review", {
          batchId: task.batch.key, decision: task.action, note: task.action === "reject" ? draft.reason : undefined,
        });
      }
    } finally {
      await refresh();
    }
    if (task.action !== "escalate") {
      const approved = task.action === "approve";
      setSelection({ reviewed: task.batch.key });
      success(approved ? "Submission approved." : "Submission declined.");
    }
  }

  async function progress(item: StaffRequest, action: "start" | "complete") {
    if (working.current) return;
    working.current = true;
    setSaving(item.id + "-" + action);
    try {
      const repairNote = action === "complete" && role === "maintenance" ? await askRepairNote(dialogs, item.request) : undefined;
      if (repairNote === null) return;
      await submitRequest(`/api/guest-requests/${item.id}/progress`, { action, repairNote });
      success(action === "start" ? "Request started." : "Request completed.");
    } catch (cause) {
      feedback.push({ title: userMessage(cause, "Unable to update this request."), tone: "error", duration: 0 });
    } finally {
      await refresh();
      working.current = false;
      setSaving("");
    }
  }

  return <div className="rq-workspace si-large">
    <header className="rq-head">
      <h1>Guest Requests</h1>
      {role === "manager" && <span className="rq-readonly">View only</span>}
      <div className="rq-tools">
        {role === "manager" && onTypes && <button className="rq-button" type="button" onClick={onTypes} aria-label="Request types" title="Request types">
          <BookOpen size={17} /><span>Request types</span></button>}
        <button className="rq-icon" type="button" onClick={() => void refresh()} aria-label="Refresh guest requests" title="Refresh guest requests"
          disabled={feed.loading || stock.loading}><RefreshCw size={16} /></button>
        {showInventory && <button type="button" className="rq-button rq-toggle" aria-haspopup="dialog" title="Stock" aria-label="Stock"
          onClick={() => setStockOpen(true)}><Boxes size={17} /><span>Stock</span>
          {stock.error ? <b data-tone="out">!</b> : attention > 0 && <b data-tone="low">{attention}</b>}</button>}
        {role === "front_desk" && <button className="rq-button rq-primary" type="button" aria-haspopup="dialog"
          title="New request" aria-label="New request" onClick={() => setIntake(true)}><Plus size={18} /><span>New request</span></button>}
      </div>
    </header>
    {feed.error && <div className="rq-alert" role="alert">
      <strong>{feed.data ? "Showing the last saved queue" : "Guest requests unavailable"}</strong>{feed.error}
      <button type="button" className="rq-button" disabled={feed.loading} onClick={() => void reload()}>Retry</button>
    </div>}
    <div className="rq-controls">
      <div className="rq-search">
        <HavenSearchInput value={search} debounceMs={120} label="Search guest requests"
          placeholder={departmental ? "Room or service" : "Guest, room or service"}
          onValueChange={value => { setSearch(value); resetSelection(); }} />
        <button type="button" className="rq-button rq-filter" aria-label="More filters" aria-expanded={filters} data-active={advanced}
          title="More filters" onClick={() => setFilters(!filters)}><SlidersHorizontal size={17} /></button>
      </div>
      <HavenFilterBadges label="Filter guest requests" value={queue} onChange={value => { setQueue(value as Queue); resetSelection(); }}
        options={queues.filter(value => !departmental || value !== "review").map(value => ({ value, label: queueLabels[value], count: results[value] }))} />
      {filters && <div className="rq-options">
        {!departmental && <HavenSelect ariaLabel="Department" value={department}
          onChange={value => { setDepartment(value); resetSelection(); }}
          options={[{ value: "", label: "All teams" }, ...departments.map(value => ({ value, label: display(value) }))]} />}
        <HavenSelect ariaLabel="Priority" value={priority} onChange={value => { setPriority(value); resetSelection(); }}
          options={[{ value: "", label: "All priorities" }, ...priorities.map(value => ({ value, label: display(value) }))]} />
        <HavenSelect ariaLabel="Attention" value={condition}
          onChange={value => { setCondition(value as AlertFilter); resetSelection(); }}
          options={alerts.filter(option => showInventory || option.value !== "blocked")} />
      </div>}
      {advanced && <div className="rq-between">
        <span>{[display(department), display(priority), condition && alerts.find(option => option.value === condition)?.label].filter(Boolean).join(" · ")}</span>
        <button type="button" className="rq-link" onClick={clear}>Clear filters</button>
      </div>}
    </div>
    <div ref={host} className="rq-layout" data-empty={!current}>
      {current ? <>
        <div className="rq-mobile">
          <strong>Next up</strong>
          <button className="rq-button" type="button" aria-haspopup="dialog" onClick={() => setPicker(true)}>
            <ClipboardList size={17} /> Queue · {visible.length} <ChevronDown size={16} />
          </button>
        </div>
        <RequestDetail key={current.key} role={role} batch={current} decide={setTask} progress={progress}
          disabled={Boolean(saving || feed.error)} showStock={showInventory} stockLoading={!stock.data && stock.loading}
          saving={saving} canEscalate={Boolean(onEscalate) && (role === "front_desk" || departmental)}
          onSupplies={openSupplies} onApprovals={role === "manager" ? onApprovals : undefined} />
        <nav className="rq-queue" aria-label="Request submissions">
          <div className="rq-between"><h2>Up next</h2>
            {others.length > 0 && <button type="button" className="rq-link" aria-haspopup="dialog" onClick={() => setPicker(true)}>
              View all <ArrowUpRight size={16} /></button>}
          </div>
          {others.map(batch => <RequestRow batch={batch} key={batch.key} choose={openRequest} />)}
          {!others.length && <p className="rq-empty"><Inbox size={20} />No other requests{filtered ? " in this view" : ""}</p>}
        </nav>
      </> : loading ? <HavenSkeletonList lines={5} /> : !feed.error && <div className="rq-empty">
        <Inbox size={22} /><strong>{filtered ? "No matching submissions" : "No submissions"}</strong>
        {filtered && <button type="button" className="rq-button" onClick={clear}>Clear filters</button>}
      </div>}
    </div>
    <details className="rq-summary">
      <summary>Shift summary <ChevronDown size={16} />{feed.data && <span>{rows.length} {rows.length === 1 ? "submission" : "submissions"}</span>}
        {feed.updatedAt && <small>Updated {clockTime.format(feed.updatedAt)}</small>}</summary>
      <RequestSummary rows={rows} departmental={departmental} updatedAt={feed.updatedAt} />
    </details>
    {picker && <RequestQueue rows={visible} current={current} onClose={() => setPicker(false)} choose={openRequest} />}
    {intake && role === "front_desk" && <RequestIntake onClose={() => setIntake(false)} onSuccess={(team, id) => {
      setIntake(false);
      clear();
      success("Sent to " + display(team) + ".");
      void refresh().then(() => setSelection(id));
    }} />}
    {showInventory && stockOpen && <StockPanel data={stock.data} error={stock.error} retry={reloadStock} onClose={() => setStockOpen(false)}
      onSupplies={openSupplies && (() => { setStockOpen(false); openSupplies(); })} />}
    {task && <RequestDecision task={task} current={rows.find(row => row.key === task.batch.key)}
      unavailable={Boolean(feed.error)} onClose={() => setTask(null)} onSubmit={decide} />}
    <ToastStack controller={feedback} />
    {dialogs.view}
  </div>;
}
