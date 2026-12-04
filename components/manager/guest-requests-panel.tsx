"use client";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { BedDouble, Bell, Boxes, ClipboardCheck, Search } from "lucide-react";
import { HavenDataToolbar, HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { PageHeader } from "@/components/ui";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { canAccess } from "@/lib/permissions";
import { requestLabel } from "@/lib/request-options";
import { requestCode } from "@/lib/request-batches";
import type { Role } from "@/lib/types";
import "./guest-requests-premerge.css";

// Guest-request review workspace. Customer submissions arrive as batches (one
// portal submission = one batch_id = one Front Desk decision). Front Desk
// approves or declines; Manager sees the same queue read-only; Housekeeping
// works its routed items here (start/complete) with operational escalation
// controls. The inventory panel in the right rail is read-only supply
// context — stock edits stay with Housekeeping/Maintenance.
type StaffRequest = {
  id: string; reservation_id: string; guest_id: string | null; request: string; request_type: string | null;
  batch_id: string; approval_status: "pending" | "approved" | "rejected" | "withdrawn"; approval_note: string | null;
  approved_at: string | null; department: string; priority: string; status: string; created_at: string;
  escalation_status?: string | null;
  reservation?: { confirmation_number: string | null; guest_name: string | null; room_type: string | null; room_number: string | null } | null;
};
type InventoryItem = { id: string; name: string; category: string; quantity: number; reorder_point: number; unit: string; status: string };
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
const QUEUES: [string, string][] = [["all", "All"], ["pending", "Awaiting approval"], ["approved", "Approved"], ["rejected", "Declined"], ["open", "Open work"]];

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const feedback = useToasts();
  const [queue, setQueue] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedBatchKey, setSelectedBatchKey] = useState<string | null>(null);
  const dialogs = useActionDialogs();
  const canReview = role === "front_desk";
  const canEscalate = Boolean(onEscalate);
  const showInventory = canAccess(role, "inventory");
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
  useEffect(() => {
    if (!showInventory) return;
    let cancelled = false;
    (async () => {
      const response = await fetchPublic("/api/resources/inventory", { cache: "no-store" });
      const body = await readResponse(response);
      if (!cancelled && response.ok) setInventory(body.data ?? []);
    })();
    return () => { cancelled = true; };
  }, [showInventory]);

  async function review(batch: Batch, decision: "approve" | "reject", note?: string) {
    const response = await fetchPublic("/api/front-desk/guest-requests/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ batchId: batch.key, decision, note }) });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to review this submission.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(decision === "approve" ? "Submission approved." : "Submission declined.");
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
    const response = await fetchPublic(`/api/guest-requests/${item.id}/progress`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Unable to update this request.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(action === "start" ? "Request started." : "Request completed.");
    await load(true);
  }
  // Derived fulfillment per batch: approved items done over approved items due.
  // Nothing stored — the batch row carries approval only.
  const fulfillment = (batch: Batch) => {
    const due = batch.items.filter((item) => item.approval_status === "approved");
    const done = due.filter((item) => item.status === "completed").length;
    return { done, total: due.length };
  };

  const batches = useMemo(() => groupBatches(requests), [requests]);
  const counts = {
    all: batches.length,
    pending: batches.filter((batch) => batch.approval === "pending").length,
    approved: batches.filter((batch) => batch.approval === "approved").length,
    rejected: batches.filter((batch) => batch.approval === "rejected").length,
    open: batches.filter((batch) => batch.approval === "approved" && batch.items.some((item) => ["open", "in_progress"].includes(item.status))).length,
  };
  const visible = batches.filter((batch) => {
    if (queue === "pending" && batch.approval !== "pending") return false;
    if (queue === "approved" && batch.approval !== "approved") return false;
    if (queue === "rejected" && batch.approval !== "rejected") return false;
    if (queue === "open" && !(batch.approval === "approved" && batch.items.some((item) => ["open", "in_progress"].includes(item.status)))) return false;
    return JSON.stringify(batch.items).toLowerCase().includes(search.toLowerCase());
  });
  const lowStock = inventory.filter((item) => item.status !== "healthy");
  const selectedBatch = visible.find((batch) => batch.key === selectedBatchKey) ?? visible[0];

  // Control area (title, filters, search) stays full-width; the two-column
  // region starts below it so the inventory rail aligns with the request
  // content, not the page heading.
  return <div className="guest-requests">
    <PageHeader variant="band" eyebrow="Hotel operations" title="Guest requests" subtitle={role === "housekeeping" ? "Approved guest requests routed to Housekeeping. Start and complete each item as the work is done; escalate unresolved work when coordination is needed." : "Customer submissions grouped as they were filed. Front Desk approves or declines each submission as one decision; approved items route to their department queue."} />
    {error && <div className="empty"><Bell /><h3>Guest requests unavailable</h3><p>{error}</p></div>}
    {!error && (<>
      <ModuleSummaryCards cards={[
        { label: "Awaiting approval", value: counts.pending, hint: "Submission batches pending", icon: ClipboardCheck, tone: "attention", queue: "pending" },
        { label: "Open work", value: counts.open, hint: "Approved, in department queues", icon: Bell, tone: "today", queue: "open" },
        { label: "Approved", value: counts.approved, hint: "Granted submissions", icon: ClipboardCheck, tone: "done", queue: "approved" },
        { label: "Declined", value: counts.rejected, hint: "Refused submissions", icon: Bell, queue: "rejected" },
      ]} activeQueue={queue} onSelect={setQueue} ariaLabel="Guest requests summary"/>
      <HavenDataToolbar
        search={<HavenSearchInput value={search} onValueChange={setSearch} label="Search guest requests" placeholder="Search guest, reservation, request..." />}
        quickFilters={<HavenFilterBadges value={queue} onChange={setQueue} label="Filter guest requests" options={QUEUES.map(([value, text]) => ({ value, label: text, count: counts[value as keyof typeof counts] }))} />}
        resultCount={visible.length}
        resultNoun="submissions"
        hasActiveFilters={queue !== "all" || search.trim() !== ""}
        onClearFilters={() => { setQueue("all"); setSearch(""); }}
        label="Search and filter guest requests"
      />
      <div className={showInventory ? "grp-layout" : undefined}>
        <div className="grp-main" data-mobile-detail={selectedBatchKey !== null}>
        {visible.length > 0 && <nav className="grp-list" aria-label="Request submissions">
          <header><h2>Submissions</h2><span>{visible.length}</span></header>
          {visible.map((batch) => {
            const first = batch.items[0];
            return <button key={batch.key} type="button" aria-pressed={selectedBatch?.key === batch.key} onClick={() => setSelectedBatchKey(batch.key)}>
              <strong>{first.reservation?.guest_name ?? first.guest_id ?? "Guest"}</strong>
              <small>Request #{requestCode(batch)} · {batch.items.length} item{batch.items.length === 1 ? "" : "s"}</small>
              <span>{APPROVAL_LABELS[batch.approval]} · {ageLabel(first.created_at)}</span>
            </button>;
          })}
        </nav>}
        <div className="grp-batches">
          {selectedBatchKey !== null && <button type="button" className="grp-back" onClick={() => setSelectedBatchKey(null)}>Back to submissions</button>}
          {selectedBatch && [selectedBatch].map((batch) => { const first = batch.items[0]; const roomNumber = first.reservation?.room_number; const fulfilled = fulfillment(batch); const isFulfilled = batch.approval === "approved" && fulfilled.total > 0 && fulfilled.done === fulfilled.total; const overdue = isOverdue(batch); return (
            <article key={batch.key} className={`grp-batch${overdue ? " grp-urgent" : ""}${isFulfilled ? " grp-done" : ""}`}>
              <header>
                <div className="grp-batch-title">
                  <h3>{first.reservation?.guest_name ?? first.guest_id ?? "Guest"}</h3>
                  <strong>Request #{requestCode(batch)} · {batch.items.length} item{batch.items.length !== 1 ? "s" : ""} · {ageLabel(first.created_at)}</strong>
                  <small>{first.reservation?.confirmation_number ?? first.reservation_id}{first.reservation?.room_type ? ` · ${first.reservation.room_type}` : ""} · submitted {new Date(first.created_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</small>
                </div>
                <div className="grp-batch-meta">
                  <div className="grp-batch-badges">
                    <span className={`grp-room ${roomNumber ? "assigned" : "unassigned"}`} title={roomNumber ? `Deliver to room ${roomNumber}` : "A physical room has not been assigned"}>
                      <BedDouble size={13} aria-hidden="true" />
                      {roomNumber ? `Room ${roomNumber}` : "Room not assigned"}
                    </span>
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
              <ul>{batch.items.map((item) => (
                <li key={item.id} className={`grp-status-${item.status === "in_progress" ? "in-progress" : item.status === "completed" ? "completed" : item.status === "cancelled" || item.approval_status === "rejected" ? "cancelled" : "open"}`}>
                  <div className="grp-item-main"><b>{item.request_type ? requestLabel(item.request_type) : item.request}</b><small><span className="grp-chip">{label(item.department)}</span> · {label(item.status)}</small>{item.approval_status === "rejected" && item.approval_note && <small className="grp-note">{item.approval_note}</small>}</div>
                  <div className="grp-item-actions">
                    <StatusBadge status={item.status} label={label(item.status)} />
                    {canProgress(item) && item.status === "open" && <button className="table-action action-primary" onClick={() => void progress(item, "start")}>Start</button>}
                    {canProgress(item) && ["open", "in_progress"].includes(item.status) && <button className="table-action action-primary" onClick={() => void progress(item, "complete")}>Complete</button>}
                    {canEscalate && item.approval_status === "approved" && ["open", "in_progress"].includes(String(item.status)) && item.escalation_status !== "escalated" && <button className="table-action" onClick={() => void escalate(item)}>Escalate</button>}
                    {canEscalate && item.escalation_status === "escalated" && <span className="badge escalated">Escalated</span>}
                  </div>
                </li>
              ))}</ul>
            </article>
          ); })}
        </div>
          {loading ? <div className="empty"><ClipboardCheck /><h3>Loading guest requests…</h3></div> : visible.length === 0 && <div className="empty"><Search /><h3>No submissions</h3><p>No submissions match this view.</p></div>}
        </div>
        {showInventory && <aside className="grp-inventory" aria-label="Inventory summary">
          <header>
            <span className="grp-inventory-icon"><Boxes size={15} aria-hidden="true" /></span>
            <div><b>Inventory</b><small>Supply snapshot</small></div>
            {lowStock.length > 0 && <span className="badge low">{lowStock.length} to reorder</span>}
          </header>
          {inventory.length ? <ul>{inventory.slice(0, 6).map((item) => (
            <li key={item.id} className={item.status === "healthy" ? undefined : "grp-low"}>
              <div className="grp-inv-top"><span className="grp-inv-name">{item.name}</span><StatusBadge status={item.status} label={label(item.status)} /></div>
              <p className="grp-inv-qty"><b>{item.quantity}</b><span className="grp-inv-target">/ {item.reorder_point}</span><span className="grp-inv-unit">{item.unit}</span></p>
            </li>
          ))}</ul> : <small className="grp-inventory-empty">Loading stock levels…</small>}
          <small className="grp-inventory-note">View only — stock updates stay within Housekeeping, Maintenance, and the Inventory module.</small>
        </aside>}
      </div>
    </>)}
    <ToastStack controller={feedback} />
    {dialogs.view}
  </div>;
}
