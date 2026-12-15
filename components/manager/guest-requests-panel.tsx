"use client";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { BedDouble, Bell, Boxes, ClipboardCheck, Search } from "lucide-react";
import { HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { PageHeader } from "@/components/ui";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { canAccess } from "@/lib/permissions";
import { requestLabel } from "@/lib/request-options";
import { requestCode } from "@/lib/request-batches";
import type { RequestableStock } from "@/lib/inventory-request-options";
import type { Role } from "@/lib/types";
import { askRepairNote } from "@/components/maintenance/repair-note";
import "./guest-requests-premerge.css";

// Guest-request review workspace. Customer submissions arrive as batches (one
// portal submission = one batch_id = one Front Desk decision). Front Desk
// approves or declines; Manager sees the same queue read-only; Housekeeping
// works its routed items here (start/complete) with operational escalation
// controls. The inventory panel in the right rail is read-only supply
// context — stock edits stay with Housekeeping/Maintenance.
type StaffRequest = {
  id: string; reservation_id: string; guest_id: string | null; request: string; request_type: string | null; inventory_item_id?: string | null;
  batch_id: string; approval_status: "pending" | "approved" | "rejected" | "withdrawn"; approval_note: string | null;
  approved_at: string | null; department: string; priority: string; status: string; created_at: string;
  escalation_status?: string | null;
  reservation?: { confirmation_number: string | null; guest_name: string | null; room_type: string | null; room_number: string | null } | null;
};
type InventoryItem = { id: string; name: string; quantity: number; reorder_point: number; unit: string };
const inventoryStatus = (item: InventoryItem) => item.quantity <= 0 ? "Out of stock" : item.quantity <= item.reorder_point ? "Low stock" : "In stock";
type Batch = { key: string; items: StaffRequest[]; approval: "pending" | "approved" | "rejected" | "withdrawn" };

const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
const OVERDUE_MS = 2 * 60 * 60 * 1000;
const ageLabel = (createdAt: string) => {
  const ms = Date.now() - new Date(createdAt).getTime();
  if (Number.isNaN(ms) || ms < 0) return "just now";
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  return hrs < 24 ? `${hrs}h ago` : `${Math.floor(hrs / 24)}d ago`;
};
const isOverdue = (batch: Batch) => batch.approval === "pending" && Date.now() - new Date(batch.items[0].created_at).getTime() > OVERDUE_MS;
const APPROVAL_LABELS: Record<Batch["approval"], string> = { pending: "Awaiting approval", approved: "Approved", rejected: "Declined", withdrawn: "Withdrawn" };
type Queue = "all" | "review" | "service" | "done";
const isOpenWork = (batch: Batch) => batch.approval === "approved" && batch.items.some((item) => ["open", "in_progress"].includes(item.status));
const isResolved = (batch: Batch) => batch.approval === "rejected" || batch.approval === "withdrawn" || batch.approval === "approved" && batch.items.every((item) => item.status === "completed");

function groupBatches(requests: StaffRequest[]): Batch[] {
  const groups = new Map<string, StaffRequest[]>();
  for (const request of requests) {
    const key = String(request.batch_id ?? request.id);
    const existing = groups.get(key);
    if (existing) existing.push(request); else groups.set(key, [request]);
  }
  return Array.from(groups.values()).map((items): Batch => ({
    key: String(items[0].batch_id ?? items[0].id),
    items,
    approval: items.every((item) => item.approval_status === "withdrawn") ? "withdrawn" : items.filter(item => item.approval_status !== "withdrawn").every((item) => item.approval_status === "pending") ? "pending" : items.some((item) => item.approval_status === "rejected") ? "rejected" : "approved",
  })).sort((a, b) => b.items[0].created_at.localeCompare(a.items[0].created_at));
}

export default function GuestRequestsPanel({ role, onEscalate }: { role: Role; onEscalate?: (request: StaffRequest) => void | Promise<void> }) {
  const [requests, setRequests] = useState<StaffRequest[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [requestableStock, setRequestableStock] = useState<RequestableStock[]>([]);
  const [stockLoading, setStockLoading] = useState(true);
  const [stockError, setStockError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const feedback = useToasts();
  const [queue, setQueue] = useState<Queue>("all");
  const [search, setSearch] = useState("");
  const [selectedBatchKey, setSelectedBatchKey] = useState<string | null>(null);
  const dialogs = useActionDialogs();
  const canReview = role === "front_desk";
  const canEscalate = Boolean(onEscalate);
  const showInventory = canAccess(role, "inventory");
  const chooseQueue = (value: Queue) => { setQueue(value); setSelectedBatchKey(null); };
  const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => feedback.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) });

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetchPublic("/api/resources/guest_requests", { cache: "no-store" });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error ?? "Unable to load guest requests.");
      setRequests(body.data ?? []);
      setError("");
    } catch (cause) {
      setError(userMessage(cause, "Unable to load guest requests."));
    }
    if (!quiet) setLoading(false);
  }, []);
  useEffect(() => { const initial = window.setTimeout(() => load(), 0); const timer = window.setInterval(() => load(true), 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [load]);
  const loadStock = useCallback(async () => {
    if (!showInventory) return;
    try {
      const response = await fetchPublic("/api/staff/guest-request-stock", { cache: "no-store" });
      const body = await readResponse(response);
      if (!response.ok) throw new Error(body.error ?? "Unable to load requestable stock.");
      setRequestableStock(body.data?.requestable ?? []);
      setInventory(body.data?.inventory ?? []);
      setStockError("");
    } catch (cause) {
      setRequestableStock([]);
      setInventory([]);
      setStockError(userMessage(cause, "Unable to load requestable stock."));
    } finally {
      setStockLoading(false);
    }
  }, [showInventory]);
  useEffect(() => { const initial = window.setTimeout(() => void loadStock(), 0); const timer = window.setInterval(() => void loadStock(), 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [loadStock]);

  async function review(batch: Batch, decision: "approve" | "reject", note?: string) {
    const response = await fetchPublic("/api/front-desk/guest-requests/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batchId: batch.key, decision, note }) });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to review this submission.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(decision === "approve" ? "Submission approved." : "Submission declined.");
    setQueue(decision === "approve" ? "service" : "done");
    setSelectedBatchKey(batch.key);
    await load(true);
  }
  async function act(batch: Batch, decision: "approve" | "reject") {
    if (decision === "approve") {
      const ok = await dialogs.askConfirm({ title: "Approve submission", message: `Grant all ${batch.items.length} request${batch.items.length !== 1 ? "s" : ""} from ${batch.items[0].reservation?.guest_name ?? "this guest"}? Each routes to its department queue.`, confirmText: "Approve" });
      if (ok) await review(batch, "approve");
      return;
    }
    const note = await dialogs.askPrompt({ title: "Decline submission", message: "The guest sees this reason, and every request in the submission is cancelled — including pending Housekeeping tasks.", label: "Reason", multiline: true, rows: 3, required: true, validation: (v: string | number | boolean) => (String(v ?? "").trim() ? null : "Please enter a reason.") });
    if (note) await review(batch, "reject", String(note).trim());
  }
  async function escalate(item: StaffRequest) {
    await onEscalate?.(item);
    await load(true);
  }
  // Department fulfillment: the owning department starts/completes its own
  // approved items. Approval never does this — it only authorizes and routes.
  const canProgress = (item: StaffRequest) =>
    item.approval_status === "approved"
    && item.department === role
    && ["housekeeping", "maintenance", "front_desk"].includes(role);
  async function progress(item: StaffRequest, action: "start" | "complete") {
    // Maintenance records what was repaired: it closes the request's linked work order.
    const repairNote = action === "complete" && role === "maintenance" ? await askRepairNote(dialogs, item.request) : undefined;
    if (repairNote === null) return;
    const response = await fetchPublic(`/api/guest-requests/${item.id}/progress`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, repairNote }) });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to update this request.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(action === "start" ? "Request started." : "Request completed.");
    await load(true);
    if (action === "complete") await loadStock();
  }
  // Derived fulfillment per batch: approved items done over approved items due.
  // Nothing stored — the batch row carries approval only.
  const fulfillment = (batch: Batch) => {
    const due = batch.items.filter((item) => item.approval_status === "approved");
    const done = due.filter((item) => item.status === "completed").length;
    return { done, total: due.length };
  };

  const batches = useMemo(() => groupBatches(role === "housekeeping" ? requests.filter((item) => item.approval_status === "approved") : requests), [requests, role]);
  const counts = {
    all: batches.length,
    review: batches.filter((batch) => batch.approval === "pending").length,
    service: batches.filter(isOpenWork).length,
    done: batches.filter(isResolved).length,
  };
  const visible = batches.filter((batch) => {
    if (queue === "review" && batch.approval !== "pending") return false;
    if (queue === "service" && !isOpenWork(batch)) return false;
    if (queue === "done" && !isResolved(batch)) return false;
    return JSON.stringify(batch.items).toLowerCase().includes(search.toLowerCase());
  });
  const stockById = new Map(inventory.map((item) => [item.id, item]));
  const stockAttention = requestableStock.filter((item) => item.state === "low" || item.state === "out").length;
  const stockEmpty = (item: StaffRequest) => !stockError && item.inventory_item_id != null && stockById.get(item.inventory_item_id)?.quantity === 0;
  const batchStockAlert = (batch: Batch) => batch.items.some((item) => item.status !== "completed" && stockEmpty(item));
  const selectedBatch = visible.find((batch) => batch.key === selectedBatchKey) ?? visible[0];

  return <div className="guest-requests">
    <PageHeader variant="band" eyebrow="Hotel operations" title="Guest requests" subtitle={role === "housekeeping" ? undefined : "Customer submissions grouped as they were filed. Front Desk approves or declines each submission as one decision; approved items route to their department queue."} />
    {error && <div className="empty"><Bell /><h3>Guest requests unavailable</h3><p>{error}</p></div>}
    {!error && (<>
      <ModuleSummaryCards cards={[
        { label: "Needs review", value: counts.review, hint: "Front Desk decision", icon: ClipboardCheck, tone: "attention" },
        { label: "In service", value: counts.service, hint: "Approved, work open", icon: Bell, tone: "today" },
        { label: "Resolved", value: counts.done, hint: "Completed or declined", icon: ClipboardCheck, tone: "done" },
        { label: "All", value: counts.all, hint: "Every submission", icon: Bell },
      ]} ariaLabel="Guest requests summary"/>
      <div className={showInventory ? "grp-layout" : undefined}>
        <div className="grp-main" data-mobile-detail={selectedBatchKey !== null}>
        <nav className="grp-list" aria-label="Request submissions">
          <header><div><h2>{queue === "review" ? "Needs review" : queue === "service" ? "In service" : queue === "done" ? "Resolved" : "All"}</h2><p>{visible.length} {visible.length === 1 ? "submission" : "submissions"} in this view</p></div><ClipboardCheck size={19} aria-hidden="true" /></header>
          <div className="grp-list-controls">
            <HavenSearchInput value={search} onValueChange={(value) => { setSearch(value); setSelectedBatchKey(null); }} debounceMs={0} label="Search guest requests" placeholder={role === "housekeeping" ? "Search room or request" : "Search guest, booking, room or request"} />
            <HavenFilterBadges value={queue} onChange={(value) => chooseQueue(value as Queue)} label="Filter guest requests" options={[
              { value: "all", label: "All", count: counts.all },
              { value: "review", label: "Needs review", count: counts.review },
              { value: "service", label: "In service", count: counts.service },
              { value: "done", label: "Resolved", count: counts.done },
            ]} />
          </div>
          <div className="grp-list-rows">{visible.map((batch) => {
            const first = batch.items[0];
            return <button key={batch.key} type="button" className="grp-row" aria-pressed={selectedBatch?.key === batch.key} onClick={() => setSelectedBatchKey(batch.key)}>
              <strong>{first.reservation?.guest_name ?? first.guest_id ?? "Guest"}</strong>
              <small>Request #{requestCode(batch)} · {first.reservation?.room_number ? `Room ${first.reservation.room_number}` : "Room unassigned"} · {ageLabel(first.created_at)}</small>
              <small className="grp-row-items">{batch.items.map((item) => item.request_type ? requestLabel(item.request_type) : item.request).join(" · ")}</small>
              <span>{APPROVAL_LABELS[batch.approval]} · {batch.approval === "pending" ? `${batch.items.length} items · one decision` : `${fulfillment(batch).done} of ${fulfillment(batch).total} done`}{batchStockAlert(batch) ? " · Stock alert" : ""}</span>
            </button>;
          })}{!loading && visible.length === 0 && <div className="grp-list-empty"><Search size={22} aria-hidden="true" /><h3>No submissions</h3><p>No submissions match this view.</p><button type="button" onClick={() => { chooseQueue("all"); setSearch(""); }}>Clear filters</button></div>}</div>
          <footer>Showing {visible.length} of {batches.length} submissions</footer>
        </nav>
        <div className="grp-batches">
          {selectedBatchKey !== null && <button type="button" className="grp-back" onClick={() => setSelectedBatchKey(null)}>Back to submissions</button>}
          {selectedBatch && [selectedBatch].map((batch) => { const first = batch.items[0]; const roomNumber = first.reservation?.room_number; const fulfilled = fulfillment(batch); const isFulfilled = batch.approval === "approved" && fulfilled.total > 0 && fulfilled.done === fulfilled.total; const overdue = isOverdue(batch); return (
            <article key={batch.key} className={`grp-batch${overdue ? " grp-urgent" : ""}${isFulfilled ? " grp-done" : ""}`}>
              <header>
                <div className="grp-batch-title">
                  <h3>{role === "housekeeping" ? roomNumber ? `Room ${roomNumber}` : "Room not assigned" : first.reservation?.guest_name ?? first.guest_id ?? "Guest"}</h3>
                  <strong>Request #{requestCode(batch)} · {batch.items.length} item{batch.items.length !== 1 ? "s" : ""} · {ageLabel(first.created_at)}</strong>
                  <small>{role !== "housekeeping" && <>{first.reservation?.confirmation_number ?? first.reservation_id}{first.reservation?.room_type ? ` · ${first.reservation.room_type}` : ""} · </>}Submitted {new Date(first.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</small>
                </div>
                <div className="grp-batch-meta">
                  <div className="grp-batch-badges">
                    {role !== "housekeeping" && <span className={`grp-room ${roomNumber ? "assigned" : "unassigned"}`} title={roomNumber ? `Deliver to room ${roomNumber}` : "A physical room has not been assigned"}>
                      <BedDouble size={13} aria-hidden="true" />
                      {roomNumber ? `Room ${roomNumber}` : "Room not assigned"}
                    </span>}
                    <span className={`badge grp-approval ${batch.approval}`}>{APPROVAL_LABELS[batch.approval]}</span>
                    {overdue && <span className="badge grp-overdue">Needs decision · {ageLabel(first.created_at)}</span>}
                    {batch.approval === "approved" && (isFulfilled
                      ? <span className="badge confirmed">Fulfilled</span>
                      : <span className="grp-fulfillment" title="Share of approved items the department has completed"><span className="grp-bar" aria-hidden="true"><span style={{ width: fulfilled.total ? `${Math.round((fulfilled.done / fulfilled.total) * 100)}%` : "0%" }} /></span>{fulfilled.done} of {fulfilled.total} done</span>)}
                  </div>
                  {canReview && batch.approval === "pending" && <div className="reservation-actions grp-decide">
                    <button className="table-action action-primary" onClick={() => act(batch, "approve")}>Approve</button>
                    <button className="table-action" onClick={() => act(batch, "reject")}>Decline</button>
                  </div>}
                </div>
              </header>
              <div className="grp-batch-body">
                <section className="grp-next-step" aria-label="Next step"><span>NEXT STEP</span><h4>{batch.approval === "pending" ? "Front Desk decision needed" : isResolved(batch) ? "No further action needed" : batchStockAlert(batch) ? "Restock before completion" : "Departments complete their items"}</h4><p>{batch.approval === "pending" ? "Approve or decline the full submission. Approval routes each item to its department." : isResolved(batch) ? "This submission is resolved." : batchStockAlert(batch) ? "A requested supply is out of stock. Restore stock or coordinate an alternative with the guest." : "Each department starts and completes its own approved work."}</p></section>
                <div className="grp-items-heading"><h4>Requested items</h4><span>{batch.items.length} in this submission</span></div>
              <ul>{batch.items.map((item) => (
                <li key={item.id} className={`grp-status-${item.status === "in_progress" ? "in-progress" : item.status === "completed" ? "completed" : item.status === "cancelled" || item.approval_status === "rejected" ? "cancelled" : "open"}`}>
                  <div className="grp-item-main"><b>{item.request_type ? requestLabel(item.request_type) : item.request}</b><small><span className="grp-chip">{label(item.department)}</span> · {label(item.status)}</small>{item.inventory_item_id && stockById.get(item.inventory_item_id) && <small className={stockEmpty(item) ? "grp-item-stock-alert" : undefined}>{stockById.get(item.inventory_item_id)?.name}: {stockById.get(item.inventory_item_id)?.quantity} on hand · {inventoryStatus(stockById.get(item.inventory_item_id)!)}</small>}{item.approval_status === "rejected" && item.approval_note && <small className="grp-note">{item.approval_note}</small>}</div>
                  <div className="grp-item-actions">
                    <StatusBadge status={item.status} label={label(item.status)} />
                    {canProgress(item) && item.status === "open" && <button className="table-action action-primary" onClick={() => void progress(item, "start")}>Start</button>}
                    {canProgress(item) && ["open", "in_progress"].includes(item.status) && <button className="table-action action-primary" disabled={stockEmpty(item)} title={stockEmpty(item) ? "Restore stock before completing" : undefined} onClick={() => void progress(item, "complete")}>Complete</button>}
                    {canEscalate && item.approval_status === "approved" && ["open", "in_progress"].includes(String(item.status)) && item.escalation_status !== "escalated" && <button className="table-action" onClick={() => void escalate(item)}>Escalate</button>}
                    {canEscalate && item.escalation_status === "escalated" && <span className="badge escalated">Escalated</span>}
                  </div>
                </li>
              ))}</ul>
              </div>
              {batch.approval === "approved" && <footer className="grp-detail-footer"><strong>Fulfillment</strong><span>{fulfilled.done} of {fulfilled.total} done</span><div className="grp-bar" role="progressbar" aria-label="Approved items completed" aria-valuenow={fulfilled.done} aria-valuemin={0} aria-valuemax={fulfilled.total}><span style={{ width: fulfilled.total ? `${Math.round(fulfilled.done / fulfilled.total * 100)}%` : "0%" }} /></div></footer>}
            </article>
          ); })}
          {!loading && !selectedBatch && <div className="grp-batch-empty"><ClipboardCheck size={24} aria-hidden="true" /><h3>Select a submission</h3><p>Choose another filter or search to see request details.</p></div>}
        </div>
        </div>
        {showInventory && <aside className="grp-inventory" aria-label="Guest-requestable items">
          <header>
            <span className="grp-inventory-icon"><Boxes size={15} aria-hidden="true" /></span>
            <div><b>Guest-requestable items</b><small>All active stock-linked request types</small></div>
            {stockAttention > 0 && <span className="badge low">{stockAttention} need attention</span>}
          </header>
          {requestableStock.length ? <ul>{requestableStock.map((item) => (
            <li key={item.requestType} className={item.state === "in_stock" ? undefined : "grp-low"}>
              <div className="grp-inv-top"><span className="grp-inv-name">{item.label}</span><span className={`grp-stock-state ${item.state}`}>{item.state === "in_stock" ? "In stock" : item.state === "low" ? "Low stock" : item.state === "out" ? "Out of stock" : "Unavailable"}</span></div>
              <small>{item.inventoryName ?? "Inventory link unavailable"}</small>
              <p className="grp-inv-qty"><b>{item.quantity ?? "—"}</b><span className="grp-inv-unit">{item.unit ?? ""} on hand</span><span className="grp-inv-target">· Reorder at {item.reorderPoint ?? "—"}</span></p>
            </li>
          ))}</ul> : <small className="grp-inventory-empty">{stockError || (stockLoading ? "Loading stock levels…" : "No active request types are linked to inventory.")}</small>}
          <small className="grp-inventory-note">Staff only. Stock is consumed when linked work is completed.</small>
        </aside>}
      </div>
    </>)}
    <ToastStack controller={feedback} />
    {dialogs.view}
  </div>;
}
