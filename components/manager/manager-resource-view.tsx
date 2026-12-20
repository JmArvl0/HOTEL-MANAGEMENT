"use client";
import { refundHandoffLabel } from "@/lib/finance-handoff-labels";
import { useState } from "react";
import { BedDouble, Bell, Boxes, CalendarDays, CheckCircle2, CircleDollarSign, ClipboardCheck, Clock, DoorClosed, Eye, LogIn, LogOut, Plus, QrCode, ReceiptText, Search, Users, Wrench } from "lucide-react";
import { formatPaymentSubmittedAt, pendingPaymentLabel } from "@/lib/payment-display";
import { isRefundActionable } from "@/lib/accounting";
import type { RecordItem, Resource } from "@/lib/types";
import { TablePagination, sortTableRows, useTablePagination } from "@/components/ui/table-pagination";
import { ModuleSummaryCards, type ModuleSummaryCard } from "@/components/manager/module-summary-cards";
import { HavenSelect } from "@/components/ui/haven-select";
import { ALL_LOYALTY_TIERS, loyaltyTierOptions, matchesLoyaltyTier } from "@/lib/guest-loyalty";
import { HavenDataToolbar, HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import UnifiedRoomMatrix from "@/components/shared/unified-room-matrix";
import { PageHeader } from "@/components/ui/Navigation";
import { StatusBadge } from "@/components/ui/StatusBadge";
import PurchaseOrderList, { type PoOrder, type PoReceiptLine } from "@/components/manager/inventory-replenishment-panel";
import { label, fmtDate, pesoExact, peso, nights, config } from "./manager-dashboard-shared";
import { NewReservationMenu } from "./manager-overview";
 export const PaymentIdentity = ({ item }: { item: RecordItem; }) => {
  const reservation = item.reservation as RecordItem | null | undefined; const reference = reservation?.confirmation_number ?? item.reservation_id; return <div className="payment-identity">
    <strong>{label(reference)}</strong>
    <span>{label(reservation?.guest_name ?? "Guest unavailable")}</span>
    {reservation?.room_type && <small>
      {label(reservation.room_type)}
      {reservation.check_in && reservation.check_out ? ` · ${fmtDate(reservation.check_in)} → ${fmtDate(reservation.check_out)}` : ""}
    </small>}
  </div>;
}; // Refund basis: policy-computed refunds (no linked approval) are sent to Finance;
// process directly; exception refunds carry the Manager approval that authorized
// the amount. Badges mirror the server-side distinction (exception_approval_id).
// Exported for the jsdom queue-badge test (approvals-view.test.tsx).
export const refundBasisBadge = (item: RecordItem) => {
  const finance = refundHandoffLabel(item.finance_handoff_status ? String(item.finance_handoff_status) : null, "staff");
  if (!finance) return refundPolicyBadge(item);
  return <>{refundPolicyBadge(item)} <StatusBadge status={`finance_${String(item.finance_handoff_status)}`} label={finance} title="Finance owns this payout. The Owner records Finance's outcome." /></>;
};
export const refundPolicyBadge = (item: RecordItem) => {
  if (!item.exception_approval_id) return <StatusBadge status="within_policy" label="Within policy" title="Computed from the reservation's frozen cancellation policy — no Manager approval required" />;
  if (item.approval_status === "pending") return <StatusBadge status="approval_required" label="Manager approval required" title="Awaiting Manager review before this refund can exist" />;
  return <StatusBadge status="approved_exception" label="Approved exception" title={`Manager-approved exception${Number(item.normal_policy_amount || 0) > 0 ? ` — policy amount was ${pesoExact(item.normal_policy_amount)}` : ""}`} />;
}; // Quick-overview cards for the operational modules: status counts derived purely
// from the already-loaded rows (the /api/resources list is unpaginated, so these
// ARE the module totals), computed with the same queue predicates the filters
// use — card count, filter chip count and visible rows can never disagree.
// Cards carrying `queue` are clickable and activate that existing filter;
// the rest are informational. Exported for module-summary.test.tsx.
export function moduleSummary(resource: Resource, items: RecordItem[], today: string): ModuleSummaryCard[] {
  const count = (predicate: (item: RecordItem) => boolean) => items.filter(predicate).length; const byStatus = (status: string) => count(item => String(item.status) === status); switch (resource) {
    case "reservations": return [{ label: "Active", value: count(item => ["pending", "confirmed", "checked_in"].includes(String(item.status))), hint: "Pending, confirmed & in-house", icon: CalendarDays, tone: "today" }, { label: "Arrivals today", value: count(item => queueFilter(item, "arrivals", "all", today)), hint: "Expected check-ins", icon: LogIn, tone: "active", queue: "arrivals" }, { label: "Departures today", value: count(item => queueFilter(item, "departures", "all", today)), hint: "Due to check out", icon: LogOut, tone: "attention", queue: "departures" }, { label: "In-house", value: count(item => queueFilter(item, "in_house", "all", today)), hint: "Current stays", icon: BedDouble, tone: "done", queue: "in_house" }, // Arrival readiness blockers (the retired ArrivalLane's logic): today's
    // confirmed arrivals still missing ID verification, a room, or settlement.
    // No filter maps to this set → informational.
    { label: "Arrivals needing prep", value: count(item => String(item.check_in) === today && String(item.status) === "confirmed" && (!item.room_number || String(item.identity_status) !== "verified" || Number(item.folio_balance || 0) > 0)), hint: "ID, room or balance pending", icon: LogIn, tone: "attention" }]; case "maintenance_orders": return [{ label: "Unclaimed", value: count(item => ["open", "assigned"].includes(String(item.status))), hint: "Open or assigned", icon: Wrench, tone: "attention" }, { label: "In progress", value: byStatus("in_progress"), hint: "Active repairs", icon: Wrench, tone: "today" }, { label: "Waiting parts / deferred", value: count(item => ["waiting_parts", "deferred"].includes(String(item.status))), hint: "Held work orders", icon: Wrench }, { label: "Blocked rooms", value: new Set(items.filter(item => ["open", "assigned", "in_progress", "waiting_parts", "deferred"].includes(String(item.status)) && ["blocked", "out_of_service"].includes(String(item.serviceability_impact))).map(item => item.room_id || item.room_number).filter(Boolean)).size, hint: "Unsellable from diagnosis", icon: BedDouble, tone: "attention" }, { label: "Urgent or critical", value: count(item => ["open", "assigned", "in_progress", "waiting_parts", "deferred"].includes(String(item.status)) && ["high", "critical"].includes(String(item.severity))), hint: "High-severity orders", icon: Wrench, tone: "attention" }]; case "rooms": return [{ label: "Available", value: byStatus("available"), hint: "Ready to assign", icon: BedDouble, tone: "done" }, { label: "Dirty", value: byStatus("dirty"), hint: "Awaiting housekeeping", icon: BedDouble, tone: "attention" }, { label: "Maintenance", value: byStatus("maintenance"), hint: "Blocked from sale", icon: Wrench, tone: "attention" }, { label: "Occupied", value: byStatus("occupied"), hint: "Guests in house", icon: Users, tone: "today" }, { label: "Reserved", value: byStatus("reserved"), hint: "Held for arrivals", icon: CalendarDays }]; case "inventory": return [{ label: "Healthy", value: byStatus("healthy"), hint: "Stock above reorder point", icon: Boxes, tone: "done" }, { label: "Low", value: byStatus("low"), hint: "At or near reorder point", icon: Boxes, tone: "attention" }, { label: "Out of stock", value: byStatus("out"), hint: "Needs replenishment", icon: Boxes, tone: "attention" }]; case "payments": return [{ label: "Paid", value: byStatus("paid"), hint: "Settled payments", icon: CircleDollarSign, tone: "done" }, { label: "Awaiting Xendit", value: count(item => pendingPaymentLabel(item.status, item.method) === "Awaiting Xendit"), hint: "Provider confirmation pending", icon: Clock, tone: "attention" }, { label: "Failed or rejected", value: count(item => ["failed", "rejected"].includes(String(item.status))), hint: "Recorded outcomes", icon: CircleDollarSign }]; case "refunds": return [{ label: "Within policy, to settle", value: count(item => item.status !== "processed" && !item.exception_approval_id), hint: "Sent to Finance for payout", icon: CircleDollarSign, tone: "attention" }, { label: "Awaiting Manager approval", value: count(item => item.status !== "processed" && Boolean(item.exception_approval_id) && item.approval_status === "pending"), hint: "Exception amounts", icon: ClipboardCheck, tone: "attention" }, { label: "Processed", value: byStatus("processed"), hint: "Settled refunds", icon: CheckCircle2, tone: "done" }, { label: "Failed", value: byStatus("failed"), hint: "Retryable", icon: CircleDollarSign, tone: "attention" }]; case "invoices": return [{ label: "Unpaid", value: byStatus("unpaid"), hint: "No payment recorded", icon: ReceiptText, tone: "attention" }, { label: "Partial", value: byStatus("partial"), hint: "Balance remaining", icon: ReceiptText, tone: "attention" }, { label: "Paid", value: byStatus("paid"), hint: "Settled folios", icon: CheckCircle2, tone: "done" }, { label: "Outstanding balance", value: peso(items.reduce((sum, item) => sum + Number(item.balance || 0), 0)), hint: "Across all folios", icon: ReceiptText, tone: "today" }]; case "guest_requests": return [{ label: "Open", value: byStatus("open"), hint: "Awaiting the department", icon: Bell, tone: "attention" }, { label: "In progress", value: byStatus("in_progress"), hint: "Being handled", icon: Bell, tone: "today" }, { label: "Completed", value: byStatus("completed"), hint: "Resolved requests", icon: CheckCircle2, tone: "done" }, { label: "Escalated", value: count(item => String(item.escalation_status) === "escalated"), hint: "Raised to Manager", icon: Bell, tone: "attention" }]; default: return [];
  }
} // Queue predicates shared by the reservation filter chips (counts) and the
// visible rows, so the two can never drift. Filters compare raw ISO strings.
export function queueFilter(item: RecordItem, queue: string, source: string, today: string) { if (source !== "all" && String(item.source) !== source) return false; const status = String(item.status); if (queue === "upcoming") return String(item.check_in) > today && ["pending", "confirmed"].includes(status); if (queue === "arrivals") return String(item.check_in) === today && ["confirmed", "checked_in"].includes(status); if (queue === "departures") return String(item.check_out) === today && ["confirmed", "checked_in"].includes(status); if (queue === "in_house") return status === "checked_in"; if (queue === "cancelled") return status === "cancelled"; if (queue === "no_show") return status === "no_show"; return true; } // Dedicated front-desk reservations table: 8 consolidated columns instead of
// the 13 the generic resource table renders, so dates and actions never wrap.
export function ReservationsTable({ items, canCheckIn, canRequestApproval, viewReservation, checkIn, requestApproval }: { items: RecordItem[]; canCheckIn: boolean; canRequestApproval: boolean; viewReservation: (item: RecordItem) => void; checkIn: (item: RecordItem) => void; requestApproval: (item: RecordItem) => void; }) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()); return <table className="reservations-table" aria-label="Reservations records">
    <thead>
      <tr>
        <th>Reference</th>
        <th>Guest</th>
        <th>Room</th>
        <th>Stay</th>
        <th>Booked total</th>
        <th>Payment</th>
        <th>Status</th>
        <th>Actions</th>
      </tr>
    </thead>
    <tbody>
      {items.map(item => {
        const status = String(item.status); const actionable = canCheckIn && status === "confirmed"; const room = item.room_number ? <>
          <b>{label(item.room_number)}</b>
          <small>{label(item.room_type)}</small>
        </> : <b className="unassigned-room">Not assigned</b>; const balance = Number(item.folio_balance || 0); const stay = <div className={`stay-cell${String(item.check_in) === today ? " today" : ""}`} title={`Check in ${label(item.check_in)} · Check out ${label(item.check_out)}`}>
          <b>
            {fmtDate(item.check_in)} <i>→</i> {fmtDate(item.check_out)}
          </b>
          <small>
            {nights(item.check_in, item.check_out)} night
            {nights(item.check_in, item.check_out) !== 1 ? "s" : ""}
          </small>
        </div>; return <tr key={item.id} tabIndex={0} onClick={() => viewReservation(item)} onKeyDown={event => { if (event.target === event.currentTarget && event.key === "Enter") viewReservation(item); }}>
          <td>
            <div className="cell-stack">
              <b>{label(item.confirmation_number || item.id)}</b>
              <small className={`source-badge ${String(item.source || "direct").toLowerCase()}`}>
                {label(item.source || "Direct")}
              </small>
            </div>
          </td>
          <td>
            <div className="cell-stack">
              <b>{label(item.guest_name)}</b>
              <span className={`badge identity ${String(item.identity_status || "unverified")}`}>
                {label(item.identity_status || "unverified")}
              </span>
            </div>
          </td>
          <td>
            <div className="cell-stack">{room}</div>
          </td>
          <td>{stay}</td>
          <td>
            <div className="cell-stack">
              <b>{peso(item.total)}</b>
              {item.folio_balance == null ? <small>Open folio for balance</small> : balance > 0 ? <small className="balance-due">{peso(balance)} due</small> : <small className="balance-clear">Settled</small>}
            </div>
          </td>
          <td>
            <StatusBadge status={String(item.payment_status)} label={label(item.payment_status)} />
          </td>
          <td>
            <StatusBadge status={String(status)} label={label(status)} />
          </td>
          <td>
            <div className="reservation-actions">
              <button className="table-action action-neutral" onClick={event => { event.stopPropagation(); viewReservation(item); }}>
                <Eye size={13} /> View
              </button>
              {actionable && <button className="table-action check-in-action" onClick={event => { event.stopPropagation(); checkIn(item); }}>
                <LogIn size={13} /> Assign & check in
              </button>}
              {canRequestApproval && <button className="table-action" onClick={event => { event.stopPropagation(); requestApproval(item); }}>
                <ClipboardCheck size={13} /> Exception
              </button>}
            </div>
          </td>
        </tr>;
      })}
    </tbody>
  </table>;
} // Operational scan order for the rooms grid: sellable first, turnover/blockers next,
// committed and in-use last; room number ascending inside each group.
export function InventoryReplenishment({ replenishment, receivingOnly, receivePo, cancelPo }: {
  replenishment: { drafts: PoOrder[]; vendors: { id: string; name: string }[] };
  receivingOnly: boolean;
  receivePo: (order: PoOrder, items: PoReceiptLine[]) => void;
  cancelPo: (order: PoOrder) => void;
}) {
  if (!replenishment.drafts.length) return null;
  return <div className="data-panel hk-queue">
    <PurchaseOrderList receivingOnly={receivingOnly} orders={replenishment.drafts} vendors={replenishment.vendors} onReceive={receivePo} onCancel={cancelPo} />
  </div>;
}
export const roomStatusRank: Record<string, number> = { available: 0, dirty: 1, maintenance: 2, reserved: 3, occupied: 4 }; export function ResourceView({ resource, items, search, setSearch, createMaintenance, checkIn, viewPayment, viewReservation, viewRoom, viewGuest, processRefund, failRefund, requestApproval, escalateGuestRequest, progressGuestRequest, canProgressGuestRequest, coordinateHousekeeping, coordinateMaintenance, housekeepingAction, maintenanceAction, createReservation, openWalkIn, canMaintain, canAssignOthers, canHousekeep, canCheckIn, canProcessRefund, canCoordinate, canRequestApproval, manageRooms, onScan, allItems }: { resource: Resource; items: RecordItem[]; search: string; setSearch: (s: string) => void; createMaintenance: () => void; checkIn: (x: RecordItem) => void; viewPayment: (x: RecordItem) => void; viewReservation: (x: RecordItem) => void; viewRoom: (x: RecordItem) => void; viewGuest: (x: RecordItem) => void; processRefund: (x: RecordItem) => void; failRefund: (x: RecordItem) => void; requestApproval: (x: RecordItem) => void; escalateGuestRequest: (x: RecordItem) => void; progressGuestRequest: (x: RecordItem, action: "start" | "complete") => void; canProgressGuestRequest: (x: RecordItem) => boolean; coordinateHousekeeping: (x: RecordItem) => void; coordinateMaintenance: (x: RecordItem) => void; housekeepingAction: (x: RecordItem, action: "assign" | "start" | "complete" | "inspect" | "defer" | "maintenance") => void; maintenanceAction: (x: RecordItem, action: "assign" | "start" | "diagnose" | "defer" | "progress" | "resolve" | "close" | "cancel") => void; createReservation: () => void; openWalkIn: () => void; canMaintain: boolean; canAssignOthers: boolean; canHousekeep: boolean; canCheckIn: boolean; canProcessRefund: boolean; canCoordinate: boolean; canRequestApproval: boolean; manageRooms: (() => void) | null; onScan: (() => void) | null; allItems: RecordItem[]; }) {
  const c = config[resource]; const [queue, setQueue] = useState("all"); const [source, setSource] = useState("all"); const [roomType, setRoomType] = useState("all"); const [loyaltyTier, setLoyaltyTier] = useState(ALL_LOYALTY_TIERS); const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()); const sources = resource === "reservations" ? Array.from(new Set(items.map(item => String(item.source || "Direct")))) : []; const roomTypes = resource === "rooms" ? Array.from(new Set(items.map(item => String(item.type)))).sort() : []; const loyaltyTiers = resource === "guests" ? loyaltyTierOptions(allItems) : []; const queueCounts = resource === "reservations" ? new Map([["all", items.length], ...[["upcoming"], ["arrivals"], ["departures"], ["in_house"], ["cancelled"], ["no_show"]].map(([value]) => [value as string, items.filter(item => queueFilter(item, value as string, "all", today)).length] as [string, number])]) : null; const matched = resource !== "reservations" ? resource === "rooms" ? items.filter(item => roomType === "all" || String(item.type) === roomType).sort((a, b) => (roomStatusRank[String(a.status)] ?? 9) - (roomStatusRank[String(b.status)] ?? 9) || String(a.number).localeCompare(String(b.number), undefined, { numeric: true })) : resource === "guests" ? items.filter(item => matchesLoyaltyTier(item, loyaltyTier)) : items : items.filter(item => queueFilter(item, queue, source, today)); const ordered = ["guests", "inventory"].includes(resource) ? sortTableRows(matched, item => String(item.name ?? item.number ?? item.id)) : matched; const page = useTablePagination(ordered); const visible = page.rows; return <>
    <PageHeader variant="band" eyebrow="Hotel operations" title={resource === "rooms" && canHousekeep ? "Rooms" : c.title} subtitle={resource === "rooms" && canHousekeep ? undefined : c.subtitle} actions={<>
      {resource === "reservations" && <>
        {onScan && <button className="btn btn-soft" onClick={onScan}>
          <QrCode size={17} /> Scan QR
        </button>}
        {canCheckIn && <NewReservationMenu onNew={createReservation} onWalkIn={openWalkIn} />}
      </>}
      {resource === "rooms" && manageRooms && <button className="btn btn-accent" onClick={manageRooms}><DoorClosed size={15} /> Manage rooms</button>}
      {resource === "maintenance_orders" && canMaintain && <button type="button" className="btn btn-accent" onClick={createMaintenance}>
        <Plus size={17} /> Report maintenance issue
      </button>}
    </>} />
    <ModuleSummaryCards cards={moduleSummary(resource, items, today)} activeQueue={resource === "reservations" ? queue : undefined} onSelect={resource === "reservations" ? target => setQueue(target) : undefined} ariaLabel={`${c.title} summary`} />
    <HavenDataToolbar
      label={`Search and filter ${c.title.toLowerCase()}`}
      filtersLayout={resource === "reservations" ? "inline" : "compact"}
      search={<HavenSearchInput value={search} onValueChange={setSearch} label={resource === "payments" ? "Search payment history" : `Search ${c.title.toLowerCase()}`} placeholder={resource === "payments" ? "Search by guest name, reservation code, or reference number..." : resource === "rooms" && canHousekeep ? "Search room number or type" : `Search ${c.title.toLowerCase()}...`} />}
      quickFilters={resource === "reservations" ? <HavenFilterBadges value={queue} onChange={setQueue} label="Filter reservations by stay status" options={[["all", "All"], ["upcoming", "Upcoming"], ["arrivals", "Arrivals today"], ["departures", "Departures today"], ["in_house", "In-house"], ["cancelled", "Cancelled"], ["no_show", "No-shows"]].map(([value, text]) => ({ value, label: text, count: queueCounts?.get(value) ?? 0 }))} /> : resource === "rooms" && !canHousekeep ? <HavenFilterBadges value={roomType} onChange={setRoomType} label="Filter rooms by room type" options={[["all", "All types"], ...roomTypes.map(value => [value, label(value)] as [string, string])].map(([value, text]) => ({ value, label: text }))} /> : undefined}
      advancedFilters={resource === "rooms" && canHousekeep ? <div className="haven-filter"><HavenSelect value={roomType} onChange={setRoomType} ariaLabel="Filter rooms by room type" options={[{ value: "all", label: "All room types" }, ...roomTypes.map(value => ({ value, label: label(value) }))]} /></div> : resource === "guests" ? <div className="haven-filter"><HavenSelect value={loyaltyTier} onChange={setLoyaltyTier} ariaLabel="Filter by loyalty tier" options={loyaltyTiers} /></div> : resource === "reservations" ? <div className="haven-filter"><HavenSelect value={source} onChange={setSource} ariaLabel="Filter by source" options={[{ value: "all", label: "All sources" }, ...sources.map(value => ({ value, label: value }))]} /></div> : undefined}
      resultCount={ordered.length}
      resultNoun={resource === "rooms" && canHousekeep ? "rooms" : "records"}
      hasActiveFilters={Boolean(search.trim()) || (resource === "reservations" && (queue !== "all" || source !== "all")) || (resource === "rooms" && roomType !== "all") || (resource === "guests" && loyaltyTier !== ALL_LOYALTY_TIERS)}
      onClearFilters={() => { setSearch(""); setQueue("all"); setSource("all"); setRoomType("all"); setLoyaltyTier(ALL_LOYALTY_TIERS); }}
    />
    {resource === "rooms" && <UnifiedRoomMatrix items={canHousekeep ? ordered : visible} onView={viewRoom} housekeeping={canHousekeep} />}
    {resource === "reservations" && <div className="data-panel">
      <div className="table-scroll">
        <ReservationsTable items={visible} canCheckIn={canCheckIn} canRequestApproval={canRequestApproval} viewReservation={viewReservation} checkIn={checkIn} requestApproval={requestApproval} />
      </div>
      {visible.length === 0 && <div className="empty">
        <Search />
        <h3>No records found</h3>
        <p>No matching operational records are available.</p>
      </div>}
      <TablePagination {...page} onPageChange={page.setPage} noun="records" />
    </div>}
    {resource !== "rooms" && resource !== "reservations" && <div className="data-panel">
      <div className="table-scroll">
        <table className={resource === "guests" ? "front-office-guest-table" : undefined} role="table" aria-label={`${label(resource)} records`}>
          <thead role="rowgroup">
            <tr role="row">
              {c.columns.map(column => <th scope="col" role="columnheader" key={column.key}>{column.label}</th>)}
              {["payments", "refunds", "guest_requests", "housekeeping_tasks", "maintenance_orders", "guests"].includes(resource) && <th scope="col" role="columnheader">Actions</th>}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {visible.map(item => <tr role="row" key={item.id}>
              {c.columns.map(column => <td role="cell" key={column.key} data-guest-field={resource === "guests" ? column.key : undefined}>
                {column.key === "payment_identity" ? <PaymentIdentity item={item} /> : column.key === "submitted_at" ? formatPaymentSubmittedAt(item[column.key]) : column.key === "status" ? resource === "payments" ? <div className="payment-status">
                  <StatusBadge status={String(item.status)} label={pendingPaymentLabel(item.status, item.method) ?? label(item.status)} />
                  {item.status === "failed" && item.decision_reason && <small>{label(item.decision_reason)}</small>}
                </div> : <StatusBadge status={String(item.status)} label={label(item.status)} /> : column.key === "basis" ? refundBasisBadge(item) : column.key === "payment_status" ? <StatusBadge status={String(item.payment_status)} label={label(item.payment_status)} /> : column.key === "source" ? <span className={`source-badge ${String(item.source).toLowerCase()}`}>
                  {label(item.source)}
                </span> : column.money ? <strong>{peso(item[column.key])}</strong> : column.key === "guest_name" || column.key === "name" ? <strong>{label(item[column.key])}</strong> : label(item[column.key])}
              </td>)}
              {resource === "payments" && <td>
                <div className="reservation-actions payment-actions">
                  <button className="table-action action-neutral" onClick={() => viewPayment(item)}>
                    <Eye size={14} /> View details
                  </button>
                </div>
              </td>}
              {resource === "guests" && <td role="cell" data-guest-field="profile">
                <button className="table-action action-neutral" onClick={() => viewGuest(item)}>
                  <Eye size={13} /> Profile
                </button>
              </td>}
              {resource === "guest_requests" && <td>
                <div className="reservation-actions">
                  {canProgressGuestRequest(item) && item.status === "open" && <button className="table-action action-primary" onClick={() => progressGuestRequest(item, "start")}>
                    Start
                  </button>}
                  {canProgressGuestRequest(item) && ["open", "in_progress"].includes(String(item.status)) && <button className="table-action action-primary" onClick={() => progressGuestRequest(item, "complete")}>
                    Complete
                  </button>}
                  {canRequestApproval && item.status !== "completed" && item.escalation_status !== "escalated" ? <button className="table-action" onClick={() => escalateGuestRequest(item)}>
                    Escalate
                  </button> : <StatusBadge status={String(item.escalation_status ?? "normal")} label={label(item.escalation_status ?? "normal")} />}
                </div>
              </td>}
              {resource === "housekeeping_tasks" && <td>
                <div className="reservation-actions">
                  {canHousekeep && ["pending", "assigned", "deferred"].includes(String(item.status)) && item.task_type !== "inspection" && (!item.assigned_user_id || canAssignOthers) && <button className="table-action" onClick={() => housekeepingAction(item, "assign")}>
                    {item.assigned_user_id ? "Reassign" : "Claim"}
                  </button>}
                  {canHousekeep && ["pending", "assigned", "deferred"].includes(String(item.status)) && item.task_type !== "inspection" && <button className="table-action action-primary" onClick={() => housekeepingAction(item, "start")}>
                    Start
                  </button>}
                  {canHousekeep && item.status === "in_progress" && <button className="table-action action-primary" onClick={() => housekeepingAction(item, "complete")}>
                    Complete
                  </button>}
                  {canHousekeep && item.inspection_status === "pending" && <button className="table-action" onClick={() => housekeepingAction(item, "inspect")}>
                    Inspect
                  </button>}
                  {canHousekeep && item.status === "in_progress" && ["stayover_cleaning", "guest_request"].includes(String(item.task_type)) && <button className="table-action" onClick={() => housekeepingAction(item, "defer")}>
                    Defer
                  </button>}
                  {canHousekeep && item.status !== "cancelled" && <button className="table-action" onClick={() => housekeepingAction(item, "maintenance")}>
                    Report issue
                  </button>}
                  {canCoordinate && item.status !== "completed" && <button className="table-action" onClick={() => coordinateHousekeeping(item)}>
                    Prioritize
                  </button>}
                  {!canHousekeep && !canCoordinate && <span>View only</span>}
                </div>
              </td>}
              {resource === "maintenance_orders" && <td>
                <div className="reservation-actions">
                  {canMaintain && item.status === "open" && <button className="table-action" onClick={() => maintenanceAction(item, "assign")}>
                    Claim / assign
                  </button>}
                  {canMaintain && ["assigned", "waiting_parts", "deferred"].includes(String(item.status)) && <button className="table-action action-primary" onClick={() => maintenanceAction(item, "start")}>
                    Start / resume
                  </button>}
                  {canMaintain && ["assigned", "in_progress", "waiting_parts", "deferred"].includes(String(item.status)) && <button className="table-action" onClick={() => maintenanceAction(item, "diagnose")}>
                    Diagnose
                  </button>}
                  {canMaintain && item.status === "in_progress" && <button className="table-action" onClick={() => maintenanceAction(item, "progress")}>
                    Progress
                  </button>}
                  {canMaintain && item.status === "in_progress" && <button className="table-action" onClick={() => maintenanceAction(item, "defer")}>
                    Wait / defer
                  </button>}
                  {canMaintain && ["in_progress", "waiting_parts", "deferred"].includes(String(item.status)) && <button className="table-action action-primary" onClick={() => maintenanceAction(item, "resolve")}>
                    Resolve
                  </button>}
                  {canMaintain && item.status === "resolved" && <button className="table-action action-primary" onClick={() => maintenanceAction(item, "close")}>
                    Close
                  </button>}
                  {canMaintain && ["open", "assigned", "waiting_parts", "deferred"].includes(String(item.status)) && <button className="table-action action-danger" onClick={() => maintenanceAction(item, "cancel")}>
                    Cancel
                  </button>}
                  {canCoordinate && !["resolved", "completed", "cancelled"].includes(String(item.status)) && <button className="table-action" onClick={() => coordinateMaintenance(item)}>
                    Escalate priority
                  </button>}
                  {!canMaintain && !canCoordinate && <span>View only</span>}
                </div>
              </td>}
              {resource === "refunds" && <td>
                {canProcessRefund && isRefundActionable(String(item.status)) ? <div className="reservation-actions">
                  <button className="table-action action-primary" onClick={() => processRefund(item)}>
                    {item.status === "failed" ? "Retry refund" : "Process refund"}
                  </button>
                  <button className="table-action action-danger" onClick={() => failRefund(item)}>
                    Record failure
                  </button>
                  {Number(item.attempts || 0) > 0 && <small>
                    {item.attempts} attempt
                    {Number(item.attempts) !== 1 ? "s" : ""}
                    {item.last_failure ? ` - ${label(item.last_failure)}` : ""}
                  </small>}
                </div> : <span>
                  {item.status === "processed" ? "Complete" : item.exception_approval_id && item.approval_status === "pending" ? "Manager approval required" : "Not actionable"}
                </span>}
              </td>}
            </tr>)}
          </tbody>
        </table>
      </div>
      {visible.length === 0 && <div className="empty">
        <Search />
        <h3>{resource === "guests" && loyaltyTier !== ALL_LOYALTY_TIERS ? "No guests found for the selected loyalty tier" : "No records found"}</h3>
        <p>{resource === "guests" && loyaltyTier !== ALL_LOYALTY_TIERS ? "Try a different tier or clear the search to see more guests." : "No matching operational records are available."}</p>
        {resource === "guests" && loyaltyTier !== ALL_LOYALTY_TIERS && <button className="btn btn-soft" onClick={() => { setLoyaltyTier(ALL_LOYALTY_TIERS); setSearch(""); }}>Reset filters</button>}
      </div>}
      <TablePagination {...page} onPageChange={page.setPage} noun="records" />
    </div>}
  </>;
}
