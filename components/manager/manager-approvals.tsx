"use client";
import { HavenErrorAlert } from "@/components/ui/haven-error-alert";
import { useState } from "react";
import { Activity, AlertTriangle, Bell, CheckCircle2, CircleDollarSign, ClipboardCheck, Eye, Search } from "lucide-react";
import { approvalKind, compareApprovalUrgency, formatDetail, waitingSince } from "@/lib/approval-display";
import { roomTypeChangeReasonLabel, financialDifference, type RoomTypeChangeFinancials } from "@/lib/room-type-change-reasons";
import { Modal } from "@/components/ui/Modal";
import type { RecordItem } from "@/lib/types";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { HavenSelect } from "@/components/ui/haven-select";
import { HavenSearchInput } from "@/components/ui/haven-data-controls";
import { PageHeader } from "@/components/ui/Navigation";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { label, fmtDate, fmtStamp, pesoExact } from "./manager-dashboard-shared";
import { ModalRows, SideTicket } from "@/components/ui/modal-parts";
 // Real request_type categories from the backend — the only groups the type filter offers.
export const approvalTypeGroups: [string, string[]][] = [["Operational", ["room_upgrade", "room_type_exception", "reservation_modification", "early_check_in", "late_checkout", "stay_extension"]], ["Financial", ["guest_compensation", "refund_exception", "checkout_exception"]], ["Escalation", ["guest_escalation"]]]; // Exported for the jsdom render test (approvals-view.test.tsx); the dashboard
// itself uses it internally.
export function ManagerApprovalView({ items, search, setSearch, review, execute, recordAcceptance, executeException, financialExecute, escalateOwner, canReview, canExecute, canFinancialExecute, actorId }: { items: RecordItem[]; search: string; setSearch: (value: string) => void; review: (item: RecordItem, decision: "approve" | "reject") => Promise<boolean>; execute: (item: RecordItem) => Promise<boolean | string>; recordAcceptance: (item: RecordItem) => Promise<string | null>; executeException: (item: RecordItem) => Promise<boolean>; financialExecute: (item: RecordItem) => Promise<boolean>; escalateOwner: (item: RecordItem) => Promise<boolean>; canReview: boolean; canExecute: boolean; canFinancialExecute: boolean; actorId?: string; }) {
  const [status, setStatus] = useState("all"); const [scope, setScope] = useState(canReview || canExecute ? "all" : "mine"); const [type, setType] = useState("all"); const [severity, setSeverity] = useState("all"); const [department, setDepartment] = useState("all"); const [reviewing, setReviewing] = useState<RecordItem | null>(null); const types = Array.from(new Set(items.map(item => String(item.request_type)))); const departments = Array.from(new Set(items.map(item => String(item.department)))); const visible = items.filter(item => (scope === "all" || !actorId || String(item.requested_by) === actorId) && (status === "all" || item.status === status) && (type === "all" || item.request_type === type) && (severity === "all" || item.severity === severity) && (department === "all" || item.department === department) && JSON.stringify(item).toLowerCase().includes(search.toLowerCase())); // Pending queue reads severity-first, longest-waiting next; decision history keeps the API's newest-first order.
  const allQueue = status === "pending" ? [...visible].sort(compareApprovalUrgency) : visible; const page = useTablePagination(allQueue); const queue = page.rows; const pending = items.filter(item => item.status === "pending"); const highPending = pending.filter(item => ["high", "critical"].includes(String(item.severity))).length; const openEscalations = pending.filter(item => approvalKind(item.request_type) === "escalation").length; const awaitingAccounting = items.filter(item => item.status === "approved" && item.execution_status === "awaiting_execution" && ["guest_compensation", "refund_exception"].includes(String(item.request_type))).length; const oldestWaiting = pending.length ? waitingSince(pending.map(item => String(item.requested_at ?? "")).filter(Boolean).sort()[0]) : "—"; const hasFilters = type !== "all" || severity !== "all" || department !== "all" || search.trim() !== ""; const clearFilters = () => { setType("all"); setSeverity("all"); setDepartment("all"); setSearch(""); }; return <>
    <PageHeader variant="band" eyebrow="Management control" title="Approvals & Escalations" subtitle="Review exceptions against current operations and policy. Approval authorizes the responsible department; it does not perform their work." />
    <ModuleSummaryCards cards={[{ label: "Pending", value: pending.length, hint: "Awaiting a decision", icon: ClipboardCheck, tone: "attention", queue: "pending" }, { label: "High priority", value: highPending, hint: "High or critical severity", icon: AlertTriangle, tone: "attention" }, { label: "Escalations", value: openEscalations, hint: "Guest issues raised to Manager", icon: Bell, tone: "today" }, { label: "Awaiting execution", value: awaitingAccounting, hint: "Approved, not yet executed", icon: CircleDollarSign, tone: "active" }, { label: "Oldest waiting", value: oldestWaiting, hint: "Longest pending request", icon: Activity, tone: "today" }]} activeQueue={status === "pending" || status === "approved" || status === "rejected" ? status : undefined} onSelect={target => setStatus(target)} ariaLabel="Approvals queue summary" />
    <div className="reservation-filters approval-toolbar">
      <div className="table-tools approval-search-row">
        <HavenSearchInput value={search} onValueChange={setSearch} label="Search approvals" placeholder="Search reservation, guest, reason, type, or requester..." />
      </div>
      <div className="approval-pills" role="group" aria-label="Filter by status">
        {["all", "pending", "approved", "rejected"].map(value => <button key={value} className={status === value ? "active" : ""} aria-pressed={status === value} onClick={() => setStatus(value)}>
          {value === "all" ? "All" : label(value)}
        </button>)}
      </div>
      {!canReview && <div className="approval-pills" role="group" aria-label="Filter by requester">
        {[["mine", "My requests"], ["all", "All requests"]].map(([value, text]) => <button key={value} className={scope === value ? "active" : ""} aria-pressed={scope === value} onClick={() => setScope(value)}>
          {text}
        </button>)}
      </div>}
      <div className="approval-filters">
        <div className="haven-filter">
          <HavenSelect value={type} onChange={setType} ariaLabel="Filter by approval type" groups={[{ label: "All", options: [{ value: "all", label: "All types" }] }, ...approvalTypeGroups.map(([group, values]) => ({ label: group, options: values.filter(value => types.includes(value)).map(value => ({ value, label: label(value) })) }))]} />
        </div>
        <div className="haven-filter">
          <HavenSelect value={department} onChange={setDepartment} ariaLabel="Filter by department" options={[{ value: "all", label: "All departments" }, ...departments.map(value => ({ value, label: label(value) }))]} />
        </div>
        <div className="haven-filter">
          <HavenSelect value={severity} onChange={setSeverity} ariaLabel="Filter by severity" options={[{ value: "all", label: "All severities" }, { value: "normal", label: "Normal" }, { value: "high", label: "High" }, { value: "critical", label: "Critical" }]} />
        </div>
      </div>
    </div>
    <div className="data-panel approval-queue">
      <div className="table-scroll approval-table-wrap">
        <table aria-label="Approvals and escalations">
          <thead>
            <tr>
              <th>Requested</th>
              <th>Type</th>
              <th>Reservation / guest</th>
              <th>Department</th>
              <th>Request</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {queue.map(item => <tr key={item.id}>
              <td>
                <div className="cell-stack">
                  <b>{fmtStamp(item.requested_at)}</b>
                  {item.status === "pending" && <small className="approval-waiting">
                    Waiting {waitingSince(item.requested_at)}
                  </small>}
                </div>
              </td>
              <td>
                <div className="cell-stack">
                  <span className={`approval-kind ${approvalKind(item.request_type)}`}>
                    {approvalKind(item.request_type) === "escalation" ? "Escalation" : "Approval"}
                  </span>
                  <b>{label(item.request_type)}</b>
                  <StatusBadge status={String(item.severity)} label={label(item.severity)} />
                </div>
              </td>
              <td>
                <div className="cell-stack">
                  <b>
                    {label(item.reservation_reference || item.related_entity_id)}
                  </b>
                  <small>
                    {label(item.guest_name || "Operational issue")}
                  </small>
                  {item.stay_dates && <small>{label(item.stay_dates)}</small>}
                </div>
              </td>
              <td>{label(item.department)}</td>
              <td>
                <div className="approval-request-cell">
                  <p>{label(item.reason)}</p>
                  {formatDetail(item.requested_action) && <small>{formatDetail(item.requested_action)}</small>}
                </div>
              </td>
              <td>
                <div className="cell-stack">
                  <StatusBadge status={String(item.status)} label={label(item.status)} />
                  {item.status === "approved" && item.execution_status && <small>{label(item.execution_status)}</small>}
                </div>
              </td>
              <td>
                <button className="table-action action-primary" onClick={() => setReviewing(item)}>
                  <Eye size={13} /> Review
                </button>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {visible.length > 0 && <div className="approval-card-list" aria-label="Approvals and escalations">
        {queue.map(item => <article key={item.id} className="approval-card">
          <header>
            <span className={`approval-kind ${approvalKind(item.request_type)}`}>
              {approvalKind(item.request_type) === "escalation" ? "Escalation" : "Approval"}
            </span>
            <StatusBadge status={String(item.severity)} label={label(item.severity)} />
          </header>
          <div className="approval-card-lead">
            <b>
              {label(item.reservation_reference || item.related_entity_id)}
            </b>
            <small>{label(item.guest_name || "Operational issue")}</small>
          </div>
          <span className="approval-card-meta">
            {label(item.department)} · {label(item.request_type)}
          </span>
          <p>{label(item.reason)}</p>
          <footer>
            <small>
              {item.status === "pending" ? `Waiting ${waitingSince(item.requested_at)}` : fmtStamp(item.requested_at)}
            </small>
            <StatusBadge status={String(item.status)} label={label(item.status)} />
            <button className="table-action action-primary" onClick={() => setReviewing(item)}>
              Review
            </button>
          </footer>
        </article>)}
      </div>}
      {visible.length === 0 && <div className="empty approval-empty">
        {!hasFilters && status === "pending" ? <>
          <CheckCircle2 />
          <h3>No approvals need attention</h3>
          <p>You&apos;re all caught up.</p>
        </> : !hasFilters ? <>
          <ClipboardCheck />
          <h3>Nothing decided yet</h3>
          <p>
            Approved and rejected requests will appear here as they are
            reviewed.
          </p>
        </> : <>
          <Search />
          <h3>No requests match these filters</h3>
          <p>Try clearing the filters to see the full queue.</p>
          <button className="table-action" onClick={clearFilters}>
            Clear filters
          </button>
        </>}
      </div>}
      <TablePagination {...page} onPageChange={page.setPage} noun="requests" allTotal={items.length} note="Urgent pending decisions stay severity-first; history stays newest-first." />
    </div>
    {reviewing && <ApprovalReviewModal key={String(reviewing.id)} item={reviewing} close={() => setReviewing(null)} review={review} execute={execute} recordAcceptance={recordAcceptance} executeException={executeException} financialExecute={financialExecute} escalateOwner={escalateOwner} canReview={canReview} canExecute={canExecute} canFinancialExecute={canFinancialExecute} />}
  </>;
} // Full decision context for one request. Footer actions call the same handlers the
// old inline row buttons used — authority, reason requirement, versioning and the
// audit trail all stay server-side, unchanged.
export function ApprovalReviewModal({ item, close, review, execute, recordAcceptance, executeException, financialExecute, escalateOwner, canReview, canExecute, canFinancialExecute }: { item: RecordItem; close: () => void; review: (item: RecordItem, decision: "approve" | "reject") => Promise<boolean>; execute: (item: RecordItem) => Promise<boolean | string>; recordAcceptance: (item: RecordItem) => Promise<string | null>; executeException: (item: RecordItem) => Promise<boolean>; financialExecute: (item: RecordItem) => Promise<boolean>; escalateOwner: (item: RecordItem) => Promise<boolean>; canReview: boolean; canExecute: boolean; canFinancialExecute: boolean; }) {
  const kind = approvalKind(item.request_type); const pending = item.status === "pending"; const actionable = pending && canReview && item.authority_level !== "owner"; const canExecuteNow = canExecute && item.status === "approved" && item.execution_status === "awaiting_execution" && ["room_upgrade", "room_type_exception", "reservation_modification", "early_check_in", "late_checkout", "checkout_exception", "stay_extension"].includes(String(item.request_type)); const canApplyFinancial = canFinancialExecute && item.status === "approved" && item.execution_status === "awaiting_execution" && item.request_type === "guest_compensation"; const action = formatDetail(item.requested_action); const policy = formatDetail(item.normal_policy_result); // Server-stamped financial snapshot for room-type changes: the reason code decides
  // who pays; the reviewer never sees (or sets) a manual payer control.
  const isRoomTypeChange = ["room_type_exception", "room_upgrade"].includes(String(item.request_type)); const fin = (isRoomTypeChange ? (item.requested_action as Record<string, unknown> | null | undefined)?.financials : null) as RoomTypeChangeFinancials | null; const finDiff = fin ? financialDifference(fin) : 0;
  const [acceptanceRecorded, setAcceptanceRecorded] = useState(false);
  const [recordingAcceptance, setRecordingAcceptance] = useState(false);
  const [actionError, setActionError] = useState("");
  const needsAcceptance = canExecuteNow && item.request_type === "room_upgrade" && fin?.responsibility === "guest" && finDiff > 0;
  const hasAccepted = acceptanceRecorded || Boolean(item.guest_accepted_at);
  async function confirmGuestAcceptance() {
    setRecordingAcceptance(true);
    setActionError("");
    try {
      const error = await recordAcceptance(item);
      if (error !== null) {
        setActionError(error);
        return;
      }
      setAcceptanceRecorded(true);
    } finally {
      setRecordingAcceptance(false);
    }
  }
   // Server-stamped stay-extension snapshot: nights, rate, and totals were computed
  // at request time by the RPC — the reviewer decides, never re-derives.
  const isStayExtension = String(item.request_type) === "stay_extension"; const stayExt = (isStayExtension ? (item.requested_action as Record<string, unknown> | null | undefined)?.stayExtension : null) as { currentCheckOut: string; requestedCheckOut: string; nights: number; rate: number | null; nightlyRates?: { date: string; rate: number; }[]; additionalAmount: number; projectedTotal: number; roomConflict: boolean; roomNumber: string; roomType: string; } | null; const decide = async (decision: "approve" | "reject") => { if (await review(item, decision)) close(); }; const run = async (fn: (item: RecordItem) => Promise<boolean | string>) => {
    setActionError("");
    const result = await fn(item);
    if (result === true) close();
    else if (typeof result === "string") setActionError(result);
  };
  return <Modal isOpen onClose={() => { if (!recordingAcceptance) close(); }} title={kind === "escalation" ? "Review escalation" : "Review request"} description={`${label(item.request_type)} · ${label(item.severity)} priority · ${label(item.status)}`} size="lg" className="approval-review-modal" aside={<>
      <h3>The request now</h3>
      <SideTicket to={label(item.request_type).replace(/^./, first => first.toUpperCase())} level={label(item.status).replace(/^./, first => first.toUpperCase())}
        tone={item.status === "rejected" ? "bad" : item.status === "pending" ? "warn" : "ok"} text={String(item.reason ?? "")} empty="No reason was given" from={item.guest_name ? label(item.guest_name) : undefined} />
      <ModalRows rows={[
        ["Priority", label(item.severity)],
        stayExt && ["New checkout", fmtDate(stayExt.requestedCheckOut)],
        stayExt && ["Added to the folio", pesoExact(stayExt.additionalAmount)],
        fin && [fin.responsibility === "hotel" ? "Hotel pays" : "Guest pays", pesoExact(finDiff)],
      ]} />
    </>} footer={<div className="room-action-footer">
    {actionError && <HavenErrorAlert title={actionError} />}
    <div className="reservation-detail-actions">
      {actionable ? <>
        <button className="btn btn-soft danger-action" onClick={() => decide("reject")}>
          Reject
        </button>
        <button className="btn btn-accent" onClick={() => decide("approve")}>
          Approve
        </button>
        {["high", "critical"].includes(String(item.severity)) && <button className="btn btn-soft" onClick={() => run(escalateOwner)}>
          Escalate to Owner
        </button>}
      </> : canExecuteNow ? (
        needsAcceptance && !hasAccepted
          ? <button className="btn btn-accent" onClick={confirmGuestAcceptance} disabled={recordingAcceptance}>
            {recordingAcceptance ? "Recording acceptance…" : "Record guest acceptance"}
          </button>
          : <>
            {needsAcceptance && <span role="status"><StatusBadge status="approved" label="Guest acceptance recorded" /></span>}
            <button className="btn btn-accent" onClick={() => run(item.request_type === "room_type_exception" ? executeException : execute)}>
              {item.request_type === "checkout_exception" ? "Confirm departure" : "Execute as Front Desk"}
            </button>
          </>
      ) : canApplyFinancial ? <button className="btn btn-accent" onClick={() => run(financialExecute)}>
        Apply credit
      </button> : <button className="btn btn-soft" onClick={close}>
        Close
      </button>}
    </div>
  </div>}>
    <div className="approval-review-grid">
      <section>
        <h3>Request</h3>
        <dl>
          <div>
            <dt>
              {kind === "escalation" ? "Escalation type" : "Request type"}
            </dt>
            <dd>{label(item.request_type)}</dd>
          </div>
          <div>
            <dt>Requested by</dt>
            <dd>
              {label(item.requester_name)} · {label(item.department)}
            </dd>
          </div>
          <div>
            <dt>Requested</dt>
            <dd>{fmtStamp(item.requested_at)}</dd>
          </div>
          {pending && <div>
            <dt>Waiting</dt>
            <dd>{waitingSince(item.requested_at)}</dd>
          </div>}
          <div>
            <dt>Severity</dt>
            <dd>
              <StatusBadge status={String(item.severity)} label={label(item.severity)} />
            </dd>
          </div>
        </dl>
      </section>
      {(item.reservation_reference || item.guest_name) && <section>
        <h3>Reservation / guest</h3>
        <dl>
          <div>
            <dt>Reservation</dt>
            <dd>
              {label(item.reservation_reference || item.related_entity_id)}
            </dd>
          </div>
          {item.guest_name && <div>
            <dt>Guest</dt>
            <dd>{label(item.guest_name)}</dd>
          </div>}
          {item.stay_dates && <div>
            <dt>Stay dates</dt>
            <dd>{label(item.stay_dates)}</dd>
          </div>}
          {item.reservation_status && <div>
            <dt>Current status</dt>
            <dd>
              <StatusBadge status={String(item.reservation_status)} label={label(item.reservation_status)} />
            </dd>
          </div>}
        </dl>
      </section>}
    </div>
    <section className="approval-review-section">
      <h3>Requested action</h3>
      <p>{action || "Manager coordination requested."}</p>
    </section>
    {isRoomTypeChange && fin && <section className="approval-review-section">
      <h3>Financial responsibility</h3>
      <dl>
        <div>
          <dt>Reason</dt>
          <dd>{roomTypeChangeReasonLabel(String(fin.reasonCode ?? ""))}</dd>
        </div>
        <div>
          <dt>Payer</dt>
          <dd>
            <b>
              {fin.responsibility === "hotel" ? "Hotel absorbs the difference" : "Guest pays the difference"}
            </b>
          </dd>
        </div>
        <div>
          <dt>Original total</dt>
          <dd>{pesoExact(fin.originalTotal)}</dd>
        </div>
        <div>
          <dt>Target stay total</dt>
          <dd>
            {pesoExact(fin.targetTotal)}
            {fin.targetRate != null ? ` (${pesoExact(fin.targetRate)} × ${label(fin.nights)} night${Number(fin.nights) === 1 ? "" : "s"})` : ""}
          </dd>
        </div>
        <div>
          <dt>Difference</dt>
          <dd>{pesoExact(fin.difference)}</dd>
        </div>
      </dl>
      {finDiff < 0 && <p className="approval-review-note">
        Rate difference is negative — no automatic refund applies; review
        before approving.
      </p>}
    </section>}
    {isRoomTypeChange && !fin && <section className="approval-review-section">
      <h3>Financial responsibility</h3>
      <p className="muted">
        This request predates reason-coded financial responsibility and
        cannot be approved — reject it and ask for a new request with a
        chosen reason.
      </p>
    </section>}
    {isStayExtension && stayExt && <section className="approval-review-section">
      <h3>Stay extension</h3>
      <dl>
        <div>
          <dt>Current checkout</dt>
          <dd>{label(stayExt.currentCheckOut)}</dd>
        </div>
        <div>
          <dt>Requested checkout</dt>
          <dd>
            <b>{label(stayExt.requestedCheckOut)}</b> · {stayExt.nights}{" "}
            added night{stayExt.nights !== 1 ? "s" : ""}
          </dd>
        </div>
        <div>
          <dt>Room</dt>
          <dd>
            Room {label(stayExt.roomNumber)} · {label(stayExt.roomType)}
          </dd>
        </div>
        <div>
          <dt>Room availability</dt>
          <dd>
            <StatusBadge status={stayExt.roomConflict ? "cancelled" : "paid"} label={stayExt.roomConflict ? "Conflict during added nights" : "Available through new checkout"} />
          </dd>
        </div>
        <div>
          <dt>Additional lodging</dt>
          <dd>
            {stayExt.rate != null ? `${pesoExact(stayExt.rate)} × ${stayExt.nights} = ` : ""}
            <b>{pesoExact(stayExt.additionalAmount)}</b>
            {stayExt.rate == null && stayExt.nightlyRates?.length ? ` (${stayExt.nightlyRates.map(night => pesoExact(night.rate)).join(" · ")})` : ""}
          </dd>
        </div>
        <div>
          <dt>Projected folio total</dt>
          <dd>{pesoExact(stayExt.projectedTotal)}</dd>
        </div>
      </dl>
      {stayExt.roomConflict && <p className="approval-review-note">
        Room {label(stayExt.roomNumber)} is taken during the added nights
        — approving authorizes the plan; Front Desk chooses a same-type
        room (or extends in place if the conflict cleared) at execution.
        An overlap is never created.
      </p>}
    </section>}
    {isStayExtension && !stayExt && <section className="approval-review-section">
      <h3>Stay extension</h3>
      <p className="muted">
        This request has no server-stamped extension snapshot and cannot be
        approved — reject it and request it again from the Extend stay
        dialog.
      </p>
    </section>}
    <section className="approval-review-section">
      <h3>Reason</h3>
      <p>{label(item.reason)}</p>
    </section>
    {(policy || item.reservation_status) && <section className="approval-review-section">
      <h3>Policy / current state</h3>
      {policy && <p>{policy}</p>}
      <p className="muted">
        Reservation status: {label(item.reservation_status || "—")}
      </p>
    </section>}
    {item.status !== "pending" && <section className="approval-review-section">
      <h3>Decision</h3>
      <dl>
        <div>
          <dt>Decision</dt>
          <dd>
            <StatusBadge status={String(item.status)} label={label(item.status)} />
          </dd>
        </div>
        {item.reviewer_name && <div>
          <dt>Decided by</dt>
          <dd>{label(item.reviewer_name)}</dd>
        </div>}
        {item.reviewed_at && <div>
          <dt>Decided at</dt>
          <dd>{fmtStamp(item.reviewed_at)}</dd>
        </div>}
        {item.decision_reason && <div>
          <dt>Decision reason</dt>
          <dd>{label(item.decision_reason)}</dd>
        </div>}
        {item.execution_status && <div>
          <dt>Execution</dt>
          <dd>{label(item.execution_status)}</dd>
        </div>}
      </dl>
    </section>}
    {actionable && <p className="approval-review-note">
      Approving authorizes the responsible department to execute. It does
      not perform their work.
    </p>}
  </Modal>;
}
