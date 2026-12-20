"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Boxes, Inbox, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenFilterBadges, HavenSearchInput, HavenSkeletonList } from "@/components/ui/haven-data-controls";
import { HavenSelect } from "@/components/ui/haven-select";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { askRepairNote } from "@/components/maintenance/repair-note";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ERROR_COPY, userMessage } from "@/lib/errors";
import { canAccess } from "@/lib/permissions";
import { clockTime, display, priorityLevels, queueCounts, queueLabels, requestQueue, stockIndex, stockLabels,
  type Queue, type StaffRequest, type StockFeed } from "@/lib/request-workspace";
import type { Role } from "@/lib/types";
import { useHotelResource } from "./hotel-operations-client";
import { ModuleSummaryCards } from "./module-summary-cards";
import { RequestDecision, type Escalation, type RequestTask } from "./guest-request-decision";
import { RequestDetail, RequestSignals } from "./guest-request-detail";
import "./guest-requests-premerge.css";

const queues: Queue[] = ["all", "review", "service", "done"];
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

function StockPanel({ data, error, retry }: { data: StockFeed | null; error: string; retry: () => void }) {
  const items = data?.requestable ?? [];
  const attention = stockAttention(data);
  return <aside className="rq-stock" id="rq-stock" aria-label="Guest-requestable items">
    <div className="rq-stock-heading">
      <h2><Boxes size={17} />Requestable stock</h2>
      {!error && data && <small>{attention ? attention + (attention === 1 ? " item needs attention" : " items need attention") : items.length + " linked items"}</small>}
    </div>
    <div className="rq-scroll">
      {error ? <div className="rq-empty" role="alert"><strong>Stock unavailable</strong>{error}
        <button className="rq-button" type="button" onClick={retry}>Retry stock</button></div>
        : !data ? <HavenSkeletonList /> : !items.length ? <div className="rq-empty">No active request types linked to inventory.</div>
        : items.map(stock => <article key={stock.requestType} className="rq-supply">
          <strong>{stock.label}</strong>
          <small>{stock.inventoryName ?? "Inventory link unavailable"}</small>
          <div className="rq-between"><span><b>{stock.quantity ?? "—"}</b> {stock.unit}</span>
            <span className="rq-state" data-tone={stock.state}>{stockLabels[stock.state]}</span></div>
          <small>On hand · Reorder at {stock.reorderPoint ?? "—"}</small>
        </article>)}
    </div>
    <small className="rq-stock-foot">Stock is deducted on completion.</small>
  </aside>;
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
  const [department, setDepartment] = useState("");
  const [filters, setFilters] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [task, setTask] = useState<RequestTask | null>(null);
  const [saving, setSaving] = useState("");
  const working = useRef(false);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const feedback = useToasts();
  const dialogs = useActionDialogs();

  const inventory = useMemo(() => stockIndex(stock.error ? null : stock.data), [stock.data, stock.error]);
  const rows = useMemo(() => requestQueue(feed.data ?? emptyRequests, role, inventory, feed.updatedAt ?? 0),
    [feed.data, feed.updatedAt, role, inventory]);
  const departments = useMemo(() => [...new Set(rows.flatMap(row => row.items.map(item => item.department)))].sort(), [rows]);
  const counts = useMemo(() => queueCounts(rows), [rows]);
  const matching = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter(row => row.search.includes(query) && (row.active.length ? row.active : row.lines).some(({ item }) =>
      (!department || department === item.department) && (!priority || priority === item.priority)));
  }, [rows, search, priority, department]);
  const results = useMemo(() => queueCounts(matching), [matching]);
  const visible = useMemo(() => matching.filter(row => queue === "all" || row.queue === queue), [matching, queue]);
  const page = useTablePagination(visible, 12);
  const selected = visible.find(row => row.key === selectedId);
  const current = selected ?? page.rows[0];
  const firstId = page.rows[0]?.key;
  // Keep the first desktop record anchored when new submissions arrive.
  // On narrow screens only explicit selection opens the detail.
  useEffect(() => {
    if (!firstId || selected || task || !host.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const back = host.current?.querySelector(".rq-back");
      if (back && getComputedStyle(back).display === "none") setSelectedId(id => id === selectedId ? firstId : id);
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [firstId, selected, selectedId, task]);
  const advanced = Boolean(priority || department);
  const filtered = Boolean(search || advanced || queue !== "all");
  const loading = !feed.data && feed.loading;
  const attention = stockAttention(stock.data);

  function resetSelection(number = 1) {
    setSelectedId("");
    page.setPage(number);
    const list = host.current?.querySelector(".rq-rows");
    if (list) list.scrollTop = 0;
  }
  function clear() {
    setQueue("all");
    setSearch("");
    setDepartment("");
    setPriority("");
    resetSelection();
  }
  function select(id: string, button: HTMLButtonElement) {
    trigger.current = button;
    setSelectedId(id);
    setStockOpen(false);
    requestAnimationFrame(() => {
      if (!host.current?.querySelector(".rq-back")?.getClientRects().length) return;
      host.current.scrollIntoView({ block: "start" });
      host.current.querySelector<HTMLElement>(".rq-identity h2")?.focus({ preventScroll: true });
    });
  }
  function back() {
    setSelectedId("");
    requestAnimationFrame(() => {
      const target = trigger.current?.isConnected ? trigger.current : host.current?.querySelector<HTMLInputElement>("input[type=search]");
      target?.focus();
      target?.scrollIntoView?.({ block: "nearest" });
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
      {role === "manager" && <span>View only</span>}
      <div className="rq-tools">
        {feed.updatedAt && <small>Updated {clockTime.format(feed.updatedAt)}</small>}
        <button className="rq-icon" type="button" onClick={() => void refresh()} aria-label="Refresh guest requests" title="Refresh guest requests"
          disabled={feed.loading || stock.loading}><RefreshCw size={16} /></button>
        {showInventory && <button type="button" className="rq-button rq-toggle" aria-expanded={stockOpen} aria-controls="rq-stock"
          onClick={() => setStockOpen(!stockOpen)}><Boxes size={16} />Stock{stock.error ? " !" : attention ? " · " + attention : ""}</button>}
      </div>
    </header>
    <ModuleSummaryCards ariaLabel="Guest requests summary" cards={[
      { label: "Needs review", value: feed.data ? counts.review : "—", hint: "Front Desk decision" },
      { label: "In service", value: feed.data ? counts.service : "—", hint: "Open or in progress" },
      { label: "Resolved", value: feed.data ? counts.done : "—", hint: "Closed submissions" },
      { label: "All", value: feed.data ? counts.all : "—", hint: "Total submissions" },
    ]} />
    {feed.error && <div className="rq-alert" role="alert">
      <strong>{feed.data ? "Showing the last saved queue" : "Guest requests unavailable"}</strong>{feed.error}
      <button type="button" className="rq-button" disabled={feed.loading} onClick={() => void reload()}>Retry</button>
    </div>}
    <div ref={host} className="rq-layout" data-detail={Boolean(selected)} data-inventory={showInventory} data-stock={stockOpen}>
      <nav className="rq-queue" aria-label="Request submissions">
        <div className="rq-controls">
          <div className="rq-search">
            <HavenSearchInput value={search} debounceMs={120} label="Search guest requests"
              placeholder={role === "housekeeping" ? "Room or code" : "Guest, room, code"}
              onValueChange={value => { setSearch(value); resetSelection(); }} />
            <button type="button" className="rq-icon" aria-label="More filters" aria-expanded={filters} data-active={advanced}
              title="More filters" onClick={() => setFilters(!filters)}><SlidersHorizontal size={16} /></button>
          </div>
          <HavenFilterBadges label="Filter guest requests" value={queue} onChange={value => { setQueue(value as Queue); resetSelection(); }}
            options={queues.map(value => ({ value, label: queueLabels[value], count: results[value] }))} />
          {filters && <div className="rq-options">
            {role !== "housekeeping" && <HavenSelect ariaLabel="Department" value={department}
              onChange={value => { setDepartment(value); resetSelection(); }}
              options={[{ value: "", label: "All teams" }, ...departments.map(value => ({ value, label: display(value) }))]} />}
            <HavenSelect ariaLabel="Priority" value={priority} onChange={value => { setPriority(value); resetSelection(); }}
              options={[{ value: "", label: "All priorities" }, ...priorities.map(value => ({ value, label: display(value) }))]} />
          </div>}
          {advanced && <div className="rq-between">
            <span>{[department, priority].filter(Boolean).map(display).join(" · ")}</span>
            <button type="button" className="rq-link" onClick={clear}>Clear filters</button>
          </div>}
        </div>
        <div className="rq-rows rq-scroll">
          {loading ? <HavenSkeletonList lines={7} /> : page.rows.map(batch => <button key={batch.key} type="button" className="rq-row"
            aria-pressed={current?.key === batch.key} onClick={event => select(batch.key, event.currentTarget)}>
            <span className="rq-row-head"><strong>{batch.room}</strong>
              {batch.guest && <span className="rq-guest">{batch.guest}</span>}
              <time>{batch.age}</time>
            </span>
            <span className="rq-text">{batch.preview}</span>
            <span className="rq-between"><small>{batch.code}</small><span className="rq-state" data-tone={batch.queue}>{queueLabels[batch.queue]}</span></span>
            <RequestSignals batch={batch} />
          </button>)}
          {!loading && !page.total && !feed.error && <div className="rq-empty">
            <Inbox size={22} /><strong>{filtered ? "No matching submissions" : "No submissions"}</strong>
            {filtered ? <button type="button" className="rq-button" onClick={clear}>Clear filters</button> : "New requests will appear here."}
          </div>}
        </div>
        {page.pageCount > 1 && <TablePagination {...page} onPageChange={resetSelection} noun="submissions" />}
      </nav>
      {current ? <RequestDetail key={current.key} role={role} batch={current} onBack={back} decide={setTask} progress={progress}
        disabled={Boolean(saving || feed.error)} showStock={showInventory} stockLoading={!stock.data && stock.loading}
        saving={saving} canEscalate={Boolean(onEscalate) && role !== "manager"} />
        : <div className="rq-detail rq-empty">{loading ? "Loading requests…" : "Select a submission to view details."}</div>}
      {showInventory && <StockPanel data={stock.data} error={stock.error} retry={reloadStock} />}
    </div>
    {task && <RequestDecision task={task} current={rows.find(row => row.key === task.batch.key)}
      unavailable={Boolean(feed.error)} onClose={() => setTask(null)} onSubmit={decide} />}
    <ToastStack controller={feedback} />
    {dialogs.view}
  </div>;
}
