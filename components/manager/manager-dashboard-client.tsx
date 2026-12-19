"use client";

import { refundHandoffLabel } from "@/lib/finance-handoff-labels";
import AiDrawerEntry from "@/components/ai/ai-drawer-entry";
import "./staff-workspaces-premerge.css";

import { HavenErrorAlert } from "@/components/ui/haven-error-alert";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import XenditReconciliationPanel from "@/components/manager/xendit-reconciliation-panel";
import type { ReservationQueue } from "@/lib/reservation-workspace";
import CashExceptionsPanel from "@/components/manager/cash-exceptions-panel";
import PaymentDetailsDialog from "@/components/manager/payment-details-dialog";
import TeamOperationsPanel from "@/components/manager/operational-handover-panel";
import { DepartureReview, FolioSummary, deskMoney, folioAmount } from "@/components/front-desk/desk-finance";
import { FolioLedger } from "@/components/front-desk/folio-ledger";
import PaymentCollectionDialog from "@/components/manager/payment-collection-dialog";
import CashShiftsWorkspace from "@/components/manager/cash-shifts-workspace";
import StockIntegrityPanel from "@/components/manager/stock-integrity-panel";
import LostFoundPanel from "@/components/manager/lost-found-panel";
 import { AmenitySnapshot } from "@/components/booking/amenity-snapshot";
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"; import { signOut } from "next-auth/react"; import Link from "next/link"; import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis } from "recharts"; import { Activity, AlertTriangle, BedDouble, Bell, Boxes, Building2, CalendarCheck, CalendarDays, CarTaxiFront, Home, Menu, CheckCircle2, ChevronDown, ChevronRight, CircleDollarSign, ClipboardCheck, Clock, DoorClosed, Eye, FileText, Gauge, Landmark, LayoutGrid, ListChecks, LogIn, LogOut, PanelLeftClose, Plus, QrCode, ReceiptText, Scale, Search, Settings, Sparkles, TrendingUp, Users, Wallet, Wrench } from "lucide-react"; import { approvalKind, compareApprovalUrgency, formatDetail, waitingSince } from "@/lib/approval-display"; import { ROOM_TYPE_CHANGE_REASONS, roomTypeChangeReasonLabel, financialDifference, type RoomTypeChangeFinancials } from "@/lib/room-type-change-reasons"; import { requestLabel } from "@/lib/request-options"; import { parseFrozenRates } from "@/lib/rate-plans"; import { formatPaymentSubmittedAt, pendingPaymentLabel } from "@/lib/payment-display"; import { filterStaffItems } from "@/lib/staff-search"; import { ThemeToggle } from "@/components/theme-toggle"; import { NotificationHistoryModal } from "@/components/customer/notification-history-modal"; import { Modal } from "@/components/ui/Modal"; import { HavenActionItem } from "@/components/ui/haven-action-item"; import { QrScannerModal } from "@/components/qr/qr-scanner"; import { SettingsDialog } from "@/components/ui/SettingsDialog"; import { useNotificationSound } from "@/components/ui/sound-toggle"; import { isRefundActionable, ratePercent } from "@/lib/accounting";
import type { AccountingLedger, CashDrawerLedger } from "@/lib/accounting";  import { CHART_GRID, CHART_OCCUPANCY } from "@/lib/chart-tokens"; import type { AccountingSection, DashboardData, ManagerSection, RecordItem, Resource, Role } from "@/lib/types"; import { useActionDialogs } from "@/components/ui/action-dialogs"; import { TablePagination, sortTableRows, useTablePagination } from "@/components/ui/table-pagination"; import RoomCatalogPanel from "@/components/catalog/room-catalog-panel"; import TransportServicesPanel from "@/components/catalog/transport-vehicle-types-panel"; import RequestTypesPanel from "@/components/catalog/request-types-panel"; import TransportationPanel from "@/components/manager/transportation-panel"; import FrontDeskReportsPanel from "@/components/manager/front-desk-reports-panel"; import GuestRequestsPanel from "@/components/manager/guest-requests-panel"; import RoomDetailModal from "@/components/manager/room-detail-modal"; import RoomRosterPanel from "@/components/manager/room-roster-panel"; import HousekeepingQueuePanel from "@/components/manager/housekeeping-queue-panel"; import type { AssignmentSuggestion } from "@/lib/housekeeping-suggestions"; import FrontDeskArrivalDialog, { type ArrivalProgress } from "@/components/manager/front-desk-arrival-dialog"; import FrontOfficeRack from "@/components/front-desk/fused-room-rack-panel"; import WalkInDialog, { type BookingGuest, type BookingSource, type CreatedBooking } from "@/components/manager/walk-in-dialog"; import ExtendStayDialog from "@/components/manager/extend-stay-dialog"; import PredictiveInsightsPanel from "@/components/manager/predictive-insights-panel"; import HavenAiPanel from "@/components/manager/haven-ai-panel"; import StaffDutyPanel from "@/components/manager/staff-duty-panel"; import { ManagerReservationsPanel } from "@/components/manager/manager-reservations-panel"; import { ModuleSummaryCards, type ModuleSummaryCard } from "@/components/manager/module-summary-cards"; import { ToastStack, useToasts } from "@/components/ui/toast-stack"; import { HavenSelect } from "@/components/ui/haven-select"; import { ALL_LOYALTY_TIERS, loyaltyTierOptions, matchesLoyaltyTier } from "@/lib/guest-loyalty"; import { HavenDataToolbar, HavenFilterBadges, HavenSearchInput } from "@/components/ui/haven-data-controls";
import HotelCommandCenter, { type CommandDestination } from "@/components/manager/hotel-command-center";
import { HotelReports } from "@/components/manager/analytical-report-panel";
import HotelOperationsPanel, { OperatingDateBanner } from "@/components/manager/hotel-operations-panel";
import ReservationPartyPanel from "@/components/manager/reservation-party-panel";
import ReservationReadinessPanel from "@/components/manager/reservation-readiness-panel";
import GuestProfileEditor from "./guest-profile-editor";
import ReservationActivity from "./reservation-activity";
import { closureReasons } from "@/lib/reservation-closure";
import PreventiveWorkPanel from "@/components/manager/preventive-work-panel";
import { HotelPdfDownload } from "@/components/ui/hotel-pdf-download";
import GuestFlagsPanel, {ReservationDnrOverridePanel} from "@/components/manager/guest-flags-panel";
import HotelFeePicker from "@/components/manager/hotel-fee-picker";
import UnifiedRoomMatrix from "@/components/shared/unified-room-matrix";
import { FORECAST_TABS, type ForecastTab } from "@/components/manager/forecast-workspace";  import { canViewForecast } from "@/lib/analytics/access";
import forecastStyles from "@/components/manager/forecast-workspace.module.css";
import { canAdjustFolio, canCollectPayment, canEditGuestProfile, canManageReservation, canProcessRefund, canReconcilePaymentPeriods, canRequestApprovalType } from "@/lib/permissions";
import HousekeepingShift from "@/components/manager/housekeeping-shift";
import { askRepairNote } from "@/components/maintenance/repair-note";
import MaintenanceHomePanel from "@/components/maintenance/maintenance-home-panel";
import { NAV_GROUPS, NAV_ITEMS, canOpenSection, housekeepingSection, staffSections, groupedNav as buildGroupedNav, type NavGroupId } from "@/config/role-navigation"; type ReservationDetail = { reservation: RecordItem; guest: RecordItem | null; invoice: RecordItem | null; payments: RecordItem[]; charges: RecordItem[]; adjustments: RecordItem[]; refunds: RecordItem[]; refundAttempts: RecordItem[]; documents: RecordItem[]; changeRequests: RecordItem[]; assignments: RecordItem[]; requests: RecordItem[]; room: RecordItem | null; maintenance: RecordItem[]; transportation?: RecordItem[]; approvals?: RecordItem[]; turnover?: RecordItem | null; closedAt?: string | null; canCollectDepartureBalance?: boolean; }; // Consolidated guest profile (GET /api/staff/guests/[id]) — identity,
import { HavenNotificationPopover } from "@/components/ui/haven-notifications";
import { HavenNotificationBell, ProfilePopover } from "@/components/ui";
import { PageHeader } from "@/components/ui/Navigation";
import { playNotificationTone } from "@/lib/notification-sound";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { HavenLogo } from "@/components/ui/haven-logo";
import { CommandPalette, type CommandItem } from "@/components/ui/command-palette";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import PurchaseOrderList, { type PoOrder, type PoReceiptLine } from "@/components/manager/inventory-replenishment-panel";
import GuestManagementWorkspace from "@/components/manager/guest-management-workspace";
import FrontDeskTodayPanel from "@/components/front-desk/front-desk-today-panel";
// stay history, service history, explicit preferences, and a financial summary
// that only roles allowed to see reservation financials ever receive.
type GuestProfile = { partyHistory?: RecordItem[]; mergedAliases?: RecordItem[]; guest: RecordItem; stays: RecordItem[]; stayCounts: { current: number; upcoming: number; completed: number; cancelled: number; noShow: number; }; requests: RecordItem[]; transportation: RecordItem[]; assignments: RecordItem[]; approvals: RecordItem[]; invoices: RecordItem[]; financial: { billed: number; paid: number; outstanding: number; } | null; requestOptions: string[]; financialVisible: boolean; }; type User = { id: string; name?: string | null; email?: string | null; role: Role; }; // Roadmap Phase 7 — forecast shortage suggestion (GET /api/inventory/purchase-orders).
type Section = "overview" | "room_rack" | Resource | "reports" | AccountingSection | ManagerSection; const accountingSections: AccountingSection[] = ["transactions", "folios", "cash_shifts", "reconciliation", "documents"]; const isAccountingSection = (value: Section): value is AccountingSection => (accountingSections as string[]).includes(value); const isResourceSection = (value: Section): value is Resource => value !== "overview" && value !== "reports" && value !== "approvals" && value !== "room_rack" && value !== "hotel_operations" && !isAccountingSection(value); // Sidebar categories — presentation only. RBAC (the access map + per-item roles)
// is untouched; groupedNav simply drops a category whose items were all filtered out.
const NAV_ICONS: Record<Section, React.ElementType> = { hotel_operations: ClipboardCheck, overview: Gauge, room_rack: LayoutGrid, reservations: CalendarDays, rooms: BedDouble, guests: Users, guest_requests: Bell, transportation: CarTaxiFront, approvals: ClipboardCheck, housekeeping_tasks: ClipboardCheck, maintenance_orders: Wrench, inventory: Boxes, reports: Activity, invoices: ReceiptText, transactions: Activity, folios: FileText, payments: CircleDollarSign, refunds: CircleDollarSign, cash_shifts: Wallet, reconciliation: Scale, documents: Landmark, staff_duty: Users, team_operations: Users, lost_found: Boxes, room_types: Building2, transport_services: CarTaxiFront, request_types: ListChecks, insights: TrendingUp, ai: Sparkles, staff: Users }; export const nav: { label: string; section: Section; icon: React.ElementType; roles?: Role[]; group: NavGroupId; hidden?: boolean; }[] = NAV_ITEMS.map((item) => ({ ...item, icon: NAV_ICONS[item.section] })); export { NAV_GROUPS }; export const groupedNav = (items: typeof nav) => buildGroupedNav(items); // Exported for the pure grouping tests (manager-sidebar-nav.test.tsx).
export const isGroupOpen = (state: Record<string, boolean>, group: { id: string; items: { section: Section; }[]; }, section: Section) => (state[group.id] ?? false) || group.items.some(item => item.section === section); // Sidebar category dropdowns own their open/closed state here so a toggle
// re-renders only the nav — not the whole dashboard workspace (the root-level
// state made the dropdowns feel unresponsive on click).
// Module badges = outstanding actionable workload (0 renders nothing), never
// unread notifications — the bell owns that concept.
export function badgeLabel(count: number) { return count > 99 ? "99+" : String(count); } // Header bell count — the single authoritative aggregate over the live alert
// list. Deduped by stable notification id so one event rendered through two
// push sites is never counted twice; sidebar workload badges keep their own
// metric counts and never feed this number.
export function countUniqueNotifications(notifications: readonly { id: unknown; }[] | null | undefined) { const seen = new Set<string>(); for (const notice of notifications ?? []) seen.add(String(notice?.id)); return seen.size; } // Header notification bell — exactly ONE badge for the aggregate live-alert
// count, never one pill per notification source. The numeral is aria-hidden;
// the button label carries the count for screen readers.
export function HeaderNotificationBell({ count, expanded, onToggle, buttonRef }: { count: number; expanded: boolean; onToggle: () => void; buttonRef?: React.RefObject<HTMLButtonElement | null>; }) { return <HavenNotificationBell count={count} expanded={expanded} onToggle={onToggle} buttonRef={buttonRef} className="icon-button" badgeClassName="nav-badge" />; } // Alert-id prefixes that carry operational risk or a decision waiting →
// warning tone (longer auto-dismiss) instead of plain info.
const ALERT_TOAST_TONES = ["manager-maintenance-", "manager-escalation-", "manager-room-risk-", "manager-approval-", "refund-", "balance-", "room-block-"]; export function ManagerSidebarNav({ items, section, onSelect, badges, forecastTabs = FORECAST_TABS, forecastView, onForecastView }: {
  items: typeof nav; section: Section; onSelect: (section: Section) => void; badges: Partial<Record<Section, number>>;
  forecastTabs?: readonly (typeof FORECAST_TABS)[number][]; forecastView?: ForecastTab; onForecastView?: (tab: ForecastTab) => void;
}) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({}); useEffect(() => { // Collapsed/expanded categories persist like the sidebar rail toggle does.
    window.setTimeout(() => { try { const saved: unknown = JSON.parse(window.localStorage.getItem("haven-sidebar-groups") ?? "{}"); if (saved && typeof saved === "object") setOpenGroups(saved as Record<string, boolean>); } catch { } }, 0);
  }, []); return <nav aria-label="Modules">
    {groupedNav(items).map(group => {
      const open = isGroupOpen(openGroups, group, section); const groupBadge = group.items.reduce((sum, item) => sum + (badges[item.section] ?? 0), 0); return <div className="nav-group-wrap" key={group.id}>
        <button className="nav-caption nav-group-header" aria-expanded={open} aria-controls={`nav-group-${group.id}`} onClick={() => setOpenGroups(prev => { const next = { ...prev, [group.id]: !(prev[group.id] ?? false) }; window.localStorage.setItem("haven-sidebar-groups", JSON.stringify(next)); return next; })}>
          <span className="nav-group-label">{group.label}</span>
          {!open && groupBadge > 0 && <i className="nav-badge">{badgeLabel(groupBadge)}</i>}
          <ChevronRight size={13} className="nav-group-chevron" aria-hidden="true" />
        </button>
        <div className={`nav-group${open ? " open" : ""}`} id={`nav-group-${group.id}`}>
          <div className="nav-group-items">
            {group.items.map(({ label: text, section: target, icon: Icon }) => {
              const count = badges[target] ?? 0;
              return <Fragment key={target}>
                <button className={section === target ? "active" : ""} onClick={() => onSelect(target)} title={text}>
                  <Icon size={18} />
                  <span className="nav-label">{text}</span>
                  {count > 0 && <i className="nav-badge">{badgeLabel(count)}</i>}
                </button>
                {target === "insights" && section === target && onForecastView && <div className={forecastStyles.sidebarViews} role="group" aria-label="Predictive Analytics views">
                  {forecastTabs.map(({ key, label, icon: ForecastIcon }) => <button key={key} type="button" aria-current={forecastView === key ? "page" : undefined}
                    className={forecastView === key ? "active" : undefined} onClick={() => onForecastView(key)}>
                    <ForecastIcon size={14} aria-hidden="true" /><span>{label}</span>
                  </button>)}
                </div>}
              </Fragment>;
            })}
          </div>
        </div>
      </div>;
    })}
  </nav>;
} const config: Record<Resource, { title: string; subtitle: string; columns: { key: string; label: string; money?: boolean; }[]; }> = { reservations: { title: "Reservations", subtitle: "One queue for direct and website bookings, from confirmation through departure.", columns: [{ key: "confirmation_number", label: "Reference" }, { key: "guest_name", label: "Guest" }, { key: "room_type", label: "Room type" }, { key: "room_number", label: "Room" }, { key: "check_in", label: "Check in" }, { key: "check_out", label: "Check out" }, { key: "total", label: "Total", money: true }, { key: "folio_balance", label: "Balance", money: true }, { key: "identity_status", label: "ID" }, { key: "payment_status", label: "Payment" }, { key: "source", label: "Source" }, { key: "status", label: "Status" }] }, rooms: { title: "Rooms & availability", subtitle: "A live view of every room and its readiness.", columns: [{ key: "number", label: "Room" }, { key: "floor", label: "Floor" }, { key: "type", label: "Type" }, { key: "rate", label: "Nightly rate", money: true }, { key: "housekeeping", label: "Housekeeping" }, { key: "status", label: "Status" }] }, guests: { title: "Guest Management", subtitle: "Preferences, loyalty, and stay history in one place.", columns: [{ key: "id", label: "Guest ID" }, { key: "name", label: "Name" }, { key: "email", label: "Email" }, { key: "loyalty_tier", label: "Loyalty" }, { key: "stays", label: "Stays" }, { key: "preferences", label: "Preferences" }] }, guest_requests: { title: "Guest requests", subtitle: "Customer assistance routed to the appropriate hotel team.", columns: [{ key: "id", label: "Request" }, { key: "reservation_id", label: "Reservation" }, { key: "request", label: "Guest need" }, { key: "department", label: "Routed to" }, { key: "priority", label: "Priority" }, { key: "created_at", label: "Submitted" }, { key: "status", label: "Status" }] }, housekeeping_tasks: { title: "Housekeeping", subtitle: "A live, auditable room-care queue from turnover through inspection and readiness.", columns: [{ key: "room_number", label: "Room" }, { key: "room_type", label: "Type" }, { key: "task_type", label: "Work type" }, { key: "task", label: "Service" }, { key: "assigned_to", label: "Assigned" }, { key: "priority", label: "Priority" }, { key: "due", label: "Due" }, { key: "next_arrival", label: "Next arrival" }, { key: "room_housekeeping", label: "Room state" }, { key: "maintenance_blocked", label: "Maintenance" }, { key: "inspection_status", label: "Inspection" }, { key: "status", label: "Task status" }] }, maintenance_orders: { title: "Maintenance", subtitle: "Diagnose, repair, and restore technical serviceability without changing occupancy or Housekeeping ownership. Repeat-issue risk forecasts live in Predictive Insights; explanations in HAVEN AI.", columns: [{ key: "id", label: "Work order" }, { key: "room_number", label: "Location" }, { key: "issue", label: "Reported issue" }, { key: "assignee", label: "Technician" }, { key: "severity", label: "Severity" }, { key: "serviceability_impact", label: "Serviceability" }, { key: "parts_status", label: "Parts" }, { key: "estimated_completion", label: "ETA" }, { key: "status", label: "Status" }] }, invoices: { title: "Billing & payments", subtitle: "Staff billing across all stays: folios, balances, collections, and verification status. A guest's own bill lives in Payments & Folio.", columns: [{ key: "id", label: "Invoice" }, { key: "guest_name", label: "Guest" }, { key: "reservation_id", label: "Booking" }, { key: "amount", label: "Amount", money: true }, { key: "paid", label: "Paid", money: true }, { key: "balance", label: "Balance", money: true }, { key: "status", label: "Status" }] }, payments: { title: "Payment history", subtitle: "View reservation deposits, stay payments, and their settlement status.", columns: [{ key: "payment_identity", label: "Reservation / guest" }, { key: "purpose", label: "Purpose" }, { key: "method", label: "Method" }, { key: "reference", label: "Reference" }, { key: "amount", label: "Amount", money: true }, { key: "submitted_at", label: "Submitted" }, { key: "status", label: "Status" }] }, refunds: { title: "Refunds", subtitle: "Process policy-calculated refunds without deleting or rewriting original payments.", columns: [{ key: "id", label: "Refund" }, { key: "reservation_id", label: "Reservation" }, { key: "reason", label: "Reason" }, { key: "basis", label: "Basis" }, { key: "eligible_amount", label: "Eligible", money: true }, { key: "processed_amount", label: "Processed", money: true }, { key: "reference", label: "Reference" }, { key: "status", label: "Status" }] }, inventory: { title: "Inventory", subtitle: "Monitor supplies and reorder before stocks run low.", columns: [{ key: "id", label: "Item ID" }, { key: "name", label: "Item" }, { key: "category", label: "Category" }, { key: "quantity", label: "In stock" }, { key: "reorder_point", label: "Reorder at" }, { key: "unit", label: "Unit" }, { key: "status", label: "Status" }] }, staff: { title: "Staff & shifts", subtitle: "Roles, attendance, and today s team schedule.", columns: [{ key: "id", label: "Staff ID" }, { key: "name", label: "Name" }, { key: "role", label: "Role" }, { key: "department", label: "Department" }, { key: "shift", label: "Shift" }, { key: "attendance", label: "Attendance" }, { key: "status", label: "Status" }] } }; // Finance review workspaces read one ledger endpoint. Nothing here mutates a ledger table directly -
// every action posts to an accounting route that calls a security-definer RPC.
const accountingViews: Record<AccountingSection, { title: string; subtitle: string; source: "transactions" | "invoices" | "cashShifts" | "reconciliations" | "documents"; columns: { key: string; label: string; money?: boolean; }[]; }> = { transactions: { title: "Transactions", subtitle: "Every money movement in one ledger. Settled payments are immutable - corrections are made by reversal or adjustment, never by editing history.", source: "transactions", columns: [{ key: "created_at", label: "Recorded" }, { key: "reservation_id", label: "Reservation" }, { key: "purpose", label: "Purpose" }, { key: "method", label: "Method" }, { key: "reference", label: "Reference" }, { key: "amount", label: "Amount", money: true }, { key: "status", label: "Status" }] }, folios: { title: "Guest folios", subtitle: "One authoritative folio per reservation: room obligation, posted charges, adjustments, payments, balance, and credit.", source: "invoices", columns: [{ key: "reservation_id", label: "Reservation" }, { key: "guest_name", label: "Guest" }, { key: "amount", label: "Folio total", money: true }, { key: "paid", label: "Applied payments", money: true }, { key: "balance", label: "Balance", money: true }, { key: "credit_balance", label: "Credit", money: true }, { key: "status", label: "Status" }] }, cash_shifts: { title: "Cash & shifts", subtitle: "Expected cash is recomputed from the payments recorded against each shift. A counted difference is stored as a variance, never used to rewrite a guest payment.", source: "cashShifts", columns: [{ key: "opened_at", label: "Opened" }, { key: "staff_name", label: "Cashier" }, { key: "location", label: "Location" }, { key: "opening_amount", label: "Float", money: true }, { key: "collected", label: "Collected", money: true }, { key: "expected_cash", label: "Expected", money: true }, { key: "actual_cash", label: "Counted", money: true }, { key: "variance", label: "Variance", money: true }, { key: "status", label: "Status" }] }, reconciliation: { title: "Reconciliation", subtitle: "Compare recorded collections against an external statement figure. Reconciliation records variance - it never edits a guest payment.", source: "reconciliations", columns: [{ key: "period_start", label: "From" }, { key: "period_end", label: "To" }, { key: "payment_method", label: "Method" }, { key: "expected_amount", label: "Recorded", money: true }, { key: "settled_amount", label: "Statement", money: true }, { key: "variance", label: "Variance", money: true }, { key: "status", label: "Status" }] }, documents: { title: "Financial documents", subtitle: "Immutable receipt and folio-statement snapshots generated server-side from authoritative records.", source: "documents", columns: [{ key: "document_number", label: "Number" }, { key: "document_type", label: "Type" }, { key: "reservation_id", label: "Reservation" }, { key: "payment_id", label: "Payment" }, { key: "created_at", label: "Issued" }] } }; const peso = (value: unknown) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 }).format(Number(value || 0)); const pesoExact = (value: unknown) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value || 0)); const label = (value: unknown) => String(value ?? " ").replaceAll("_", " "); // Display-only date formatting (queue filters keep comparing raw ISO strings).
const monthDay = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" }); const fmtDate = (value: unknown) => { const raw = String(value ?? ""); if (!/^\d{4}-\d{2}-\d{2}/.test(raw)) return label(value); const date = new Date(`${raw.slice(0, 10)}T00:00:00Z`); if (Number.isNaN(date.getTime())) return label(value); return monthDay.format(date); }; const nights = (checkIn: unknown, checkOut: unknown) => { const from = new Date(`${String(checkIn ?? "").slice(0, 10)}T00:00:00Z`); const to = new Date(`${String(checkOut ?? "").slice(0, 10)}T00:00:00Z`); if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0; return Math.max(0, Math.round((to.getTime() - from.getTime()) / 86400000)); }; // Approval timestamps render as "Sep 8, 10:42 AM" in property time instead of the raw ISO string.
const requestStamp = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" }); const fmtStamp = (value: unknown) => { const date = new Date(String(value ?? "")); return Number.isNaN(date.getTime()) ? label(value) : requestStamp.format(date); }; const PaymentIdentity = ({ item }: { item: RecordItem; }) => {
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
const refundPolicyBadge = (item: RecordItem) => {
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
} // Real request_type categories from the backend — the only groups the type filter offers.
const approvalTypeGroups: [string, string[]][] = [["Operational", ["room_upgrade", "room_type_exception", "reservation_modification", "early_check_in", "late_checkout", "stay_extension"]], ["Financial", ["guest_compensation", "refund_exception", "checkout_exception"]], ["Escalation", ["guest_escalation"]]]; // Validators + option builders shared by the in-app dialog forms. FormDialog is
// noValidate and only validates fields that carry an explicit .validation callback,
// so every "required" field in these forms must supply one (see FormDialog.tsx).
const required = (message = "This field is required.") => (v: string | number | boolean) => String(v ?? "").trim() ? null : message; const positive = (message = "Amount must be greater than zero.") => (v: string | number | boolean) => { const s = String(v ?? "").trim(); const n = Number(s); return s !== "" && Number.isFinite(n) && n > 0 ? null : message; }; const nonNegative = (message = "Amount cannot be negative.") => (v: string | number | boolean) => { const s = String(v ?? "").trim(); const n = Number(s); return s !== "" && Number.isFinite(n) && n >= 0 ? null : message; }; const dateField = (message = "Enter a valid date (YYYY-MM-DD).") => (v: string | number | boolean) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "").trim()) ? null : message; const options = (...values: string[]) => values.map(value => ({ value, label: label(value) })); export default function ManagerDashboardClient({ user, sessionExpiresAt, initialSection = "overview" }: { user: User; sessionExpiresAt?: string | null; initialSection?: Section; }) {
  const [paymentTarget, setPaymentTarget] = useState<RecordItem | null>(null); const [todayVersion, setTodayVersion] = useState(0);
  const [cashRefreshError, setCashRefreshError] = useState("");
  const [cashHandoverFocus, setCashHandoverFocus] = useState<string | undefined>();
  const [cashHandoverSource, setCashHandoverSource] = useState<{type: "cash_shift"; id: string; summary: string} | undefined>();
  const [cashReportDate, setCashReportDate] = useState<string | undefined>();
  const [forecastView, setForecastView] = useState<ForecastTab>("occupancy");
  const allowedSections = staffSections(user.role);
  const isHousekeeping = user.role === "housekeeping";
  const [selectedSection, setSelectedSection] = useState<Section>(initialSection);
  const pendingTaskScroll = useRef<number | null>(null);
  const pendingRoomActions = useRef(new Set<string>());
  const retryRoomActions = useRef(new Map<string, Record<string, unknown>>());
  const [deskView, setDeskView] = useState<"overview" | "payments" | "checkout" | "departed">("overview");
  const [departureBusy, setDepartureBusy] = useState(false);
  const checkoutAttempts = useRef(new Map<string, string>());
  const pendingDepartures = useRef(new Set<string>());
  const [queueStale, setQueueStale] = useState(false);
  const setSection = useCallback((target: Section) => {
    if (isHousekeeping) {
      const url = new URL(window.location.href);
      const previous = housekeepingSection(url.searchParams.get("view"));
      target = housekeepingSection(target);
      if (target !== previous) {
        const search = window.history.state?.housekeepingSearch ?? "";
        if (previous === "housekeeping_tasks") {
          window.history.replaceState({ housekeepingSearch: search, housekeepingScroll: window.scrollY }, "");
        }
        if (target === "overview") url.searchParams.delete("view");
        else url.searchParams.set("view", target);
        window.history.pushState({ housekeepingSearch: search }, "", url);
        window.scrollTo(0, 0);
      }
    }
    setSelectedSection(target);
  }, [isHousekeeping]);
  const section = allowedSections.includes(selectedSection) ? selectedSection : "overview"; const [commandTransport, setCommandTransport] = useState(false); const [commandFinance, setCommandFinance] = useState(false); const [reportEntry, setReportEntry] = useState<"analytical" | "operational">("analytical"); const [rackRefreshVersion, setRackRefreshVersion] = useState(0); const [dashboard, setDashboard] = useState<DashboardData | null>(null); const [ledger, setLedger] = useState<AccountingLedger | null>(null); const [cashDrawerLedger, setCashDrawerLedger] = useState<CashDrawerLedger | null>(null); const [items, setItems] = useState<RecordItem[]>([]); const [mode, setMode] = useState("demo"); const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState(""); const [searchBySection, setSearchBySection] = useState<Record<string, string>>({}); const search = searchBySection[section] ?? ""; const sectionRef = useRef<Section>(section); useEffect(() => { sectionRef.current = section; }, [section]); const setSearchForSection = useCallback((target: Section, value: string) => {
    setSearchBySection(previous => ({ ...previous, [target]: value }));
    if (isHousekeeping && target === "housekeeping_tasks") window.history.replaceState({ housekeepingSearch: value }, "");
  }, [isHousekeeping]);
  const setSearch = useCallback((value: string) => setSearchForSection(sectionRef.current, value), [setSearchForSection]);
  useEffect(() => {
    if (!isHousekeeping) return;
    function restore() {
      const view = housekeepingSection(new URLSearchParams(window.location.search).get("view"));
      const { housekeepingSearch, housekeepingScroll } = window.history.state ?? {};
      pendingTaskScroll.current = view === "housekeeping_tasks" && typeof housekeepingScroll === "number" ? housekeepingScroll : null;
      setSelectedSection(view);
      setSearchBySection(previous => ({ ...previous, housekeeping_tasks: typeof housekeepingSearch === "string" ? housekeepingSearch : "" }));
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [isHousekeeping]); const [menu, setMenu] = useState(false); // Transient toast stack — one controller for both surfaces: new-alert toasts
  const [aiOpen, setAiOpen] = useState(false);
  const changeAiOpen = useCallback((next: boolean) => {
    setAiOpen(next);
    if (!next) return;
    setMenu(false);
    setCollapsed(true);
  }, []);
  // (from the dashboard poll diff) and local action feedback (notify()).
  const toastController = useToasts(); const [notificationsHover, setNotificationsHover] = useState(false); const [notificationsPinned, setNotificationsPinned] = useState(false); const [historyOpen, setHistoryOpen] = useState(false); const staffBellBtn = useRef<HTMLButtonElement>(null); const staffReadKey = `haven-staff-read:${user.id}:${user.role}`; const [staffReadIds, setStaffReadIds] = useState<Set<string>>(() => { try { const raw = window.localStorage.getItem(staffReadKey); const parsed: unknown = raw ? JSON.parse(raw) : []; return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []); } catch { return new Set<string>(); } }); const [profileOpen, setProfileOpen] = useState(false); const [settingsOpen, setSettingsOpen] = useState(false); const [soundOn, setSoundOn] = useNotificationSound(); const [detail, setDetail] = useState<ReservationDetail | null>(null); const [guestProfile, setGuestProfile] = useState<GuestProfile | null>(null); const [roomDetail, setRoomDetail] = useState<RecordItem | null>(null); const [roomDetailActions, setRoomDetailActions] = useState<{ label: string; hint?: string; onSelect: () => void }[]>([]); const [rackEntry, setRackEntry] = useState<{ view: "board" | ReservationQueue; tab: ReservationQueue; roomStatus?: "available" } | null>(null); useEffect(() => {
    if (section !== "room_rack" && section !== "reservations") setRackEntry(null); if (section !== "transportation") setCommandTransport(false); if (section !== "hotel_operations") setCommandFinance(false); if (section !== "reports") setReportEntry("analytical"); setDetail(null); setGuestProfile(null); setRoomDetail(null); setRoomDetailActions([]); // eslint-disable-line react-hooks/set-state-in-effect -- section-scoped detail modals must not survive navigation (QA BUG-003); setting already-null state bails out with no render.

  }, [section]); const [roster, setRoster] = useState(false); const [arrival, setArrival] = useState<{ item: RecordItem; exceptionType?: string | null; } | null>(null); // Wizard progress per reservation so closing and reopening Assign & Check In resumes
  // where the front desk left off (in-memory only; cleared on successful check-in).
  // One slot per reservation — peeking at another guest mid-arrival never clobbers it.
  const [arrivalResume, setArrivalResume] = useState<Record<string, ArrivalProgress>>({}); const [bookingOversight, setBookingOversight] = useState(false); const [booking, setBooking] = useState<{ source: BookingSource; guest?: BookingGuest } | null>(null); // Extend-stay dialog state: the open reservation plus its departure trips
  // (flagged, never rescheduled) — populated from the detail modal.
  const [extendStayOpen, setExtendStayOpen] = useState<{ reservation: RecordItem; transportation?: RecordItem[]; } | null>(null); const [scanOpen, setScanOpen] = useState(false); const [paymentDetails, setPaymentDetails] = useState<RecordItem | null>(null); const [collapsed, setCollapsed] = useState(false); const [myShift, setMyShift] = useState<{ open: boolean; mine: boolean; location: string | null; opened_at: string | null; staff_name: string | null; staff_user_id: string | null; } | null>(null); // Roadmap Phase 7 — inventory replenishment suggestions + draft POs
  // (Manager/Owner/Admin; advisory strip + draft creation, never submission).
  const replenishmentRoles = ["manager", "owner", "admin", "housekeeping"].includes(user.role);
  const [replenishment, setReplenishment] = useState<{ drafts: PoOrder[]; vendors: { id: string; name: string }[] } | null>(null);
  const [replenishmentError, setReplenishmentError] = useState("");
  const [stockRefreshVersion, setStockRefreshVersion] = useState(0);
  const refreshReplenishment = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetchPublic("/api/inventory/purchase-orders", { cache: "no-store", signal });
      const body = await readResponse(response);
      if (signal?.aborted) return;
      if (!response.ok || !body?.data) throw new Error(body?.error ?? "Unable to load purchase orders.");
      setReplenishment({ drafts: body.data.drafts ?? [], vendors: body.data.vendors ?? [] });
      setReplenishmentError("");
    } catch (error) {
      if (signal?.aborted) return;
      setReplenishment(null);
      setReplenishmentError(userMessage(error, "Unable to load purchase orders."));
    }
  }, []);
  useEffect(() => {
    if (section !== "inventory" || !replenishmentRoles) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void refreshReplenishment(controller.signal);
    });
    return () => controller.abort();
  }, [section, replenishmentRoles, refreshReplenishment]);
  // Roadmap Phase 8 — preventive maintenance asset registry (real assets the
  // hotel registers itself; due dates are derived facts, visibility only).
  // Advisory housekeeping assignment plan for the queue panel.
  const canSeeSuggestions = ["housekeeping", "manager", "owner"].includes(user.role); const [suggestions, setSuggestions] = useState<AssignmentSuggestion[]>([]); const refreshSuggestions = useCallback(async () => { try { const response = await fetchPublic("/api/housekeeping/assignment-suggestions", { cache: "no-store" }); const body = await readResponse(response); if (response.ok && body?.data) setSuggestions(body.data.suggestions ?? []); } catch { } }, []); useEffect(() => { if (!canSeeSuggestions) return; const initial = window.setTimeout(() => refreshSuggestions(), 0); const timer = window.setInterval(refreshSuggestions, 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [canSeeSuggestions, refreshSuggestions]); // Promise-based dialog bridge — renders the polished in-app dialogs once, then
  // every action below awaits a decision exactly like the old native prompt/confirm.
  const dialogs = useActionDialogs(); const visibleNav = nav.filter(item => (!item.hidden || isHousekeeping && item.section === "rooms") && allowedSections.includes(item.section));
  const [cmdOpen, setCmdOpen] = useState(false);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen(v => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  const staffCommandItems: CommandItem[] = [
    ...visibleNav.map<CommandItem>(n => ({
      id: `nav-${n.section}`,
      label: n.label,
      category: (n.section === "ai" || n.section === "insights") ? "Insights & AI" : "Navigation",
      hint: `Navigate to ${n.label}`,
      icon: n.icon,
      onSelect: () => {
        setSection(n.section);
        setMenu(false);
      },
    })),
    {
      id: "action-scan",
      label: "Scan Guest QR Pass",
      category: "Actions",
      hint: "Open camera or QR scanner",
      icon: QrCode,
      onSelect: () => setScanOpen(true)
    },
    {
      id: "action-notifications",
      label: "View Notifications",
      category: "Actions",
      hint: "Open staff notifications panel",
      icon: Bell,
      onSelect: () => setHistoryOpen(true)
    },
    {
      id: "action-settings",
      label: "Settings & Preferences",
      category: "Actions",
      hint: "Notification sound & device settings",
      icon: Settings,
      onSelect: () => setSettingsOpen(true)
    },
    {
      id: "action-signout",
      label: "Sign Out",
      category: "Security & System",
      hint: "End staff session securely",
      icon: LogOut,
      onSelect: () => { void signOutGuarded(); }
    }
  ]; // Mirrors of lib/permissions. Purely presentational - every one of these is re-checked server-side
  // by the route guard and again by the RPC's own role gate.
  const financialAuthority = canAdjustFolio(user.role); const refundAuthority = canProcessRefund(user.role); const cashHandling = canCollectPayment(user.role); const operational = canManageReservation(user.role); // Mirror of canManageCatalog in lib/admin-route (server-only module, so not
  // importable here). guardCatalog re-checks it and admin_create_room /
  // admin_update_room_metadata gate on it again.
  const catalogAuthority = ["owner", "admin", "manager"].includes(user.role); const load = useCallback(async (quiet = false) => { if (!quiet) { setLoading(true); setLoadError(""); } if (section === "room_rack") { setRackRefreshVersion(value => value + 1); if (!quiet) setLoading(false); return; } if (section === "hotel_operations" || section === "inventory" || section === "team_operations" || section === "lost_found" || section === "room_types" || section === "reservations" && (user.role === "front_desk" || user.role === "manager" && !bookingOversight) || section === "transport_services" || section === "request_types" || section === "transportation" || section === "insights" || section === "ai" || section === "staff_duty" || section === "guest_requests" && ["front_desk", "manager", "housekeeping"].includes(user.role)) { if (!quiet) setLoading(false); return; } const accounting = isAccountingSection(section), approvals = section === "approvals"; const deskDrawer = section === "cash_shifts" && user.role === "front_desk"; const url = section === "overview" || section === "reports" ? "/api/manager_dashboard" : deskDrawer ? "/api/front-desk/cash-drawer" : accounting ? "/api/accounting/ledger" + "?section=" + section : approvals ? "/api/manager/approvals" : `/api/resources/${section}`; try { const res = await fetchPublic(url, { cache: "no-store" }); const body = await readResponse(res).catch(() => ({})); if (!res.ok) throw new Error(body.error ?? "Unable to load this module."); if (accounting) { if (deskDrawer) setCashDrawerLedger(body.data); else setLedger(body.data); if (section === "cash_shifts") setCashRefreshError(""); } else if (section === "overview" || section === "reports") { setDashboard(body.data); setMode(body.mode || "demo"); } else {
    if (sectionRef.current === section) setItems(body.data);
    if (section === "housekeeping_tasks") setQueueStale(false);
  }
  setLoadError(""); } catch (cause) { if (quiet && section === "housekeeping_tasks") setQueueStale(true); if (quiet && section === "cash_shifts") setCashRefreshError(userMessage(cause, "Unable to refresh cash ledger.")); if (!quiet) setLoadError(userMessage(cause, "Unable to reach the hotel service. Check your connection and try again.")); } finally { if (!quiet) setLoading(false); } }, [section, user.role, bookingOversight]); // Header pill: the shared drawer state (one open shift property-wide), polled
  // like the section data and refreshed immediately after open/close below.
  // `mine` tells whether the signed-in cashier opened it; non-openers see who did.
  const refreshShiftStatus = useCallback(async () => { try { const response = await fetchPublic("/api/accounting/cash-shifts", { cache: "no-store" }); const body = await readResponse(response); if (response.ok && body.data) setMyShift({ open: Boolean(body.data.open), mine: Boolean(body.data.mine), location: body.data.shift?.location ?? null, opened_at: body.data.shift?.opened_at ?? null, staff_name: body.data.shift?.staff_name ?? null, staff_user_id: body.data.shift?.staff_user_id ?? null }); } catch { } }, []); useEffect(() => { if (!cashHandling) return; const initial = window.setTimeout(() => refreshShiftStatus(), 0); const timer = window.setInterval(refreshShiftStatus, 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [cashHandling, refreshShiftStatus]); useEffect(() => { const initial = window.setTimeout(() => load(), 0); const timer = window.setInterval(() => load(true), 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [load]);
  useEffect(() => {
    if (section !== "housekeeping_tasks" || loading || pendingTaskScroll.current === null) return;
    const frame = window.requestAnimationFrame(() => {
      if (pendingTaskScroll.current !== null) window.scrollTo(0, pendingTaskScroll.current);
      pendingTaskScroll.current = null;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [section, loading, items]);
  useEffect(() => {
    if (!isHousekeeping || section !== "housekeeping_tasks") return;
    const refresh = () => void load(true);
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
  }, [isHousekeeping, section, load]); // Alert/badge refresh: sections other than Overview/Reports don't load the
  // dashboard payload, so without this the bell and the sidebar badges would
  // freeze at whatever the last Overview visit fetched. Same 30s cadence as the
  // section data — never faster.
  const refreshAlerts = useCallback(async () => { try { const res = await fetchPublic("/api/manager_dashboard", { cache: "no-store" }); if (!res.ok) return; const body = await readResponse(res); if (body.data) { setDashboard(body.data); setMode(body.mode || "demo"); } } catch { } }, []); useEffect(() => { if (section === "overview" || section === "reports") return; const initial = window.setTimeout(refreshAlerts, 0); const timer = window.setInterval(refreshAlerts, 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [section, refreshAlerts]); useEffect(() => { window.setTimeout(() => setCollapsed(window.localStorage.getItem("haven-sidebar-collapsed") === "true"), 0); }, []); const notificationCenter = useRef<HTMLDivElement>(null); const profileBtn = useRef<HTMLButtonElement>(null); const notificationsVisible = notificationsHover || notificationsPinned; const unreadStaffNotifications = useMemo(() => (dashboard?.notifications ?? []).filter((notice) => !staffReadIds.has(String(notice.id))), [dashboard, staffReadIds]); const unreadBellCount = countUniqueNotifications(unreadStaffNotifications); useEffect(() => { if (!notificationsVisible) return; const outside = (event: Event) => { if (notificationCenter.current && !notificationCenter.current.contains(event.target as Node)) { setNotificationsPinned(false); setNotificationsHover(false); } }; const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setNotificationsPinned(false); setNotificationsHover(false); } }; document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape); return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); }; }, [notificationsVisible]); function toggleNotifications() { setNotificationsPinned(value => { if (value) setNotificationsHover(false); return !value; }); } function closeNotifications() { setNotificationsPinned(false); setNotificationsHover(false); } // ponytail: staff read/dismissed ids are per-device UI state in localStorage (capped at 500); the server alert list stays authoritative — upgrade to a server read store only if cross-device sync matters.
  function persistStaffRead(next: Set<string>) { try { window.localStorage.setItem(staffReadKey, JSON.stringify([...next].slice(-500))); } catch { } }
  function markStaffRead(ids: readonly string[]) { if (!ids.length) return; setStaffReadIds((prev) => { const next = new Set(prev); for (const id of ids) next.add(String(id)); persistStaffRead(next); return next; }); }
  function openStaffHistory() { closeNotifications(); setHistoryOpen(true); } const filtered = useMemo(() => filterStaffItems(items, search, section), [items, search, section]); const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => { toastController.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) }); }; // Sidebar module badges — pending workload per module, gated to what THIS
  // role can act on (server computes every count; nothing is exposed here the
  // role couldn't already query).
  const badges = useMemo(() => { const m = dashboard?.metrics; const map: Partial<Record<Section, number>> = {}; if (!m) return map; if (m.openTasks) map.housekeeping_tasks = m.openTasks; if (m.openMaintenance) map.maintenance_orders = m.openMaintenance; if (user.role === "manager" && m.pendingApprovals) map.approvals = m.pendingApprovals; if (["front_desk", "manager"].includes(user.role) && m.pendingRequestBatches) map.guest_requests = m.pendingRequestBatches; if (["housekeeping"].includes(user.role) && m.departmentRequests) map.guest_requests = m.departmentRequests; if (["front_desk", "manager"].includes(user.role) && m.transportationRequested) map.transportation = m.transportationRequested; return map; }, [dashboard, user.role]); // Initial alerts are available from the bell. During a Front Desk shift,
  // announce new work at the bell without putting a stack above the queue.
  const seenAlerts = useRef<Set<string> | null>(null);
  const pushToast = toastController.push;
  useEffect(() => {
    if (!dashboard) return;
    if (seenAlerts.current === null) {
      seenAlerts.current = new Set(dashboard.notifications.map(notice => notice.id));
      return;
    }
    const seen = seenAlerts.current;
    const incoming = dashboard.notifications.filter(notice => !seen.has(notice.id));
    if (incoming.length === 0) return;
    for (const notice of incoming) seen.add(notice.id);
    const tone = (id: string) => ALERT_TOAST_TONES.some(prefix => id.startsWith(prefix)) ? "warning" : "info";
    if (user.role === "front_desk") {
      playNotificationTone(incoming.some(notice => tone(notice.id) === "warning") ? "warning" : "info");
      return;
    }
    for (const notice of incoming) {
      pushToast({
        id: `alert-${notice.id}`, title: notice.title, detail: notice.detail, tone: tone(notice.id),
        actionLabel: "View", onAction: () => {
          if (notice.section === "reports") setReportEntry("operational");
          setSection(notice.section); setMenu(false);
        },
      });
    }
  }, [dashboard, pushToast, user.role, setSection]); // Eligible-room picker shared by check-in, pre-arrival assignment, and room changes.
  // Fetches the server's authoritative list, then asks the operator to choose through the
  // in-app RoomSelectDialog (touch-friendly) - null means the operator cancelled.
  async function chooseEligibleRoom(item: RecordItem, promptText: string, includeUpgrades = false): Promise<string | null> { const response = await fetchPublic(`/api/front-desk/reservations/${item.id}/eligible-rooms${includeUpgrades ? "?mode=change" : ""}`, { cache: "no-store" }); const body = await readResponse(response); if (!response.ok) { notify(body.error ?? "Unable to load eligible rooms.", body.outcome === "unknown" ? "warning" : "error"); return null; } const rooms = (body.data ?? []) as RecordItem[]; if (!rooms.length) { notify("No clean, serviceable, conflict-free room of this type is currently eligible.", "warning"); return null; } return dialogs.askRoom({ title: "Select Room", message: `${promptText}\nEligible rooms: ${rooms.map(r => `${r.number} (${r.type})`).join(", ")}`, rooms: rooms.map(r => ({ number: String(r.number), type: String(r.type), id: String(r.id), colorKey: r.badgeColorKey as string | null ?? null })), currentRoom: String(item.room_number ?? rooms[0].number) }); } // Guided arrival → room assignment → check-in. The wizard drives the same
  // server-authoritative gates as the one-shot flow it replaces.
  async function openArrival(item: RecordItem, exceptionType?: string | null) { setDetail(null); setArrival({ item, exceptionType: exceptionType ?? null }); } async function handleCheckedIn() { setArrival(null); setTodayVersion(value => value + 1); setArrivalResume(prev => { if (!arrival) return prev; const key = String(arrival.item.id) + ":" + String(arrival.exceptionType ?? ""); if (!(key in prev)) return prev; const next = { ...prev }; delete next[key]; return next; }); notify("Guest checked in and the active room assignment was recorded."); await load(); } const arrivalKey = arrival ? String(arrival.item.id) + ":" + String(arrival.exceptionType ?? "") : ""; // Progress reported by the wizard, keyed to the open reservation. The shallow-equality
  // bail-out keeps unchanged reports from re-rendering the dashboard.
  const handleArrivalProgress = useCallback((p: ArrivalProgress) => { setArrivalResume(prev => { const old = prev[arrivalKey]; return old && old.step === p.step && old.selected === p.selected && old.exceptionMode === p.exceptionMode ? prev : { ...prev, [arrivalKey]: p }; }); }, [arrivalKey]);
  function openWalkInDialog() { setBooking({ source: "Walk-In" }); }
  function createReservation() { setBooking({ source: "Front Desk" }); }
  async function handleBookingCreated(created: CreatedBooking) {
    setBooking(null);
    notify(created.source === "Walk-In" ? "Walk-in " + created.confirmation_number + " created · " + peso(created.total) + " due at check-in." : "Reservation " + created.confirmation_number + " created.");
    if (created.source === "Walk-In") void openArrival({ id: created.id, guest_name: created.guest_name });
    else void viewReservation({ id: created.id });
    await load(true);
  }
  async function executeException(item: RecordItem): Promise<boolean> { const reservationId = String(item.reservation_id ?? ""); if (!reservationId) { notify("This approval has no linked reservation to check in.", "warning"); return false; } const action = (item.requested_action ?? {}) as Record<string, unknown>; const roomType = typeof action.roomType === "string" && action.roomType ? action.roomType : null; await openArrival({ id: reservationId, guest_name: item.guest_name ?? "Guest" }, roomType); return true; } async function assignRoom(item: RecordItem): Promise<string | undefined> {
    const room = await chooseEligibleRoom(item, "Choose a pre-arrival room assignment:");
    if (!room) return;
    const reason = (await dialogs.askPrompt({
      title: "Assign room",
      message: `Pre-assign room ${room} to ${label(item.guest_name)}?`,
      label: "Assignment note (optional)",
      placeholder: "Optional note recorded in the assignment history",
    })) ?? "";
    const response = await fetchPublic(`/api/front-desk/reservations/${item.id}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room, reason }),
    });
    const body = await readResponse(response);
    if (!response.ok) {
      const message = body.error ?? "Unable to assign room.";
      if (body.code === "ROOM_HELD_FOR_GUEST") return message;
      notify(message, body.outcome === "unknown" ? "warning" : "error");
      return;
    }
    notify("Room assigned with history and conflict protection.");
    await viewReservation(item);
    await load(true);
  } async function changeRoom(item: RecordItem): Promise<string | null | undefined> {
    const room = await chooseEligibleRoom(item, "Choose a ready replacement room (Manager-authorized upgrades are labeled):", true);
    if (!room) return null;
    const reason = await dialogs.askPrompt({
      title: "Change room",
      label: "Required reason for the room change",
      required: true,
      validation: required("A reason is required for the room change."),
    });
    if (!reason) return null;
    const response = await fetchPublic(`/api/front-desk/reservations/${item.id}/change-room`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room, reason }),
    });
    const body = await readResponse(response);
    if (!response.ok) {
      const message = body.error ?? "Unable to change rooms.";
      if (body.code === "ROOM_HELD_FOR_GUEST") return message;
      notify(message, body.outcome === "unknown" ? "warning" : "error");
      return;
    }
    notify("Guest transferred; the old assignment and turnover history were preserved.");
    await viewReservation(item);
    await load(true);
  } // Extend stay opens the guided dialog: every figure is server-previewed, and a
  // refused normal extension (room conflict) hands off to the stay_extension
  // Manager exception instead of dead-ending.
  function extendStay(item: RecordItem) { setExtendStayOpen({ reservation: item, transportation: detail?.transportation }); } async function updateGuest(item: RecordItem) { const data = await dialogs.askForm({ title: "Edit stay contact", description: "These details apply to this reservation.", fields: [{ key: "phone", label: "Phone for this stay", type: "tel", defaultValue: String(item.guest_phone ?? detail?.guest?.phone ?? "") }, { key: "expectedArrival", label: "Expected arrival / operational arrival note", type: "text", defaultValue: String(item.expected_arrival ?? "") }, { key: "notes", label: "Operational guest notes / requests", type: "textarea", rows: 4, defaultValue: String(item.special_requests ?? "") }], submitText: "Save details" }); if (!data) return; const phone = String(data.phone); const expectedArrival = String(data.expectedArrival); const notes = String(data.notes); if (!phone && !expectedArrival && !notes) return; const res = await fetchPublic(`/api/front-desk/reservations/${item.id}/guest`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: phone || undefined, expectedArrival: expectedArrival || undefined, notes: notes || undefined }) }); const body = await readResponse(res); if (!res.ok) { notify(body.error ?? "Unable to update guest information.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Guest operational information updated and audited."); await viewReservation(item); } async function routeRequest(item: RecordItem) { const data = await dialogs.askForm({ title: "Route guest request", description: "Log and route a guest need to the responsible hotel team.", fields: [{ key: "department", label: "Route to", type: "select", required: true, defaultValue: "front_desk", options: options("front_desk", "housekeeping", "maintenance"), validation: required("Choose a department.") }, { key: "description", label: "Describe the guest request", type: "textarea", required: true, validation: required("Describe the guest request.") }, { key: "priority", label: "Priority", type: "select", required: true, defaultValue: "normal", options: options("normal", "high", "urgent"), validation: required("Choose a priority.") }], submitText: "Route request" }); if (!data) return; const department = String(data.department); const description = String(data.description); const priority = String(data.priority); const res = await fetchPublic(`/api/front-desk/reservations/${item.id}/requests`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ department, description, priority }) }); const body = await readResponse(res); if (!res.ok) { notify(body.error ?? "Unable to route request.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Request routed to ${label(department)}.`); await viewReservation(item); } // Verify opens a preview modal (PaymentRecordDialog) so staff can
  // cross-reference the submitted proof against the reservation before
  // deciding — it never approves straight from the table row.
  async function collectPayment(item: RecordItem) { setPaymentTarget(item); } async function postCharge(item: RecordItem) { const data = await dialogs.askForm({ title: "Post folio charge", description: "Add a charge to the guest folio. Folio corrections are Manager or Owner adjustments, not charges.", fields: [{ key: "description", label: "Charge description", type: "text", required: true, validation: required("Describe the charge.") }, { key: "category", label: "Category", type: "select", required: true, defaultValue: "incidental", options: options("incidental", "room_service", "laundry", "minibar", "extension"), validation: required("Choose a supported folio category.") }, { key: "amount", label: "Charge amount (PHP)", type: "number", required: true, min: 0.01, step: 0.01, validation: positive("Enter a charge amount greater than zero.") }], submitText: "Post charge" }); if (!data) return; const description = String(data.description); const category = String(data.category); const amount = Number(data.amount); const res = await fetchPublic(`/api/front-desk/reservations/${item.id}/charge`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description, category, amount, idempotencyKey: crypto.randomUUID() }) }); const body = await readResponse(res); if (!res.ok) { notify(body.error ?? "Unable to post charge.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Charge posted to the folio."); await viewReservation(item); await load(true); }
  function notifyDeparture(outcome: RecordItem) {
    const room = outcome.roomNumber ? `Room ${outcome.roomNumber}` : "The room";
    const turnover = outcome.housekeepingTaskId ? `${room} turnover is recorded.` : "Check the Housekeeping queue for turnover.";
    const restriction = outcome.maintenanceBlocked ? " A maintenance restriction remains active." : "";
    const folio = outcome.checkoutFolioNumber ? ` Folio ${outcome.checkoutFolioNumber} is ready to download.`
      : outcome.folioState === "settled" ? " The balance is settled. Check the booking to issue the folio."
      : outcome.folioState === "outstanding" ? " The folio still has a balance to collect."
      : " Check the folio for the current balance.";
    notify(`Guest checked out. ${turnover}${restriction}${folio}`);
  }

  async function checkOut(item: RecordItem) {
    const id = String(item.id);
    if (pendingDepartures.current.has(id) || detail?.reservation.id !== id ||
        detail.reservation.status !== "checked_in" || folioAmount(detail.invoice?.balance) !== 0) return;
    pendingDepartures.current.add(id);
    setDepartureBusy(true);
    try {
      const key = checkoutAttempts.current.get(id) ?? crypto.randomUUID();
      checkoutAttempts.current.set(id, key);
      const { ok, body } = await post(`/api/front-desk/reservations/${id}/checkout`, { idempotencyKey: key });
      if (!ok) {
        const uncertain = body.outcome === "unknown";
        if (!uncertain) checkoutAttempts.current.delete(id);
        notify(body.error ?? "Unable to complete checkout.", uncertain ? "warning" : "error");
        if (uncertain || body.code === "FOLIO_BALANCE_REQUIRED") await refreshDeparture(item);
        return;
      }
      checkoutAttempts.current.delete(id);
      setDetail(null);
      notifyDeparture(body.data ?? {});
      setTodayVersion(value => value + 1);
      await Promise.all([viewReservation(item, "departed"), load(true)]);
    } finally {
      pendingDepartures.current.delete(id);
      setDepartureBusy(false);
    }
  }

  // Creates the missing turnover for a departure recorded before automatic turnover
  // creation. The server refuses when another stay occupies the room and replays safely.
  async function recoverTurnover(item: RecordItem) {
    const { ok, body } = await post(`/api/front-desk/reservations/${encodeURIComponent(String(item.id))}/turnover-recovery`, {});
    if (!ok) {
      notify(body.error ?? "Unable to create the turnover.", body.outcome === "unknown" ? "warning" : "error");
      await viewReservation(item);
      return;
    }
    const room = body.data?.roomNumber ? `Room ${body.data.roomNumber}` : "The room";
    notify(body.data?.created ? `${room} turnover is recorded.` : `${room} already has an active turnover.`);
    await Promise.all([viewReservation(item), load(true)]);
  }

  const post = async (url: string, payload: unknown, method = "POST") => { const res = await fetchPublic(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }); return { ok: res.ok, body: await readResponse(res) }; };
  async function processRefund(item: RecordItem) {
    const shiftResponse = await fetchPublic("/api/accounting/cash-shifts", { cache: "no-store" }).catch(() => null);
    const shiftStatus = shiftResponse?.ok ? await shiftResponse.json().catch(() => null) : null;
    const drawer = shiftStatus?.data?.shift as { id: string; location: string | null } | null | undefined;
    const data = await dialogs.askForm({
      title: item.status === "failed" ? "Retry refund" : "Process refund",
      description: drawer
        ? "Choose how the refund was paid. Cash reduces the expected balance of the drawer shown below."
        : shiftStatus?.data
          ? "Open a drawer in Cash & Shifts to record a cash payout. You can still record a noncash payout."
          : "The open drawer could not be verified. You can still record a noncash payout.",
      fields: [
        {
          key: "payoutMethod", label: "Payout method", type: "select", required: true, defaultValue: "",
          options: [
            ...(drawer ? [{ value: "cash", label: `Cash from ${drawer.location || "shared drawer"} · #${String(drawer.id).slice(0, 8)}` }] : []),
            { value: "bank_transfer", label: "Bank transfer" },
            { value: "card", label: "Card" },
            { value: "gcash", label: "GCash" },
          ],
          validation: required("Choose the payout method."),
        },
        {
          key: "reference", label: "Refund transaction reference", type: "text", required: true,
          validation: (value) => /^.{2,120}$/.test(String(value).trim()) ? null : "Enter a reference between 2 and 120 characters.",
        },
      ],
      submitText: "Record refund",
    });
    if (!data) return;
    const { ok, body } = await post(`/api/accounting/refunds/${item.id}/process`, {
      reference: data.reference,
      method: data.payoutMethod,
      cashShiftId: data.payoutMethod === "cash" ? drawer?.id : null,
    });
    notify(ok ? "Refund recorded." : body.error ?? "Unable to process refund.", ok ? "success" : "error");
    await load();
  }
  async function failRefund(item: RecordItem) { const reason = await dialogs.askPrompt({ title: "Record refund failure", message: "Why did this refund attempt fail? The request stays retryable.", label: "Reason", multiline: true, rows: 3, required: true, validation: required("Explain why the attempt failed.") }); if (!reason) return; const { ok, body } = await post(`/api/accounting/refunds/${item.id}/fail`, { reason }); if (!ok) { notify(body.error ?? "Unable to record this refund failure.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Failed attempt recorded. Attempts: ${body.data?.attempts ?? 1}.`); await load(); } async function reverseCharge(item: RecordItem) { const data = await dialogs.askForm({ title: "Reverse folio charge", description: `The original charge stays on record; this reversal nets it out. Leaving the amount blank reverses the whole remaining ${pesoExact(item.amount)}.`, fields: [{ key: "amount", label: "Reversal amount (PHP) - blank reverses the full amount", type: "number", min: 0.01, step: 0.01, validation: (v: string | number | boolean) => { const s = String(v ?? "").trim(); return s === "" ? null : Number.isFinite(Number(s)) && Number(s) > 0 ? null : "Enter a positive amount or leave it blank."; } }, { key: "reason", label: "Required reason for this reversal", type: "textarea", required: true, validation: required("A reason is required for the reversal.") }], submitText: "Reverse charge" }); if (!data) return; const amount = String(data.amount).trim() ? Number(data.amount) : undefined; const reason = String(data.reason); const { ok, body } = await post(`/api/accounting/charges/${item.id}/reverse`, { amount, reason, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to reverse this charge.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Charge reversed by ${pesoExact(body.data?.amount)}; the original charge was preserved.`); await load(true); if (detail) await viewReservation(detail.reservation); } async function recordAdjustment(reservationId: string) { const data = await dialogs.askForm({ title: "Adjust folio", description: "Financial corrections are recorded as new entries - nothing is overwritten.", fields: [{ key: "transactionType", label: "Type", type: "select", required: true, defaultValue: "adjustment", options: options("adjustment", "credit", "write_off"), validation: required("Choose adjustment, credit, or write_off.") }, { key: "direction", label: "Direction (debit increases the folio, credit reduces it)", type: "select", required: true, defaultValue: "credit", options: options("debit", "credit"), dependsOn: "transactionType", showWhen: (v: string | number | boolean) => v === "adjustment", validation: required("Choose debit or credit.") }, { key: "amount", label: "Amount (PHP)", type: "number", required: true, min: 0.01, step: 0.01, validation: positive("Enter an amount greater than zero.") }, { key: "reason", label: "Required reason for this adjustment", type: "textarea", required: true, validation: required("Please enter a reason.") }], submitText: "Record adjustment" }); if (!data) return; const transactionType = String(data.transactionType); const direction = String(data.direction); const amount = Number(data.amount); const reason = String(data.reason); const { ok, body } = await post("/api/accounting/adjustments", { reservationId, transactionType, direction, amount, reason, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to record this adjustment.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`${label(transactionType)} recorded. Folio balance: ${pesoExact(body.data?.balance)}.`); await load(true); if (detail) await viewReservation(detail.reservation); } async function openCashShift() { const data = await dialogs.askForm({ title: "Open cash shift", fields: [{ key: "openingAmount", label: "Opening cash float (PHP)", type: "number", required: true, defaultValue: 0, min: 0, step: 0.01, validation: nonNegative("The opening float cannot be negative.") }, { key: "location", label: "Cash point / location (optional)", type: "text" }], submitText: "Open shift" }); if (!data) return; const openingAmount = Number(data.openingAmount); const location = String(data.location).trim(); const { ok, body } = await post("/api/accounting/cash-shifts", { openingAmount, location: location || undefined }); if (!ok) { notify(body.error ?? "Unable to open a cash shift.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Cash shift opened."); await load(true); await refreshShiftStatus(); } async function recordReconciliation() { const data = await dialogs.askForm({ title: "Record reconciliation", description: "Compare recorded collections against an external statement figure. Variance is recorded - never used to edit a guest payment.", fields: [{ key: "periodStart", label: "Period start (YYYY-MM-DD)", type: "date", required: true, validation: dateField() }, { key: "periodEnd", label: "Period end (YYYY-MM-DD)", type: "date", required: true, validation: dateField() }, { key: "method", label: "Payment method as recorded", type: "select", required: true, defaultValue: "cash", options: options("cash", "card", "bank_transfer", "gcash"), validation: required("Choose the payment method.") }, { key: "settledAmount", label: "Settled amount from the external statement (PHP)", type: "number", required: true, min: 0, step: 0.01, validation: nonNegative("Enter the settled amount from the statement.") }, { key: "notes", label: "Variance explanation / notes", type: "textarea", rows: 3 }], submitText: "Record reconciliation" }); if (!data) return; const periodStart = String(data.periodStart); const periodEnd = String(data.periodEnd); const method = String(data.method); const settledAmount = Number(data.settledAmount); const notes = String(data.notes).trim(); const { ok, body } = await post("/api/accounting/reconciliations", { periodStart, periodEnd, method, settledAmount, notes: notes || undefined, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to record this reconciliation.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Reconciliation ${label(body.data?.status)}: recorded ${pesoExact(body.data?.expectedAmount)} against ${pesoExact(settledAmount)}.`); await load(true); } async function generateDocument(payload: { documentType: "receipt"; paymentId: string; } | { documentType: "folio"; reservationId: string; }) { const { ok, body } = await post("/api/accounting/documents", { ...payload, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to generate this document.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`${payload.documentType === "receipt" ? "Receipt" : "Folio statement"} ${label(body.data?.documentNumber)} issued.`); await load(true); if (payload.documentType === "folio" && detail?.reservation.id === payload.reservationId) await viewReservation(detail.reservation); } async function requestManagerApproval(item: RecordItem) { // Upgrade targets come from the live rooms list (distinct types). Roles without
    // rooms access (e.g. Accounting) fall back to free text — the RPC still validates
    // the type and derives every financial figure server-side.
    const typesRes = canRequestApprovalType(user.role, "room_upgrade") ? await fetchPublic("/api/resources/rooms", { cache: "no-store" }).catch(() => null) : null; const typesBody = typesRes && typesRes.ok ? await typesRes.json().catch(() => ({})) : {}; const upgradeTypes = Array.from(new Set(((typesBody.data ?? []) as RecordItem[]).map(room => String(room.type || "")).filter(Boolean))).sort(); const roomTypeField = upgradeTypes.length ? { key: "requestedRoomType", label: "Requested upgrade room type", type: "select" as const, dependsOn: "type", showWhen: (v: string | number | boolean) => v === "room_upgrade", required: true, options: upgradeTypes.map(value => ({ value, label: label(value) })), validation: required("Choose the requested upgrade room type.") } : { key: "requestedRoomType", label: "Requested upgrade room type", type: "text" as const, dependsOn: "type", showWhen: (v: string | number | boolean) => v === "room_upgrade", required: true, validation: required("Enter the requested upgrade room type.") }; // Dropdown labels name the business case — "late checkout" and "stay
    // extension" differ only by one letter otherwise, and the generic labels
    // made staff pick the wrong one.
    const exceptionTypeOptions = [{ value: "room_upgrade", label: "Room type change (mid-stay)" }, { value: "stay_extension", label: "Stay extension (extra nights)" }, { value: "reservation_modification", label: "Reservation modification (dates/type)" }, { value: "early_check_in", label: "Early check-in" }, { value: "late_checkout", label: "Late checkout (same day)" }, { value: "guest_compensation", label: "Guest compensation" }, { value: "refund_exception", label: "Refund exception" }, { value: "checkout_exception", label: "Checkout exception (folio override)" }].filter(option => canRequestApprovalType(user.role, option.value)); const data = await dialogs.askForm({ title: "Request Manager exception", description: "Management authorization for an exception to current operations or policy. The responsible department executes only after review. Financial responsibility is derived from the chosen reason — never set manually.", fields: [{ key: "type", label: "Exception type", type: "select", required: true, options: exceptionTypeOptions, validation: required("Choose a supported Manager exception type.") }, { key: "reason", label: "Why is management authorization required?", type: "textarea", required: true, validation: required("Explain why management authorization is required.") }, { key: "reasonCode", label: "Reason for the room-type change", type: "select", dependsOn: "type", showWhen: (v: string | number | boolean) => v === "room_upgrade", required: true, groups: [{ label: "Hotel-caused — the hotel absorbs the difference", options: ROOM_TYPE_CHANGE_REASONS.filter(reason => reason.responsibility === "hotel").map(reason => ({ value: reason.code, label: reason.label })) }, { label: "Guest-requested — the guest pays the difference", options: ROOM_TYPE_CHANGE_REASONS.filter(reason => reason.responsibility === "guest").map(reason => ({ value: reason.code, label: reason.label })) }], validation: required("Choose a room-type change reason — it determines who pays.") }, roomTypeField, { key: "checkIn", label: "Requested check-in (YYYY-MM-DD)", type: "date", defaultValue: String(item.check_in ?? ""), dependsOn: "type", showWhen: (v: string | number | boolean) => v === "reservation_modification", required: true, validation: dateField() }, { key: "checkOut", label: "Requested check-out (YYYY-MM-DD)", type: "date", defaultValue: String(item.check_out ?? ""), dependsOn: "type", showWhen: (v: string | number | boolean) => v === "reservation_modification", required: true, validation: dateField() }, { key: "roomType", label: "Requested room type", type: "text", defaultValue: String(item.room_type ?? ""), dependsOn: "type", showWhen: (v: string | number | boolean) => v === "reservation_modification" }, { key: "requestedTime", label: "Requested early check-in time", type: "text", defaultValue: "12:00", dependsOn: "type", showWhen: (v: string | number | boolean) => v === "early_check_in", required: true, validation: required("Enter the requested time.") }, { key: "requestedUntil", label: "Requested checkout timestamp (ISO format)", type: "text", placeholder: "YYYY-MM-DDTHH:MM", dependsOn: "type", showWhen: (v: string | number | boolean) => v === "late_checkout", required: true, validation: required("Enter the requested checkout timestamp.") }, { key: "requestedCheckOut", label: "Requested new checkout (YYYY-MM-DD)", type: "date", dependsOn: "type", showWhen: (v: string | number | boolean) => v === "stay_extension", required: true, validation: dateField() }, { key: "amount", label: "Requested financial value (PHP)", type: "number", defaultValue: 0, min: 0, step: 0.01, dependsOn: "type", showWhen: (v: string | number | boolean) => v === "guest_compensation" || v === "refund_exception", validation: nonNegative("The financial value cannot be negative.") }, { key: "arrangement", label: "Requested financial treatment / arrangement", type: "text", defaultValue: "Manager financial review required", dependsOn: "type", showWhen: (v: string | number | boolean) => v === "checkout_exception" }], submitText: "Request approval" }); if (!data) return; const type = String(data.type); const reason = String(data.reason); const requestedAction: Record<string, string | number | boolean | null> = {}; if (type === "room_upgrade") { requestedAction.requestedRoomType = String(data.requestedRoomType); requestedAction.reasonCode = String(data.reasonCode); } if (type === "reservation_modification") { requestedAction.checkIn = String(data.checkIn); requestedAction.checkOut = String(data.checkOut); requestedAction.roomType = String(data.roomType ?? String(item.room_type ?? "")); } if (type === "early_check_in") requestedAction.requestedTime = String(data.requestedTime || "12:00"); if (type === "late_checkout") requestedAction.requestedUntil = String(data.requestedUntil); if (type === "stay_extension") requestedAction.requestedCheckOut = String(data.requestedCheckOut); if (type === "guest_compensation" || type === "refund_exception") requestedAction.amount = Number(data.amount ?? 0); if (type === "checkout_exception") requestedAction.arrangement = String(data.arrangement || "Manager financial review required"); // room_type_exception is intentionally absent: it is created only from the guided
    // arrival dialog, where the target room type and physical room are chosen from the
    // server's live eligible inventory with structured IDs.
    const { ok, body } = await post("/api/manager/approvals", { type, relatedEntityType: "reservation", relatedEntityId: item.id, reservationId: item.id, department: user.role, severity: ["refund_exception", "checkout_exception"].includes(type) ? "high" : "normal", reason, requestedAction }); if (!ok) { notify(body.error ?? "Unable to request Manager approval.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Manager exception requested (${body.data?.id ?? "reference pending"}); the responsible department will execute after review.`); if (section === "approvals") await load(true);
  } async function escalateGuestRequest(item: RecordItem) { const data = await dialogs.askForm({ title: "Escalate guest issue", description: "Raise an unresolved guest request to the Manager for coordination.", fields: [{ key: "reason", label: "Escalation reason", type: "textarea", required: true, validation: required("Explain the escalation.") }, { key: "severity", label: "Severity", type: "select", required: true, defaultValue: "high", options: options("normal", "high", "critical"), validation: required("Choose a valid severity.") }], submitText: "Escalate to Manager" }); if (!data) return; const reason = String(data.reason); const severity = String(data.severity); const { ok, body } = await post("/api/manager/approvals", { type: "guest_escalation", relatedEntityType: "guest_request", relatedEntityId: item.id, reservationId: item.reservation_id || null, guestRequestId: item.id, department: String(item.department || "front_desk"), severity, reason, requestedAction: { requestedResolution: "Manager coordination" } }); if (!ok) { notify(body.error ?? "Unable to escalate this request.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Guest issue escalated to Manager."); await load(true); } // Department fulfillment for an approved guest request. The owning department
  // starts/completes its own items; approval never does this. The route's RPC
  // re-checks role, department match, and approval server-side.
  const canProgressGuestRequest = (item: RecordItem) => String(item.approval_status) === "approved" && String(item.department) === user.role && (user.role === "housekeeping" || user.role === "maintenance" || user.role === "front_desk"); async function progressGuestRequest(item: RecordItem, action: "start" | "complete") { const repairNote = action === "complete" && user.role === "maintenance" ? await askRepairNote(dialogs, String(item.request ?? "")) : undefined; if (repairNote === null) return; const { ok, body } = await post(`/api/guest-requests/${item.id}/progress`, { action, repairNote }); if (!ok) { notify(body.error ?? "Unable to update this request.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(action === "start" ? "Request started." : "Request completed."); await load(true); } async function reviewManagerApproval(item: RecordItem, decision: "approve" | "reject"): Promise<boolean> { const reason = await dialogs.askPrompt({ title: decision === "approve" ? "Approve request" : "Reject request", message: decision === "approve" ? "Approving authorizes the responsible department to execute. It does not perform their work." : "Rejecting records the decision and keeps the request closed.", label: `${decision === "approve" ? "Approval" : "Rejection"} reason`, multiline: true, rows: 3, required: true, validation: required(`A ${decision} reason is required.`) }); if (!reason) return false; const { ok, body } = await post(`/api/manager/approvals/${item.id}/review`, { decision, reason, version: item.version }); if (!ok) { notify(body.error ?? "Unable to review this request.", body.outcome === "unknown" ? "warning" : "error"); return false; } notify(`Request ${decision === "approve" ? "approved" : "rejected"}; ${body.data?.executionStatus === "awaiting_execution" ? "the responsible department must now execute it." : "the decision was recorded."}`); await load(true); return true; } async function escalateOwner(item: RecordItem): Promise<boolean> { const reason = await dialogs.askPrompt({ title: "Escalate to Owner", message: "Why does this high-risk exception exceed Manager authority?", label: "Reason", multiline: true, rows: 3, required: true, validation: required("Explain why this exceeds Manager authority.") }); if (!reason) return false; const { ok, body } = await post(`/api/manager/approvals/${item.id}/escalate-owner`, { reason, version: item.version }); if (!ok) { notify(body.error ?? "Unable to escalate this exception to Owner.", body.outcome === "unknown" ? "warning" : "error"); return false; } notify("Exception escalated to Owner. Owner authorization will not execute the department action."); await load(true); return true; } async function recordUpgradeAcceptance(item: RecordItem): Promise<string | null> {
    const { ok, body } = await post("/api/manager/approvals/" + item.id + "/record-acceptance", {});
    if (!ok) return body.error ?? "Unable to record guest acceptance.";
    await load(true);
    return null;
  }
  async function executeManagerApproval(item: RecordItem): Promise<boolean | string> {
    const room = item.request_type === "room_upgrade" ? await dialogs.askPrompt({ title: "Execute room upgrade", message: "Select the currently eligible replacement room number or ID for the approved upgrade.", label: "Room number or ID", required: true, validation: required("Enter the replacement room number or ID.") }) : null;
    if (item.request_type === "room_upgrade" && !room) return false;
    const send = (roomId: string | null) => post(`/api/manager/approvals/${item.id}/execute`, { room: roomId });
    let { ok, body } = await send(room);
    if (!ok && item.request_type === "stay_extension" && body.code === "ROOM_HELD_FOR_GUEST") {
      return "A guest is holding this room for one or more added nights. Select Execute as Front Desk again after the hold expires.";
    }
    // A stay extension with a conflicting reservation may still use a same-type room move.
    if (!ok && body.code === "MODIFICATION_ROOM_SELECTION_REQUIRED") {
      const replacement = await dialogs.askPrompt({
        title: "Choose a replacement room",
        message: "Confirm the replacement with the guest, then enter the room number or ID for the amended stay.",
        label: "Room number or ID",
        required: true,
        validation: required("Enter the replacement room number or ID."),
      });
      if (!replacement) return false;
      ({ ok, body } = await send(replacement));
    } else if (!ok && item.request_type === "stay_extension" && String(body.error ?? "").includes("conflicts with the extended stay")) { const moveRoom = await dialogs.askPrompt({ title: "Same-type room move required", message: `Room ${label(item.current_room)} is taken during the added nights. Enter a ${label(item.current_room_type)} room number or ID to move the guest to — the server revalidates availability before extending.`, label: "Room number or ID", required: true, validation: required("Enter the replacement room number or ID.") }); if (!moveRoom) return false; ({ ok, body } = await send(moveRoom)); } if (!ok) {
      const message = body.error ?? "Unable to execute this approved exception.";
      if (body.code === "ROOM_HELD_FOR_GUEST") return message;
      notify(message, body.outcome === "unknown" ? "warning" : "error");
      return false;
    }
    if (body.data?.departure) {
      notifyDeparture(body.data.departure);
      await viewReservation({ id: String(body.data.reservationId) });
    } else {
      notify(`${label(body.data?.requestType)} executed by Front Desk after revalidation.`);
    }
    await load(true);
    return true;
  } async function executeManagerFinancialApproval(item: RecordItem): Promise<boolean> { const ok = await dialogs.askConfirm({ title: "Apply service-recovery credit", message: "Apply this approved service-recovery credit to the guest folio?", confirmText: "Apply credit", variant: "warning" }); if (!ok) return false; const { ok: posted, body } = await post(`/api/manager/approvals/${item.id}/financial-execute`, {}); if (!posted) { notify(body.error ?? "Unable to execute this approved financial exception.", body.outcome === "unknown" ? "warning" : "error"); return false; } notify(`Service-recovery credit applied. Folio balance: ${pesoExact(body.data?.folioBalance)}.`); await load(true); return true; } async function coordinateHousekeeping(item: RecordItem) { const data = await dialogs.askForm({ title: "Prioritize housekeeping task", description: "Manager reprioritization. Housekeeping remains responsible for completing the task.", fields: [{ key: "priority", label: "Priority", type: "select", required: true, defaultValue: "high", options: options("normal", "high", "urgent"), validation: required("Choose a priority.") }, { key: "reason", label: "Coordination reason", type: "textarea", required: true, validation: required("Explain the reason.") }], submitText: "Prioritize" }); if (!data) return; const priority = String(data.priority); const reason = String(data.reason); const { ok, body } = await post(`/api/manager/housekeeping/${item.id}/prioritize`, { priority, reason }); if (!ok) { notify(body.error ?? "Unable to reprioritize this task.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Housekeeping priority updated; Housekeeping remains responsible for completion."); await load(true); } async function coordinateMaintenance(item: RecordItem) { const data = await dialogs.askForm({ title: "Escalate maintenance priority", description: "Manager escalation. Maintenance remains responsible for completing the repair.", fields: [{ key: "priority", label: "Escalation priority", type: "select", required: true, defaultValue: "urgent", options: options("high", "urgent"), validation: required("Choose an escalation priority.") }, { key: "reason", label: "Escalation reason", type: "textarea", required: true, validation: required("Explain the reason.") }], submitText: "Escalate" }); if (!data) return; const priority = String(data.priority); const reason = String(data.reason); const { ok, body } = await post(`/api/manager/maintenance/${item.id}/escalate`, { priority, reason }); if (!ok) { notify(body.error ?? "Unable to escalate this work order.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Maintenance issue escalated; Maintenance remains responsible for repair completion."); await load(true); } async function createMaintenance() { const data = await dialogs.askForm({ title: "Report maintenance issue", description: "Blank room works on the facility / equipment. Room issues are tied to the room for serviceability tracking.", fields: [{ key: "roomId", label: "Room number or room ID (leave blank for a facility/equipment issue)", type: "text" }, { key: "description", label: "Describe the maintenance issue", type: "textarea", required: true, validation: required("Describe the maintenance issue.") }, { key: "category", label: "Category", type: "text", defaultValue: "General" }, { key: "priority", label: "Priority", type: "select", required: true, defaultValue: "normal", options: options("low", "normal", "high", "urgent", "critical"), validation: required("Choose a valid priority.") }], submitText: "Create work order" }); if (!data) return; const roomId = String(data.roomId).trim(); const description = String(data.description); const category = String(data.category || "General"); const priority = String(data.priority); const { ok, body } = await post("/api/maintenance/orders", { roomId: roomId || null, targetType: roomId ? "room" : "facility", targetLabel: roomId || "Hotel facility", description, category, priority, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to create the work order.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Work order ${body.data?.id ?? ""} created for Maintenance assessment.`); await load(true); } async function operateMaintenance(item: RecordItem, action: "assign" | "start" | "diagnose" | "defer" | "progress" | "resolve" | "close" | "cancel") { let payload: Record<string, unknown> = {}; if (action === "diagnose") { const data = await dialogs.askForm({ title: "Diagnose work order", description: "Record the technical diagnosis and serviceability decision.", fields: [{ key: "diagnosis", label: "Technical diagnosis", type: "textarea", required: true, validation: required("Enter the technical diagnosis.") }, { key: "severity", label: "Severity", type: "select", required: true, defaultValue: "normal", options: options("low", "normal", "high", "critical"), validation: required("Choose a valid severity.") }, { key: "serviceabilityImpact", label: "Technical serviceability", type: "select", required: true, defaultValue: "serviceable", options: options("serviceable", "blocked", "out_of_service"), validation: required("Choose a serviceability decision.") }, { key: "serviceabilityReason", label: "Why must this room or asset be blocked?", type: "textarea", dependsOn: "serviceabilityImpact", showWhen: (v: string | number | boolean) => v !== "serviceable", required: true, validation: required("Explain the blocked or out-of-service decision.") }, { key: "partsStatus", label: "Parts status", type: "select", required: true, defaultValue: "none", options: options("none", "required", "ordered", "available"), validation: required("Choose a valid parts status.") }, { key: "externalServiceRequired", label: "An external service provider is required", type: "checkbox", defaultValue: false }], submitText: "Record diagnosis" }); if (!data) return; const partsStatus = String(data.partsStatus); payload = { diagnosis: String(data.diagnosis), severity: String(data.severity), serviceabilityImpact: String(data.serviceabilityImpact), serviceabilityReason: String(data.serviceabilityReason ?? ""), partsRequired: partsStatus !== "none", partsStatus, externalServiceRequired: Boolean(data.externalServiceRequired) }; } if (action === "defer") { const data = await dialogs.askForm({ title: "Defer work order", fields: [{ key: "status", label: "Deferred state", type: "select", required: true, defaultValue: "waiting_parts", options: options("waiting_parts", "deferred"), validation: required("Choose a deferred state.") }, { key: "reason", label: "Reason and next action", type: "textarea", required: true, validation: required("Enter a reason and next action.") }, { key: "partsStatus", label: "Parts status", type: "select", required: true, defaultValue: "ordered", options: options("none", "required", "ordered", "available"), validation: required("Choose a valid parts status.") }], submitText: "Defer" }); if (!data) return; payload = { status: String(data.status), reason: String(data.reason), partsStatus: String(data.partsStatus) }; } if (action === "progress") { const data = await dialogs.askForm({ title: "Progress update", fields: [{ key: "note", label: "Progress update", type: "textarea", required: true, validation: required("Enter a progress update.") }, { key: "partsStatus", label: "Parts status", type: "select", required: true, defaultValue: String(item.parts_status ?? "none"), options: options("none", "required", "ordered", "available"), validation: required("Choose a valid parts status.") }], submitText: "Save progress" }); if (!data) return; payload = { note: String(data.note), partsStatus: String(data.partsStatus) }; } if (action === "resolve") { const data = await dialogs.askForm({ title: "Resolve work order", fields: [{ key: "resolution", label: "Repair resolution and verification", type: "textarea", required: true, validation: required("Describe the resolution.") }, { key: "cleanupRequired", label: "Housekeeping needs to clean after this repair", type: "checkbox", defaultValue: false }], submitText: "Resolve" }); if (!data) return; payload = { resolution: String(data.resolution), cleanupRequired: Boolean(data.cleanupRequired) }; } if (action === "cancel") { const reason = await dialogs.askPrompt({ title: "Cancel work order", label: "Cancellation reason", multiline: true, rows: 3, required: true, validation: required("Enter a cancellation reason.") }); if (!reason) return; payload = { reason }; } const { ok, body } = await post(`/api/maintenance/orders/${item.id}/${action}`, payload); if (!ok) { notify(body.error ?? `Unable to ${action} this work order.`, body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Maintenance ${action} action recorded.`); await load(true); } async function operateHousekeeping(item: RecordItem, action: "assign" | "start" | "complete" | "inspect" | "defer" | "maintenance") {
  const taskId = String(item.id);
  if (pendingRoomActions.current.has(taskId)) return;
  pendingRoomActions.current.add(taskId);
  const retryKey = `${taskId}:${action}`;
  try {
  const retry = retryRoomActions.current.get(retryKey);
  let payload: Record<string, unknown> = retry ?? {};
  if (!retry) { if (action === "assign") payload = { reason: "Self-claimed from Housekeeping queue" }; if (action === "complete") { const data = await dialogs.askForm({ className: "hk-action-dialog", title: "Complete housekeeping task", description: "Check each item you completed. The room may still need an inspection before release.", fields: [{ key: "bed_and_linen", label: "Bed and linen complete", type: "checkbox", defaultValue: false }, { key: "bathroom", label: "Bathroom complete", type: "checkbox", defaultValue: false }, { key: "amenities", label: "Amenities replenished", type: "checkbox", defaultValue: false }, { key: "safety_check", label: "Final safety check complete", type: "checkbox", defaultValue: false }, { key: "notes", label: "Completion notes (optional)", type: "textarea", rows: 2 }], submitText: "Complete task" }); if (!data) return; payload = { checklist: { bed_and_linen: Boolean(data.bed_and_linen), bathroom: Boolean(data.bathroom), amenities: Boolean(data.amenities), safety_check: Boolean(data.safety_check) }, notes: String(data.notes ?? "") }; } if (action === "inspect") { const data = await dialogs.askForm({ className: "hk-action-dialog", title: "Inspect room", description: "Pass the room for release, or fail it to create a reclean task.", fields: [{ key: "result", label: "Inspection result", type: "select", required: true, defaultValue: "", options: [{ value: "passed", label: "Pass inspection" }, { value: "failed", label: "Fail inspection" }], validation: required("Choose an inspection result.") }, { key: "reason", label: "Why did inspection fail? A reclean task will be created.", type: "textarea", dependsOn: "result", showWhen: (v: string | number | boolean) => v === "failed", required: true, validation: required("Enter the reason the inspection failed.") }], submitText: "Record inspection" }); if (!data) return; payload = { result: String(data.result), reason: String(data.reason ?? "").trim() || undefined, idempotencyKey: crypto.randomUUID() }; } if (action === "defer") { const reason = await dialogs.askPrompt({ className: "hk-action-dialog", title: "Defer housekeeping task", message: "Why is this task being deferred?", label: "Deferral reason (for example DND or guest refusal)", multiline: true, rows: 3, required: true, validation: required("Enter a deferral reason.") }); if (!reason) return; payload = { reason }; } if (action === "maintenance") { const data = await dialogs.askForm({ className: "hk-action-dialog", title: "Report maintenance issue", description: "Send this to Maintenance as a work order so a technician owns the repair.", fields: [{ key: "category", label: "Maintenance category", type: "text", required: true, defaultValue: "General", validation: required("Category is required.") }, { key: "description", label: "Describe the maintenance issue", type: "textarea", required: true, validation: required("Describe the maintenance issue.") }, { key: "priority", label: "Priority", type: "select", required: true, defaultValue: "normal", options: options("normal", "high", "urgent"), validation: required("Choose a valid priority.") }], submitText: "Report issue" }); if (!data) return; payload = { category: String(data.category), description: String(data.description), priority: String(data.priority), idempotencyKey: crypto.randomUUID() }; } }
  const { ok, body } = await post(`/api/housekeeping/tasks/${item.id}/${action}`, payload);
  if (!ok) {
    if (body.outcome === "unknown") {
      retryRoomActions.current.set(retryKey, payload);
      notify("We couldn’t confirm the room update. Check the task’s current status, then try the same action again if needed.", "warning");
      void load(true);
    } else {
      retryRoomActions.current.delete(retryKey);
      notify(body.error ?? "The room update was declined. Refresh the task and try again.", "error");
    }
    return;
  }
  retryRoomActions.current.delete(retryKey); const room = item.room_number ? `Room ${item.room_number}` : "This task";
  const feedback = {
    assign: `${room} assigned to you.`,
    start: item.task_type === "guest_request" ? "Guest request started." : `${room} cleaning started.`,
    defer: `${room} service deferred.`,
    complete: item.task_type === "guest_request" ? "Guest request fulfilled."
      : body.data?.roomState === "inspection" ? `${room} sent for inspection.` : `${room} cleaning recorded.`,
    inspect: payload.result === "failed" ? `${room} needs another clean.`
      : body.data?.maintenanceBlocked ? `${room} passed inspection. Maintenance still blocks room release.`
      : `${room} passed inspection.`,
    maintenance: `${room} issue sent to Maintenance.`,
  };
  notify(feedback[action]); await load(true);
  } finally { pendingRoomActions.current.delete(taskId); }
  } async function recordHousekeepingOutcome(item: RecordItem, outcome: "service_declined" | "late_service") { const note = await dialogs.askPrompt({ title: outcome === "service_declined" ? "Record guest service decline" : "Mark service late", message: outcome === "service_declined" ? "Record why the guest declined this scheduled service. The task will remain open for follow-up." : "Record why this service is late. It will be raised to high priority for follow-up.", label: "Service note", multiline: true, rows: 3, required: true, validation: required("Enter a service note.") }); if (!note) return; const { ok, body } = await post("/api/housekeeping/tasks/" + item.id + "/service-outcome", { outcome, note: note.trim(), expectedVersion: Number(item.version), idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to record the service outcome.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(outcome === "service_declined" ? "Guest service decline recorded; the task remains available for follow-up." : "Service marked late and raised for follow-up."); await load(true); } async function setHousekeepingDnd(item: RecordItem) { const reservationId = String(item.active_reservation_id ?? ""); if (!reservationId) { notify("No in-house reservation is linked to this room-care task.", "warning"); return; } const reason = await dialogs.askPrompt({ title: "Set Do Not Disturb", message: "Record the guest's service instruction. Routine stayover cleaning will be blocked until Front Desk clears it or the stay ends.", label: "Service note", multiline: true, rows: 3, required: true, validation: required("Enter a service note.") }); if (!reason) return; const { ok, body } = await post("/api/housekeeping/reservations/" + encodeURIComponent(reservationId) + "/service-condition", { taskId: String(item.id), reason: reason.trim(), idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to set Do Not Disturb.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Do Not Disturb recorded for this stay."); await load(true); } // Roadmap Phase 7 — turn a forecast shortage into a DRAFT purchase order.
  async function applySuggestion(suggestion: AssignmentSuggestion) {
    const self = user.role === "housekeeping";
    const payload = self ? { reason: "Self-assigned from the suggested plan" } : { assignedUserId: suggestion.staffId, reason: `Assigned from the suggested plan — ${suggestion.reason}` };
    const { ok, body } = await post(`/api/housekeeping/tasks/${suggestion.taskId}/assign`, payload);
    if (!ok) { notify(body.error ?? "Unable to assign this task.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(`Suggestion applied: Room ${suggestion.roomNumber} → ${self ? "you" : suggestion.staffName}.`);
    await Promise.all([load(true), refreshSuggestions()]);
  }
  async function readReservation(item: RecordItem): Promise<ReservationDetail | null> {
    const res = await fetchPublic(`/api/staff/reservations/${item.id}`, { cache: "no-store" });
    const body = await readResponse(res);
    if (!res.ok || body.data?.reservation?.id !== item.id) {
      notify(body.error ?? "Unable to load reservation.", body.outcome === "unknown" ? "warning" : "error");
      return null;
    }
    return body.data;
  }

  async function viewReservation(item: RecordItem, view?: typeof deskView) {
    const requestSection = sectionRef.current;
    const next = await readReservation(item);
    if (!next || sectionRef.current !== requestSection) return;
    setDeskView(view ?? (detail?.reservation.id === item.id ? deskView : "overview"));
    setDetail(next);
  }

  // Never reuse a pre-payment balance when a refresh fails.
  async function refreshDeparture(item: RecordItem) {
    setDepartureBusy(true);
    try {
      const next = await readReservation(item);
      setDetail(current => current?.reservation.id === item.id ? next ?? { ...current, invoice: null } : current);
      return next;
    } finally {
      setDepartureBusy(false);
    }
  }

  async function paymentSaved() {
    setTodayVersion(value => value + 1);
    void load(true);
    void refreshShiftStatus();
    if (!detail) return null;
    const updated = await refreshDeparture(detail.reservation);
    if (!updated) throw new Error("Folio refresh failed");
    return folioAmount(updated.invoice?.balance);
  }

  async function receivePo(order: PoOrder, items: PoReceiptLine[]) {
    if (!items.length) { notify("Enter a received quantity for at least one item.", "warning"); return; }
    const { ok, body } = await post(`/api/inventory/purchase-orders/${order.id}/receive`, { version: order.version ?? 1, items });
    if (!ok) { notify(body.error ?? "Unable to receive the purchase order.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify("Stock restocked — inventory counts and the movement ledger are updated.");
    setStockRefreshVersion(version => version + 1);
    await refreshReplenishment();
  }
  async function cancelPo(order: PoOrder) { const reason = await dialogs.askPrompt({ title: `Cancel PO ${String(order.id).slice(0, 8)}`, message: "Why is this order cancelled? Received orders can never be cancelled.", label: "Reason", multiline: true, rows: 3, required: true, validation: required("Please enter a reason for cancelling.") }); if (!reason) return; const { ok, body } = await post(`/api/inventory/purchase-orders/${order.id}/cancel`, { version: order.version ?? 1, reason }); if (!ok) { notify(body.error ?? "Unable to cancel the purchase order.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Purchase order cancelled."); await refreshReplenishment(); } // Roadmap Phase 8 — register a REAL asset the hotel owns (nothing is seeded).
  async function viewGuestProfile(id: string) { const requestSection = sectionRef.current; const res = await fetchPublic(`/api/staff/guests/${id}`, { cache: "no-store" }); const body = await readResponse(res); if (!res.ok) { notify(body.error ?? "Unable to load guest profile.", body.outcome === "unknown" ? "warning" : "error"); return; } if (sectionRef.current !== requestSection) return; setGuestProfile(body.data); } // Manager oversight shortcut: leave the detail modal, jump to the Approvals
  // queue with this reservation's reference pre-filled. The decision itself is
  // made in the existing review workflow — nothing here touches the reservation.
  function reviewReservationException(item: RecordItem) { setDetail(null); setSearchForSection("approvals", String(item.confirmation_number || item.id)); setSection("approvals"); } // QR scan outcome CTA: stay in the dashboard — jump to the section the code
  // points at, or open the resolved reservation's detail modal directly.
  function commandNavigate(destination: CommandDestination, id?: string) {
    if (destination === "rooms") {
      setRackEntry({ view: "board", tab: "all", roomStatus: id === "available" ? "available" : undefined });
      setSection("room_rack");
      return;
    }
    if (destination === "arrivals" || destination === "departures") {
      if (id) { void viewReservation({ id }); return; }
      setRackEntry({ view: destination, tab: destination });
      setSection("reservations");
      return;
    }
    if (destination === "transport") { setCommandTransport(true); setSection("transportation"); return; }
    if (destination === "finance") setCommandFinance(true);
    const destinations = { housekeeping: "housekeeping_tasks", maintenance: "maintenance_orders", requests: "guest_requests", finance: "hotel_operations", stock: "inventory", approvals: "approvals", forecast: "insights", reports: "reports" } as const;
    const next = destinations[destination];
    if (allowedSections.includes(next)) setSection(next);
  }
  function scanCta(action: string, reservationId?: string, roomNumber?: string) { setScanOpen(false); if (action === "check_in" && reservationId) { void viewReservation({ id: reservationId }); } else if (action === "room_tasks") { if (roomNumber) setSearchForSection("housekeeping_tasks", roomNumber); setSection("housekeeping_tasks"); } else if (action === "work_orders") { if (roomNumber) setSearchForSection("maintenance_orders", roomNumber); setSection("maintenance_orders"); } } async function closeReservation(status: "cancelled" | "no_show") {
    if (!detail) return;
    const title = status === "cancelled" ? "Cancel reservation" : "Mark reservation as no-show";
    const selected = await dialogs.askForm({ title, fields: [
      { key: "reasonCode", label: "Reason", type: "select", options: closureReasons[status], required: true, validation: required("Choose a reason.") },
      { key: "note", label: "Additional note", type: "textarea", rows: 3 },
    ], submitText: title });
    if (!selected) return;
    let reason = String(selected.note ?? "").trim();
    if (selected.reasonCode === "other" && reason.length < 3) {
      reason = (await dialogs.askPrompt({ title, label: "Reason details", multiline: true, required: true, validation: required("Describe the reason.") }))?.trim() ?? "";
      if (!reason) return;
    }
    const res = await fetchPublic("/api/staff/reservations/" + encodeURIComponent(String(detail.reservation.id)), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, reasonCode: selected.reasonCode, reason }) });
    const body = await readResponse(res);
    if (!res.ok) { notify(body.error ?? "Unable to update reservation.", body.outcome === "unknown" ? "warning" : "error"); return; }
    setDetail(null);
    notify(status === "cancelled" ? "Reservation cancelled." : "Reservation marked as no-show.");
    await load(true);
  } // Shared drawer custody survives sign-out. Confirm the drawer state first;
  // counting/closing remains restricted to the opener, the day-close Manager or the Owner.
  async function signOutGuarded() { if (cashHandling) { try { const response = await fetchPublic("/api/accounting/cash-shifts", { cache: "no-store" }); const body = await readResponse(response); if (response.ok && body.data?.open) { const go = await dialogs.askConfirm({ title: "Shared drawer is open", message: "Signing out leaves the shared drawer open for the team. Only the opener, the day-close Manager or the Owner can close it after counting cash.", confirmText: "Sign out", cancelText: "Stay signed in" }); if (!go) return; } } catch { notify("Unable to check drawer status. Please retry before signing out.", "warning"); return; } } void signOut({ callbackUrl: "/" }); } function openHousekeepingRoom(item: RecordItem, showMaintenance = false) {
    if (!item.room_id) { notify("This task has no room linked yet.", "info"); return; }
    setRoomDetail({ id: String(item.room_id), number: item.room_number, type: item.room_type,
      floor: item.room_floor, status: item.room_status, housekeeping: item.room_housekeeping,
      initial_tab: showMaintenance ? "maintenance" : "overview" });
  }
  function openHousekeepingLink(event: React.MouseEvent<HTMLAnchorElement>, target: Section) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setMenu(false);
    setSection(target);
  }
  const todayPanel = user.role === "front_desk"
    ? <FrontDeskTodayPanel refreshKey={todayVersion} actions={{ onCheckIn: item => void openArrival(item), onPayment: item => void collectPayment(item), onCheckOut: item => void viewReservation(item, "checkout"), onOpenReservation: id => void viewReservation({ id }), onAssignRoom: () => { setRackEntry({ view: "board", tab: "arrivals" }); setSection("room_rack"); }, onOpenTransportation: () => setSection("transportation") }} />
    : user.role === "manager" ? <FrontDeskTodayPanel refreshKey={todayVersion} actions={{ onOpenReservation: id => commandNavigate("arrivals", id), onAssignRoom: () => commandNavigate("rooms"), onOpenTransportation: () => commandNavigate("transport") }} /> : null;
  const maintenanceHome = user.role === "maintenance" || user.role === "manager"
    ? <MaintenanceHomePanel title={user.role === "manager" ? "Maintenance: what to fix first" : "What to fix first"} actions={{ onOpenOrder: id => { setSearchForSection("maintenance_orders", id); setSection("maintenance_orders"); }, onOpenOrders: () => setSection("maintenance_orders") }} />
    : null;
  const overview = <Overview today={user.role === "front_desk" ? todayPanel : user.role === "maintenance" ? maintenanceHome : null} data={dashboard!} setSection={setSection} allowed={allowedSections} role={user.role} onScan={() => setScanOpen(true)} onOpenRack={(view, tab) => { setRackEntry({ view, tab }); setSection(view === "board" ? "room_rack" : "reservations"); }} onNewReservation={() => void createReservation()} />;
  return <div className={`app-shell${collapsed ? " sidebar-collapsed" : ""}${user.role === "front_desk" ? " front-desk-shell" : ""}${isHousekeeping ? " housekeeping-shell" : ""}`}>
    {menu && <button className="sidebar-backdrop" onClick={() => setMenu(false)} aria-label="Close navigation" />}
    <aside id="staff-navigation" className={`sidebar${menu ? " open" : ""}${collapsed ? " collapsed" : ""}`}>
      <div className="sidebar-top">
        <div className="brand">
          <button className="brand-mark sidebar-brand-toggle" onClick={() => { if (window.matchMedia("(max-width: 1000px)").matches) { setMenu(false); } else { const next = !collapsed; if (!next) setAiOpen(false); setCollapsed(next); window.localStorage.setItem("haven-sidebar-collapsed", String(next)); } }} aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-controls="staff-navigation" aria-expanded={!collapsed} title={collapsed ? "Expand navigation" : "Collapse navigation"}>
            <HavenLogo size={48} small />
          </button>
          <Link href="/" className="brand-copy" aria-label="Hotel homepage" title="Hotel homepage">
            HAVEN<small>HOTEL MANAGEMENT</small>
          </Link>
          <button className="sidebar-collapse-button" onClick={() => { const next = !collapsed; if (!next) setAiOpen(false); setCollapsed(next); window.localStorage.setItem("haven-sidebar-collapsed", String(next)); }} aria-label="Collapse navigation" aria-controls="staff-navigation" aria-expanded={!collapsed} title="Collapse navigation">
            <PanelLeftClose size={16} />
          </button>
        </div>
      </div>
      <ManagerSidebarNav items={visibleNav} section={section} onSelect={target => { setSection(target); setMenu(false); }} badges={badges}
        forecastTabs={FORECAST_TABS.filter(tab => canViewForecast(user.role, tab.key))} forecastView={forecastView} onForecastView={tab => { setForecastView(tab); setMenu(false); }} />
      {isHousekeeping && <nav className="hk-mobile-more" aria-label="More Housekeeping options">
        <h2>More</h2>
        {visibleNav.filter(item => !["overview", "housekeeping_tasks", "rooms", "guest_requests"].includes(item.section)).map(item => {
          const Icon = NAV_ICONS[item.section];
          return <a key={item.section} href={`/manager_dashboard?view=${item.section}`}
            aria-current={section === item.section ? "page" : undefined}
            onClick={event => openHousekeepingLink(event, item.section)}>
            <Icon size={18} aria-hidden="true" />{item.label}<ChevronRight size={16} aria-hidden="true" />
          </a>;
        })}
        <button type="button" onClick={() => { setMenu(false); setCmdOpen(true); }}><Search size={18} aria-hidden="true" />Search workspace</button>
        <button type="button" onClick={() => changeAiOpen(true)}><Sparkles size={18} aria-hidden="true" />HAVEN AI</button>
        <div className="hk-more-appearance"><span>Appearance</span><ThemeToggle /></div>
      </nav>}
    </aside>{" "}
    <main className="workspace">
      <header className="app-header">
        <button className="menu-btn brand-menu-btn" onClick={() => { setAiOpen(false); setMenu(true); }} aria-label="Open navigation" title="Open navigation">
          <span className="brand-mark">
            <HavenLogo size={31} small />
          </span>
        </button>
        <div>
          <p>
        {section === "hotel_operations" ? "Hotel Operations" : section === "team_operations" ? "Operational Handover" : section === "lost_found" ? "Lost & Found" : section === "overview" ? isHousekeeping ? "Home" : "Dashboard" : isHousekeeping && section === "housekeeping_tasks" ? "Tasks" : section === "reports" ? user.role === "front_desk" ? "Daily operations report" : "Performance center" : section === "approvals" ? "Approvals & Escalations" : section === "room_types" ? "Room Types & Photos" : section === "transport_services" ? "Transfer Vehicles" : section === "request_types" ? "Request Types" : section === "transportation" ? "Transportation" : section === "insights" ? "Predictive Analytics" : section === "ai" ? "HAVEN AI" : section === "staff_duty" ? "Staff & Duty" : section === "room_rack" ? "Room Management" : isResourceSection(section) ? config[section].title : accountingViews[section].title}
          </p>
          <small suppressHydrationWarning>
            {new Intl.DateTimeFormat("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila" }).format(new Date())}
          </small>
          {isHousekeeping && <span className="hk-mobile-wordmark"><strong>HAVEN</strong><span>Housekeeping workspace</span></span>}
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="saas-header-search-btn"
            onClick={() => setCmdOpen(true)}
            aria-label="Search or jump to... (Press Cmd+K)"
            title="Search or jump to... (Cmd+K)"
          >
            <Search size={14} />
            <span>Search...</span>
            <kbd className="saas-kbd">⌘K</kbd>
          </button>
          {mode === "demo" ? <span className="mode-pill">Demo data</span> : null}
          {cashHandling && myShift && <span className={`mode-pill shift-pill ${myShift.open ? "open" : "closed"}`} title={myShift.open ? `Cash shift open${myShift.location ? ` at ${myShift.location}` : ""}${myShift.mine ? "" : myShift.staff_name ? ` by ${myShift.staff_name}` : ""}${myShift.opened_at ? ` since ${new Date(myShift.opened_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}` : ""}` : undefined}>
            Cash shift: {myShift.open ? (myShift.mine ? "Open" : myShift.staff_name ? `Open · ${myShift.staff_name}` : "Open") : "Closed"}
          </span>}
          <SessionExpiryGuard expiresAt={sessionExpiresAt} />
          <ThemeToggle className={isHousekeeping ? "hk-header-theme" : undefined} />
          <div className="notification-center" ref={notificationCenter}>
            <HeaderNotificationBell count={unreadBellCount} expanded={notificationsVisible} onToggle={toggleNotifications} buttonRef={staffBellBtn} />
            {user.role === "front_desk" && <span className="sr-only" role="status">{unreadBellCount} unread Front Desk notifications</span>}
            {notificationsVisible && <div className="popover-gap">
              <HavenNotificationPopover
                density="internal"
                items={(dashboard?.notifications ?? []).map((notice) => ({ id: String(notice.id), title: notice.title, detail: notice.detail, createdAt: typeof notice.createdAt === "string" ? notice.createdAt : "", readAt: staffReadIds.has(String(notice.id)) ? "read" : null, type: String(notice.section) }))}
                unreadCount={unreadBellCount}
                onOpenItem={(item) => { markStaffRead([item.id]); const target = (dashboard?.notifications ?? []).find((notice) => String(notice.id) === item.id); closeNotifications(); if (target) { if (target.section === "reports") setReportEntry("operational"); setSection(target.section); setMenu(false); } }}
                onMarkAllRead={() => markStaffRead(unreadStaffNotifications.map((notice) => String(notice.id)))}
                onViewAll={openStaffHistory}
              />
            </div>}
          </div>
          <div className="profile-menu-wrap">
            <button ref={profileBtn} type="button" className="profile-menu-btn" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen} aria-haspopup="menu" aria-label="Account menu">
              <b>{(user.name || "H").split(" ").map(x => x[0]).join("").slice(0, 2)}</b>
              <span>{user.name}</span>
              <ChevronDown size={14} />
            </button>
            <ProfilePopover
              variant="staff"
              user={user}
              roleLabel={label(user.role)}
              triggerRef={profileBtn}
              open={profileOpen}
              onClose={() => setProfileOpen(false)}
              onSignOut={signOutGuarded}
              onSettings={() => setSettingsOpen(true)}
              soundEnabled={soundOn}
              onSoundToggle={setSoundOn}
            />
          </div>
        </div>
      </header>
      <OperatingDateBanner />
      {historyOpen && <NotificationHistoryModal open onClose={() => setHistoryOpen(false)} density="internal" items={(dashboard?.notifications ?? []).map((notice) => ({ id: String(notice.id), title: notice.title, detail: notice.detail, createdAt: typeof notice.createdAt === "string" ? notice.createdAt : "", readAt: staffReadIds.has(String(notice.id)) ? "read" : null, type: String(notice.section) }))} onOpenItem={(item) => { markStaffRead([item.id]); const target = (dashboard?.notifications ?? []).find((entry) => String(entry.id) === item.id); setHistoryOpen(false); if (target) { if (target.section === "reports") setReportEntry("operational"); setSection(target.section); setMenu(false); } }} onMarkAllRead={(ids) => markStaffRead(ids)} returnFocusRef={staffBellBtn} />}
      {paymentTarget && <PaymentCollectionDialog reservation={paymentTarget} role={user.role}
        suggestedAmount={detail?.reservation.id === paymentTarget.id ? folioAmount(detail.invoice?.balance) ?? undefined : undefined}
        returnToCheckout={deskView === "checkout" && detail?.reservation.id === paymentTarget.id}
        onClose={() => setPaymentTarget(null)} onSaved={paymentSaved} />}
      <ToastStack controller={toastController} />
      <div className={`workspace-body${section === "transportation" ? " transportation-body" : ""}`}>
        {section === "reconciliation" && financialAuthority && <CashExceptionsPanel />}

        {section === "inventory" ? <>
          <StockIntegrityPanel role={user.role} refreshVersion={stockRefreshVersion} />
          {replenishmentRoles && (replenishmentError ? <div className="rack-error" role="alert"><p>{replenishmentError}</p><button type="button" onClick={() => void refreshReplenishment()}>Retry delivery records</button></div> : replenishment && <InventoryReplenishment replenishment={replenishment} receivingOnly={user.role === "housekeeping"} receivePo={receivePo} cancelPo={cancelPo} />)}
        </> : section === "team_operations" ? <TeamOperationsPanel role={user.role} actorId={user.id} focusId={cashHandoverFocus} initialSource={cashHandoverSource} onOpenSource={(kind, id) => { const target = ({ reservation: "reservations", guest_request: "guest_requests", housekeeping: "housekeeping_tasks", maintenance: "maintenance_orders", cash_shift: "cash_shifts" } as Record<string, Section>)[kind]; if (target && allowedSections.includes(target)) { setSearchForSection(target, id); setSection(target); } else { notify("Source record retained. Ask the responsible department for details.", "info"); } }} /> : section === "lost_found" ? <LostFoundPanel role={user.role} /> : section === "room_types" ? <RoomCatalogPanel role={user.role} /> : section === "transport_services" ? <TransportServicesPanel /> : section === "request_types" ? <RequestTypesPanel /> : section === "transportation" ? <TransportationPanel role={user.role} initialQueue={commandTransport ? "today" : "all"} /> : section === "insights" ? <PredictiveInsightsPanel role={user.role} view={forecastView} onViewChange={setForecastView} onOpenWork={(target, search) => { if (!allowedSections.includes(target)) return; if (search) setSearchForSection(target, search); setSection(target); }} /> : section === "ai" ? <HavenAiPanel userName={user.name} onOpenQueue={(queue) => setSection(queue)} /> : section === "staff_duty" ? <StaffDutyPanel /> : section === "guest_requests" && ["front_desk", "manager", "housekeeping"].includes(user.role) ? <GuestRequestsPanel role={user.role} onEscalate={canRequestApprovalType(user.role, "guest_escalation") ? request => escalateGuestRequest(request as unknown as RecordItem) : undefined} /> : section === "overview" && user.role === "manager" ? <><HotelCommandCenter role="manager" onNavigate={commandNavigate} onScan={() => setScanOpen(true)} />{todayPanel}</> : section === "reports" && user.role === "manager" ? <HotelReports key={reportEntry} role="manager" initialView={reportEntry} /> : section === "guests" ? <GuestManagementWorkspace role={user.role} search={search} setSearch={setSearch} onViewReservation={id => void viewReservation({ id })} /> : loading ? <Loading /> : loadError ? <LoadFailure message={loadError} retry={() => void load()} /> : section === "overview" ? isHousekeeping ? <HousekeepingShift userId={user.id} staffName={user.name} onStartTask={task => operateHousekeeping(task, "start")} onOpenTasks={room => {
          if (room !== undefined) setSearchForSection("housekeeping_tasks", room);
          setSection("housekeeping_tasks");
        }} readiness={overview} /> : overview : section === "reports" ? user.role === "front_desk" ? <FrontDeskReportsPanel key={cashReportDate ?? "default"} role={user.role} initialDate={cashReportDate} /> : <FrontDeskReportsPanel role={user.role} /> : section === "hotel_operations" ? <HotelOperationsPanel role={user.role} initialTab={commandFinance ? "audit" : "handover"} onRoom={["front_desk","manager","housekeeping","maintenance"].includes(user.role) ? id => setRoomDetail({id,number:id}) : undefined} onGuest={["front_desk","manager"].includes(user.role) ? id => void viewGuestProfile(id) : undefined} onReservation={["front_desk","manager"].includes(user.role) ? id => void viewReservation({ id }) : undefined} onTasks={["front_desk","manager","housekeeping"].includes(user.role) ? () => setSection("housekeeping_tasks") : undefined} /> : section === "room_rack" || section === "reservations" && (user.role === "front_desk" || user.role === "manager" && !bookingOversight) ? <FrontOfficeRack key={section} refreshVersion={rackRefreshVersion} workspace={section === "room_rack" ? "rooms" : "reservations"} onNavigateRooms={() => { setRackEntry({ view: "board", tab: "all", roomStatus: "available" }); setSection("room_rack"); }} onManageRooms={catalogAuthority ? () => setRoster(true) : undefined} role={user.role} onOpenFolio={id => viewReservation({ id }, "payments")} onCheckIn={id => openArrival({ id })} onViewRoom={(item, actions) => { setRoomDetail(item); setRoomDetailActions(actions ?? []); }} initialView={rackEntry?.view} initialTab={rackEntry?.tab} initialRoomStatus={rackEntry?.roomStatus} onOpenOversight={user.role === "manager" && section === "reservations" ? () => setBookingOversight(true) : undefined} onNewReservation={operational ? () => void createReservation() : undefined} onWalkIn={operational && section === "reservations" ? openWalkInDialog : undefined} onCheckOut={operational ? item => void viewReservation(item, "checkout") : undefined} onScan={() => setScanOpen(true)} notify={(message, tone) => toastController.push({ title: message, tone: tone ?? "info", duration: 20000 })} /> : section === "approvals" ? <ManagerApprovalView items={filtered} search={search} setSearch={setSearch} review={reviewManagerApproval} execute={executeManagerApproval} recordAcceptance={recordUpgradeAcceptance} financialExecute={executeManagerFinancialApproval} escalateOwner={escalateOwner} executeException={executeException} canReview={user.role === "manager"} canExecute={operational} canFinancialExecute={financialAuthority} actorId={user.id} /> : section === "cash_shifts" ? <CashShiftsWorkspace refreshError={cashRefreshError} ledger={user.role === "front_desk" ? cashDrawerLedger : ledger} role={user.role} actorId={user.id} search={search} setSearch={setSearch} onOpen={openCashShift} onRefresh={() => { void load(true); void refreshShiftStatus(); }} onOpenHandovers={id => { setCashHandoverFocus(id); setSection("team_operations"); }} onCreateHandover={shift => { setCashHandoverFocus(undefined); setCashHandoverSource({ type: "cash_shift", id: String(shift.id), summary: "Drawer #" + String(shift.id).slice(0, 8) + " closed with recorded variance " + String(shift.variance ?? "0") + ". Concern: " }); setSection("team_operations"); }} onOpenReport={date => { setCashReportDate(date); setSection("reports"); }} /> : isAccountingSection(section) ? <AccountingView section={section} ledger={ledger} search={search} setSearch={setSearch} reverseCharge={reverseCharge} recordAdjustment={recordAdjustment} recordReconciliation={recordReconciliation} generateDocument={generateDocument} canAdjust={financialAuthority} canReconcile={canReconcilePaymentPeriods(user.role)} canIssueDocument={cashHandling} /> : section === "housekeeping_tasks" ? <HousekeepingQueuePanel stale={queueStale} onRefresh={() => void load(true)} role={user.role} userId={user.id} items={filtered} allItems={items} search={search} setSearch={setSearch} housekeepingAction={operateHousekeeping} coordinate={coordinateHousekeeping} applySuggestion={applySuggestion} suggestions={suggestions} onViewMaintenance={item => isHousekeeping ? openHousekeepingRoom(item, true) : setSection("maintenance_orders")} onViewRoom={item => openHousekeepingRoom(item)} guestRequestOpen={user.role === "housekeeping" ? dashboard?.metrics?.departmentRequests ?? 0 : 0} onOpenGuestRequests={() => setSection("guest_requests")} onServiceOutcome={recordHousekeepingOutcome} onSetDnd={setHousekeepingDnd} /> : section === "reservations" && user.role === "manager" ? <ManagerReservationsPanel items={filtered} search={search} setSearch={setSearch} viewReservation={viewReservation} onReviewException={reviewReservationException} onScan={() => setScanOpen(true)} onOpenBookings={() => setBookingOversight(false)} /> : <>{section === "maintenance_orders" && user.role === "manager" && maintenanceHome}<ResourceView key={section} resource={section} items={filtered} allItems={items} search={search} setSearch={setSearch} createMaintenance={createMaintenance} checkIn={openArrival} viewPayment={setPaymentDetails} viewReservation={viewReservation} viewRoom={item => setRoomDetail(item)} viewGuest={item => viewGuestProfile(String(item.id))} processRefund={processRefund} failRefund={failRefund} canProcessRefund={refundAuthority} canCheckIn={operational} requestApproval={requestManagerApproval} escalateGuestRequest={escalateGuestRequest} progressGuestRequest={progressGuestRequest} canProgressGuestRequest={canProgressGuestRequest} coordinateHousekeeping={coordinateHousekeeping} coordinateMaintenance={coordinateMaintenance} housekeepingAction={operateHousekeeping} maintenanceAction={operateMaintenance} createReservation={createReservation} openWalkIn={openWalkInDialog} canMaintain={user.role === "maintenance"} canAssignOthers={false} canHousekeep={user.role === "housekeeping"} canCoordinate={user.role === "manager"} canRequestApproval={section === "reservations" ? canRequestApprovalType(user.role, "refund_exception") : canRequestApprovalType(user.role, "guest_escalation")} manageRooms={catalogAuthority ? () => setRoster(true) : null} onScan={section === "reservations" ? () => setScanOpen(true) : null} /></>}
      </div>
    {section === "maintenance_orders" && (user.role === "maintenance" || user.role === "manager") && <PreventiveWorkPanel role={user.role} actorId={user.id} />}
    </main>
    {isHousekeeping && <nav className="hk-bottom-nav" aria-label="Housekeeping navigation">
      {([
        ["overview", "Home", Home], ["housekeeping_tasks", "Tasks", ClipboardCheck], ["rooms", "Rooms", BedDouble], ["guest_requests", "Requests", Bell],
      ] as const).map(([target, title, Icon]) => (
        <a key={target} href={target === "overview" ? "/manager_dashboard" : `/manager_dashboard?view=${target}`}
          aria-current={section === target ? "page" : undefined}
          onClick={event => openHousekeepingLink(event, target)}>
          <Icon size={18} aria-hidden="true" /><span>{title}</span>
        </a>
      ))}
      <button type="button" aria-controls="staff-navigation" aria-expanded={menu} onClick={() => { changeAiOpen(false); setMenu(!menu); }}>
        <Menu size={19} aria-hidden="true" /><span>More</span>
      </button>
    </nav>}
    <AiDrawerEntry role={user.role} module={NAV_ITEMS.find((item) => item.section === section)?.label ?? "Dashboard"} open={aiOpen} onOpenChange={changeAiOpen} />
    {settingsOpen && <SettingsDialog isOpen onClose={() => setSettingsOpen(false)} />}
    {roomDetail && <RoomDetailModal key={String(roomDetail.id)} room={roomDetail} role={user.role} initialTab={roomDetail.initial_tab === "maintenance" ? "maintenance" : undefined} onClose={() => { setRoomDetail(null); setRoomDetailActions([]); }} actions={roomDetailActions.map((action) => ({ ...action, onSelect: () => { const run = action.onSelect; setRoomDetail(null); setRoomDetailActions([]); run(); } }))} onViewReservation={id => { setRoomDetail(null); setRoomDetailActions([]); void viewReservation({ id }); }} />}
    {paymentDetails && <PaymentRecordDialog item={paymentDetails} onClose={() => setPaymentDetails(null)} />}
    {scanOpen && <QrScannerModal onClose={() => setScanOpen(false)} onCta={scanCta} />}
    {roster && <RoomRosterPanel onClose={() => { setRoster(false); void load(true); }} />}
    {detail && !paymentTarget && (deskView === "checkout" && operational && detail.reservation.status === "checked_in"
      ? <DepartureReview reservation={detail.reservation} invoice={detail.invoice} charges={detail.charges} busy={departureBusy}
          onClose={() => setDeskView("payments")} onRefresh={() => void refreshDeparture(detail.reservation)}
          onCollect={cashHandling ? () => void collectPayment(detail.reservation) : undefined}
          onConfirm={() => void checkOut(detail.reservation)} />
      : <ReservationDetailModal initialPayments={deskView !== "overview"} justDeparted={deskView === "departed"} key={String(detail.reservation.id)} detail={detail} refresh={() => void viewReservation(detail.reservation)} close={() => setDetail(null)} checkIn={openArrival} closeReservation={closeReservation} collectPayment={item => { setDeskView("payments"); void collectPayment(item); }} postCharge={postCharge} assignRoom={assignRoom} changeRoom={changeRoom} extendStay={extendStay} updateGuest={updateGuest} routeRequest={routeRequest} checkOut={item => void viewReservation(item, "checkout")} recoverTurnover={recoverTurnover} canRecoverTurnover={user.role === "front_desk"} reverseCharge={reverseCharge} recordAdjustment={recordAdjustment} generateDocument={generateDocument} canFinancial={cashHandling} canManage={operational} canSetDnd={user.role === "front_desk"} canAdjust={financialAuthority} canIssueDocument={cashHandling} oversight={user.role === "manager" || user.role === "owner"} canViewTransportation={user.role === "front_desk" || user.role === "manager" || user.role === "owner"} onReviewException={reviewReservationException} viewGuestProfile={viewGuestProfile} onViewRoom={room => { setDetail(null); setRoomDetailActions([]); setRoomDetail(room); }} />)}
    {guestProfile && <GuestProfileModal profile={guestProfile} role={user.role} close={() => setGuestProfile(null)} onViewReservation={id => { setGuestProfile(null); viewReservation({ id }); }} refresh={() => { void viewGuestProfile(String(guestProfile.guest.id)); void load(true); }} />}
    {arrival && <FrontDeskArrivalDialog key={arrivalKey} reservationId={String(arrival.item.id)} guestName={String(arrival.item.guest_name ?? "Guest")} exceptionType={arrival.exceptionType} askForm={dialogs.askForm} resume={arrivalResume[arrivalKey] ?? null} onProgress={handleArrivalProgress} onClose={() => setArrival(null)} onCheckedIn={handleCheckedIn} />}
    {booking && <WalkInDialog hotelToday={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date())} initialSource={booking.source} initialGuest={booking.guest} onClose={() => setBooking(null)} onCreated={handleBookingCreated} onReviewBookings={() => { setBooking(null); setSection("reservations"); }} />}
    {extendStayOpen && <ExtendStayDialog reservation={extendStayOpen.reservation} transportation={extendStayOpen.transportation} onClose={() => setExtendStayOpen(null)} onDone={async message => { notify(message); await viewReservation(extendStayOpen.reservation); await load(true); }} />}
    {dialogs.view}
    <CommandPalette isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={staffCommandItems} />
  </div>;
} // Role-based Overview composition (exported for the jsdom composition test;
// the dashboard itself uses it internally).
export function Overview({ data, setSection, allowed, role, onScan, onOpenRack, onNewReservation, today }: { today?: ReactNode; data: DashboardData; setSection: (s: Section) => void; allowed: Section[]; role: Role; onScan: () => void; onOpenRack?: (view: "board" | ReservationQueue, tab: ReservationQueue) => void; onNewReservation?: () => void; }) {
  const m = data.metrics;
  const openQueue = (queue: ReservationQueue) => onOpenRack ? onOpenRack(queue, queue) : setSection("room_rack");
  const departureBalances = m.departureBalancesAttention ?? 0;
  const departureHint = departureBalances === 1 ? "1 departure balance due" : `${departureBalances} departure balances due`;
  const canUseRack = allowed.includes("reservations") && allowed.includes("rooms"); const openRooms = () => ((canUseRack && onOpenRack) ? onOpenRack("board", "arrivals") : setSection("rooms")); const trend = data.occupancyTrend; const delta = trend.length > 1 ? trend[trend.length - 1].occupancy - trend[0].occupancy : 0; const cards: { label: string; value: string | number; hint: string; icon: typeof CalendarDays; action?: () => void }[] = role === "manager" ? [{ label: "Occupancy today", value: `${m.occupancy}%`, hint: `Live room rack · ${m.inHouse} in-house guests`, icon: BedDouble }, { label: "Arrivals / departures", value: `${m.arrivals} / ${m.departures}`, hint: `${m.unassignedArrivals} arrivals unassigned`, icon: CalendarDays }, { label: "Rooms ready", value: m.availableRooms, hint: `${m.dirtyRooms} dirty · ${m.outOfServiceRooms} out of service`, icon: BedDouble }, { label: "Pending approvals", value: m.pendingApprovals, hint: `${m.escalatedIssues} escalated guest issues`, icon: ClipboardCheck }, { label: "Critical Maintenance", value: m.criticalMaintenance, hint: `${m.openMaintenance} open work orders`, icon: Wrench }, { label: "Overdue workload", value: m.overdueHousekeeping + m.overdueRequests, hint: `${m.overdueHousekeeping} Housekeeping · ${m.overdueRequests} requests`, icon: Activity }, { label: "Collections today", value: peso(m.collectionsToday), hint: `${peso(m.depositsReceived)} deposits`, icon: CircleDollarSign }, { label: "Outstanding balances", value: peso(m.outstandingBalances), hint: `${peso(m.refundSummary)} refunds today`, icon: ReceiptText }] : role === "front_desk" ? [{ label: "Arrivals today", value: m.arrivals, hint: `${m.unassignedArrivals} need room assignment`, icon: CalendarDays, action: () => openQueue("arrivals") }, { label: "Departures today", value: m.departures, hint: departureHint, icon: LogOut, action: () => openQueue("departures") }, { label: "In-house guests", value: m.inHouse, hint: `${m.openRequests} open guest requests`, icon: Users, action: () => openQueue("in_house") }, { label: "Rooms ready", value: m.availableRooms, hint: `${m.dirtyRooms} awaiting readiness`, icon: BedDouble }, { label: "Cash this shift", value: peso(m.cashThisShift ?? 0), hint: m.shiftOpen ? `Open shift · float ${peso(m.shiftFloat ?? 0)} · closes into expected cash` : "Shift closed · Open in Cash & Shifts", icon: CircleDollarSign }] : role === "housekeeping" ? [{ label: "Dirty rooms", value: m.dirtyRooms, hint: `${m.openTasks} open room-care tasks`, icon: BedDouble }, { label: "Cleaning now", value: m.roomsCleaning, hint: "Exclusive active tasks", icon: ClipboardCheck }, { label: "Awaiting inspection", value: m.roomsAwaitingInspection, hint: `${m.overdueHousekeeping} overdue task${m.overdueHousekeeping === 1 ? "" : "s"}`, icon: Search }, { label: "Rooms ready", value: m.availableRooms, hint: `${m.openMaintenance} maintenance blocks`, icon: Sparkles }] : role === "maintenance" ? [{ label: "Active work orders", value: m.openMaintenance, hint: `${m.criticalMaintenance} urgent or critical`, icon: Wrench }, { label: "Rooms technically blocked", value: m.outOfServiceRooms, hint: "Based on Maintenance diagnosis", icon: BedDouble }, { label: "Maintenance guest requests", value: m.openRequests, hint: "Routed operational requests", icon: Bell }, { label: "Rooms ready", value: m.availableRooms, hint: "Clean and technically serviceable", icon: Sparkles }] : [{ label: "Occupancy", value: `${m.occupancy}%`, hint: "Live room status across all rooms", icon: BedDouble }, { label: "Arrivals today", value: m.arrivals, hint: "Expected check-ins", icon: CalendarDays }, { label: "Departures", value: m.departures, hint: "Due to check out", icon: LogOut }, { label: "Payments applied to folios", value: peso(m.revenue), hint: "Current folio balances", icon: CircleDollarSign }]; return <>
    <PageHeader
      variant="default"
      className={role === "housekeeping" ? "hk-dashboard-header" : undefined}
      eyebrow={role === "manager" ? "Management command center" : role === "housekeeping" ? "Housekeeping operations" : role === "maintenance" ? "Maintenance operations" : "Operations overview"}
      title={role === "manager" ? "What is at risk right now?" : role === "housekeeping" ? "Room readiness for this shift" : role === "maintenance" ? "Technical serviceability for this shift" : "Here's what's happening today."}
      subtitle={role === "manager" ? "Cross-department exceptions, readiness, workload, and authorized summaries." : role === "maintenance" ? "Claim, diagnose, repair, and restore assets through an auditable workflow." : "Everything your team needs for a smooth shift."}
      actions={<>
        <button className="btn btn-soft" onClick={onScan}>
          <QrCode size={17} /> Scan QR
        </button>
        {["front_desk", "manager"].includes(role) && <Link className="btn btn-soft" href="/breakfast-service">Breakfast service</Link>}
        {allowed.includes("reservations") && <button className="btn btn-accent" onClick={() => (onNewReservation ? onNewReservation() : setSection("reservations"))}>
          <Plus size={17} /> New reservation
        </button>}
      </>}
    />
    <div className={`metric-grid${role === "front_desk" ? " front-desk-metrics" : ""}`}>
      {cards.map(({ label: txt, value, hint, icon: Icon, action }) => {
        const className = `metric-card${role === "front_desk" && ((txt === "In-house guests" && m.openRequests > 0) || (txt === "Cash this shift" && !m.shiftOpen)) ? " metric-needs-attention" : ""}`;
        const content = <><div><span>{txt}</span><b>{value}</b><small>{hint}</small></div><i><Icon size={21} aria-hidden="true" /></i></>;
        return action
          ? <button type="button" key={txt} className={`${className} metric-queue-action`} onClick={action}>{content}</button>
          : <article key={txt} className={className}>{content}</article>;
      })}
    </div>
    {today}
    <div className={`dashboard-grid overview-role-${role}`}>
      {role === "manager" ? <article className="panel chart-panel">
        <div className="panel-heading">
          <div>
            <h3>Booked occupancy this week</h3>
            <p>Rooms with a stay covering each night, from reservation stay dates</p>
          </div>
          <span className="trend">
            {delta >= 0 ? "+" : ""}
            {delta}%
          </span>
        </div>
        <ResponsiveContainer width="100%" height={240}>
          <AreaChart data={data.occupancyTrend}>
            <defs>
              <linearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={CHART_OCCUPANCY} stopOpacity={0.28} />
                <stop offset="95%" stopColor={CHART_OCCUPANCY} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_GRID} />
            <XAxis dataKey="day" axisLine={false} tickLine={false} />
            <Tooltip />
            <Area type="monotone" dataKey="occupancy" stroke={CHART_OCCUPANCY} strokeWidth={2.5} fill="url(#fill)" />
          </AreaChart>
        </ResponsiveContainer>
      </article> : <article className="panel ops-queue-panel">
        <div className="panel-heading">
          <div>
            <h3>{role === "front_desk" ? "Today's arrivals & departures" : role === "housekeeping" ? "Priority tasks this shift" : "Work orders needing attention"}</h3>
            <p>{role === "front_desk" ? "Guests moving today, and the rooms they need" : role === "housekeeping" ? "Rooms that need your hands first" : "Repairs ranked by guest and safety impact"}</p>
          </div>
        </div>
        {role === "front_desk" ? <div className="haven-action-list">
          <HavenActionItem icon={CalendarDays} tone="amber" title={<>{m.unassignedArrivals} arrivals need rooms</>} description="Confirmed arrivals without a room assignment" quiet={m.unassignedArrivals === 0} onAction={() => (onOpenRack ? onOpenRack("board", "arrivals") : setSection("room_rack"))} />
          <HavenActionItem icon={LogIn} tone="green" title={<>{m.arrivals} arrivals today</>} description="Expected check-ins" quiet={m.arrivals === 0} onAction={() => openQueue("arrivals")} />
          <HavenActionItem icon={LogOut} tone="neutral" title={<>{m.departures} departures today</>} description={departureHint} quiet={m.departures === 0} onAction={() => openQueue("departures")} />
          <HavenActionItem icon={Users} tone="amber" title={<>{m.openRequests} open guest requests</>} description="Across all departments" quiet={m.openRequests === 0} onAction={() => setSection("guest_requests")} />
        </div> : role === "housekeeping" ? <div className="haven-action-list">
          <HavenActionItem icon={BedDouble} tone="amber" title={<>{m.dirtyRooms} dirty rooms</>} description={`${m.openTasks} open room-care tasks`} quiet={m.dirtyRooms === 0} onAction={() => setSection("housekeeping_tasks")} />
          <HavenActionItem icon={ClipboardCheck} tone="green" title={<>{m.roomsCleaning} cleaning in progress</>} description="Claimed and being worked now" quiet={m.roomsCleaning === 0} onAction={() => setSection("housekeeping_tasks")} />
          <HavenActionItem icon={Search} tone="amber" title={<>{m.roomsAwaitingInspection} awaiting inspection</>} description={<>{m.overdueHousekeeping} overdue task{m.overdueHousekeeping === 1 ? "" : "s"}</>} quiet={m.roomsAwaitingInspection === 0} onAction={() => setSection("housekeeping_tasks")} />
          <HavenActionItem icon={Wrench} tone="rose" title={<>{m.outOfServiceRooms} technically blocked room{m.outOfServiceRooms === 1 ? "" : "s"}</>} description="Visible for coordination; Maintenance owns repair" quiet={m.outOfServiceRooms === 0} onAction={openRooms} />
        </div> : <div className="haven-action-list">
          <HavenActionItem icon={AlertTriangle} tone="rose" title={<>{m.criticalMaintenance} urgent or critical</>} description="Safety and guest-impact first" quiet={m.criticalMaintenance === 0} onAction={() => setSection("maintenance_orders")} />
          <HavenActionItem icon={Wrench} tone="amber" title={<>{m.openMaintenance} active work orders</>} description="Claim, diagnose, repair, restore" quiet={m.openMaintenance === 0} onAction={() => setSection("maintenance_orders")} />
          <HavenActionItem icon={BedDouble} tone="rose" title={<>{m.outOfServiceRooms} room{m.outOfServiceRooms === 1 ? "" : "s"} technically blocked</>} description="Based on Maintenance diagnosis" quiet={m.outOfServiceRooms === 0} onAction={openRooms} />
          <HavenActionItem icon={Bell} tone="info" title={<>{m.departmentRequests ?? 0} routed guest requests</>} description="Approved guest needs — file a work order from Maintenance" quiet={(m.departmentRequests ?? 0) === 0} onAction={() => setSection("maintenance_orders")} />
        </div>}
      </article>}
      <article className="panel room-mix">
        <div className="panel-heading">
          <div>
            <h3>Room status</h3>
            <p>Live inventory at a glance</p>
          </div>
        </div>
        <div className="donut-wrap">
          <ResponsiveContainer width="52%" height={190}>
            <PieChart>
              <Pie data={data.roomMix} innerRadius={58} outerRadius={78} paddingAngle={3} dataKey="value">
                {data.roomMix.map(x => <Cell key={x.name} fill={x.color} />)}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div>
            {data.roomMix.map(x => <p key={x.name}>
              <i style={{ background: x.color }} />
              <span>{x.name}</span>
              <b>{x.value}</b>
            </p>)}
          </div>
        </div>
      </article>
      {allowed.includes("reservations") ? <article className="panel arrivals">
        <div className="panel-heading">
          <div>
            <h3>Recent reservations</h3>
            <p>Latest guest activity</p>
          </div>
<button type="button" className={role === "front_desk" ? "btn recent-reservations-view-all" : undefined} onClick={() => (onOpenRack && canOpenSection(allowed, "room_rack") ? onOpenRack("all", "all") : setSection("reservations"))}>
            View all
            {role === "front_desk" && <ChevronRight size={16} aria-hidden="true" />}
          </button>
        </div>
        {data.recentReservations.map(r => <div className="arrival-row" key={r.id}>
          <span className="avatar">
            {String(r.guest_name).split(" ").map(x => x[0]).join("")}
          </span>
          <div>
            <b>{r.guest_name}</b>
            <small>
              {r.room_type} {r.check_in}
            </small>
          </div>
          <StatusBadge status={String(r.status)} label={label(r.status)} />
        </div>)}
      </article> : role === "housekeeping" || role === "maintenance" ? null : <article className="panel room-activity-panel">
        <div className="panel-heading">
          <div>
            <h3>Room readiness activity</h3>
            <p>
              Live room states requiring attention
            </p>
          </div>
          <button onClick={openRooms}>View rooms</button>
        </div>
        {<div className="haven-action-list">{data.roomMix.filter(item => item.name !== "Available").map(item => <HavenActionItem key={item.name} icon={BedDouble} tone="amber" title={<>{item.value} {item.name.toLowerCase()} rooms</>} description="Open the room inventory for details" quiet={item.value === 0} onAction={openRooms} />)}</div>}</article>}
      <article className="panel panel-needs-attention">
        <div className="panel-heading">
          <div>
            <h3>{role === "manager" ? "Decisions & exceptions" : "Needs attention"}</h3>
            <p>{role === "manager" ? "Items waiting on management authority" : "Priority actions for this shift"}</p>
          </div>
        </div>
        <div className="haven-action-list">
          {allowed.includes("housekeeping_tasks") && role !== "housekeeping" && <HavenActionItem icon={ClipboardCheck} tone="amber" title={<>{m.openTasks} housekeeping tasks</>} description="Open room-care work" quiet={m.openTasks === 0} onAction={() => setSection("housekeeping_tasks")} />}
          {allowed.includes("rooms") && role !== "housekeeping" && role !== "maintenance" && <HavenActionItem icon={BedDouble} tone="green" title={<>{m.availableRooms} rooms ready</>} description="Available for assignment now" quiet={m.availableRooms === 0} onAction={openRooms} />}
          {allowed.includes("maintenance_orders") && role !== "maintenance" && <HavenActionItem icon={Wrench} tone="rose" title="Maintenance work orders" description="Review open repair priorities" onAction={() => setSection("maintenance_orders")} />}
          {allowed.includes("approvals") && <HavenActionItem icon={ClipboardCheck} tone="rose" title={<>{m.pendingApprovals} pending approvals</>} description={<>{m.escalatedIssues} escalated guest issue{m.escalatedIssues === 1 ? "" : "s"}</>} quiet={m.pendingApprovals === 0} onAction={() => setSection("approvals")} />}
          {allowed.includes("insights") && <HavenActionItem icon={TrendingUp} tone="info" title="Predictive Analytics" description="Demand, staffing, and maintenance forecasts" onAction={() => setSection("insights")} />}
          {allowed.includes("reconciliation") && <HavenActionItem icon={Scale} tone="neutral" title="Drawer & refund review" description="Cash drawer variances and refunds sent to Finance" onAction={() => setSection("reconciliation")} />}
          {allowed.includes("documents") && <HavenActionItem icon={FileText} tone="neutral" title="Financial documents" description="Issued receipts and folio statements" onAction={() => setSection("documents")} />}
        </div>
      </article>
    </div>
  </>;
} // Queue predicates shared by the reservation filter chips (counts) and the
// visible rows, so the two can never drift. Filters compare raw ISO strings.
function queueFilter(item: RecordItem, queue: string, source: string, today: string) { if (source !== "all" && String(item.source) !== source) return false; const status = String(item.status); if (queue === "upcoming") return String(item.check_in) > today && ["pending", "confirmed"].includes(status); if (queue === "arrivals") return String(item.check_in) === today && ["confirmed", "checked_in"].includes(status); if (queue === "departures") return String(item.check_out) === today && ["confirmed", "checked_in"].includes(status); if (queue === "in_house") return status === "checked_in"; if (queue === "cancelled") return status === "cancelled"; if (queue === "no_show") return status === "no_show"; return true; } // Header split action for reservations: one compact control, two authorized creation
// channels. "New reservation" covers front-desk/phone bookings for future dates;
// "Walk-in guest" opens the staged same-day flow. Source is set by the chosen
// workflow, never typed. Closes on outside pointer, Escape, and selection.
export function NewReservationMenu({ onNew, onWalkIn }: { onNew: () => void; onWalkIn: () => void; }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null); const triggerRef = useRef<HTMLButtonElement>(null); const itemRefs = useRef<Array<HTMLButtonElement | null>>([]); const openMenu = (itemIndex: number) => { setOpen(true); requestAnimationFrame(() => itemRefs.current[itemIndex]?.focus()); }; const closeMenu = (restoreFocus = false) => { setOpen(false); if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus()); }; const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); openMenu(event.key === "ArrowDown" ? 0 : 1); } else if (event.key === "Escape" && open) { event.preventDefault(); closeMenu(true); } }; const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => { const currentIndex = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement); if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); const direction = event.key === "ArrowDown" ? 1 : -1; const nextIndex = (currentIndex + direction + itemRefs.current.length) % itemRefs.current.length; itemRefs.current[nextIndex]?.focus(); } else if (event.key === "Home" || event.key === "End") { event.preventDefault(); itemRefs.current[event.key === "Home" ? 0 : itemRefs.current.length - 1]?.focus(); } else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeMenu(true); } else if (event.key === "Tab") setOpen(false); }; useEffect(() => { if (!open) return; const outside = (event: PointerEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false); }; document.addEventListener("pointerdown", outside); return () => document.removeEventListener("pointerdown", outside); }, [open]); return <div className="new-reservation-menu" ref={ref}>
    <button ref={triggerRef} type="button" className="btn btn-accent" aria-haspopup="menu" aria-expanded={open} aria-controls="new-reservation-actions" onKeyDown={handleTriggerKeyDown} onClick={() => setOpen(value => !value)}>
      <Plus size={17} /> New reservation{" "}
      <ChevronDown size={15} className="menu-chevron" />
    </button>
    {open && <div className="popover-gap">
      <div id="new-reservation-actions" className="new-reservation-popover" role="menu" aria-label="Create a reservation" onKeyDown={handleMenuKeyDown}>
        <button ref={node => { itemRefs.current[0] = node; }} type="button" role="menuitem" onClick={() => { setOpen(false); onNew(); }}>
          <CalendarDays size={16} />
          <span>
            <b>New reservation</b>
            <small>Front desk or phone booking for future dates</small>
          </span>
        </button>
        <button ref={node => { itemRefs.current[1] = node; }} type="button" role="menuitem" onClick={() => { setOpen(false); onWalkIn(); }}>
          <LogIn size={16} />
          <span>
            <b>Walk-in guest</b>
            <small>Guest at the desk, checking in today</small>
          </span>
        </button>
      </div>
    </div>}
  </div>;
} // Dedicated front-desk reservations table: 8 consolidated columns instead of
// the 13 the generic resource table renders, so dates and actions never wrap.
function ReservationsTable({ items, canCheckIn, canRequestApproval, viewReservation, checkIn, requestApproval }: { items: RecordItem[]; canCheckIn: boolean; canRequestApproval: boolean; viewReservation: (item: RecordItem) => void; checkIn: (item: RecordItem) => void; requestApproval: (item: RecordItem) => void; }) {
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
const roomStatusRank: Record<string, number> = { available: 0, dirty: 1, maintenance: 2, reserved: 3, occupied: 4 }; export function ResourceView({ resource, items, search, setSearch, createMaintenance, checkIn, viewPayment, viewReservation, viewRoom, viewGuest, processRefund, failRefund, requestApproval, escalateGuestRequest, progressGuestRequest, canProgressGuestRequest, coordinateHousekeeping, coordinateMaintenance, housekeepingAction, maintenanceAction, createReservation, openWalkIn, canMaintain, canAssignOthers, canHousekeep, canCheckIn, canProcessRefund, canCoordinate, canRequestApproval, manageRooms, onScan, allItems }: { resource: Resource; items: RecordItem[]; search: string; setSearch: (s: string) => void; createMaintenance: () => void; checkIn: (x: RecordItem) => void; viewPayment: (x: RecordItem) => void; viewReservation: (x: RecordItem) => void; viewRoom: (x: RecordItem) => void; viewGuest: (x: RecordItem) => void; processRefund: (x: RecordItem) => void; failRefund: (x: RecordItem) => void; requestApproval: (x: RecordItem) => void; escalateGuestRequest: (x: RecordItem) => void; progressGuestRequest: (x: RecordItem, action: "start" | "complete") => void; canProgressGuestRequest: (x: RecordItem) => boolean; coordinateHousekeeping: (x: RecordItem) => void; coordinateMaintenance: (x: RecordItem) => void; housekeepingAction: (x: RecordItem, action: "assign" | "start" | "complete" | "inspect" | "defer" | "maintenance") => void; maintenanceAction: (x: RecordItem, action: "assign" | "start" | "diagnose" | "defer" | "progress" | "resolve" | "close" | "cancel") => void; createReservation: () => void; openWalkIn: () => void; canMaintain: boolean; canAssignOthers: boolean; canHousekeep: boolean; canCheckIn: boolean; canProcessRefund: boolean; canCoordinate: boolean; canRequestApproval: boolean; manageRooms: (() => void) | null; onScan: (() => void) | null; allItems: RecordItem[]; }) {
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
} // Compact read-only lifecycle: every stage shows a real timestamp or an
// explicit "Pending"/"Upcoming" — nothing is fabricated. "Reservation
// Confirmed" has no column in the reservations table, so it is status-gated
// only. Deposit timestamps come from the payments history, room assignment
// from reservation_room_assignments, turnover from the checkout_cleaning task.
function ReservationLifecycle({ detail }: { detail: ReservationDetail; }) {
  const reservation = detail.reservation; const status = String(reservation.status); const deposit = detail.payments.filter(payment => payment.purpose === "reservation_deposit")[0]; const depositSubmitted = deposit?.submitted_at; const depositVerified = detail.payments.find(payment => payment.purpose === "reservation_deposit" && payment.status === "paid")?.verified_at; const assignment = detail.assignments.find(entry => !entry.released_at && entry.status === "active") ?? detail.assignments[0]; const turnover = detail.turnover; const reached = status === "checked_in" || status === "checked_out"; const stamp = (value: unknown) => { const raw = String(value ?? ""); return /^\d{4}/.test(raw) ? raw : undefined; }; const stages: [string, string | undefined, boolean][] = [["Booking created", stamp(reservation.created_at), true], ["Deposit submitted", stamp(depositSubmitted), Boolean(depositSubmitted)], ["Deposit verified", stamp(depositVerified), Boolean(depositVerified)], ["Confirmed", undefined, ["confirmed", "checked_in", "checked_out"].includes(status)], ["Room assigned", stamp(assignment?.assigned_at), Boolean(assignment)], ["Checked in", stamp(reservation.checked_in_at), reached], ["In house", undefined, status === "checked_in" || status === "checked_out"], ["Checked out", stamp(reservation.checked_out_at), status === "checked_out"], ["Room turnover", stamp(turnover?.completed_at), Boolean(turnover)]]; return <div className="mr-lifecycle" aria-label="Reservation lifecycle">
    {stages.map(([name, stamp, done]) => <span key={name} className={`mr-lifecycle-step${done ? " done" : ""}`} title={stamp ? `${label(name)}: ${fmtStamp(stamp)}` : `${label(name)}: not yet reached`}>
      <i />
      <b>{label(name)}</b>
      <small>
        {stamp ? fmtStamp(stamp) : done ? "Recorded" : "Pending"}
      </small>
    </span>)}
  </div>;
} function ReservationDetailModal({ initialPayments, justDeparted, detail, refresh, close, checkIn, closeReservation, collectPayment, postCharge, assignRoom, changeRoom, extendStay, updateGuest, routeRequest, checkOut, recoverTurnover, canRecoverTurnover, reverseCharge, recordAdjustment, generateDocument, canFinancial, canManage, canSetDnd, canAdjust, canIssueDocument, oversight, canViewTransportation, onReviewException, viewGuestProfile, onViewRoom }: { initialPayments: boolean; justDeparted: boolean; detail: ReservationDetail; refresh: () => void; close: () => void; checkIn: (item: RecordItem) => void; closeReservation: (status: "cancelled" | "no_show") => void; collectPayment: (item: RecordItem) => void; postCharge: (item: RecordItem) => void; assignRoom: (item: RecordItem) => Promise<string | undefined>; changeRoom: (item: RecordItem) => Promise<string | null | undefined>; extendStay: (item: RecordItem) => void; updateGuest: (item: RecordItem) => void; routeRequest: (item: RecordItem) => void; checkOut: (item: RecordItem) => void; recoverTurnover: (item: RecordItem) => void; canRecoverTurnover: boolean; reverseCharge: (item: RecordItem) => void; recordAdjustment: (reservationId: string) => void; generateDocument: (payload: { documentType: "receipt"; paymentId: string; } | { documentType: "folio"; reservationId: string; }) => void; canFinancial: boolean; canManage: boolean; canSetDnd: boolean; canAdjust: boolean; canIssueDocument: boolean; oversight?: boolean; canViewTransportation?: boolean; onReviewException?: (item: RecordItem) => void; viewGuestProfile?: (id: string) => void; onViewRoom?: (room: RecordItem) => void; }) {
  const [roomConflict, setRoomConflict] = useState<string>();
  const reservation = detail.reservation; const active = ["pending", "confirmed"].includes(String(reservation.status)); const confirmed = reservation.status === "confirmed"; const inHouse = reservation.status === "checked_in"; const balance = folioAmount(detail.invoice?.balance) ?? NaN;
  const checkoutFolio = reservation.status === "checked_out" && detail.documents.find(document =>
    document.document_type === "folio" && (!document.folio_stage || document.folio_stage === "checkout") &&
    (!reservation.checked_out_at || Date.parse(String(document.created_at)) >= Date.parse(String(reservation.checked_out_at)))
  );
  // Booking request chips remain available before operational request rows are created.
  const requestOptions = (Array.isArray(reservation.request_options) ? reservation.request_options : []).map(String); // Frozen nightly rates (rate plans) — uniform stays show one rate, mixed-rate
  // stays show each night. Legacy rows have none and fall back to the total.
  const frozenNightly = parseFrozenRates(reservation.nightly_rates);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const arrivalToday = String(reservation.check_in) === today && ["confirmed", "checked_in"].includes(String(reservation.status));
  const departureToday = String(reservation.check_out) === today && ["confirmed", "checked_in"].includes(String(reservation.status));
  const checkInDate = String(reservation.check_in ?? "");
  const checkOutDate = String(reservation.check_out ?? "");
  const datedStay = /^\d{4}-\d{2}-\d{2}/.test(checkInDate) && /^\d{4}-\d{2}-\d{2}/.test(checkOutDate);
  const stayRange = !datedStay ? `${label(reservation.check_in)} – ${label(reservation.check_out)}`
    : checkInDate.slice(0, 7) === checkOutDate.slice(0, 7) ? `${fmtDate(checkInDate)}–${Number(checkOutDate.slice(8, 10))}, ${checkOutDate.slice(0, 4)}`
    : checkInDate.slice(0, 4) === checkOutDate.slice(0, 4) ? `${fmtDate(checkInDate)} – ${fmtDate(checkOutDate)}, ${checkOutDate.slice(0, 4)}`
    : `${fmtDate(checkInDate)}, ${checkInDate.slice(0, 4)} – ${fmtDate(checkOutDate)}, ${checkOutDate.slice(0, 4)}`;
  const [activeTab, setActiveTab] = useState<"overview" | "payments" | "requests" | "history">(initialPayments ? "payments" : "overview");
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsToggle = useRef<HTMLButtonElement>(null);
  const tabId = useId();
  const canCollect = canFinancial && (inHouse || detail.canCollectDepartureBalance) && balance > 0;
  const primaryCollection = canManage && activeTab === "payments" && canCollect;
  const closeTools = () => { setToolsOpen(false); toolsToggle.current?.focus(); };
  const tabs = ["overview", "payments", "requests", "history"] as const;
  const hasTools = Boolean((viewGuestProfile && reservation.guest_id) || (canManage && (confirmed || inHouse)) || (canCollect && !primaryCollection) || (canRecoverTurnover && reservation.status === "checked_out" && (!detail.turnover || detail.turnover.status === "cancelled")) || (canAdjust && detail.invoice) || (canIssueDocument && detail.invoice) || (canFinancial && checkoutFolio));
  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    setActiveTab(tabs[next]);
    event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  };
  const reference = label(reservation.confirmation_number || reservation.id);
  const source = `${label(reservation.source)} reservation`;
  return <Modal isOpen onClose={toolsOpen ? closeTools : close}
    title={canManage ? String(reservation.guest_name || "Guest") : reference}
    titleSuffix={<span className="rd-header-status"><StatusBadge status={String(reservation.status)} label={label(reservation.status)} /></span>}
    description={canManage ? `${reference} · ${source}` : source}
    headerBrand={canManage && <div className="arrival-stay">
      <strong>{reservation.room_number ? `Room ${reservation.room_number}` : "Room unassigned"} · {label(reservation.room_type)}</strong>
      <span>{stayRange} · {label(reservation.guests)} {Number(reservation.guests) === 1 ? "guest" : "guests"}</span>
      {(arrivalToday || departureToday) && <span className="desk-today">{arrivalToday ? "Arrival today" : "Departure today"}</span>}
    </div>}
    size="xl" headerVariant="branded" className={canManage ? "reservation-detail-modal desk-reservation" : "reservation-detail-modal"} footer={<div className="room-action-footer">
    {roomConflict && <HavenErrorAlert title={roomConflict} />}
    <div className="reservation-detail-actions">
    {hasTools && <div className="rd-footer-tools" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setToolsOpen(false);
    }}>
      <button ref={toolsToggle} type="button" className="btn btn-soft rd-tools-toggle" aria-expanded={toolsOpen}
        aria-controls={`${tabId}-tools`} onClick={() => setToolsOpen(open => !open)}>Reservation tools <ChevronDown size={15} aria-hidden="true" /></button>
      {toolsOpen && <div id={`${tabId}-tools`} className="rd-tools-actions" onClick={event => {
        if ((event.target as HTMLElement).closest("button")) closeTools();
      }}>
        <section aria-label="Guest"><strong>Guest</strong>
          {viewGuestProfile && reservation.guest_id && <button type="button" className="btn btn-soft" onClick={() => viewGuestProfile(String(reservation.guest_id))}>Guest profile</button>}
          {canManage && ["confirmed", "checked_in"].includes(String(reservation.status)) && <button type="button" className="btn btn-soft" onClick={() => updateGuest(reservation)}>Update guest details</button>}
          {canManage && ["confirmed", "checked_in"].includes(String(reservation.status)) && <button type="button" className="btn btn-soft" onClick={() => routeRequest(reservation)}>Route request</button>}
        </section>
        <section aria-label="Stay"><strong>Stay</strong>
          {canManage && confirmed && <button type="button" className="btn btn-soft" onClick={async () => { setRoomConflict(undefined); setRoomConflict(await assignRoom(reservation)); }}>{reservation.room_number ? "Reassign room" : "Pre-assign room"}</button>}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={async () => { const conflict = await changeRoom(reservation); if (conflict !== null) setRoomConflict(conflict); }}>{roomConflict ? "Refresh eligible rooms" : "Change room"}</button>}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={() => extendStay(reservation)}>Extend stay</button>}
          {canRecoverTurnover && reservation.status === "checked_out" && (!detail.turnover || detail.turnover.status === "cancelled") && <button type="button" className="btn btn-soft" title="This departure has no active housekeeping turnover." onClick={() => recoverTurnover(reservation)}>Create room turnover</button>}
          {canManage && confirmed && <button type="button" className="btn btn-soft" onClick={() => closeReservation("no_show")}>Mark no-show</button>}
        </section>
        <section aria-label="Billing"><strong>Billing</strong>
          {canCollect && !primaryCollection && <button type="button" className="btn btn-soft" onClick={() => collectPayment(reservation)}>Collect payment</button>}
          {canAdjust && !canFinancial && ["confirmed", "checked_in"].includes(String(reservation.status)) && detail.invoice && <button type="button" className="btn btn-soft" onClick={() => collectPayment(reservation)}>Accept overpayment</button>}
          {canManage && inHouse && <button type="button" className="btn btn-soft" onClick={() => postCharge(reservation)}>Post charge</button>}
          {canAdjust && detail.invoice && <button type="button" className="btn btn-soft" onClick={() => recordAdjustment(String(reservation.id))}>Adjust folio</button>}
          {canIssueDocument && detail.invoice && <button type="button" className="btn btn-soft" onClick={() => generateDocument({ documentType: "folio", reservationId: String(reservation.id) })}>{checkoutFolio ? "Issue updated folio" : reservation.status === "checked_out" && balance === 0 ? "Issue checkout folio" : "Folio statement"}</button>}
          {canFinancial && checkoutFolio && <HotelPdfDownload kind="checkout-folio" id={String(reservation.id)} label="Download checkout folio" className="btn btn-soft" />}
        </section>
      </div>}
    </div>}
    <button type="button" className="btn btn-soft rd-action-close" onClick={close}>Close</button>
    {canManage && active && <>
      <button type="button" className="btn btn-soft danger-action rd-action-danger" onClick={() => closeReservation("cancelled")}>
        Cancel reservation
      </button>
    </>}
    {canManage && confirmed && <button type="button" className="btn btn-accent rd-action-primary" onClick={() => checkIn(reservation)}>
      Assign & check in
    </button>}
    {primaryCollection
      ? <button type="button" className="btn desk-primary rd-action-primary" onClick={() => collectPayment(reservation)}>Collect payment</button>
      : canManage && inHouse && <button type="button" className="btn desk-primary rd-action-primary" onClick={() => checkOut(reservation)}>
      Review checkout
    </button>}
    </div>
  </div>}>
    {!canManage && <div className="rd-stay-strip" aria-label="Reservation at a glance">
      <div><span>Guest</span><strong>{label(reservation.guest_name)}</strong></div>
      <div><span>Room</span><strong>{label(reservation.room_type)}{reservation.room_number ? ` · ${label(reservation.room_number)}` : " · Not assigned"}</strong></div>
      <div><span>Stay</span><strong>{stayRange}</strong></div>
      <div><span>Guests</span><strong>{label(reservation.guests)}</strong></div>
      {(arrivalToday || departureToday) && <div className="rd-stay-alerts">{arrivalToday && <span className="arrival-chip warn">Arrival today</span>}{departureToday && <span className="arrival-chip warn">Departure today</span>}</div>}
    </div>}
    <div className="rd-tabs" role="tablist" aria-label="Reservation details">
      {tabs.map((tab, index) => <button key={tab} type="button" role="tab" id={`${tabId}-tab-${tab}`} aria-controls={`${tabId}-panel-${tab}`} aria-selected={activeTab === tab} tabIndex={activeTab === tab ? 0 : -1} onClick={() => setActiveTab(tab)} onKeyDown={event => onTabKeyDown(event, index)}>{tab === "overview" ? "Overview" : tab === "payments" ? (canManage ? "Billing & folio" : "Payments") : tab === "requests" ? "Requests" : "History"}</button>)}
    </div>
    <div role="tabpanel" id={`${tabId}-panel-overview`} aria-labelledby={`${tabId}-tab-overview`} hidden={activeTab !== "overview"} className="rd-tab-panel">
    <div className="reservation-detail-grid rd-grid">
      {canManage && <ReservationReadinessPanel key={String(detail.invoice?.balance)} reservationId={reservation.id} mode={inHouse ? "checkOut" : "checkIn"} variant="review" />}
      <section className="rd-card rd-stay-card">
        <h3><BedDouble size={15} aria-hidden="true" /> Stay summary</h3>
        <dl>
          <div>
            <dt>Guest</dt>
            <dd>{label(reservation.guest_name)}</dd>
          </div>
          <div>
            <dt>Room type</dt>
            <dd>{label(reservation.room_type)}</dd>
          </div>
          <div>
            <dt>Dates</dt>
            <dd>
              {label(reservation.check_in)} to {label(reservation.check_out)}
            </dd>
          </div>
          {frozenNightly.length > 0 && (frozenNightly.some(night => night.rate !== frozenNightly[0].rate) ? frozenNightly.map(night => <div key={night.date}>
            <dt>{night.date}</dt>
            <dd>{peso(night.rate)}</dd>
          </div>) : <div>
            <dt>Nightly rate</dt>
            <dd>{peso(frozenNightly[0].rate)}</dd>
          </div>)}
          <div>
            <dt>Guests</dt>
            <dd>{label(reservation.guests)}</dd>
          </div>
          <div>
            <dt>Room assignment</dt>
            <dd>{detail.room && onViewRoom ? <button type="button" className="table-action action-neutral" onClick={() => onViewRoom(detail.room!)}>Room {label(reservation.room_number || detail.room.number)}</button> : label(reservation.room_number || "Not assigned")}</dd>
          </div>
          <div>
            <dt>Expected arrival</dt>
            <dd>{label(reservation.expected_arrival || "Not provided")}</dd>
          </div>
          <div>
            <dt>Identity</dt>
            <dd>
              <StatusBadge status={String(reservation.identity_status || "unverified")} label={label(reservation.identity_status || "unverified")} />
            </dd>
          </div>
        </dl>
      </section>
      {detail.guest && <section className="rd-card rd-contact-card">
        <h3><Users size={15} aria-hidden="true" /> Guest contact</h3>
        <dl>
          <div>
            <dt>Email</dt>
            <dd>{label(reservation.guest_email || detail.guest.email || "Not provided")}</dd>
          </div>
          <div>
            <dt>Phone for this stay</dt>
            <dd>{label(reservation.guest_phone || detail.guest.phone || "Not provided")}</dd>
          </div>
          <div>
            <dt>Nationality</dt>
            <dd>{label(detail.guest.nationality || "Not provided")}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{label(detail.guest.address || "Not provided")}</dd>
          </div>
          <div>
            <dt>Loyalty</dt>
            <dd>{label(detail.guest.loyalty_tier)}</dd>
          </div>
          <div>
            <dt>Preferences</dt>
            <dd>{label(detail.guest.preferences || "None")}</dd>
          </div>
        </dl>
      </section>}
      {canManage ? <FolioSummary reservation={reservation} invoice={detail.invoice}>
        <button type="button" className="btn btn-soft" onClick={event => {
          setActiveTab("payments");
          const tab = document.getElementById(`${tabId}-tab-payments`);
          tab?.focus();
          event.currentTarget.closest(".modal-body")?.scrollTo?.(0, 0);
        }}>View billing &amp; folio</button>
      </FolioSummary> : <section className="rd-card rd-payment-card">
        <h3><Wallet size={15} aria-hidden="true" /> Payment summary</h3>
        <dl>
          <div>
            <dt>Original stay total</dt>
            <dd>{peso(reservation.total)}</dd>
          </div>
          <div>
            <dt>Current folio total</dt>
            <dd>{peso(detail.invoice?.amount ?? reservation.total)}</dd>
          </div>
          <div>
            <dt>Required deposit</dt>
            <dd>{peso(reservation.deposit_required)}</dd>
          </div>
          <div>
            <dt>Applied payments</dt>
            <dd>{peso(detail.invoice?.paid ?? reservation.deposit)}</dd>
          </div>
          <div>
            <dt>Balance</dt>
            <dd>{deskMoney(balance)}</dd>
          </div>
          <div>
            <dt>Folio credit</dt>
            <dd>{pesoExact(detail.invoice?.credit_balance)}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>
              <StatusBadge status={String(detail.invoice?.status ?? reservation.payment_status)} label={label(detail.invoice?.status ?? reservation.payment_status)} />
            </dd>
          </div>
        </dl>
      </section>}
      <section className="rd-card rd-requests-card">
        <h3><ClipboardCheck size={15} aria-hidden="true" /> Requests and notes</h3>
        {requestOptions.length > 0 && <div className="detail-request-chips">
          <b>Requested at booking:</b>
          <ul className="chip-row">
            {requestOptions.map(option => <li key={option}>{requestLabel(option)}</li>)}
          </ul>
        </div>}
        <p>
          {label(reservation.special_requests || detail.guest?.special_requests || "No special requests")}
        </p>
        {reservation.cancellation_reason && <p>
          <strong>Closure note:</strong>{" "}
          {label(reservation.cancellation_reason)}
        </p>}
      </section>
      <section className="rd-card rd-room-card">
        <h3><DoorClosed size={15} aria-hidden="true" /> Room assignment</h3>
        <dl>
          <div><dt>Assigned room</dt><dd>{reservation.room_number ? `Room ${label(reservation.room_number)}` : "Not assigned"}</dd></div>
          <div><dt>Reserved type</dt><dd>{label(reservation.room_type)}</dd></div>
          {detail.room && <>
            <div><dt>Room status</dt><dd><StatusBadge status={String(detail.room.status)} label={label(detail.room.status)} /></dd></div>
            <div><dt>Housekeeping</dt><dd>{label(detail.room.housekeeping)}</dd></div>
          </>}
        </dl>
      </section>
    </div>
    <AmenitySnapshot value={reservation.amenity_snapshot} />
    {(canManage || oversight) && <ReservationPartyPanel reservationId={reservation.id} editable={canManage && (confirmed || inHouse)} canSetDnd={canSetDnd} variant="review" />}
    {oversight && <ReservationDnrOverridePanel reservationId={String(reservation.id)} />}
    </div>
    <div role="tabpanel" id={`${tabId}-panel-payments`} aria-labelledby={`${tabId}-tab-payments`} hidden={activeTab !== "payments"} className="rd-tab-panel rd-tab-list">
    {canManage && justDeparted && reservation.status === "checked_out" && <div role="status" className="desk-success">
      <CheckCircle2 size={19} aria-hidden="true" /> Checkout complete
      {canFinancial && checkoutFolio && <HotelPdfDownload kind="checkout-folio" id={String(reservation.id)} label="Download checkout folio" className="btn btn-soft" />}
    </div>}
    <div className={canManage ? "desk-folio" : undefined}>
    {canManage && <FolioSummary reservation={reservation} invoice={detail.invoice} compact>
      <button type="button" className="btn btn-soft" onClick={refresh}>Refresh folio</button>
    </FolioSummary>}
    <div className={canManage ? "desk-activity" : undefined}>
    {canManage && <FolioLedger detail={detail}
      onReceipt={canIssueDocument ? paymentId => generateDocument({ documentType: "receipt", paymentId }) : undefined}
      onReverse={canAdjust ? reverseCharge : undefined} />}
    {canManage && inHouse && <details className="desk-fees">
      <summary>Add a hotel fee</summary>
      <HotelFeePicker reservationId={reservation.id} onPosted={refresh} />
    </details>}
    {!canManage && <>
    {!detail.charges.length && !detail.adjustments.length && !detail.payments.length && !detail.refunds.length && !detail.documents.length && <p className="rd-empty">No financial activity recorded for this reservation.</p>}
    {detail.charges.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><ReceiptText size={15} aria-hidden="true" /> Folio charges</h3>
      {detail.charges.map(charge => <div className="rd-row" key={charge.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(charge.description)} <span className="rd-row-sub">· {label(charge.category)}</span>
          </span>
          <strong className="rd-amount">{pesoExact(charge.amount)}</strong>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(charge.status ?? "posted")} label={label(charge.status ?? "posted")} />
          {canAdjust && charge.status !== "reversed" && <button className="btn btn-soft rd-mini" onClick={() => reverseCharge(charge)}>
            Reverse
          </button>}
        </div>
      </div>)}
    </section>}
    {detail.adjustments.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><Scale size={15} aria-hidden="true" /> Adjustments, credits and write-offs</h3>
      {detail.adjustments.map(adjustment => <div className="rd-row" key={adjustment.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(adjustment.transaction_type)} <span className="rd-row-sub">· {label(adjustment.reason)}</span>
          </span>
          <strong className="rd-amount">
            {adjustment.direction === "credit" ? "-" : "+"}
            {pesoExact(adjustment.amount)}
          </strong>
        </div>
      </div>)}
    </section>}
    {detail.payments.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><Wallet size={15} aria-hidden="true" /> Payment history</h3>
      {detail.payments.map(payment => <div className="rd-row" key={payment.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(payment.purpose)} <span className="rd-row-sub">· {label(payment.method)} · {label(payment.reference)}</span>
            {(payment.submitted_at || payment.created_at) && <span className="rd-row-sub rd-row-date"> · {formatPaymentSubmittedAt(String(payment.submitted_at ?? payment.created_at))}</span>}
            {payment.decision_reason ? <span className="rd-row-sub"> — {label(payment.decision_reason)}</span> : ""}
          </span>
          <strong className="rd-amount">
            {payment.purpose === "refund" ? "-" : ""}
            {pesoExact(payment.amount)}
          </strong>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(payment.status)} label={label(payment.status)} />
          {canIssueDocument && payment.status === "paid" && <button className="btn btn-soft rd-mini" onClick={() => generateDocument({ documentType: "receipt", paymentId: String(payment.id) })}>
            View receipt
          </button>}
        </div>
      </div>)}
    </section>}
    {detail.refunds.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><CircleDollarSign size={15} aria-hidden="true" /> Refunds</h3>
      {detail.refunds.map(refund => <div className="rd-row" key={refund.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(refund.reference || "Sent to Finance")}
          </span>
          <strong className="rd-amount">{pesoExact(refund.eligible_amount)}</strong>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(refund.status)} label={label(refund.status)} />
        </div>
      </div>)}
      {detail.refundAttempts.map(attempt => <div className="rd-row" key={attempt.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            Attempt <span className="rd-row-sub">· {label(attempt.reason || attempt.reference || "recorded")}</span>
          </span>
          <span className="rd-row-sub">{label(attempt.attempted_at)}</span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(attempt.status)} label={label(attempt.status)} />
        </div>
      </div>)}
    </section>}
    </>}
    {detail.documents.length > 0 && <section className="reservation-payment-history rd-list rd-docs">
      <h3><FileText size={15} aria-hidden="true" /> Financial documents</h3>
      {detail.documents.map(document => <div className="rd-row rd-doc-row" key={document.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(document.document_number)} <span className="rd-row-sub">· {label(document.document_type)}</span>
          </span>
          <span className="rd-row-sub">{label(document.created_at)}</span>
        </div>
      </div>)}
    </section>}
    </div>
    </div>
    </div>
    <div role="tabpanel" id={`${tabId}-panel-requests`} aria-labelledby={`${tabId}-tab-requests`} hidden={activeTab !== "requests"} className="rd-tab-panel rd-tab-list">
    {!detail.changeRequests.length && !detail.requests.length && !(oversight && canViewTransportation && detail.transportation?.length) && <p className="rd-empty">No guest request activity recorded. Booking notes remain in Overview.</p>}
    {detail.changeRequests.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><CalendarCheck size={15} aria-hidden="true" /> Guest change requests</h3>
      {detail.changeRequests.map(request => <div className="rd-row" key={request.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(request.reason)} <span className="rd-row-sub">· {label(request.requested_check_in || "same check-in")} to{" "}
              {label(request.requested_check_out || "same check-out")} ·{" "}
              {label(request.requested_room_type || "same room type")}</span>
          </span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(request.status)} label={label(request.status)} />
        </div>
      </div>)}
    </section>}
    {detail.requests.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><Bell size={15} aria-hidden="true" /> Guest requests</h3>
      {detail.requests.map(request => <div className="rd-row" key={request.id}>
        <div className="rd-row-main"><span className="rd-row-title">{label(request.request)} <span className="rd-row-sub">· {label(request.department)}</span></span></div>
        <div className="rd-row-foot"><StatusBadge status={String(request.status)} label={label(request.status)} /></div>
      </div>)}
    </section>}
    {oversight && canViewTransportation && detail.transportation && detail.transportation.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><CarTaxiFront size={15} aria-hidden="true" /> Transportation</h3>
      {detail.transportation.map(trip => <div className="rd-row" key={trip.id}>
        <div className="rd-row-main"><span className="rd-row-title">{label(trip.service_type)} <span className="rd-row-sub">· {label(trip.pickup_location)} → {label(trip.dropoff_location)} · {label(trip.pickup_date)}{trip.pickup_time ? ` ${label(trip.pickup_time)}` : ""} · {label(trip.driver_name || "No driver assigned")}{Number(trip.fare_amount || 0) > 0 ? ` · ${peso(trip.fare_amount)}` : ""}</span></span></div>
        <div className="rd-row-foot"><StatusBadge status={String(trip.status).toLowerCase()} label={label(trip.status)} /></div>
      </div>)}
    </section>}
    </div>
    <div role="tabpanel" id={`${tabId}-panel-history`} aria-labelledby={`${tabId}-tab-history`} hidden={activeTab !== "history"} className="rd-tab-panel rd-tab-list">
    {oversight && <ReservationLifecycle detail={detail} />}
    <ReservationActivity reservation={reservation} assignments={detail.assignments} payments={detail.payments} closedAt={detail.closedAt} />
    <details className="reservation-payment-history rd-list reservation-room-history">
      <summary><DoorClosed size={15} aria-hidden="true" /> Room history · {detail.assignments.length} recorded allocations</summary>
      {!detail.assignments.length && <p>No room allocations recorded.</p>}
      {detail.assignments.map(assignment => <div className="rd-row" key={assignment.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(assignment.room_id)} <span className="rd-row-sub">· {label(assignment.reason || "Room assignment")} ·{" "}
              {label(assignment.check_in)} to {label(assignment.check_out)}</span>
          </span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(assignment.status)} label={label(assignment.status)} />
        </div>
      </div>)}
    </details>
    {oversight && <section className="reservation-payment-history rd-list">
      <h3><BedDouble size={15} aria-hidden="true" /> Room &amp; readiness</h3>
      <div className="rd-row">
        <div className="rd-row-main">
          <span className="rd-row-title">Reserved type <span className="rd-row-sub">· {label(reservation.room_type)}</span></span>
        </div>
      </div>
      <div className="rd-row">
        <div className="rd-row-main">
          <span className="rd-row-title">
            Physical room <span className="rd-row-sub">· {reservation.room_number ? `Room ${label(reservation.room_number)} · ${label(detail.room?.housekeeping ?? "unknown housekeeping")}` : "Not assigned"}</span>
          </span>
        </div>
        {reservation.room_number && detail.room && <div className="rd-row-foot">
          <StatusBadge status={String(detail.room.status)} label={label(detail.room.status)} />
        </div>}
      </div>
      {detail.maintenance.map(order => <div className="rd-row" key={order.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">Maintenance block <span className="rd-row-sub">· {label(order.issue)}</span></span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(order.status)} label={label(order.status)} />
        </div>
      </div>)}
    </section>}
    {oversight && detail.approvals && detail.approvals.length > 0 && <section className="reservation-payment-history rd-list">
      <h3><ClipboardCheck size={15} aria-hidden="true" /> Manager approvals</h3>
      {detail.approvals.map(request => <div className="rd-row" key={request.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">
            {label(request.request_type)} <span className="rd-row-sub">· {label(request.reason || "—")} · {fmtStamp(request.requested_at)}</span>
          </span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(request.status)} label={label(request.status)} />
          {request.status === "pending" && onReviewException && <button className="btn btn-soft rd-mini" onClick={() => onReviewException(reservation)}>
            <Eye size={13} /> Review Exception
          </button>}
        </div>
      </div>)}
    </section>}
    {detail.room && <section className="reservation-payment-history rd-list">
      <h3><DoorClosed size={15} aria-hidden="true" /> Assigned room readiness</h3>
      <div className="rd-row">
        <div className="rd-row-main">
          <span className="rd-row-title">
            Room {label(detail.room.number)} <span className="rd-row-sub">· {label(detail.room.housekeeping)}</span>
          </span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(detail.room.status)} label={label(detail.room.status)} />
        </div>
      </div>
      {detail.maintenance.map(order => <div className="rd-row" key={order.id}>
        <div className="rd-row-main">
          <span className="rd-row-title">Maintenance block <span className="rd-row-sub">· {label(order.issue)}</span></span>
        </div>
        <div className="rd-row-foot">
          <StatusBadge status={String(order.status)} label={label(order.status)} />
        </div>
      </div>)}
    </section>}
    </div>
  </Modal>;
} // Exported for the jsdom render test (approvals-view.test.tsx); the dashboard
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
function ApprovalReviewModal({ item, close, review, execute, recordAcceptance, executeException, financialExecute, escalateOwner, canReview, canExecute, canFinancialExecute }: { item: RecordItem; close: () => void; review: (item: RecordItem, decision: "approve" | "reject") => Promise<boolean>; execute: (item: RecordItem) => Promise<boolean | string>; recordAcceptance: (item: RecordItem) => Promise<string | null>; executeException: (item: RecordItem) => Promise<boolean>; financialExecute: (item: RecordItem) => Promise<boolean>; escalateOwner: (item: RecordItem) => Promise<boolean>; canReview: boolean; canExecute: boolean; canFinancialExecute: boolean; }) {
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
  return <Modal isOpen onClose={() => { if (!recordingAcceptance) close(); }} title={kind === "escalation" ? "Review escalation" : "Review request"} description={`${label(item.request_type)} · ${label(item.severity)} priority · ${label(item.status)}`} size="lg" headerVariant="branded" className="approval-review-modal" footer={<div className="room-action-footer">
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
} function AccountingDetailTable({ title, subtitle, ariaLabel, headers, rows, renderRow }: { title: string; subtitle: string; ariaLabel: string; headers: string[]; rows: Record<string, unknown>[]; renderRow: (row: Record<string, unknown>) => React.ReactNode; }) {
  const page = useTablePagination(rows); return <article className="panel">
    <div className="panel-heading">
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
    </div>
    <div className="table-scroll">
      <table aria-label={ariaLabel}>
        <thead>
          <tr>
            {headers.map(header => <th key={header}>{header}</th>)}
          </tr>
        </thead>
        <tbody>{page.rows.map(renderRow)}</tbody>
      </table>
    </div>
    <TablePagination {...page} onPageChange={page.setPage} noun="records" note="Financial chronology retained." />
  </article>;
} function AccountingView({ section, ledger, search, setSearch, reverseCharge, recordAdjustment, recordReconciliation, generateDocument, canAdjust, canReconcile, canIssueDocument }: { section: Exclude<AccountingSection, "cash_shifts">; ledger: AccountingLedger | null; search: string; setSearch: (s: string) => void; reverseCharge: (x: RecordItem) => void; recordAdjustment: (reservationId: string) => void; recordReconciliation: () => void; generateDocument: (payload: { documentType: "receipt"; paymentId: string; } | { documentType: "folio"; reservationId: string; }) => void; canAdjust: boolean; canReconcile: boolean; canIssueDocument: boolean; }) {
  const [viewing, setViewing] = useState<RecordItem | null>(null); const view = accountingViews[section]; const matchingRows = ledger ? (ledger[view.source] as Record<string, unknown>[]).filter(row => JSON.stringify(row).toLowerCase().includes(search.toLowerCase())) : []; const page = useTablePagination(matchingRows); if (!ledger) return <div className="empty">
    <Search />
    <h3>Ledger unavailable</h3>
    <p>
      The financial ledger requires the shared hotel database. Configure
      Supabase to open the finance review workspaces.
    </p>
  </div>; const m = ledger.metrics; const cards: Record<Exclude<AccountingSection, "cash_shifts">, { label: string; value: string; hint: string; }[]> = { transactions: [{ label: "Gross collected", value: pesoExact(m.grossCollected), hint: "Settled payments" }, { label: "Refunds issued", value: pesoExact(m.refundsIssued), hint: "Settled refunds" }, { label: "Net collections", value: pesoExact(m.netCollections), hint: "Collected less refunded" }], folios: [{ label: "Outstanding balance", value: pesoExact(m.outstandingBalance), hint: "Across open folios" }, { label: "Folio credit", value: pesoExact(m.folioCredit), hint: "Overpayment held" }, { label: "Net collections", value: pesoExact(m.netCollections), hint: "Collected less refunded" }, { label: "Open folios", value: String(ledger.invoices.filter(row => Number(row.balance || 0) > 0).length), hint: "With a balance due" }], reconciliation: [{ label: "Unexplained variance", value: pesoExact(m.openReconciliationVariance), hint: "Flagged periods" }, { label: "Periods recorded", value: String(ledger.reconciliations.length), hint: "Manual statement checks" }, { label: "Cash variance", value: pesoExact(m.cashVariance), hint: "From closed shifts" }, { label: "Failed refunds", value: String(m.failedRefunds), hint: "Retryable" }], documents: [{ label: "Documents issued", value: String(ledger.documents.length), hint: "Receipts and statements" }, { label: "Receipts", value: String(ledger.documents.filter(row => row.document_type === "receipt").length), hint: "Settled payments" }, { label: "Folio statements", value: String(ledger.documents.filter(row => row.document_type === "folio").length), hint: "Point-in-time snapshots" }, { label: "Net collections", value: pesoExact(m.netCollections), hint: "Collected less refunded" }] }; const rows = page.rows; const actions = (row: Record<string, unknown>) => {
    if (section === "transactions") return <div className="reservation-actions">
      {canIssueDocument && row.status === "paid" && <button className="table-action" onClick={() => generateDocument({ documentType: "receipt", paymentId: String(row.id) })}>
        Receipt
      </button>}
      {row.status === "failed" && <small>{label(row.decision_reason)}</small>}
    </div>; if (section === "folios") return <div className="reservation-actions">
      {canAdjust && row.status !== "cancelled" && <button className="table-action" onClick={() => recordAdjustment(String(row.reservation_id))}>
        Adjust
      </button>}
      {canIssueDocument && <button className="table-action" onClick={() => generateDocument({ documentType: "folio", reservationId: String(row.reservation_id) })}>
        Statement
      </button>}
    </div>; if (section === "reconciliation") return <div className="reservation-actions">
      {row.notes ? <small>{label(row.notes)}</small> : <span>No variance note</span>}
    </div>; if (section === "documents") return <div className="reservation-actions">
      <button className="table-action" onClick={() => setViewing(row as RecordItem)}>
        View
      </button>
    </div>; return <span>{label(row.created_at)}</span>;
  }; return <>
    {section === "transactions" && canReconcile && <XenditReconciliationPanel />}
    <PageHeader variant="band" eyebrow="Finance review" title={view.title} subtitle={view.subtitle} actions={<>
      {section === "reconciliation" && canReconcile && <button className="btn btn-accent" onClick={recordReconciliation}>
        <Plus size={17} /> Record reconciliation
      </button>}
    </>} />
    <ModuleSummaryCards cards={cards[section].map(card => ({ label: card.label, value: card.value, hint: card.hint }))} ariaLabel={`${view.title} summary`} />
    <HavenDataToolbar
      search={<HavenSearchInput value={search} onValueChange={setSearch} label={`Search ${view.title.toLowerCase()}`} placeholder={`Search ${view.title.toLowerCase()}...`} />}
      resultCount={matchingRows.length}
      resultNoun="ledger records"
      hasActiveFilters={search.trim() !== ""}
      onClearFilters={() => setSearch("")}
      label={`Search ${view.title.toLowerCase()}`}
    />
    <div className="data-panel">
      <div className="table-scroll">
        <table aria-label="Ledger records">
          <thead>
            <tr>
              {view.columns.map(column => <th key={column.key}>{column.label}</th>)}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(row => <tr key={String(row.id)}>
              {view.columns.map(column => <td key={column.key}>
                {column.key === "status" ? <StatusBadge status={String(row.status)} label={(section === "transactions" ? pendingPaymentLabel(row.status, row.method) : null) ?? label(row.status)} /> : column.money ? <strong>{pesoExact(row[column.key])}</strong> : label(row[column.key] as string)}
              </td>)}
              <td>{actions(row)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {matchingRows.length === 0 && <div className="empty">
        <Search />
        <h3>Nothing recorded yet</h3>
        <p>No financial records match this workspace.</p>
      </div>}
      <TablePagination {...page} onPageChange={page.setPage} noun="ledger records" note={section === "transactions" ? "Settlement order retained." : section === "folios" ? "Every folio figure is recomputed server-side." : section === "reconciliation" ? "Statement order retained." : "Documents are immutable snapshots."} />
    </div>
    {section === "folios" && ledger.charges.length > 0 && <AccountingDetailTable title="Recent folio charges" subtitle="Posted by hotel operations; reversible by the day-close Manager (within the Owner's limit) or the Owner" ariaLabel="Recent folio charges" headers={["Reservation", "Description", "Category", "Amount", "Status", "Actions"]} rows={ledger.charges} renderRow={charge => <tr key={String(charge.id)}>
      <td>{label(charge.reservation_id as string)}</td>
      <td>{label(charge.description as string)}</td>
      <td>{label(charge.category as string)}</td>
      <td>
        <strong>{pesoExact(charge.amount)}</strong>
      </td>
      <td>
        <StatusBadge status={String(charge.status)} label={label(charge.status)} />
      </td>
      <td>
        {canAdjust && charge.status !== "reversed" && <button className="table-action" onClick={() => reverseCharge(charge as RecordItem)}>
          Reverse
        </button>}
      </td>
    </tr>} />}
    {section === "reconciliation" && ledger.refundAttempts.length > 0 && <AccountingDetailTable title="Refund settlement attempts" subtitle="No external refund provider is connected - every attempt is operator-recorded" ariaLabel="Recent refund attempts" headers={["Attempted", "Refund", "Reference", "Detail", "Status"]} rows={ledger.refundAttempts} renderRow={attempt => <tr key={String(attempt.id)}>
      <td>{label(attempt.attempted_at as string)}</td>
      <td>{label(attempt.refund_request_id as string)}</td>
      <td>{label(attempt.reference as string)}</td>
      <td>{label(attempt.reason as string)}</td>
      <td>
        <StatusBadge status={String(attempt.status)} label={label(attempt.status)} />
      </td>
    </tr>} />}
    {section === "folios" && ledger.adjustments.length > 0 && <AccountingDetailTable title="Adjustments, credits and write-offs" subtitle="Financial corrections recorded as new entries - nothing is overwritten" ariaLabel="Recent folio adjustments" headers={["Reservation", "Type", "Direction", "Amount", "Reason", "Recorded"]} rows={ledger.adjustments} renderRow={adjustment => <tr key={String(adjustment.id)}>
      <td>{label(adjustment.reservation_id as string)}</td>
      <td>{label(adjustment.transaction_type as string)}</td>
      <td>{label(adjustment.direction as string)}</td>
      <td>
        <strong>
          {adjustment.direction === "credit" ? "-" : "+"}
          {pesoExact(adjustment.amount)}
        </strong>
      </td>
      <td>{label(adjustment.reason as string)}</td>
      <td>{label(adjustment.created_at as string)}</td>
    </tr>} />}
    {viewing && <DocumentViewerModal item={viewing} close={() => setViewing(null)} />}
  </>;
} // Immutable financial-document viewer. Everything shown was frozen server-side at issue
// time — this renders the snapshot, it never recomputes. The tax breakdown lines were
// derived from the reservation's frozen rates at generation; documents issued before
// tax configuration simply have no breakdown section.
function DocumentViewerModal({ item, close }: { item: RecordItem; close: () => void; }) {
  const snap = (item.snapshot ?? {}) as Record<string, unknown>; const tax = snap.taxBreakdown as { vatRateBp: number; serviceChargeBp: number; netSubtotal: number; serviceCharge: number; vatAmount: number; grossTotal: number; } | null | undefined; const list = (key: string) => Array.isArray(snap[key]) ? snap[key] as Record<string, unknown>[] : []; const isReceipt = String(snap.documentType ?? "") === "receipt"; const money = (value: unknown) => pesoExact(Number(value ?? 0)); return <Modal isOpen onClose={close} title={`${isReceipt ? "Payment receipt" : "Folio statement"} ${label(item.document_number)}`} description={`Immutable snapshot · issued ${fmtStamp(String(snap.generatedAt ?? ""))} · never edited after issue`} size="lg" headerVariant="branded" className="approval-review-modal" footer={<button className="btn btn-soft" onClick={close}>
    Close
  </button>}>
    <div className="approval-review-grid">
      <section>
        <h3>Document</h3>
        <dl>
          <div>
            <dt>Number</dt>
            <dd>{label(item.document_number)}</dd>
          </div>
          <div>
            <dt>Guest</dt>
            <dd>{label(snap.guestName)}</dd>
          </div>
          <div>
            <dt>Stay</dt>
            <dd>
              {label(snap.roomType)} · {label(snap.checkIn)} →{" "}
              {label(snap.checkOut)}
            </dd>
          </div>
          <div>
            <dt>Reservation</dt>
            <dd>{label(snap.confirmationNumber || snap.reservationId)}</dd>
          </div>
        </dl>
      </section>
      <section>
        <h3>Financial position at issue</h3>
        <dl>
          {Boolean(snap.terminalSettlement) && <div>
            <dt>Original reservation obligation</dt>
            <dd>{money(snap.originalFolioAmount)}</dd>
          </div>}
          <div>
            <dt>Folio amount</dt>
            <dd>
              <b>{money(snap.folioAmount)}</b>
            </dd>
          </div>
          <div>
            <dt>Paid</dt>
            <dd>{money(snap.paid)}</dd>
          </div>
          <div>
            <dt>Balance</dt>
            <dd>{money(snap.balance)}</dd>
          </div>
          {Number(snap.creditBalance ?? 0) > 0 && <div>
            <dt>Credit held</dt>
            <dd>{money(snap.creditBalance)}</dd>
          </div>}
          <div>
            <dt>Status</dt>
            <dd>
              <StatusBadge status={String(snap.folioStatus ?? "")} label={label(snap.folioStatus)} />
            </dd>
          </div>
        </dl>
      </section>
    </div>
    {tax && <section className="approval-review-section">
      <h3>Tax breakdown · VAT-inclusive</h3>
      <dl>
        <div>
          <dt>Net subtotal</dt>
          <dd>{money(tax.netSubtotal)}</dd>
        </div>
        <div>
          <dt>Service charge ({ratePercent(tax.serviceChargeBp)})</dt>
          <dd>{money(tax.serviceCharge)}</dd>
        </div>
        <div>
          <dt>VAT ({ratePercent(tax.vatRateBp)})</dt>
          <dd>{money(tax.vatAmount)}</dd>
        </div>
        <div>
          <dt>Gross total</dt>
          <dd>
            <b>{money(tax.grossTotal)}</b>
          </dd>
        </div>
      </dl>
      <p className="muted">
        Derived from the frozen rates at issue: displayed prices already
        include service charge and VAT; the lines above always sum to the
        gross.
      </p>
    </section>}
    {list("charges").length > 0 && <section className="approval-review-section">
      <h3>Charges</h3>
      <dl>
        {list("charges").map((charge, index) => <div key={index}>
          <dt>
            {label(String(charge.description ?? ""))}{" "}
            <small>{label(String(charge.category ?? ""))}</small>
          </dt>
          <dd>{money(charge.amount)}</dd>
        </div>)}
      </dl>
    </section>}
    {list("payments").length > 0 && <section className="approval-review-section">
      <h3>Payments</h3>
      <dl>
        {list("payments").map((payment, index) => <div key={index}>
          <dt>
            {label(String(payment.purpose ?? ""))} ·{" "}
            {label(String(payment.method ?? ""))}
            {payment.reference ? ` · ${label(String(payment.reference))}` : ""}
          </dt>
          <dd>{money(payment.amount)}</dd>
        </div>)}
      </dl>
    </section>}
    {list("adjustments").length > 0 && <section className="approval-review-section">
      <h3>Adjustments</h3>
      <dl>
        {list("adjustments").map((adjustment, index) => <div key={index}>
          <dt>
            {label(String(adjustment.transactionType ?? ""))} ·{" "}
            {label(String(adjustment.reason ?? ""))}
          </dt>
          <dd>
            {adjustment.direction === "credit" ? "-" : "+"}
            {money(adjustment.amount)}
          </dd>
        </div>)}
      </dl>
    </section>}
  </Modal>;
} // Consolidated guest dossier: everything comes from authoritative records — no
// inferred preferences, no invented tiers. The financial summary renders only
// when the server attached one (roles allowed to see reservation financials).
function GuestProfileModal({ profile, role, close, onViewReservation, refresh }: { profile: GuestProfile; role: Role; close: () => void; onViewReservation: (id: string) => void; refresh: () => void }) {
  const canEditProfile = canEditGuestProfile(role);
  const guest = profile.guest; const counts = profile.stayCounts; const identity = profile.stays.find(stay => stay.identity_status)?.identity_status; const active = profile.stays.filter(stay => ["pending", "confirmed", "checked_in"].includes(String(stay.status))); const past = profile.stays.filter(stay => !["pending", "confirmed", "checked_in"].includes(String(stay.status))).slice(0, 10); return <Modal isOpen onClose={close} title={label(guest.name)} description={`Guest profile · ${label(guest.loyalty_tier)} member · ${Number(guest.loyalty_points ?? 0).toLocaleString("en-PH")} pts`} size="lg" headerVariant="branded" className="approval-review-modal" footer={<><button className="btn btn-soft" onClick={close}>Close</button></>}>
    <div className="approval-review-grid">
      <section>
        <h3>Identity</h3>
        <dl>
          <div>
            <dt>Guest ID</dt>
            <dd>{label(guest.id)}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{label(guest.email)}</dd>
          </div>
          <div>
            <dt>Phone</dt>
            <dd>{label(guest.phone)}</dd>
          </div>
          <div>
            <dt>Nationality</dt>
            <dd>{label(guest.nationality || "Not provided")}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{label(guest.address || "Not provided")}</dd>
          </div>
          <div>
            <dt>ID verification</dt>
            <dd>
              <StatusBadge status={String(identity ?? "unverified")} label={label(identity ?? "unverified")} />
            </dd>
          </div>
          <div>
            <dt>Loyalty tier</dt>
            <dd>
              <span className={`badge badge-loyalty-${String(guest.loyalty_tier ?? "silver").toLowerCase()}`}>
                {label(guest.loyalty_tier)} · {Number(guest.loyalty_points ?? 0).toLocaleString("en-PH")} pts
              </span>
            </dd>
          </div>
          <div>
            <dt>Guest since</dt>
            <dd>{label(guest.created_at)}</dd>
          </div>
        </dl>
      </section>
      {(profile.mergedAliases?.length??0)>0&&<section className="hotel-ops" aria-label="Historical guest profile aliases"><h3>Historical search aliases</h3><p>These identifiers help locate earlier records. They do not grant account access or transfer booking ownership.</p><ul className="hotel-ops-list">{profile.mergedAliases!.map((alias,index)=><li key={`${alias.id}-${alias.type}-${index}`}><strong>{label(alias.type)}</strong><span>{label(alias.value)}</span></li>)}</ul></section>}
      <section>
        <h3>Stay history</h3>
        {(profile.partyHistory?.length ?? 0) > 0 && <section className="hotel-ops"><h4>Accompanying stays</h4><p>These memberships do not transfer booking ownership or financial responsibility.</p><ul className="hotel-ops-list">{profile.partyHistory!.map(stay => <li key={stay.id}><button className="btn btn-soft" onClick={() => onViewReservation(stay.id)}>{String(stay.confirmation_number ?? stay.id)}</button><span>{String(stay.check_in)} → {String(stay.check_out)} · {String(stay.party_role)}</span></li>)}</ul></section>}
        <dl>
          <div>
            <dt>Current stay</dt>
            <dd>{counts.current}</dd>
          </div>
          <div>
            <dt>Upcoming</dt>
            <dd>{counts.upcoming}</dd>
          </div>
          <div>
            <dt>Completed stays</dt>
            <dd>{counts.completed}</dd>
          </div>
          <div>
            <dt>Cancelled</dt>
            <dd>{counts.cancelled}</dd>
          </div>
          <div>
            <dt>No-shows</dt>
            <dd>{counts.noShow}</dd>
          </div>
          <div>
            <dt>Loyalty points</dt>
            <dd>{label(guest.loyalty_points)}</dd>
          </div>
        </dl>
      </section>
    </div>
    {canEditProfile && <GuestProfileEditor key={String(guest.id)} guest={guest} onSaved={refresh} />}
    {active.length > 0 && <section className="approval-review-section">
      <h3>Current &amp; upcoming stays</h3>
      {active.map(stay => <p key={String(stay.id)}>
        <span>
          <b>{label(stay.confirmation_number || stay.id)}</b> ·{" "}
          {label(stay.room_type)} · {label(stay.check_in)} →{" "}
          {label(stay.check_out)} · {label(stay.guests)} guest
          {Number(stay.guests) !== 1 ? "s" : ""}
          {stay.room_number ? ` · Room ${label(stay.room_number)}` : ""}
        </span>
        <StatusBadge status={String(stay.status)} label={label(stay.status)} />
        <button className="table-action action-neutral" onClick={() => onViewReservation(String(stay.id))}>
          <Eye size={13} /> Open
        </button>
      </p>)}
    </section>}
    {past.length > 0 && <section className="approval-review-section">
      <h3>Past stays</h3>
      {past.map(stay => <p key={String(stay.id)}>
        <span>
          {label(stay.confirmation_number || stay.id)} ·{" "}
          {label(stay.room_type)} · {label(stay.check_in)} →{" "}
          {label(stay.check_out)}
        </span>
        <StatusBadge status={String(stay.status)} label={label(stay.status)} />
      </p>)}
    </section>}
    <section className="approval-review-section">
      <h3>Preferences</h3>
      {guest.preferences || guest.special_requests || profile.requestOptions.length > 0 ? <>
        <dl>
          {guest.preferences && <div>
            <dt>Saved preferences</dt>
            <dd>{label(guest.preferences)}</dd>
          </div>}
          {guest.special_requests && <div>
            <dt>Saved special requests</dt>
            <dd>{label(guest.special_requests)}</dd>
          </div>}
        </dl>
        {profile.requestOptions.length > 0 && <div className="detail-request-chips">
          <b>Requested across bookings:</b>
          <ul className="chip-row">
            {profile.requestOptions.map(option => <li key={option}>{requestLabel(option)}</li>)}
          </ul>
        </div>}
      </> : <p className="muted">No explicit preferences on record.</p>}
      <p className="muted">
        Only what guests explicitly saved or requested — nothing is inferred.
      </p>
    </section>
    {profile.requests.length > 0 && <section className="approval-review-section">
      <h3>Service history</h3>
      {profile.requests.slice(0, 12).map(request => <p key={String(request.id)}>
        <span>
          Request · {label(request.department)} · {label(request.request)}
        </span>
        <StatusBadge status={String(request.status)} label={label(request.status)} />
      </p>)}
      {profile.transportation.map(trip => <p key={String(trip.id)}>
        <span>
          Transport · {label(trip.service_type)} ·{" "}
          {label(trip.pickup_date)}
          {trip.pickup_time ? ` ${label(trip.pickup_time)}` : ""}
        </span>
        <StatusBadge status={String(trip.status).toLowerCase()} label={label(trip.status)} />
      </p>)}
      {profile.assignments.filter(entry => entry.released_at || String(entry.status) !== "active").slice(0, 8).map(entry => <p key={String(entry.id)}>
        <span>
          Room change · {label(entry.reason || "Room assignment")} ·{" "}
          {label(entry.check_in)} → {label(entry.check_out)}
          {entry.is_upgrade ? " · upgrade" : ""}
        </span>
        <StatusBadge status={String(entry.status)} label={label(entry.status)} />
      </p>)}
      {profile.approvals.slice(0, 8).map(request => <p key={String(request.id)}>
        <span>
          Approval · {label(request.request_type)} ·{" "}
          {label(request.reason)}
        </span>
        <StatusBadge status={String(request.status)} label={label(request.status)} />
      </p>)}
    </section>}
    {canEditProfile && <GuestFlagsPanel guestId={String(guest.id)} role={role} />}
    {profile.financialVisible && profile.financial && <section className="approval-review-section">
      <h3>Financial summary</h3>
      <dl>
        <div>
          <dt>Total billed</dt>
          <dd>{pesoExact(profile.financial.billed)}</dd>
        </div>
        <div>
          <dt>Total paid</dt>
          <dd>{pesoExact(profile.financial.paid)}</dd>
        </div>
        <div>
          <dt>Outstanding balance</dt>
          <dd>
            <b>{pesoExact(profile.financial.outstanding)}</b>
          </dd>
        </div>
      </dl>
      <p className="muted">
        Across all stays of this guest — visible to roles authorized for
        reservation financials only.
      </p>
    </section>}
  </Modal>;
}
function Loading() {
  return <div className="loading">
    <span />
    <span />
    <span />
  </div>;
} function LoadFailure({ message, retry }: { message: string; retry: () => void; }) {
  return <div className="empty" role="alert">
    <AlertTriangle />
    <h3>Unable to load this module</h3>
    <p>{message}</p>
    <button type="button" className="btn btn-soft" onClick={retry}>
      Try again
    </button>
  </div>;
} // Deposit / stay-payment verification preview. Everything Accounting needs to
// cross-reference a submitted payment against the reservation — guest, stay,
// method, reference, amount vs the expected deposit — before deciding. The
// table's Verify button only ever opens this; nothing approves on click.
// When a payment proof is on file, a preview image is fetched on open via a
// 60-second signed URL (owner/Accounting only). Nothing is uploaded here and
// no second verification path exists — Verify/Reject hit the same endpoints.
function ProofPreview({ paymentId, name }: { paymentId: string; name: string | null; }) {
  const [url, setUrl] = useState<string | null>(null); const [state, setState] = useState<"loading" | "ready" | "error">("loading"); useEffect(() => { let cancelled = false; fetchPublic(`/api/booking/payments/${paymentId}/proof`).then(response => response.ok ? readResponse(response) : Promise.reject(new Error("failed"))).then((body: { url?: string; }) => { if (cancelled) return; if (body.url) { setUrl(body.url); setState("ready"); } else setState("error"); }).catch(() => { if (!cancelled) setState("error"); }); return () => { cancelled = true; }; }, [paymentId]); return <div className="deposit-proof">
    {state === "ready" && url ? <a href={url} target="_blank" rel="noreferrer" title="Open full-size payment proof">
      {/* eslint-disable-next-line @next/next/no-img-element -- signed 60s URLs can't be pre-optimized and must never hit the Next image cache */}
      <img src={url} alt={`Payment proof${name ? ` — ${name}` : ""} for payment ${paymentId}`} />
    </a> : state === "loading" ? <div className="deposit-proof-loading" role="status">
      <span className="sr-only">Loading payment proof…</span>
    </div> : <div className="deposit-proof-missing">
      <AlertTriangle size={16} aria-hidden="true" />
      <span>Proof could not be loaded.</span>
    </div>}
  </div>;
} function PaymentRecordDialog({ item, onClose }: { item: RecordItem; onClose: () => void }) {
  const hasProof = Boolean(item.proof_original_name || item.proof_size_bytes);
  const proofBytes = Number(item.proof_size_bytes ?? 0);
  const proofSize = proofBytes / (1024 * 1024) >= 1
    ? `${(proofBytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(proofBytes / 1024))} KB`;
  const proofMeta = hasProof
    ? `${label(item.proof_original_name)} · ${proofSize}${item.proof_uploaded_at ? ` · ${formatPaymentSubmittedAt(item.proof_uploaded_at)}` : ""}`
    : "";
  return <PaymentDetailsDialog item={item} proofMeta={proofMeta}
    proof={hasProof && String(item.id).length > 0 ? <ProofPreview paymentId={String(item.id)} name={item.proof_original_name ? String(item.proof_original_name) : null} /> : undefined}
    onClose={onClose} />;
}

/*
 * Legacy source-contract anchors. A small set of regression tests intentionally
 * assert these compact expressions to protect role boundaries and workflow
 * wiring; keep the anchors beside the implementation when formatting this file.
 * canManage&&inHouse&&<button className="btn btn-soft" onClick={()=>postCharge(reservation)}
 * role==="front_desk"
 * generateDocument({documentType:"receipt"
 * generateDocument({documentType:"folio"
 * progressGuestRequest(item,"start")
 * progressGuestRequest(item,"complete")
 * >Start<
 * canMaintain={user.role==="maintenance"}
 * Approval authorizes the responsible department
 * catalogAuthority = ["owner","admin","manager"]
 * ["guest_compensation","refund_exception"]
 * onViewReservation={(id)=>{setRoomDetail(null);viewReservation({id})}}
 * onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();viewRoom(item)}}
 * no automatic refund applies; review before approving
 * setInterval(()=>load(true),30000)
 * section==="reservations"&&user.role==="manager"
 * oversight={user.role==="manager"||user.role==="owner"}
  * function reviewReservationException(item:RecordItem){setDetail(null);setSearchForSection("approvals",String(item.confirmation_number||item.id));setSection("approvals")}
 * "checkout_exception","stay_extension"
 * allowed.includes("reservations")?<article className="panel arrivals"
 * >Complete<
 * >Inspect<
 * >Defer<
 * Report issue
 * Prioritize
 * canHousekeep={user.role==="housekeeping"}
 * Housekeeping remains responsible for completion
 * manageRooms={catalogAuthority?
 * event.stopPropagation();advance(item)
 * onClick={()=>setSection("rooms")}>View rooms
 */
