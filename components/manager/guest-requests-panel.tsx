"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Boxes, ChevronLeft, ChevronRight, Inbox, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenFilterBadges, HavenSearchInput, HavenSkeletonList } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { TablePagination, paginateTableRows } from "@/components/ui/table-pagination";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { askRepairNote } from "@/components/maintenance/repair-note";
import { fetchPublic, readResponse } from "@/lib/client-errors";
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
import { RequestDetail, RequestSignals } from "./guest-request-detail";
import "./guest-requests-premerge.css";

const pageSize = 5;
const jumpSize = 50;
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

function StockPanel({ data, error, retry, onClose }: { data: StockFeed | null; error: string; retry: () => void; onClose: () => void }) {
  const items = data?.requestable ?? [];
  const attention = stockAttention(data);
  const description = error || !data ? undefined : attention
    ? attention + (attention === 1 ? " item needs attention" : " items need attention") : items.length + " linked items";
  return <DeskSheet title="Requestable stock" description={description} busy={false} onClose={onClose}
    className={styles.dialog + " " + styles.editor}
    footer={<div className={styles.footer}><small>Stock is deducted on completion.</small>
      <button type="button" className="btn desk-primary" onClick={onClose}>Done</button></div>}>
    <div className={styles.form + " rq-stock"}>
      {error ? <div className="rq-empty" role="alert"><strong>Stock unavailable</strong>{error}
        <button className="btn" type="button" onClick={retry}>Retry stock</button></div>
        : !data ? <HavenSkeletonList /> : !items.length ? <div className="rq-empty">No active request types linked to inventory.</div>
        : items.map(stock => <article key={stock.requestType} className="rq-supply">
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

export default function GuestRequestsPanel({ role, onEscalate }: {
  role: Role;
  onEscalate?: (request: StaffRequest, draft: Escalation) => void | Promise<void>;
}) {
  const showInventory = canAccess(role, "guest_requests") && canAccess(role, "inventory");
  const feed = useHotelResource<StaffRequest[]>("/api/resources/guest_requests");
  const stock = useHotelResource<StockFeed>(showInventory ? "/api/staff/guest-request-stock" : null);
  const { refresh: reload } = feed;
  const { refresh: reloadStock } = stock;
  const refresh = useCallback(() => Promise.all([reload(), reloadStock()]), [reload, reloadStock]);
  useEffect(() => {
    const poll = () => { if (!document.hidden) void refresh(); };
    const timer = window.setInterval(poll, 30_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [refresh]);

  const [queue, setQueue] = useState<Queue>("all");
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("");
  const [condition, setCondition] = useState<AlertFilter>("");
  const [department, setDepartment] = useState("");
  const [filters, setFilters] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [selectedId, setSelectedId] = useState("");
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
  // A single key anchors both layouts. Derive the page so a refresh that
  // reorders the queue cannot put the selected submission on another page.
  const index = Math.max(0, visible.findIndex(row => row.key === selectedId));
  const current = visible[index];
  const next = visible[index + 1];
  const page = paginateTableRows(visible, Math.floor(index / pageSize) + 1, pageSize);
  if (!task && current && current.key !== selectedId) setSelectedId(current.key);
  // Limit listbox work for long histories. Search and Previous/Next still span the full result.
  const start = Math.floor(index / jumpSize) * jumpSize;
  const options = useMemo(() => {
    const end = start + jumpSize;
    const choices = visible.slice(start, end).map((row, i) => ({
      value: row.key,
      label: `${start + i + 1} of ${visible.length} · ${row.room} · ${row.guest || row.preview}`,
    }));
    if (start) choices.unshift({ value: visible[start - 1].key, label: `Earlier requests · Go to ${start}` });
    if (visible[end]) choices.push({ value: visible[end].key, label: `More requests · Go to ${end + 1}` });
    return choices;
  }, [visible, start]);
  const advanced = Boolean(priority || department || condition);
  const filtered = Boolean(search || advanced || queue !== "all");
  const loading = !feed.data && feed.loading;
  const attention = stockAttention(stock.data);

  function resetSelection() {
    setSelectedId("");
  }
  function clear() {
    setQueue("all");
    setSearch("");
    setDepartment("");
    setPriority("");
    setCondition("");
    resetSelection();
  }
  function step(offset: number, fromFooter = false) {
    const target = visible[index + offset];
    if (!target) return;
    setSelectedId(target.key);
    if (fromFooter) requestAnimationFrame(() => {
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
    // Switch lanes only after the reviewed submission arrives in that lane.
    // Otherwise desktop auto-selection can grab an unrelated open request.
    if (task.action !== "escalate") {
      const approved = task.action === "approve";
      setCondition("");
      setQueue(approved ? "service" : "done");
      setSelectedId(task.batch.key);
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

  return <div className="rq-workspace">
    <header className="rq-head">
      <h1>Guest Requests</h1>
      {feed.data && <span className="rq-total">{rows.length} {rows.length === 1 ? "submission" : "submissions"}</span>}
      {role === "manager" && <span>View only</span>}
      <div className="rq-tools">
        {feed.updatedAt && <small>Updated {clockTime.format(feed.updatedAt)}</small>}
        <button className="rq-icon" type="button" onClick={() => void refresh()} aria-label="Refresh guest requests" title="Refresh guest requests"
          disabled={feed.loading || stock.loading}><RefreshCw size={16} /></button>
        {showInventory && <button type="button" className="rq-button rq-toggle" aria-haspopup="dialog"
          onClick={() => setStockOpen(true)}><Boxes size={16} />Stock
          {stock.error ? <span data-tone="out">Unavailable</span> : attention > 0 && <span data-tone="low">{attention}<span> need attention</span></span>}</button>}
      </div>
    </header>
    <RequestSummary rows={rows} departmental={departmental} updatedAt={feed.updatedAt} />
    {feed.error && <div className="rq-alert" role="alert">
      <strong>{feed.data ? "Showing the last saved queue" : "Guest requests unavailable"}</strong>{feed.error}
      <button type="button" className="rq-button" disabled={feed.loading} onClick={() => void reload()}>Retry</button>
    </div>}
    <div className="rq-controls">
      <div className="rq-search">
        <HavenSearchInput value={search} debounceMs={120} label="Search guest requests"
          placeholder={role === "housekeeping" ? "Room, service or code" : "Guest, room, service or code"}
          onValueChange={value => { setSearch(value); resetSelection(); }} />
        <button type="button" className="rq-button rq-filter" aria-label="More filters" aria-expanded={filters} data-active={advanced}
          title="More filters" onClick={() => setFilters(!filters)}><SlidersHorizontal size={16} /><span>Filters</span></button>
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
      <nav className="rq-queue" aria-label="Request submissions">
        <div className="rq-rows">
          {page.rows.map(batch => <button key={batch.key} type="button" className="rq-row"
            aria-pressed={current?.key === batch.key} onClick={() => setSelectedId(batch.key)}>
            <span className="rq-row-head"><strong>{batch.room}</strong>
              {batch.guest && <span className="rq-guest">{batch.guest}</span>}
              <time>{batch.age}</time>
            </span>
            <span className="rq-text">{batch.preview}</span>
            <span className="rq-row-status"><span className="rq-state" data-tone={batch.queue}>{queueLabels[batch.queue]}</span>
              <RequestSignals batch={batch} />
            </span>
          </button>)}
        </div>
        {page.pageCount > 1 && <TablePagination {...page} onPageChange={n => setSelectedId(visible[(n - 1) * pageSize].key)} noun="submissions" />}
      </nav>
      {current ? <div className="rq-reading">
        <nav className="rq-focus" aria-label="Browse requests">
          <HavenSelect ariaLabel="Jump to request" value={current.key} options={options} onChange={setSelectedId} />
          <button type="button" className="rq-icon" aria-label="Previous request" disabled={!index} onClick={() => step(-1)}><ChevronLeft size={17} /></button>
          <button type="button" className="rq-icon" aria-label="Next request" disabled={!next} onClick={() => step(1)}><ChevronRight size={17} /></button>
        </nav>
        <RequestDetail key={current.key} role={role} batch={current} decide={setTask} progress={progress}
          disabled={Boolean(saving || feed.error)} showStock={showInventory} stockLoading={!stock.data && stock.loading}
          saving={saving} canEscalate={Boolean(onEscalate) && role !== "manager"} />
        {next && <button type="button" className="rq-next" onClick={() => step(1, true)}>
          <strong>Up next</strong><span>{next.room} · {next.preview}</span><time>{next.age}</time>
        </button>}
      </div> : loading ? <HavenSkeletonList lines={5} /> : !feed.error && <div className="rq-empty">
        <Inbox size={22} /><strong>{filtered ? "No matching submissions" : "No submissions"}</strong>
        {filtered ? <button type="button" className="rq-button" onClick={clear}>Clear filters</button> : "New requests will appear here."}
      </div>}
    </div>
    {showInventory && stockOpen && <StockPanel data={stock.data} error={stock.error} retry={reloadStock} onClose={() => setStockOpen(false)} />}
    {task && <RequestDecision task={task} current={rows.find(row => row.key === task.batch.key)}
      unavailable={Boolean(feed.error)} onClose={() => setTask(null)} onSubmit={decide} />}
    <ToastStack controller={feedback} />
    {dialogs.view}
  </div>;
}
