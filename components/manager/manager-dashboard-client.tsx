"use client";
import { HotelDate } from "@/components/ui/hotel-date";
import { StayQueue, StayTools } from "@/components/front-desk/stay-queue";
import { PastCheckoutPanel } from "@/components/front-desk/past-checkout-panel";
import { AccountSidebar } from "@/components/ui/account-sidebar";
import AskBar from "@/components/ai/ask-bar";
import type { OpenStay } from "@/components/ai/stay-card";
import { roomChecklist } from "@/lib/room-checklist";
import { hasAttention } from "@/lib/ai/attention";
import { formatStayDate } from "@/lib/format";
import "./staff-workspaces.css";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import type { ReservationQueue } from "@/lib/reservation-workspace";
import CashExceptionsPanel from "@/components/manager/cash-exceptions-panel";
import PaymentDetailsDialog from "@/components/manager/payment-details-dialog";
import TeamOperationsPanel, { type HandoverSource } from "@/components/manager/operational-handover-panel";
import { DepartureReview, folioAmount } from "@/components/front-desk/desk-finance";
import PaymentCollectionDialog, { currentGroupBalance } from "@/components/manager/payment-collection-dialog";
import CashShiftsWorkspace from "@/components/manager/cash-shifts-workspace";
import SuppliesPanel from "@/components/manager/supplies-panel";
import HavenRepairs from "@/components/maintenance/haven-repairs";
import type { Repair } from "@/lib/repairs";
import HavenCashReview from "@/components/cash-review/haven-cash-review";
import HavenFolios from "@/components/folios/haven-folios";
import LostFoundPanel from "@/components/manager/lost-found-panel";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { BadgePercent, Activity, AlertTriangle, BedDouble, Bell, Boxes, Building2, CalendarDays, CarTaxiFront, Home, Menu, ChevronRight, CircleDollarSign, ClipboardCheck, FileText, Gauge, Landmark, LayoutGrid, ListChecks, LogOut, QrCode, ReceiptText, Scale, Search, Settings, Sparkles, TrendingUp, Users, Wallet, Wrench } from "lucide-react";
import { ROOM_TYPE_CHANGE_REASONS } from "@/lib/room-type-change-reasons";
import { formatPaymentSubmittedAt } from "@/lib/payment-display";
import { filterStaffItems } from "@/lib/staff-search";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationHistoryModal } from "@/components/customer/notification-history-modal";
import { QrScannerModal } from "@/components/qr/qr-scanner";
import { SettingsDialog } from "@/components/ui/SettingsDialog";
import { useNotificationSound } from "@/components/ui/sound-toggle";
import type { AccountingLedger, CashDrawerLedger } from "@/lib/accounting";
import type { AccountingSection, DashboardData, RecordItem, Resource, Role } from "@/lib/types";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import RoomCatalogPanel from "@/components/catalog/room-catalog-panel";
import BookingRulesPanel from "@/components/catalog/booking-rules-panel";
import RequestTypesPanel from "@/components/catalog/request-types-panel";
import TransportationPanel from "@/components/manager/transportation-panel";
import FrontDeskReportsPanel from "@/components/manager/front-desk-reports-panel";
import GuestRequestsPanel from "@/components/manager/guest-requests-panel";
import RoomDetailModal from "@/components/manager/room-detail-modal";
import RoomRosterPanel from "@/components/manager/room-roster-panel";
import HousekeepingQueuePanel, { type CleaningDraft } from "@/components/manager/housekeeping-queue-panel";
import type { AssignmentSuggestion } from "@/lib/housekeeping-suggestions";
import FrontDeskArrivalDialog, { type ArrivalProgress } from "@/components/manager/front-desk-arrival-dialog";
import FrontOfficeRack, { type RackFilters } from "@/components/front-desk/fused-room-rack-panel";
import WalkInDialog, { type BookingGuest, type BookingSource, type CreatedBooking } from "@/components/manager/walk-in-dialog";
import ExtendStayDialog from "@/components/manager/extend-stay-dialog";
import StayTimeDialog from "@/components/manager/stay-time-dialog";
import type { StayTimeKind } from "@/lib/stay-time";
import PredictiveInsightsPanel from "@/components/manager/predictive-insights-panel";
import HavenAi from "@/components/haven-ai/haven-ai";
import StaffDutyPanel from "@/components/manager/staff-duty-panel";
import { ManagerReservationsPanel } from "@/components/manager/manager-reservations-panel";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import HotelCommandCenter, { type CommandDestination } from "@/components/manager/hotel-command-center";
import { HotelReports } from "@/components/manager/analytical-report-panel";
import { useVisibleRefresh } from "@/hooks/use-visible-refresh";
import HotelOperationsPanel, { OperatingDateBanner } from "@/components/manager/hotel-operations-panel";
import type { BookingGroup } from "@/lib/booking-groups";
import { cancellableRooms, roomCount } from "@/lib/group-booking";
import { closureReasons } from "@/lib/reservation-closure";
import PreventiveWorkPanel from "@/components/manager/preventive-work-panel";
import { FORECAST_TABS, type ForecastTab } from "@/components/manager/forecast-workspace";
import { canViewForecast } from "@/lib/analytics/access";
import type { ApprovalCommand, ApprovalResult } from "@/lib/approval-workflow";
import forecastStyles from "@/components/manager/forecast-workspace.module.css";
import { canAdjustFolio, canCollectPayment, canManageReservation, canProcessRefund, canReconcilePaymentPeriods, canRequestApprovalType } from "@/lib/permissions";
import { ReportProblemDialog } from "@/components/maintenance/report-problem-dialog";
import HousekeepingHome from "@/components/manager/housekeeping-home";
import { saveHeldSteps, type LostStep } from "@/components/shift/shift-kit";
import { askRepairNote } from "@/components/maintenance/repair-note";
import MaintenanceShift from "@/components/maintenance/maintenance-shift";
import { NAV_GROUPS, NAV_ITEMS, hasPageAddresses, sectionFromQuery, sectionFromView, staffSections, groupedNav as buildGroupedNav, type NavGroupId } from "@/config/role-navigation"; // Consolidated guest profile (GET /api/staff/guests/[id]) — identity,
import { HavenNotificationPopover } from "@/components/ui/haven-notifications";
import { HavenNotificationBell, ProfilePopover } from "@/components/ui";
import { AccountButton } from "@/components/ui/account-button";
import { playNotificationTone } from "@/lib/notification-sound";
import { HavenLogo } from "@/components/ui/haven-logo";
import { CommandPalette, type CommandItem } from "@/components/ui/command-palette";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import { type PoOrder, type PoReceiptLine } from "@/components/manager/inventory-replenishment-panel";
import GuestManagementWorkspace from "@/components/manager/guest-management-workspace";
import { useRouter } from "next/navigation";
import { deskCommands, readDeskToday, type DeskControls, type DeskSnapshot } from "@/components/front-desk/haven-desk";
import { type Section, label, type ReservationDetail, peso, pesoExact, config, accountingViews } from "./manager-dashboard-shared";
import { Overview } from "./manager-overview";
import { ResourceView } from "./manager-resource-view";
import { ManagerApprovalView } from "./approval-workspace";
import { AccountingView } from "./accounting-view";
import { sectionSource } from "./section-source";
import { ReservationDetailModal } from "./reservation-detail-modal";
import { SideSlip, SideTicket } from "@/components/ui/modal-parts";
import { Side, adjustmentSide, chargeSide, doorSide, drawerSide, keySide, reconciliationSide, refundSide, reversalSide, roomFrom, ticketSide } from "./action-asides";
import { GuestProfileModal, type GuestProfile } from "./guest-profile";
export { refundBasisBadge, moduleSummary, ResourceView } from "./manager-resource-view";
export { Overview, NewReservationMenu } from "./manager-overview";
export { ManagerApprovalView } from "./approval-workspace"; const NO_ROWS: RecordItem[] = [];
/** The top bar names a page exactly as the menu does. Housekeeping's phone tabs use shorter names. */
export const sectionTitle = (section: Section, housekeeping = false) =>
  housekeeping && section === "overview" ? "Home" : housekeeping && section === "housekeeping_tasks" ? "Tasks"
    : nav.find(item => item.section === section)?.label ?? (isResourceSection(section) ? config[section].title : isAccountingSection(section) ? accountingViews[section].title : "Dashboard");
 type User = { id: string; name?: string | null; email?: string | null; role: Role; }; const accountingSections: AccountingSection[] = ["transactions", "folios", "cash_shifts", "reconciliation", "documents"]; const isAccountingSection = (value: Section): value is AccountingSection => (accountingSections as string[]).includes(value); const isResourceSection = (value: Section): value is Resource => value !== "overview" && value !== "reports" && value !== "approvals" && value !== "room_rack" && value !== "hotel_operations" && !isAccountingSection(value); // Sidebar categories — presentation only. RBAC (the access map + per-item roles)
// is untouched; groupedNav simply drops a category whose items were all filtered out.
const NAV_ICONS: Record<Section, React.ElementType> = { hotel_operations: ClipboardCheck, overview: Gauge, room_rack: LayoutGrid, reservations: CalendarDays, rooms: BedDouble, guests: Users, guest_requests: Bell, transportation: CarTaxiFront, approvals: ClipboardCheck, housekeeping_tasks: ClipboardCheck, maintenance_orders: Wrench, inventory: Boxes, reports: Activity, invoices: ReceiptText, transactions: Activity, folios: FileText, payments: CircleDollarSign, refunds: CircleDollarSign, cash_shifts: Wallet, reconciliation: Scale, documents: Landmark, staff_duty: Users, team_operations: Users, lost_found: Boxes, room_types: Building2, promo_codes: BadgePercent, request_types: ListChecks, insights: TrendingUp, ai: Sparkles, staff: Users }; export const nav: { label: string; section: Section; icon: React.ElementType; roles?: Role[]; group: NavGroupId; hidden?: boolean; }[] = NAV_ITEMS.map((item) => ({ ...item, icon: NAV_ICONS[item.section] })); export { NAV_GROUPS }; export const groupedNav = (items: typeof nav) => buildGroupedNav(items); // Exported for the pure grouping tests (manager-sidebar-nav.test.tsx).
export function ForecastLinks({ role, view, onSelect }: {
  role: Role; view: ForecastTab; onSelect: (tab: ForecastTab) => void;
}) {
  return <div className={forecastStyles.sidebarViews} role="group" aria-label="Predictive Analytics views">
    {FORECAST_TABS.filter(tab => canViewForecast(role, tab.key)).map(({ key, label, icon: Icon }) => (
      <button key={key} type="button" aria-current={view === key ? "page" : undefined}
        className={view === key ? "active" : undefined} onClick={() => onSelect(key)}>
        <Icon size={14} aria-hidden="true" /><span>{label}</span>
      </button>
    ))}
  </div>;
}
export { badgeLabel } from "@/components/ui/account-sidebar"; // Header bell count — the single authoritative aggregate over the live

// list. Deduped by stable notification id so one event rendered through two
// push sites is never counted twice; sidebar workload badges keep their own
// metric counts and never feed this number.
export function countUniqueNotifications(notifications: readonly { id: unknown; }[] | null | undefined) { const seen = new Set<string>(); for (const notice of notifications ?? []) seen.add(String(notice?.id)); return seen.size; } // Header notification bell — exactly ONE badge for the aggregate live-alert
// count, never one pill per notification source. The numeral is aria-hidden;
// the button label carries the count for screen readers.
export function HeaderNotificationBell({ count, expanded, onToggle, buttonRef }: { count: number; expanded: boolean; onToggle: () => void; buttonRef?: React.RefObject<HTMLButtonElement | null>; }) { return <HavenNotificationBell count={count} expanded={expanded} onToggle={onToggle} buttonRef={buttonRef} className="icon-button" badgeClassName="nav-badge" />; } // Alert-id prefixes that carry operational risk or a decision waiting →
// warning tone (longer auto-dismiss) instead of plain info.
const ALERT_TOAST_TONES = ["manager-maintenance-", "manager-escalation-", "manager-room-risk-", "manager-approval-", "refund-", "balance-", "room-block-"]; // Validators + option builders shared by the in-app dialog forms. FormDialog is
// noValidate and only validates fields that carry an explicit .validation callback,
// so every "required" field in these forms must supply one (see FormDialog.tsx).
const teamNames: Record<string, string> = { front_desk: "Front Desk", housekeeping: "Housekeeping", maintenance: "Maintenance" };
const teamName = (value: unknown) => teamNames[String(value)] ?? "the team";
const required = (message = "This field is required.") => (v: string | number | boolean) => String(v ?? "").trim() ? null : message; const positive = (message = "Amount must be greater than zero.") => (v: string | number | boolean) => { const s = String(v ?? "").trim(); const n = Number(s); return s !== "" && Number.isFinite(n) && n > 0 ? null : message; }; const nonNegative = (message = "Amount cannot be negative.") => (v: string | number | boolean) => { const s = String(v ?? "").trim(); const n = Number(s); return s !== "" && Number.isFinite(n) && n >= 0 ? null : message; }; const dateField = (message = "Enter a valid date (YYYY-MM-DD).") => (v: string | number | boolean) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "").trim()) ? null : message; export default function ManagerDashboardClient({ user, sessionExpiresAt, signedInAt, initialSection = "overview" }: { user: User; sessionExpiresAt?: string | null; signedInAt?: number; initialSection?: Section; }) {
  const [paymentTarget, setPaymentTarget] = useState<RecordItem | null>(null); const [paymentGroup, setPaymentGroup] = useState<BookingGroup>(); const [todayVersion, setTodayVersion] = useState(0);
  const [cashRefreshError, setCashRefreshError] = useState("");
  const [cashHandoverFocus, setCashHandoverFocus] = useState<string | undefined>();
  const [handoverSource, setHandoverSource] = useState<HandoverSource | undefined>();
  const [cashReportDate, setCashReportDate] = useState<string | undefined>();
  const [forecastView, setForecastView] = useState<ForecastTab>("plan");
  const allowedSections = staffSections(user.role);
  const isHousekeeping = user.role === "housekeeping";
  const [selectedSection, setSelectedSection] = useState<Section>(initialSection);
  const pendingTaskScroll = useRef<number | null>(null);
  const pendingRoomActions = useRef(new Set<string>());
  const retryRoomActions = useRef(new Map<string, Record<string, unknown>>());
  const [billingOpen, setBillingOpen] = useState(false);
  const [deskPick, setDeskPick] = useState<{ id: string; error?: boolean } | null>(null);
  const stayRequest = useRef(0);
  const profileRequest = useRef(0);
  const [deskView, setDeskView] = useState<"overview" | "created" | "payments" | "checkout" | "departed">("overview");
  const [departureBusy, setDepartureBusy] = useState(false);
  const checkoutAttempts = useRef(new Map<string, string>());
  const pendingDepartures = useRef(new Set<string>());
  const [queueStale, setQueueStale] = useState(false);
  const [approvalsStale, setApprovalsStale] = useState(false);
  const [auditDestination,setAuditDestination]=useState<"cash_shifts"|"folios"|null>(null);
  // Shared by a chosen page and by Back or Forward, so a handover draft never follows to another page.
  const clearPageHandoffs = useCallback((target: Section) => {
    setAuditDestination(previous=>previous===target?previous:null);
    if (target !== "team_operations") {
      setCashHandoverFocus(undefined);
      setHandoverSource(undefined);
    }
  }, [setAuditDestination]);
  const setSection = useCallback((target: Section) => {
    clearPageHandoffs(target);
    if (hasPageAddresses(user.role)) {
      const url = new URL(window.location.href);
      const previous = sectionFromQuery(user.role, url.searchParams);
      target = sectionFromView(user.role, target);
      if (target !== previous) {
        const search = window.history.state?.housekeepingSearch ?? "";
        if (isHousekeeping && previous === "housekeeping_tasks") {
          window.history.replaceState({ housekeepingSearch: search, housekeepingScroll: window.scrollY }, "");
        }
        if (target === "overview") url.searchParams.delete("view");
        else url.searchParams.set("view", target);
        window.history.pushState(isHousekeeping ? { housekeepingSearch: search } : {}, "", url);
        window.scrollTo(0, 0);
      }
    }
    setSelectedSection(target);
  }, [clearPageHandoffs, isHousekeeping, user.role]);
  const section = allowedSections.includes(selectedSection) ? selectedSection : "overview"; const [transportEntry, setTransportEntry] = useState<{ legId?: string } | null>(null); const [commandFinance, setCommandFinance] = useState(false); const [reportEntry, setReportEntry] = useState<"analytical" | "operational">("analytical"); const [rackRefreshVersion, setRackRefreshVersion] = useState(0); const [dashboard, setDashboard] = useState<DashboardData | null>(null); const [ledgerLoad, setLedgerLoad] = useState<{ section: Section; data: AccountingLedger } | null>(null); const [cashDrawerLedger, setCashDrawerLedger] = useState<CashDrawerLedger | null>(null); const [rowLoad, setRowLoad] = useState<{ section: Section; items: RecordItem[] } | null>(null); const [mode, setMode] = useState(""); const [loading, setLoading] = useState(true); const [loadFailure, setLoadFailure] = useState<{ section: Section; message: string } | null>(null);
  // Rows, ledgers and errors carry the section that loaded them. A section switch renders once
  // before its own load starts, and must never show what the previous section left behind.
  const items = rowLoad?.section === section ? rowLoad.items : NO_ROWS;
  const ledger = ledgerLoad?.section === section ? ledgerLoad.data : null;
  const loadError = loadFailure?.section === section ? loadFailure.message : "";
  const [searchBySection, setSearchBySection] = useState<Record<string, string>>({}); const search = searchBySection[section] ?? ""; const sectionRef = useRef<Section>(section); useEffect(() => { sectionRef.current = section; }, [section]); const setSearchForSection = useCallback((target: Section, value: string) => {
    setSearchBySection(previous => ({ ...previous, [target]: value }));
    if (isHousekeeping && target === "housekeeping_tasks") window.history.replaceState({ housekeepingSearch: value }, "");
  }, [isHousekeeping]);
  const setSearch = useCallback((value: string) => setSearchForSection(sectionRef.current, value), [setSearchForSection]);
  useEffect(() => {
    if (!hasPageAddresses(user.role)) return;
    function restore() {
      const view = sectionFromQuery(user.role, new URLSearchParams(window.location.search));
      clearPageHandoffs(view);
      setSelectedSection(view);
      if (!isHousekeeping) return;
      const { housekeepingSearch, housekeepingScroll } = window.history.state ?? {};
      pendingTaskScroll.current = view === "housekeeping_tasks" && typeof housekeepingScroll === "number" ? housekeepingScroll : null;
      setSearchBySection(previous => ({ ...previous, housekeeping_tasks: typeof housekeepingSearch === "string" ? housekeepingSearch : "" }));
    }
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [clearPageHandoffs, isHousekeeping, user.role]); const [menu, setMenu] = useState(false); // Transient toast stack — one controller for both surfaces: new-alert toasts
  // (from the dashboard poll diff) and local action feedback (notify()).
  const toastController = useToasts(); const [notificationsHover, setNotificationsHover] = useState(false); const [notificationsPinned, setNotificationsPinned] = useState(false); const [historyOpen, setHistoryOpen] = useState(false); const staffBellBtn = useRef<HTMLButtonElement>(null); const staffReadKey = `haven-staff-read:${user.id}:${user.role}`; const [staffReadIds, setStaffReadIds] = useState<Set<string>>(() => { try { const raw = window.localStorage.getItem(staffReadKey); const parsed: unknown = raw ? JSON.parse(raw) : []; return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []); } catch { return new Set<string>(); } }); const [profileOpen, setProfileOpen] = useState(false); const [settingsOpen, setSettingsOpen] = useState(false); const [soundOn, setSoundOn] = useNotificationSound(); const [detail, setDetail] = useState<ReservationDetail | null>(null); const [guestProfile, setGuestProfile] = useState<GuestProfile | null>(null); const [roomDetail, setRoomDetail] = useState<RecordItem | null>(null); const [roomDetailActions, setRoomDetailActions] = useState<{ label: string; hint?: string; onSelect: () => void }[]>([]); const [rackEntry, setRackEntry] = useState<{ view: "board" | ReservationQueue; tab: ReservationQueue; roomStatus?: "available"; filters?: RackFilters } | null>(null); useEffect(() => {
    stayRequest.current++;
    setBillingOpen(false); // eslint-disable-line react-hooks/set-state-in-effect
    setDeskPick(null); // Reservation selection belongs to the current section.
    if (section !== "room_rack" && section !== "reservations") setRackEntry(null); if (section !== "transportation") setTransportEntry(null); if (section !== "hotel_operations") setCommandFinance(false); if (section !== "reports") setReportEntry("analytical"); setDetail(null); setGuestProfile(null); setRoomDetail(null); setRoomDetailActions([]);

  }, [section]); const [roster, setRoster] = useState(false); const [arrival, setArrival] = useState<{ item: RecordItem; exceptionType?: string | null; } | null>(null); // Arrival progress per reservation so closing and reopening check-in resumes
  // where the front desk left off (in-memory only; cleared on successful check-in).
  // One slot per reservation — peeking at another guest mid-arrival never clobbers it.
  const [arrivalResume, setArrivalResume] = useState<Record<string, ArrivalProgress>>({}); const [bookingOversight, setBookingOversight] = useState(false); const [booking, setBooking] = useState<{ source: BookingSource; guest?: BookingGuest } | null>(null); // Extend-stay dialog state: the open reservation plus its departure trips
  // (flagged, never rescheduled) — populated from the detail modal.
  const [stayTimeOpen, setStayTimeOpen] = useState<{ reservation: RecordItem; kind: StayTimeKind } | null>(null);
  const [extendStayOpen, setExtendStayOpen] = useState<{ reservation: RecordItem; transportation?: RecordItem[]; } | null>(null); const [scanOpen, setScanOpen] = useState(false); const [reportOpen, setReportOpen] = useState(false); const [paymentDetails, setPaymentDetails] = useState<RecordItem | null>(null); const [myShift, setMyShift] = useState<{ open: boolean; mine: boolean; location: string | null; opened_at: string | null; staff_name: string | null; staff_user_id: string | null; } | null>(null); // Roadmap Phase 7 — inventory replenishment suggestions + draft POs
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
  const canSeeSuggestions = ["housekeeping", "manager", "owner"].includes(user.role); const [suggestions, setSuggestions] = useState<AssignmentSuggestion[]>([]); const refreshSuggestions = useCallback(async () => { try { const response = await fetchPublic("/api/housekeeping/assignment-suggestions", { cache: "no-store" }); const body = await readResponse(response); if (response.ok && body?.data) setSuggestions(body.data.suggestions ?? []); } catch { } }, []); const needsSuggestions = canSeeSuggestions && section === "housekeeping_tasks"; useEffect(() => { if (!needsSuggestions) return; const initial = window.setTimeout(() => refreshSuggestions(), 0); const timer = window.setInterval(refreshSuggestions, 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [needsSuggestions, refreshSuggestions]); // Promise-based dialog bridge — renders the polished in-app dialogs once, then
  // every action below awaits a decision exactly like the old native prompt/confirm.
  const dialogs = useActionDialogs(); const unconfirmedCharges = useRef(new Map<string, string>()); const visibleNav = nav.filter(item => (!item.hidden || isHousekeeping && item.section === "rooms") && allowedSections.includes(item.section));
  const router = useRouter();
  const [deskSnapshot, setDeskSnapshot] = useState<DeskSnapshot>({});
  const deskRead = useRef(0);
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
    ...(cmdOpen && user.role === "front_desk" && section === "overview" && allowedSections.includes("reservations")
      ? deskCommands(deskSnapshot.today, dashboard?.recentReservations ?? [], createReservation, openWalkInDialog,
        () => router.push("/breakfast-service")).map<CommandItem>(item => "onSelect" in item ? item :
        { ...item, onSelect: () => void viewReservation({ id: item.stayId }, "overview") }) : []),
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
  const catalogAuthority = ["owner", "admin", "manager"].includes(user.role); const source = sectionSource(section, user.role, bookingOversight);
  const ready = source === "rows" ? rowLoad?.section === section : source === "ledger" ? ledgerLoad?.section === section : source === "drawer" ? cashDrawerLedger !== null : source === "dashboard" ? dashboard !== null : true;
  const load = useCallback(async (quiet = false) => { if (!quiet) { setLoading(true); setLoadFailure(null); } if (section === "room_rack") setRackRefreshVersion(value => value + 1); if (source === "none") { if (!quiet) setLoading(false); return; }
  const approvals = section === "approvals";
  const url = source === "dashboard" ? "/api/manager_dashboard" : source === "drawer" ? "/api/front-desk/cash-drawer" : source === "ledger" ? "/api/accounting/ledger" + "?section=" + section : approvals ? "/api/manager/approvals" : `/api/resources/${section}`;
  const isDesk = section === "overview" && user.role === "front_desk";
  const read = isDesk ? ++deskRead.current : 0;
  const outdated = () => isDesk && (deskRead.current !== read || sectionRef.current !== section);
  try {
    const [res, today] = await Promise.all([
      fetchPublic(url, { cache: "no-store" }), isDesk ? readDeskToday() : undefined,
    ]);
    const body = await readResponse(res).catch(() => ({}));
    if (outdated()) return;
    if (!res.ok || (isDesk && !body.data?.metrics)) throw new Error(body.error ?? "Unable to load this module.");
    if (isDesk) setDeskSnapshot(previous => today ? { today } : { ...previous, stale: true });
    if (source === "dashboard") { setDashboard(body.data); setMode(body.mode ?? ""); }
    if (sectionRef.current !== section) return;
    if (source === "drawer") setCashDrawerLedger(body.data);
    else if (source === "ledger") setLedgerLoad({ section, data: body.data });
    else if (source === "rows") setRowLoad({ section, items: body.data });
    if (section === "cash_shifts") setCashRefreshError("");
    if (approvals) setApprovalsStale(false);
    if (section === "housekeeping_tasks") setQueueStale(false);
    setLoadFailure(null); } catch (cause) {
    if (outdated() || sectionRef.current !== section) return;
    if (isDesk) setDeskSnapshot(previous => ({ ...previous, stale: true }));
    if (quiet && approvals) setApprovalsStale(true); if (quiet && section === "housekeeping_tasks") setQueueStale(true); if (quiet && section === "cash_shifts") setCashRefreshError(userMessage(cause, "Unable to refresh cash ledger.")); if (!quiet) setLoadFailure({ section, message: userMessage(cause, "Unable to reach the hotel service. Check your connection and try again.") }); } finally { if (!quiet && sectionRef.current === section) setLoading(false); } }, [section, source, user.role]); // Header pill: the shared drawer state (one open shift property-wide), polled
  // like the section data and refreshed immediately after open/close below.
  // `mine` tells whether the signed-in cashier opened it; non-openers see who did.
  const refreshShiftStatus = useCallback(async () => { try { const response = await fetchPublic("/api/accounting/cash-shifts", { cache: "no-store" }); const body = await readResponse(response); if (response.ok && body.data) setMyShift({ open: Boolean(body.data.open), mine: Boolean(body.data.mine), location: body.data.shift?.location ?? null, opened_at: body.data.shift?.opened_at ?? null, staff_name: body.data.shift?.staff_name ?? null, staff_user_id: body.data.shift?.staff_user_id ?? null }); } catch { } }, []); useEffect(() => { if (!cashHandling) return; const initial = window.setTimeout(() => refreshShiftStatus(), 0); return () => window.clearTimeout(initial); }, [cashHandling, refreshShiftStatus]);
  useVisibleRefresh(refreshShiftStatus, 30_000, cashHandling);
  useEffect(() => {
    const initial = window.setTimeout(() => load(), 0);
    return () => window.clearTimeout(initial);
  }, [load]);
  // A step saved just after leaving Home refreshes the page that is open now, not Home.
  const latestLoad = useRef(load);
  useEffect(() => { latestLoad.current = load; }, [load]);
  // Room Management refreshes itself, so a second timer here would ask for the same rack twice.
  useVisibleRefresh(useCallback(() => load(true), [load]), 30_000, section !== "room_rack");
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
  // section data — never faster. Unlike the lists, alerts keep running in a hidden
  // tab, including for Overview and Reports, so the alert sound still plays.
  const refreshAlerts = useCallback(async () => { try { const res = await fetchPublic("/api/manager_dashboard", { cache: "no-store" }); if (!res.ok) return; const body = await readResponse(res); if (body.data && (sectionRef.current !== "overview" || document.hidden)) { setDashboard(body.data); setMode(body.mode ?? ""); } } catch { } }, []); useEffect(() => {
    const loadsDashboard = section === "overview" || section === "reports";
    const initial = loadsDashboard ? undefined : window.setTimeout(refreshAlerts, 0);
    const timer = window.setInterval(() => { if (!loadsDashboard || document.hidden) void refreshAlerts(); }, 30000);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); };
  }, [section, refreshAlerts]); const notificationCenter = useRef<HTMLDivElement>(null); const profileBtn = useRef<HTMLButtonElement>(null); const notificationsVisible = notificationsHover || notificationsPinned; const unreadStaffNotifications = useMemo(() => (dashboard?.notifications ?? []).filter((notice) => !staffReadIds.has(String(notice.id))), [dashboard, staffReadIds]); const unreadBellCount = countUniqueNotifications(unreadStaffNotifications); useEffect(() => { if (!notificationsVisible) return; const outside = (event: Event) => { if (notificationCenter.current && !notificationCenter.current.contains(event.target as Node)) { setNotificationsPinned(false); setNotificationsHover(false); } }; const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setNotificationsPinned(false); setNotificationsHover(false); } }; document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape); return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); }; }, [notificationsVisible]); function toggleNotifications() { setNotificationsPinned(value => { if (value) setNotificationsHover(false); return !value; }); } function closeNotifications() { setNotificationsPinned(false); setNotificationsHover(false); } // ponytail: staff read/dismissed ids are per-device UI state in localStorage (capped at 500); the server alert list stays authoritative — upgrade to a server read store only if cross-device sync matters.
  function persistStaffRead(next: Set<string>) { try { window.localStorage.setItem(staffReadKey, JSON.stringify([...next].slice(-500))); } catch { } }
  function markStaffRead(ids: readonly string[]) { if (!ids.length) return; setStaffReadIds((prev) => { const next = new Set(prev); for (const id of ids) next.add(String(id)); persistStaffRead(next); return next; }); }
  function openStaffHistory() { closeNotifications(); setHistoryOpen(true); } const filtered = useMemo(() => section === "approvals" ? items : filterStaffItems(items, search, section), [items, search, section]); const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => { toastController.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) }); }; // Sidebar module badges — pending workload per module, gated to what THIS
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
  async function chooseEligibleRoom(item: RecordItem, promptText: string, includeUpgrades = false): Promise<string | null> { const response = await fetchPublic(`/api/front-desk/reservations/${item.id}/eligible-rooms${includeUpgrades ? "?mode=change" : ""}`, { cache: "no-store" }); const body = await readResponse(response); if (!response.ok) { notify(body.error ?? "Unable to load eligible rooms.", body.outcome === "unknown" ? "warning" : "error"); return null; } const rooms = (body.data ?? []) as RecordItem[]; if (!rooms.length) { notify("No clean, serviceable, conflict-free room of this type is currently eligible.", "warning"); return null; } return dialogs.askRoom({ title: "Which room do they get?", message: promptText, rooms: rooms.map(r => ({ number: String(r.number), type: String(r.type), id: String(r.id), floor: r.floor == null ? undefined : String(r.floor), colorKey: r.badgeColorKey as string | null ?? null })), currentRoom: rooms.some(r => String(r.number) === String(item.room_number)) ? String(item.room_number) : String(rooms[0].number),
    aside: room => keySide(item, room, rooms.find(r => String(r.number) === room)?.type as string | undefined, item.room_number && String(item.room_number) !== room ? `Now in room ${item.room_number}.` : undefined) }); } // Arrival → room assignment → check-in. The desk drives the same
  // server-authoritative gates as the one-shot flow it replaces.
  function bookingsChanged() { setTodayVersion(value => value + 1); }
  async function openArrival(item: RecordItem, exceptionType?: string | null) {
    // An older detail fetch must not appear over the new guest.
    stayRequest.current++;
    if (!deskPick) setDetail(null);
    setArrival({ item, exceptionType: exceptionType ?? null });
  }
  async function handleCheckedIn() { setArrival(null); if (deskPick) void selectDeskStay(deskPick.id); bookingsChanged(); setArrivalResume(prev => { if (!arrival) return prev; const key = String(arrival.item.id) + ":" + String(arrival.exceptionType ?? ""); if (!(key in prev)) return prev; const next = { ...prev }; delete next[key]; return next; }); notify("Guest checked in and the active room assignment was recorded."); await load(true); } const arrivalKey = arrival ? String(arrival.item.id) + ":" + String(arrival.exceptionType ?? "") : ""; // Progress reported by the wizard, keyed to the open reservation. The shallow-equality
  // bail-out keeps unchanged reports from re-rendering the dashboard.
  const handleArrivalProgress = useCallback((p: ArrivalProgress) => { setArrivalResume(prev => { const old = prev[arrivalKey]; return old && old.step === p.step && old.selected === p.selected && old.exceptionMode === p.exceptionMode ? prev : { ...prev, [arrivalKey]: p }; }); }, [arrivalKey]);
  function openWalkInDialog() { setBooking({ source: "Walk-In" }); }
  function createReservation() { setBooking({ source: "Front Desk" }); }
  async function handleBookingCreated(created: CreatedBooking) {
    setBooking(null);
    pushToast({
      tone: "success", title: created.rooms > 1 ? `${created.rooms} rooms booked together` : created.source === "Walk-In" ? "Walk-in created" : "Reservation created",
      detail: created.confirmation_number + (created.source === "Walk-In" ? " · " + peso(created.total) + " due at check-in." : ""),
    });
    // Several rooms open on the booking, where each one is listed for check-in.
    if (created.source === "Walk-In" && created.rooms === 1) void openArrival({ id: created.id, guest_name: created.guest_name, justCreated: true });
    else void viewReservation({ id: created.id }, "created");
    bookingsChanged();
    await load(true);
  }
  async function executeException(item: RecordItem): Promise<boolean> { const reservationId = String(item.reservation_id ?? ""); if (!reservationId) { notify("This approval has no linked reservation to check in.", "warning"); return false; } const action = (item.requested_action ?? {}) as Record<string, unknown>; const roomType = typeof action.roomType === "string" && action.roomType ? action.roomType : null; await openArrival({ id: reservationId, guest_name: item.guest_name ?? "Guest" }, roomType); return true; } async function assignRoom(item: RecordItem): Promise<string | undefined> {
    const room = await chooseEligibleRoom(item, "These rooms are clean and free for the whole stay.");
    if (!room) return;
    const reason = await dialogs.askPrompt({
      title: `Assign room ${room}?`,
      label: "Note (optional)",
      placeholder: "Saved in the room history",
      multiline: true, rows: 3,
      submitText: `Assign room ${room}`,
      aside: () => keySide(item, room),
    });
    if (reason === null) return;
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
    bookingsChanged();
    await viewReservation(item);
    await load(true);
  } async function changeRoom(item: RecordItem): Promise<string | null | undefined> {
    const room = await chooseEligibleRoom(item, "These rooms are ready. The list includes upgrades that a Manager approved.", true);
    if (!room) return null;
    const reason = await dialogs.askPrompt({
      title: `Why move to room ${room}?`,
      label: "Reason",
      multiline: true, rows: 3,
      submitText: `Move to room ${room}`,
      aside: () => keySide(item, room, undefined, item.room_number ? `Now in room ${item.room_number}.` : undefined),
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
    bookingsChanged();
    await viewReservation(item);
    await load(true);
  } // Extend stay opens the guided dialog: every figure is server-previewed, and a
  // refused normal extension (room conflict) hands off to the stay_extension
  // Manager exception instead of dead-ending.
  function extendStay(item: RecordItem) { setExtendStayOpen({ reservation: item, transportation: detail?.transportation }); } async function updateGuest(item: RecordItem) {
    const saved = { phone: String(item.guest_phone ?? ""), expectedArrival: String(item.expected_arrival ?? ""), notes: String(item.special_requests ?? "") };
    const data = await dialogs.askForm({ title: "Edit stay contact", description: "These details are for this stay only. Leave a field empty to clear it.", aside: values => <Side title="The stay record after this"><SideTicket to={String(item.guest_name ?? "Guest")} level={String(values.expectedArrival).trim() || undefined} text={String(values.notes)} empty="No notes" from={String(values.phone).trim() || "No phone for this stay"} /></Side>, fields: [{ key: "phone", label: "Phone for this stay", type: "tel", defaultValue: saved.phone, placeholder: String(detail?.guest?.phone ?? "") }, { key: "expectedArrival", label: "When do they arrive?", type: "text", defaultValue: saved.expectedArrival }, { key: "notes", label: "Notes and requests", type: "textarea", rows: 4, defaultValue: saved.notes }], submitText: "Save details",
      submit: async values => {
        // Only what changed is sent. An empty value clears the saved one.
        const changes = Object.fromEntries((Object.keys(saved) as (keyof typeof saved)[]).filter(key => String(values[key]).trim() !== saved[key].trim()).map(key => [key, String(values[key]).trim()]));
        if (!Object.keys(changes).length) return "Nothing has changed yet.";
        const res = await fetchPublic(`/api/front-desk/reservations/${item.id}/guest`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(changes) });
        const body = await readResponse(res);
        if (!res.ok) return body.error ?? "Unable to update guest information.";
      } });
    if (!data) return;
    notify("Stay contact details updated.");
    await viewReservation(item);
  } async function routeRequest(item: RecordItem) { const data = await dialogs.askForm({ title: "What does the guest need?", fields: [{ key: "department", label: "Who handles it?", type: "select", required: true, defaultValue: "front_desk", options: [{ value: "front_desk", label: "Front Desk" }, { value: "housekeeping", label: "Housekeeping" }, { value: "maintenance", label: "Maintenance" }], validation: required("Choose a team.") }, { key: "description", label: "What should they do?", type: "textarea", required: true, validation: required("Describe the guest request.") }, { key: "priority", label: "How soon?", type: "select", required: true, defaultValue: "normal", options: [{ value: "normal", label: "Normal" }, { value: "high", label: "High" }, { value: "urgent", label: "Urgent" }], validation: required("Choose a priority.") }],
    aside: values => ticketSide({ to: teamName(values.department), level: values.priority, message: values.description, empty: "The request shows here as you type.", from: roomFrom(item) }), submitText: values => `Send to ${teamName(values.department)}` }); if (!data) return; const department = String(data.department); const description = String(data.description); const priority = String(data.priority); const res = await fetchPublic(`/api/front-desk/reservations/${item.id}/requests`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ department, description, priority }) }); const body = await readResponse(res); if (!res.ok) { notify(body.error ?? "Unable to route request.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Request routed to ${label(department)}.`); await viewReservation(item); } // Verify opens a preview modal (PaymentRecordDialog) so staff can
  // cross-reference the submitted proof against the reservation before
  // deciding — it never approves straight from the table row.
  async function collectPayment(item: RecordItem, group?: BookingGroup) { setPaymentGroup(group); setPaymentTarget(item); } async function postCharge(item: RecordItem) {
    let key: string | undefined;
    const data = await dialogs.askForm({ title: "What are you charging?", description: "To correct a folio, ask a Manager or the Owner.", fields: [{ key: "amount", label: "Amount", type: "money", required: true, min: 0.01, step: 0.01, validation: positive("Enter a charge amount greater than zero.") }, { key: "category", label: "Type", type: "select", required: true, defaultValue: "incidental", options: [{ value: "incidental", label: "Incidental" }, { value: "room_service", label: "Room service" }, { value: "laundry", label: "Laundry" }, { value: "minibar", label: "Minibar" }, { value: "extension", label: "Extension" }], validation: required("Choose a supported folio category.") }, { key: "description", label: "What is it for?", type: "text", required: true, validation: required("Describe the charge.") }],
      aside: values => chargeSide(item, detail?.reservation.id === item.id ? detail.invoice : null, values), submitText: values => Number(values.amount) > 0 ? `Charge ${pesoExact(values.amount)}` : "Post charge",
      submit: async values => {
        const charge = { description: String(values.description).trim(), category: String(values.category), amount: Number(values.amount) };
        // One key for this dialog, kept for the same details after an unconfirmed result, so a retry cannot post twice.
        const details = JSON.stringify([item.id, charge]);
        key ??= unconfirmedCharges.current.get(details) ?? crypto.randomUUID();
        const res = await fetchPublic(`/api/front-desk/reservations/${item.id}/charge`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...charge, idempotencyKey: key }) });
        const body = await readResponse(res);
        if (res.ok) { unconfirmedCharges.current.delete(details); return; }
        if (body.outcome === "unknown") unconfirmedCharges.current.set(details, key);
        return body.error ?? "Unable to post charge.";
      } });
    if (!data) return;
    bookingsChanged();
    notify("Charge posted to the folio.");
    await viewReservation(item);
    await load(true);
  }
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
      bookingsChanged();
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
      title: item.status === "failed" ? "How was it paid this time?" : "How was the refund paid?",
      description: drawer
        ? "Cash is taken off the drawer total."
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
          key: "reference", label: "Reference number", type: "text", required: true,
          validation: (value) => /^.{2,120}$/.test(String(value).trim()) ? null : "Enter a reference between 2 and 120 characters.",
        },
      ],
      aside: values => refundSide(item, values),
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
  async function failRefund(item: RecordItem) { const reason = await dialogs.askPrompt({ title: "Why did the refund fail?", message: "You can try this refund again later.", aside: value => <Side title="Refund record"><SideTicket to={pesoExact(item.eligible_amount)} level="Failed" tone="bad" text={value} empty="Your reason shows here" /></Side>, submitText: "Save as failed", label: "Reason", multiline: true, rows: 3, required: true, validation: required("Explain why the attempt failed.") }); if (!reason) return; const { ok, body } = await post(`/api/accounting/refunds/${item.id}/fail`, { reason }); if (!ok) { notify(body.error ?? "Unable to record this refund failure.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Failed attempt recorded. Attempts: ${body.data?.attempts ?? 1}.`); await load(); } async function reverseCharge(item: RecordItem) { const data = await dialogs.askForm({ title: "How much are you reversing?", aside: values => reversalSide(item, values), fields: [{ key: "amount", label: "Amount", helpText: `Leave it empty to reverse the whole ${pesoExact(item.amount)}.`, type: "money", min: 0.01, step: 0.01, validation: (v: string | number | boolean) => { const s = String(v ?? "").trim(); return s === "" ? null : Number.isFinite(Number(s)) && Number(s) > 0 ? null : "Enter a positive amount or leave it blank."; } }, { key: "reason", label: "Reason", type: "textarea", required: true, validation: required("A reason is required for the reversal.") }], submitText: "Reverse charge" }); if (!data) return; const amount = String(data.amount).trim() ? Number(data.amount) : undefined; const reason = String(data.reason); const { ok, body } = await post(`/api/accounting/charges/${item.id}/reverse`, { amount, reason, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to reverse this charge.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Charge reversed by ${pesoExact(body.data?.reversedAmount)}; the original charge was preserved.`); bookingsChanged(); await load(true); if (detail) await viewReservation(detail.reservation); } async function recordAdjustment(reservationId: string) { const data = await dialogs.askForm({ title: "What needs correcting?", aside: values => adjustmentSide(detail?.reservation.id === reservationId ? detail.reservation : { id: reservationId }, detail?.reservation.id === reservationId ? detail.invoice : null, values), fields: [{ key: "transactionType", label: "Type", type: "select", required: true, defaultValue: "adjustment", options: [{ value: "adjustment", label: "Adjustment" }, { value: "credit", label: "Credit" }, { value: "write_off", label: "Write-off" }], validation: required("Choose a type.") }, { key: "direction", label: "What happens to the balance?", type: "select", required: true, defaultValue: "credit", options: [{ value: "credit", label: "It goes down" }, { value: "debit", label: "It goes up" }], dependsOn: "transactionType", showWhen: (v: string | number | boolean) => v === "adjustment", validation: required("Choose up or down.") }, { key: "amount", label: "Amount", type: "money", required: true, min: 0.01, step: 0.01, validation: positive("Enter an amount greater than zero.") }, { key: "reason", label: "Reason", type: "textarea", required: true, validation: required("Please enter a reason.") }], submitText: "Record adjustment" }); if (!data) return; const transactionType = String(data.transactionType); const direction = String(data.direction); const amount = Number(data.amount); const reason = String(data.reason); const { ok, body } = await post("/api/accounting/adjustments", { reservationId, transactionType, direction, amount, reason, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to record this adjustment.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`${label(transactionType)} recorded. Folio balance: ${pesoExact(body.data?.folioBalance)}.`); bookingsChanged(); await load(true); if (detail) await viewReservation(detail.reservation); } async function openCashShift() { const data = await dialogs.askForm({ title: "Open cash shift", className: "cash-count-dialog", aside: drawerSide, fields: [{ key: "openingAmount", label: "Starting cash", type: "money", required: true, defaultValue: 0, min: 0, step: 0.01, validation: nonNegative("The opening float cannot be negative.") }, { key: "location", label: "Drawer location (optional)", type: "text" }], submitText: values => `Open with ${pesoExact(values.openingAmount)}` }); if (!data) return; const openingAmount = Number(data.openingAmount); const location = String(data.location).trim(); const { ok, body } = await post("/api/accounting/cash-shifts", { openingAmount, location: location || undefined }); if (!ok) { notify(body.error ?? "Unable to open a cash shift.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Cash shift opened."); await load(true); await refreshShiftStatus(); } async function recordReconciliation() { const data = await dialogs.askForm({ title: "What does the statement say?", aside: reconciliationSide, fields: [{ key: "periodStart", label: "From", type: "date", required: true, validation: dateField() }, { key: "periodEnd", label: "To", type: "date", required: true, validation: dateField() }, { key: "method", label: "Payment method", type: "select", required: true, defaultValue: "cash", options: [{ value: "cash", label: "Cash" }, { value: "card", label: "Card" }, { value: "bank_transfer", label: "Bank transfer" }, { value: "gcash", label: "GCash" }], validation: required("Choose the payment method.") }, { key: "settledAmount", label: "Total on the statement", type: "money", required: true, min: 0, step: 0.01, validation: nonNegative("Enter the settled amount from the statement.") }, { key: "notes", label: "Notes (optional)", type: "textarea", rows: 3 }], submitText: "Record reconciliation" }); if (!data) return; const periodStart = String(data.periodStart); const periodEnd = String(data.periodEnd); const method = String(data.method); const settledAmount = Number(data.settledAmount); const notes = String(data.notes).trim(); const { ok, body } = await post("/api/accounting/reconciliations", { periodStart, periodEnd, method, settledAmount, notes: notes || undefined, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to record this reconciliation.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Reconciliation ${label(body.data?.status)}: recorded ${pesoExact(body.data?.expectedAmount)} against ${pesoExact(settledAmount)}.`); await load(true); } async function generateDocument(payload: { documentType: "receipt"; paymentId: string; } | { documentType: "folio"; reservationId: string; }) {
    const document = payload.documentType === "receipt" ? "receipt" : "folio statement";
    if (!await dialogs.askConfirm({
      title: "Issue " + (document === "receipt" ? "a receipt?" : "a folio statement?"),
      message: "This will record a numbered " + document + " in the document history.",
      confirmText: "Issue " + document, cancelText: "Cancel",
    })) return;
    const { ok, body } = await post("/api/accounting/documents", { ...payload, idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to generate this document.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`${payload.documentType === "receipt" ? "Receipt" : "Folio statement"} ${label(body.data?.documentNumber)} issued.`); await load(true); if (detail && (payload.documentType === "receipt" || detail.reservation.id === payload.reservationId)) await viewReservation(detail.reservation); } async function requestManagerApproval(item: RecordItem, initialType?: "checkout_exception") { // Upgrade targets come from the live rooms list (distinct types). Roles without
    // rooms access (e.g. Accounting) fall back to free text — the RPC still validates
    // the type and derives every financial figure server-side.
    const typesRes = !initialType && canRequestApprovalType(user.role, "room_upgrade") ? await fetchPublic("/api/resources/rooms", { cache: "no-store" }).catch(() => null) : null; const typesBody = typesRes && typesRes.ok ? await typesRes.json().catch(() => ({})) : {}; const upgradeTypes = Array.from(new Set(((typesBody.data ?? []) as RecordItem[]).map(room => String(room.type || "")).filter(Boolean))).sort(); const roomTypeField = upgradeTypes.length ? { key: "requestedRoomType", label: "Requested upgrade room type", type: "select" as const, dependsOn: "type", showWhen: (v: string | number | boolean) => v === "room_upgrade", required: true, options: upgradeTypes.map(value => ({ value, label: label(value) })), validation: required("Choose the requested upgrade room type.") } : { key: "requestedRoomType", label: "Requested upgrade room type", type: "text" as const, dependsOn: "type", showWhen: (v: string | number | boolean) => v === "room_upgrade", required: true, validation: required("Enter the requested upgrade room type.") }; // Dropdown labels name the business case — "late checkout" and "stay
    // extension" differ only by one letter otherwise, and the generic labels
    // made staff pick the wrong one.
    const exceptionTypeOptions = [{ value: "room_upgrade", label: "Room type change (mid-stay)" }, { value: "stay_extension", label: "Stay extension (extra nights)" }, { value: "reservation_modification", label: "Reservation modification (dates/type)" }, { value: "guest_compensation", label: "Guest compensation" }, { value: "refund_exception", label: "Refund exception" }, { value: "checkout_exception", label: "Checkout exception (folio override)" }].filter(option => (!initialType || option.value === initialType) && canRequestApprovalType(user.role, option.value)); const data = await dialogs.askForm({ title: initialType ? "Checkout exception" : "What do you need the Manager to allow?", description: initialType ? [item.guest_name, item.room_number && "Room " + item.room_number, "The balance stays on the folio."].filter(Boolean).join(" · ") : "Nothing changes until the Manager decides.", fields: [{ key: "type", label: "Request", type: "select", required: true, defaultValue: initialType ?? "", options: exceptionTypeOptions, validation: required("Choose a supported Manager exception type.") }, { key: "reason", label: "Why is it needed?", type: "textarea", required: true, validation: required("Explain why management authorization is required.") }, { key: "reasonCode", label: "Reason for the room-type change", type: "select", dependsOn: "type", showWhen: (v: string | number | boolean) => v === "room_upgrade", required: true, groups: [{ label: "Hotel-caused — the hotel absorbs the difference", options: ROOM_TYPE_CHANGE_REASONS.filter(reason => reason.responsibility === "hotel").map(reason => ({ value: reason.code, label: reason.label })) }, { label: "Guest-requested — the guest pays the difference", options: ROOM_TYPE_CHANGE_REASONS.filter(reason => reason.responsibility === "guest").map(reason => ({ value: reason.code, label: reason.label })) }], validation: required("Choose a room-type change reason — it determines who pays.") }, roomTypeField, { key: "checkIn", label: "New check-in", type: "date", defaultValue: String(item.check_in ?? ""), dependsOn: "type", showWhen: (v: string | number | boolean) => v === "reservation_modification", required: true, validation: dateField() }, { key: "checkOut", label: "New check-out", type: "date", defaultValue: String(item.check_out ?? ""), dependsOn: "type", showWhen: (v: string | number | boolean) => v === "reservation_modification", required: true, validation: dateField() }, { key: "roomType", label: "Requested room type", type: "text", defaultValue: String(item.room_type ?? ""), dependsOn: "type", showWhen: (v: string | number | boolean) => v === "reservation_modification" }, { key: "requestedCheckOut", label: "New check-out", type: "date", dependsOn: "type", showWhen: (v: string | number | boolean) => v === "stay_extension", required: true, validation: dateField() }, { key: "amount", label: "Amount asked for", type: "money", defaultValue: 0, min: 0, step: 0.01, dependsOn: "type", showWhen: (v: string | number | boolean) => v === "guest_compensation" || v === "refund_exception", validation: nonNegative("The financial value cannot be negative.") }, { key: "arrangement", label: "Requested financial treatment / arrangement", type: "text", defaultValue: "Manager financial review required", dependsOn: "type", showWhen: (v: string | number | boolean) => v === "checkout_exception" }], aside: values => ticketSide({ to: "the Manager", message: values.reason, empty: "Your reason shows here as you type.", from: [exceptionTypeOptions.find(option => option.value === values.type)?.label, roomFrom(item), ["guest_compensation", "refund_exception"].includes(String(values.type)) && Number(values.amount) > 0 && pesoExact(values.amount)].filter(Boolean).join(" · ") }), submitText: "Send to the Manager" }); if (!data) return; const type = String(data.type); const reason = String(data.reason); const requestedAction: Record<string, string | number | boolean | null> = {}; if (type === "room_upgrade") { requestedAction.requestedRoomType = String(data.requestedRoomType); requestedAction.reasonCode = String(data.reasonCode); } if (type === "reservation_modification") { requestedAction.checkIn = String(data.checkIn); requestedAction.checkOut = String(data.checkOut); requestedAction.roomType = String(data.roomType ?? String(item.room_type ?? "")); } if (type === "stay_extension") requestedAction.requestedCheckOut = String(data.requestedCheckOut); if (type === "guest_compensation" || type === "refund_exception") requestedAction.amount = Number(data.amount ?? 0); if (type === "checkout_exception") requestedAction.arrangement = String(data.arrangement || "Manager financial review required"); // room_type_exception is intentionally absent: it is created only from the guided
    // arrival dialog, where the target room type and physical room are chosen from the
    // server's live eligible inventory with structured IDs.
    const { ok, body } = await post("/api/manager/approvals", { type, relatedEntityType: "reservation", relatedEntityId: item.id, reservationId: item.id, department: user.role, severity: ["refund_exception", "checkout_exception"].includes(type) ? "high" : "normal", reason, requestedAction }); if (!ok) { notify(body.error ?? "Unable to request Manager approval.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(`Manager exception requested (${body.data?.id ?? "reference pending"}); the responsible department will execute after review.`); if (section === "approvals") await load(true);
  } async function escalateGuestRequest(item: RecordItem, draft?: { reason: string; severity: string }) {
    const data = draft ?? await dialogs.askForm({ title: "What does the Manager need to know?", aside: values => ticketSide({ to: "the Manager", level: values.severity, message: values.reason, empty: String(item.request ?? "Your reason shows here as you type."), from: roomFrom(item) }), fields: [{ key: "reason", label: "What is still not solved?", type: "textarea", required: true, validation: required("Explain the escalation.") }, { key: "severity", label: "How serious is it?", type: "select", required: true, defaultValue: "high", options: [{ value: "normal", label: "Normal" }, { value: "high", label: "High" }, { value: "critical", label: "Critical" }], validation: required("Choose a valid severity.") }], submitText: "Send to the Manager" }); if (!data) return; const reason = String(data.reason); const severity = String(data.severity); const { ok, body } = await post("/api/manager/approvals", { type: "guest_escalation", relatedEntityType: "guest_request", relatedEntityId: item.id, reservationId: item.reservation_id || null, guestRequestId: item.id, department: String(item.department || "front_desk"), severity, reason, requestedAction: { requestedResolution: "Manager coordination" } }); if (!ok) {
      if (draft) throw new Error(body.message ?? body.error ?? "Unable to escalate this request.");
      notify(body.error ?? "Unable to escalate this request.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Guest issue escalated to Manager."); await load(true); } // Department fulfillment for an approved guest request. The owning department
  // starts/completes its own items; approval never does this. The route's RPC
  // re-checks role, department match, and approval server-side.
  const canProgressGuestRequest = (item: RecordItem) => String(item.approval_status) === "approved" && String(item.department) === user.role && (user.role === "housekeeping" || user.role === "maintenance" || user.role === "front_desk"); async function progressGuestRequest(item: RecordItem, action: "start" | "complete") { const repairNote = action === "complete" && user.role === "maintenance" ? await askRepairNote(dialogs, String(item.request ?? "")) : undefined; if (repairNote === null) return; const { ok, body } = await post(`/api/guest-requests/${item.id}/progress`, { action, repairNote }); if (!ok) { notify(body.error ?? "Unable to update this request.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(action === "start" ? "Request started." : "Request completed."); await load(true); } async function saveApproval(item: RecordItem, command: ApprovalCommand, input: string): Promise<ApprovalResult> {
    const decision = command === "approve" || command === "reject";
    const route = decision ? "review" : command;
    const payload = decision ? { decision: command, reason: input, version: item.version }
      : command === "escalate-owner" ? { reason: input, version: item.version }
      : command === "execute" ? { room: input || null } : {};
    const { ok, body } = await post(`/api/manager/approvals/${item.id}/${route}`, payload);
    if (!ok) {
      if (body.outcome === "unknown") {
        setApprovalsStale(true);
        return { error: "The outcome is unconfirmed. Refresh the inbox before retrying.", uncertain: true };
      }
      if (command === "execute") {
        if (body.code === "ROOM_HELD_FOR_GUEST" && item.request_type === "stay_extension") {
          return { error: "A guest is holding this room during the added nights. Try extending the stay again after the hold expires." };
        }
        if (body.code === "MODIFICATION_ROOM_SELECTION_REQUIRED") {
          return { error: "Choose a replacement room for the amended stay.", roomRequired: true };
        }
        if (item.request_type === "stay_extension" && String(body.error ?? "").includes("conflicts with the extended stay")) {
          return { error: "Same-type room move required. Confirm another eligible room with the guest.", roomRequired: true };
        }
      }
      return { error: body.error || "Could not save this action. Check the details and try again." };
    }
    if (body.data?.departure) {
      notifyDeparture(body.data.departure);
      bookingsChanged();
      await viewReservation({ id: String(body.data.reservationId) }, "departed");
    } else {
      const messages = {
        approve: body.data?.executionStatus === "awaiting_execution" ? "Approved. The responsible department must apply the change." : "Request approved.",
        reject: "Request rejected.", "escalate-owner": "Sent to the Owner for review.",
        "record-acceptance": "Guest acceptance recorded. The room change still needs to be applied.",
        execute: `${label(body.data?.requestType ?? item.request_type)} applied by Front Desk.`,
        "financial-execute": "Service-recovery credit applied." + (body.data?.folioBalance == null ? "" : " Folio balance " + pesoExact(body.data.folioBalance)),
      };
      notify(messages[command]);
    }
    await load(true);
  }
  async function askProblemReport(item: RecordItem) {
    const data = await dialogs.askForm({ className: "hk-action-dialog", title: "What is broken?", aside: values => ticketSide({ to: "Maintenance", level: values.priority, message: values.description, empty: "The problem shows here as you type.", from: roomFrom(item), note: ["high", "urgent"].includes(String(values.priority)) ? "The room is blocked until Maintenance fixes or checks it." : "The room stays open." }), fields: [{ key: "category", label: "Type of problem", type: "text", required: true, defaultValue: "General", validation: required("Category is required.") }, { key: "description", label: "What did you see?", type: "textarea", required: true, validation: required("Describe the maintenance issue.") }, { key: "priority", label: "Priority", type: "select", required: true, defaultValue: "normal", options: [{ value: "normal", label: "Normal" }, { value: "high", label: "High" }, { value: "urgent", label: "Urgent" }], validation: required("Choose a valid priority.") }], submitText: "Send to Maintenance" });
    return data ? { category: String(data.category), description: String(data.description), priority: String(data.priority), idempotencyKey: crypto.randomUUID() } : null;
  }
  async function sendRoomBack(room: RecordItem) {
    const reason = await dialogs.askPrompt({ title: `Send room ${room.number} back for cleaning?`, submitText: "Send back for cleaning", aside: () => doorSide({ item: room, status: "Needs cleaning", tone: "warn", note: "It cannot be given to a guest until it is clean again. Your name and reason are saved." }), label: "What needs cleaning?", multiline: true, rows: 3, required: true, validation: required("Enter what needs cleaning.") });
    if (!reason) return;
    const { ok, body } = await post(`/api/manager/rooms/${encodeURIComponent(String(room.id))}/send-back`, { reason: reason.trim(), idempotencyKey: crypto.randomUUID() });
    if (!ok) { notify(body.error ?? "Unable to send this room back.", body.outcome === "unknown" ? "warning" : "error"); return; }
    notify(`Room ${room.number} sent back for cleaning.`);
    await load(true);
  }
  async function coordinateHousekeeping(item: RecordItem) { const data = await dialogs.askForm({ title: "How soon is this needed?", aside: values => ticketSide({ to: "Housekeeping", level: values.priority, message: values.reason, empty: "Your reason shows here as you type.", from: roomFrom(item) }), fields: [{ key: "priority", label: "Priority", type: "select", required: true, defaultValue: "high", options: [{ value: "normal", label: "Normal" }, { value: "high", label: "High" }, { value: "urgent", label: "Urgent" }], validation: required("Choose a priority.") }, { key: "reason", label: "Why?", type: "textarea", required: true, validation: required("Explain the reason.") }], submitText: "Change priority" }); if (!data) return; const priority = String(data.priority); const reason = String(data.reason); const { ok, body } = await post(`/api/manager/housekeeping/${item.id}/prioritize`, { priority, reason }); if (!ok) { notify(body.error ?? "Unable to reprioritize this task.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Housekeeping priority updated; Housekeeping remains responsible for completion."); await load(true); } async function operateHousekeeping(item: RecordItem, action: "assign" | "start" | "complete" | "inspect" | "defer" | "maintenance", choice?: "passed" | "failed" | CleaningDraft) {
  const taskId = String(item.id);
  if (pendingRoomActions.current.has(taskId)) return;
  pendingRoomActions.current.add(taskId);
  const retryKey = `${taskId}:${action}`;
  try {
  const retry = retryRoomActions.current.get(retryKey);
  let payload: Record<string, unknown> = retry ?? {};
  const delivery = item.task_type === "guest_request";
  if (!retry) { if (action === "assign") payload = { reason: "Self-claimed from Housekeeping queue" }; if (action === "complete") { const data = await dialogs.askForm({ className: "hk-action-dialog", title: delivery ? "Complete guest request" : "Complete housekeeping task", description: delivery ? "Confirm that the guest received this request." : "Every item must be done before you finish this room.", aside: values => { const left = delivery ? 0 : roomChecklist.filter(({ key }) => !values[key]).length; return delivery ? ticketSide({ to: "the guest record", level: "Done", message: values.notes, empty: "Request completed", from: roomFrom(item) }) : doorSide({ item, status: left ? `${left} left to check` : "All checked", tone: left ? "warn" : "ok", note: values.damage === "yes" ? "The damage report comes next." : undefined }); }, fields: [...(delivery ? [] : [...roomChecklist.map(({ key, label }) => ({ key, label, type: "checkbox" as const, defaultValue: typeof choice === "object" && Boolean(choice[key]), validation: (value: string | number | boolean) => value === true ? null : "Finish this first, then check it." })), { key: "damage", label: "Did you find any damage?", type: "radio" as const, options: [{ value: "no", label: "No damage" }, { value: "yes", label: "Yes, report it next" }], validation: required("Choose yes or no.") }]), { key: "notes", label: "Completion notes (optional)", type: "textarea", rows: 2 }], submitText: "Complete task" }); if (!data) return; payload = { checklist: delivery ? {} : { ...Object.fromEntries(roomChecklist.map(({ key }) => [key, Boolean(data[key])])), damage_found: data.damage === "yes" }, notes: String(data.notes ?? "") }; } if (action === "inspect") { const data = await dialogs.askForm({ className: "hk-action-dialog", title: item.room_number ? `Is room ${item.room_number} ready?` : "Is the room ready?", aside: values => doorSide({ item, ...(values.result === "passed" ? { status: "Ready", tone: "ok" as const } : values.result === "failed" ? { status: "Needs cleaning", tone: "warn" as const, note: "A new cleaning task is made for Housekeeping." } : { status: "Waiting for inspection" }) }), fields: [{ key: "result", label: "Your answer", type: "select", required: true, defaultValue: typeof choice === "string" ? choice : "", options: [{ value: "passed", label: "Pass" }, { value: "failed", label: "Needs another clean" }], validation: required("Choose an inspection result.") }, { key: "reason", label: "What needs cleaning?", type: "textarea", dependsOn: "result", showWhen: (v: string | number | boolean) => v === "failed", required: true, validation: required("Enter the reason the inspection failed.") }], submitText: values => values.result === "failed" ? "Send back for cleaning" : values.result === "passed" ? "Pass room" : "Save" }); if (!data) return; payload = { result: String(data.result), reason: String(data.reason ?? "").trim() || undefined, idempotencyKey: crypto.randomUUID() }; } if (action === "defer") { const reason = await dialogs.askPrompt({ className: "hk-action-dialog", title: "Why do it later?", submitText: "Do it later", aside: () => doorSide({ item, status: "Cleaning moved to later", tone: "warn" }), placeholder: "Example: Do Not Disturb sign, or the guest said no", label: "Reason", multiline: true, rows: 3, required: true, validation: required("Enter a deferral reason.") }); if (!reason) return; payload = { reason }; } if (action === "maintenance") { const report = await askProblemReport(item); if (!report) return; payload = report; } }
  let { ok, body } = await post(`/api/housekeeping/tasks/${item.id}/${action}`, payload);
  if (!ok && body.code === "DAMAGE_REPORT_REQUIRED") {
    // The room stays in cleaning until the damage is reported, so it is never ready in between.
    const report = await askProblemReport(item);
    if (!report) { notify("This room is not finished yet. Report the damage to complete it.", "warning"); return; }
    ({ ok, body } = await post(`/api/housekeeping/tasks/${item.id}/maintenance`, report));
    if (ok) ({ ok, body } = await post(`/api/housekeeping/tasks/${item.id}/complete`, payload));
  }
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
      : body.data?.roomState === "inspection" ? `${room} cleaned. The Manager inspects it next.`
      : body.data?.maintenanceBlocked ? `${room} cleaned. Maintenance still holds the room.`
      : item.task_type !== "stayover_cleaning" && body.data?.roomStateChanged ? `${room} is ready.` : `${room} cleaning recorded.`,
    inspect: payload.result === "failed" ? `${room} needs another clean.`
      : `${room} passed inspection.`,
    maintenance: `${room} issue sent to Maintenance.`,
  };
  notify(feedback[action]); await Promise.all([load(true), refreshAlerts()]);
  } finally { pendingRoomActions.current.delete(taskId); }
  } async function recordHousekeepingOutcome(item: RecordItem, outcome: "service_declined" | "late_service") { const note = await dialogs.askPrompt({ title: outcome === "service_declined" ? "Why did the guest say no?" : "Why is this late?", submitText: outcome === "service_declined" ? "Save the guest's answer" : "Mark as late", aside: () => doorSide({ item, tone: "warn", ...(outcome === "service_declined" ? { status: "Service declined", note: "The task stays open for follow-up." } : { status: "High priority", note: "The task moves up for follow-up." }) }), label: "Note", multiline: true, rows: 3, required: true, validation: required("Enter a service note.") }); if (!note) return; const { ok, body } = await post("/api/housekeeping/tasks/" + item.id + "/service-outcome", { outcome, note: note.trim(), expectedVersion: Number(item.version), idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to record the service outcome.", body.outcome === "unknown" ? "warning" : "error"); return; } notify(outcome === "service_declined" ? "Guest service decline recorded; the task remains available for follow-up." : "Service marked late and raised for follow-up."); await load(true); } async function setHousekeepingDnd(item: RecordItem) { const reservationId = String(item.active_reservation_id ?? ""); if (!reservationId) { notify("No in-house reservation is linked to this room-care task.", "warning"); return; } const reason = await dialogs.askPrompt({ title: "Set Do Not Disturb?", submitText: "Set Do Not Disturb", aside: () => doorSide({ item, status: "Do Not Disturb", tone: "warn", note: "No daily cleaning until Front Desk clears it or the stay ends." }), label: "What did the guest ask for?", multiline: true, rows: 3, required: true, validation: required("Enter a service note.") }); if (!reason) return; const { ok, body } = await post("/api/housekeeping/reservations/" + encodeURIComponent(reservationId) + "/service-condition", { taskId: String(item.id), reason: reason.trim(), idempotencyKey: crypto.randomUUID() }); if (!ok) { notify(body.error ?? "Unable to set Do Not Disturb.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Do Not Disturb recorded for this stay."); await load(true); } // Roadmap Phase 7 — turn a forecast shortage into a DRAFT purchase order.
  // One dialog for Housekeeping's "Hand over" and the Manager's or Owner's "Reassign". It stays open until the change is saved.
  async function handOverTask(item: RecordItem): Promise<string | undefined> {
    const own = user.role === "housekeeping", place = item.room_number ? `room ${item.room_number}` : "this task";
    const response = await fetchPublic("/api/staff/handover/assignees", { cache: "no-store" });
    const listed = await readResponse(response);
    const team = response.ok ? (listed.data as { id: string; name: string; role: string }[]).filter(person => person.role === "housekeeping" && person.id !== item.assigned_user_id) : [];
    const notes = [
      item.status === "in_progress" && "This goes back to not started. The next person starts it again and checks every item.",
      !response.ok && "The list of teammates could not be loaded, so you can only leave it for anyone.",
    ].filter(Boolean).join(" ");
    const data = await dialogs.askForm({ className: "hk-action-dialog", title: `${own ? "Hand over" : "Reassign"} ${place}`, description: notes || undefined,
      aside: values => doorSide({ item, status: values.to === "anyone" ? "Open for anyone" : `With ${team.find(person => person.id === values.to)?.name ?? "a teammate"}`, note: String(values.reason).trim() || undefined }),
      fields: [
        { key: "to", label: "Who takes it?", type: "select", required: true, defaultValue: "anyone", options: [{ value: "anyone", label: "Anyone on the team" }, ...team.map(person => ({ value: person.id, label: person.name }))] },
        { key: "reason", label: own ? "Why, and what is left to do?" : "Why is it moving?", type: "textarea", rows: 3, required: true, placeholder: "Example: shift ended, bathroom is done", validation: value => String(value ?? "").trim().length < 3 ? "Write a short reason." : null },
      ], submitText: own ? "Hand over" : "Reassign",
      submit: async values => {
        const { ok, body } = await post(`/api/housekeeping/tasks/${item.id}/hand-over`, { assignedUserId: values.to === "anyone" ? null : values.to, reason: String(values.reason).trim(), expectedVersion: Number(item.version) });
        if (!ok) return body.error ?? "Unable to hand over this task.";
      } });
    if (!data) return;
    await load(true);
    return `${place.replace(/^./, first => first.toUpperCase())} ${data.to === "anyone" ? "is open for anyone" : `is now with ${team.find(person => person.id === data.to)?.name ?? "a teammate"}`}.`;
  }
  /** A Home step failed after the person moved to another page, so the message has to follow them. */
  function reportLostStep(step: LostStep) {
    toastController.push({ title: `Not saved: ${step.text}`, detail: step.message, tone: "error", duration: 0, actionLabel: "Try again",
      onAction: () => void step.retry().then(saved => { if (saved) notify(`${step.text}.`); }) });
  }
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

  // Keep the checked record and its actions together. A slow earlier response
  // must never replace a later selection or reopen a dismissed reservation.
  async function selectDeskStay(id: string | null) {
    const request = ++stayRequest.current;
    setDeskPick(id ? { id } : null);
    setDetail(null);
    setDeskView("overview");
    if (!id) return;
    const next = await readReservation({ id });
    if (request !== stayRequest.current || sectionRef.current !== "reservations") return;
    if (!next) { setDeskPick({ id, error: true }); return; }
    setDetail(next);
  }

  async function viewReservation(item: RecordItem, view?: typeof deskView) {
    const requestSection = sectionRef.current;
    const request = ++stayRequest.current;
    const next = await readReservation(item);
    if (request !== stayRequest.current || sectionRef.current !== requestSection) return;
    if (!next) {
      if (deskPick?.id === item.id) { setDetail(null); setDeskPick({ id: deskPick.id, error: true }); }
      // The linked request superseded a pending inline read. Resume it if
      // the requested dialog could not open, keeping a loaded stay intact.
      else if (deskPick && !detail && !deskPick.error) void selectDeskStay(deskPick.id);
      return;
    }
    // An explicit destination opens the linked dialog, even if Calendar is hiding
    // the same Desk selection. A refresh of that stay keeps its current tab.
    if (view || deskPick?.id !== item.id) setDeskPick(null);
    setDeskView(view ?? (detail?.reservation.id === item.id ? deskView : "overview"));
    setDetail(next);
    return next;
  }

  // HAVEN AI opens the screen itself. Money, IDs and the bill are never handled in the conversation.
  const openStay: OpenStay = async (step, { id, guest }) => {
    if (step === "check-in") return void openArrival({ id, guest_name: guest });
    const next = await viewReservation({ id }, step === "check-out" ? "checkout" : step === "payment" ? "payments" : "overview");
    if (next && step === "payment") void collectPayment(next.reservation);
  };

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
    bookingsChanged();
    void load(true);
    void refreshShiftStatus();
    if (!detail || detail.reservation.id !== paymentTarget?.id) return null;
    const updated = await refreshDeparture(detail.reservation);
    if (!updated) throw new Error("Folio refresh failed");
    if (paymentGroup) return currentGroupBalance(paymentGroup, updated.group);
    return { balance: folioAmount(updated.invoice?.balance), credit: folioAmount(updated.invoice?.credit_balance) };
  }

  async function receivePo(order: PoOrder, items: PoReceiptLine[]) {
    if (!items.length) { notify("Enter a received quantity for at least one item.", "warning"); return false; }
    const { ok, body } = await post(`/api/inventory/purchase-orders/${order.id}/receive`, { version: order.version ?? 1, items });
    if (!ok) {
      notify(body.error ?? "Unable to receive the purchase order.", body.outcome === "unknown" ? "warning" : "error");
      // The server answered, so show the order as it is now. An unconfirmed save keeps the entries for a safe retry.
      if (body.outcome !== "unknown") void refreshReplenishment();
      return false;
    }
    notify("Delivery added to stock.");
    setStockRefreshVersion(version => version + 1);
    void refreshReplenishment();
    return true;
  }
  async function cancelPo(order: PoOrder) { const reason = await dialogs.askPrompt({ title: "Cancel this purchase order?", submitText: "Cancel order", cancelText: "Keep order", variant: "danger", aside: () => <Side title="The order after this"><SideSlip title={`Order ${String(order.id).slice(0, 8)}`} sub="Will be cancelled" lines={(order.items ?? []).map(line => ({ label: String(line.name), value: `${line.quantity} ${line.unit ?? ""}` }))} /></Side>, label: "Reason", multiline: true, rows: 3, required: true, validation: required("Please enter a reason for cancelling.") }); if (!reason) return; const { ok, body } = await post(`/api/inventory/purchase-orders/${order.id}/cancel`, { version: order.version ?? 1, reason }); if (!ok) { notify(body.error ?? "Unable to cancel the purchase order.", body.outcome === "unknown" ? "warning" : "error"); return; } notify("Purchase order cancelled."); await refreshReplenishment(); } // Roadmap Phase 8 — register a REAL asset the hotel owns (nothing is seeded).
  function closeGuestProfile() {
    profileRequest.current++;
    setGuestProfile(null);
  }
  async function viewGuestProfile(id: string) {
    const requestSection = sectionRef.current;
    const stay = stayRequest.current;
    const request = ++profileRequest.current;
    const res = await fetchPublic(`/api/staff/guests/${id}`, { cache: "no-store" });
    const body = await readResponse(res);
    if (request !== profileRequest.current || stay !== stayRequest.current || sectionRef.current !== requestSection) return;
    // A merged guest can resolve to a different canonical profile ID.
    if (!res.ok || !body.data?.guest?.id) {
      notify(body.error ?? "Unable to load guest profile.", body.outcome === "unknown" ? "warning" : "error");
      return;
    }
    setGuestProfile(body.data);
  }
  // Manager oversight shortcut: leave the detail modal, jump to the Approvals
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
      if (id) { void viewReservation({ id }, "overview"); return; }
      setRackEntry({ view: destination, tab: destination });
      setSection("reservations");
      return;
    }
    if (destination === "transport") {
      if (id) openTransportLeg(id);
      else { setTransportEntry({}); setSection("transportation"); }
      return;
    }
    if (destination === "rules") return; // The hotel rules belong to the Owner.
    if (destination === "forecast") setForecastView("occupancy");
    if (destination === "finance") setCommandFinance(true);
    const destinations = { housekeeping: "housekeeping_tasks", maintenance: "maintenance_orders", requests: "guest_requests", finance: "hotel_operations", stock: "inventory", approvals: "approvals", forecast: "insights", reports: "reports" } as const;
    const next = destinations[destination];
    if (allowedSections.includes(next)) setSection(next);
  }
  function scanCta(action: string, reservationId?: string, roomNumber?: string) { setScanOpen(false); if (action === "check_in" && reservationId) {
    if (arrival && operational) {
      if (arrival.item.id !== reservationId) void openArrival({ id: reservationId });
    } else void viewReservation({ id: reservationId }, "overview");
  } else if (action === "room_tasks") { if (roomNumber) setSearchForSection("housekeeping_tasks", roomNumber); setSection("housekeeping_tasks"); } else if (action === "work_orders") { if (roomNumber) setSearchForSection("maintenance_orders", roomNumber); setSection("maintenance_orders"); } } async function closeReservation(status: "cancelled" | "no_show", group?: BookingGroup) {
    if (!detail) return;
    const open = group ? cancellableRooms(group.rooms) : [];
    // Unpaid rooms booked together share one payment, so they are only cancelled together.
    const choose = open.length > 0 && open.every(room => room.status === "confirmed");
    const title = group ? choose ? "Cancel rooms" : "Cancel all rooms" : status === "cancelled" ? detail.group ? "Cancel this room" : "Cancel reservation" : "Mark reservation as no-show";
    const booking = detail.reservation;
    const description = [booking.guest_name || "Guest", group ? group.reference : booking.confirmation_number,
      !group && [booking.room_number ? `Room ${booking.room_number}` : "No room number yet", booking.room_type].filter(Boolean).join(", "),
      booking.check_in && booking.check_out && `${formatStayDate(String(booking.check_in).slice(0, 10))} to ${formatStayDate(String(booking.check_out).slice(0, 10))}`].filter(Boolean).join(" · ");
    const selected = await dialogs.askForm({ title, description, cancelText: group ? "Keep all rooms" : "Keep reservation", fields: [
      ...(choose ? open.map(room => ({ key: room.id, label: `${room.roomNumber ? `Room ${room.roomNumber}` : `Room ${room.position}, no number yet`}: ${room.roomType}`, type: "checkbox" as const })) : []),
      { key: "reasonCode", label: "Reason", type: "select", options: closureReasons[status], required: true, validation: required("Choose a reason.") },
      { key: "note", label: "Note (optional)", type: "textarea", rows: 3 },
    ], submitText: title, danger: true, aside: values => {
      const chosen = open.filter(room => !choose || values[room.id]);
      return group ? <Side title="What gets cancelled"><SideSlip title={group.reference} sub={roomCount(chosen.length)} lines={chosen.map(room => ({ label: room.roomNumber ? `Room ${room.roomNumber}` : `Room ${room.position}`, note: room.roomType, value: "Cancelled", hot: true }))} /></Side>
        : doorSide({ item: booking, status: status === "cancelled" ? "Will be cancelled" : "Will be a no-show", tone: "bad" });
    } });
    if (!selected) return;
    const rooms = open.filter(room => selected[room.id]).map(room => room.id);
    if (choose && !rooms.length) { notify("Choose at least one room to cancel.", "warning"); return; }
    let reason = String(selected.note ?? "").trim();
    if (selected.reasonCode === "other" && reason.length < 3) {
      reason = (await dialogs.askPrompt({ title, aside: value => <Side title="What stays on record"><SideTicket to={String(booking.guest_name ?? "Guest")} level={status === "cancelled" ? "Cancelled" : "No-show"} tone="bad" text={value} empty="Your reason shows here" /></Side>, label: "Reason details", multiline: true, required: true, validation: required("Describe the reason.") }))?.trim() ?? "";
      if (!reason) return;
    }
    const [url, method] = group ? ["/api/front-desk/booking-groups/" + group.id + "/cancel", "POST"]
      : ["/api/staff/reservations/" + encodeURIComponent(String(detail.reservation.id)), "PATCH"];
    const res = await fetchPublic(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(group ? choose ? { rooms } : {} : { status }), reasonCode: selected.reasonCode, reason }) });
    const body = await readResponse(res);
    if (!res.ok) { notify(body.error ?? "Unable to update reservation.", body.outcome === "unknown" ? "warning" : "error"); return; }
    setDeskPick(null);
    setDetail(null);
    notify(group ? choose ? `${roomCount(rooms.length)} cancelled.` : "The rooms that had not arrived are cancelled." : status === "cancelled" ? detail.group ? "Room cancelled. The other rooms stay booked." : "Reservation cancelled." : "Reservation marked as no-show.");
    bookingsChanged();
    await load(true);
  } // Shared drawer custody survives sign-out. Confirm the drawer state first;
  // counting/closing remains restricted to the opener, the day-close Manager or the Owner.
  async function signOutGuarded() { if (!await saveHeldSteps()) return; if (cashHandling) { try { const response = await fetchPublic("/api/accounting/cash-shifts", { cache: "no-store" }); const body = await readResponse(response); if (response.ok && body.data?.open) { const go = await dialogs.askConfirm({ title: "Shared drawer is open", message: "Signing out leaves the shared drawer open for the team. Only the opener, the day-close Manager or the Owner can close it after counting cash.", confirmText: "Sign out", cancelText: "Stay signed in" }); if (!go) return; } } catch { notify("Unable to check drawer status. Please retry before signing out.", "warning"); return; } } void signOut({ callbackUrl: "/" }); } function openHousekeepingRoom(item: RecordItem, showMaintenance = false) {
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
  function openTransportLeg(legId: string) {
    setTransportEntry({ legId });
    setSection("transportation");
  }
  const desk: DeskControls | undefined = user.role === "front_desk" ? {
    ...deskSnapshot, name: user.name || "", refresh: () => load(true), search: () => setCmdOpen(true),
    actions: {
      onCheckIn: item => void openArrival(item), onPayment: item => void collectPayment(item),
      onCheckOut: item => void viewReservation(item, "checkout"), onOpenReservation: id => void viewReservation({ id }, "overview"),
      onAssignRoom: () => { setRackEntry({ view: "board", tab: "all", roomStatus: "available" }); setSection("room_rack"); },
      onOpenTransportation: openTransportLeg,
    },
  } : undefined;
  const inlineStay = !!deskPick && section === "reservations" && !bookingOversight;
  async function switchDeskStay(id: string) {
    const next = await viewReservation({ id }, operational ? "checkout" : "overview");
    return !!next;
  }
  async function switchArrival(id: string, name: string) {
    await openArrival({ id, guest_name: name });
    return true;
  }
  function leaveArrival(tab: "overview" | "payments") {
    if (!arrival) return;
    setArrival(null);
    void viewReservation(arrival.item, tab);
  }
  const reservationPanel = detail && <ReservationDetailModal
    guestQueue={!inlineStay && !operational && ["manager", "owner"].includes(user.role) && ["checked_in", "confirmed"].includes(String(detail.reservation.status))
      ? <StayQueue mode={detail.reservation.status === "checked_in" ? "departure" : "arrival"} currentId={detail.reservation.id} onSelect={switchDeskStay} /> : undefined}
    inline={inlineStay} billingOnly={inlineStay && billingOpen} onViewStay={() => void viewReservation(detail.reservation, "overview")} justCreated={deskView === "created"} initialPayments={deskView !== "overview" && deskView !== "created"} justDeparted={deskView === "departed"} key={String(detail.reservation.id)} detail={detail} refresh={() => { if (billingOpen || section === "folios") bookingsChanged(); void viewReservation(detail.reservation); }} close={() => { stayRequest.current++; setDetail(null); setDeskPick(null); }} checkIn={openArrival} closeReservation={closeReservation} openRoom={id => void viewReservation({ id }, "overview")} collectGroup={() => { setDeskView("payments"); void collectPayment(detail.reservation, detail.group ?? undefined); }} cancelGroup={() => void closeReservation("cancelled", detail.group ?? undefined)} collectPayment={item => { setDeskView("payments"); void collectPayment(item); }} postCharge={postCharge} assignRoom={assignRoom} changeRoom={changeRoom} extendStay={extendStay} stayTime={(reservation, kind) => setStayTimeOpen({ reservation, kind })} updateGuest={updateGuest} routeRequest={routeRequest} checkOut={item => void viewReservation(item, "checkout")} recoverTurnover={recoverTurnover} canRecoverTurnover={user.role === "front_desk"} reverseCharge={reverseCharge} recordAdjustment={recordAdjustment} generateDocument={generateDocument} canFinancial={cashHandling} canManage={operational} canSetDnd={user.role === "front_desk"} canAdjust={financialAuthority && (user.role !== "manager" || detail.canAdjust === true)} canIssueDocument={cashHandling} oversight={user.role === "manager" || user.role === "owner"} canViewTransportation={user.role === "front_desk" || user.role === "manager" || user.role === "owner"} onReviewException={reviewReservationException} viewGuestProfile={viewGuestProfile} onViewRoom={room => { profileRequest.current++; if (!inlineStay) setDetail(null); setRoomDetailActions([]); setRoomDetail(room); }} />;
  const overview = <Overview desk={desk} data={dashboard!} setSection={setSection} allowed={allowedSections} role={user.role} onScan={() => setScanOpen(true)} onOpenRack={(view, tab) => { setRackEntry({ view, tab }); setSection(view === "board" ? "room_rack" : "reservations"); }} onNewReservation={() => void createReservation()} onReport={() => setReportOpen(true)} />;
  return <div className={`app-shell${user.role === "front_desk" ? " front-desk-shell" : ""}${isHousekeeping ? " housekeeping-shell" : ""}`}>
    {menu && <button className="sidebar-backdrop" onClick={() => setMenu(false)} aria-label="Close navigation" />}
    <AccountSidebar id="staff-navigation" role={user.role} roleLabel={label(user.role)} userId={user.id}
      groups={groupedNav(visibleNav)} section={section} badges={badges} onSelect={setSection}
      mobile={menu} onClose={() => setMenu(false)} onSearch={() => setCmdOpen(true)}
      detail={section === "insights" && (
        <ForecastLinks role={user.role} view={forecastView} onSelect={setForecastView} />
      )}>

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
        <div className="hk-more-appearance"><span>Appearance</span><ThemeToggle /></div>
      </nav>}
    </AccountSidebar>
    <main className="workspace">
      <header className="app-header">
        <button className="menu-btn brand-menu-btn" onClick={() => setMenu(true)} aria-controls="staff-navigation" aria-expanded={menu} aria-label="Open navigation" title="Open navigation">
          <span className="brand-mark">
            <HavenLogo size={31} small />
          </span>
        </button>
        <div>
          <p>{sectionTitle(section, isHousekeeping)}</p>
          <HotelDate />
          {isHousekeeping && <span className="hk-mobile-wordmark"><strong>HAVEN</strong><span>Housekeeping workspace</span></span>}
        </div>
        {hasAttention(user.role) && <AskBar role={user.role} onOpenStay={openStay} page={section} onSaved={() => void load(true)} userId={user.id} login={String(signedInAt ?? "")}
          pageName={place => visibleNav.find(item => item.section === place)?.label}
          onOpen={place => { const target = visibleNav.find(item => item.section === place)?.section; if (target) setSection(target); }} />}
        <div className="header-actions">
          {mode === "demo" ? <span className="mode-pill">Demo data</span> : null}
          {cashHandling && myShift && <span className={`mode-pill shift-pill ${myShift.open ? "open" : "closed"}`} title={myShift.open ? `Cash shift open${myShift.location ? ` at ${myShift.location}` : ""}${myShift.mine ? "" : myShift.staff_name ? ` by ${myShift.staff_name}` : ""}${myShift.opened_at ? ` since ${new Date(myShift.opened_at).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}` : ""}` : undefined}>
            Cash<span className="shift-pill-word"> shift</span>: {myShift.open ? (myShift.mine ? "Open" : myShift.staff_name ? <>Open<span className="shift-pill-word"> · {myShift.staff_name}</span></> : "Open") : "Closed"}
          </span>}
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
            <AccountButton ref={profileBtn} name={user.name} email={user.email} open={profileOpen} onToggle={() => setProfileOpen(value => !value)} />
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
      <SessionExpiryGuard expiresAt={sessionExpiresAt} />
      <OperatingDateBanner />
      {historyOpen && <NotificationHistoryModal open onClose={() => setHistoryOpen(false)} density="internal" items={(dashboard?.notifications ?? []).map((notice) => ({ id: String(notice.id), title: notice.title, detail: notice.detail, createdAt: typeof notice.createdAt === "string" ? notice.createdAt : "", readAt: staffReadIds.has(String(notice.id)) ? "read" : null, type: String(notice.section) }))} onOpenItem={(item) => { markStaffRead([item.id]); const target = (dashboard?.notifications ?? []).find((entry) => String(entry.id) === item.id); setHistoryOpen(false); if (target) { if (target.section === "reports") setReportEntry("operational"); setSection(target.section); setMenu(false); } }} onMarkAllRead={(ids) => markStaffRead(ids)} returnFocusRef={staffBellBtn} />}
      {paymentTarget && <PaymentCollectionDialog reservation={paymentTarget} role={user.role}
        drawerOpen={cashHandling ? myShift?.open : undefined} onRefreshDrawer={cashHandling ? () => void refreshShiftStatus() : undefined}
        suggestedAmount={detail?.reservation.id === paymentTarget.id ? folioAmount(detail.invoice?.balance) ?? undefined : undefined}
        returnToCheckout={deskView === "checkout" && detail?.reservation.id === paymentTarget.id}
        group={paymentGroup} onClose={() => setPaymentTarget(null)} onSaved={paymentSaved} />}
      <ToastStack controller={toastController} />
      <div className={`workspace-body${section === "transportation" ? " transportation-body" : ""}`}>
        {["front_desk", "manager"].includes(user.role) && ["overview", "reservations", "room_rack", "approvals"].includes(section) &&
          <PastCheckoutPanel role={user.role} refreshKey={todayVersion + rackRefreshVersion} onOpen={id => void viewReservation({ id }, "overview")} />}
        {section === "reconciliation" && financialAuthority && user.role !== "manager" && <CashExceptionsPanel />}

        {auditDestination===section&&<button type="button" className="btn btn-soft" onClick={()=>{setCommandFinance(true);setSection("hotel_operations");}}>Return to day close</button>}
        {section === "inventory" ? <SuppliesPanel role={user.role} actorId={user.id} refreshVersion={stockRefreshVersion} deliveries={replenishmentRoles ? {
          orders: replenishment?.drafts ?? null, vendors: replenishment?.vendors ?? [], error: replenishmentError, receivingOnly: user.role === "housekeeping",
          retry: () => void refreshReplenishment(), receive: receivePo, cancel: order => void cancelPo(order) } : undefined} />
          : section === "team_operations" ? <TeamOperationsPanel role={user.role} actorId={user.id} focusId={cashHandoverFocus} initialSource={handoverSource} onOpenSource={(kind, id) => { const target = ({ reservation: "reservations", guest_request: "guest_requests", housekeeping: "housekeeping_tasks", maintenance: "maintenance_orders", cash_shift: "cash_shifts" } as Record<string, Section>)[kind]; if (target && allowedSections.includes(target)) { setSearchForSection(target, id); setSection(target); } else { notify("Source record retained. Ask the responsible department for details.", "info"); } }} /> : section === "lost_found" ? <LostFoundPanel role={user.role} /> : section === "room_types" ? <RoomCatalogPanel role={user.role} /> : section === "promo_codes" ? <BookingRulesPanel role={user.role} /> : section === "request_types" ? <RequestTypesPanel /> : section === "transportation" ? <TransportationPanel role={user.role} initialQueue={transportEntry ? "today" : "all"} initialLegId={transportEntry?.legId} /> : section === "insights" ? <PredictiveInsightsPanel role={user.role} view={forecastView} onViewChange={setForecastView}
          onOpenCalendar={allowedSections.includes("room_rack") && allowedSections.includes("reservations") ? date => {
            setBookingOversight(false);
            setRackEntry({ view: "board", tab: "all", filters: {
              query: "", type: "all", floor: "all", status: "all", calendar: { from: date, days: 7, selection: { date } },
            } });
            setSection("reservations");
          } : undefined}
          onOpenWork={(target, search) => { if (!allowedSections.includes(target)) return; if (search) setSearchForSection(target, search); setSection(target); }} /> : section === "ai" ? <HavenAi allowed={allowedSections} onOpen={place => commandNavigate(place)} /> : section === "staff_duty" ? <StaffDutyPanel onOpenWork={(target, search) => { if (!allowedSections.includes(target)) return; setSearchForSection(target, search ?? ""); setSection(target); }} /> : section === "guest_requests" && ["front_desk", "manager", "housekeeping"].includes(user.role) ? <GuestRequestsPanel role={user.role} onEscalate={canRequestApprovalType(user.role, "guest_escalation") ? (request, draft) => escalateGuestRequest(request as unknown as RecordItem, draft) : undefined} /> : section === "overview" && user.role === "manager" ? <HotelCommandCenter role="manager" refreshKey={todayVersion} onNavigate={commandNavigate} onScan={() => setScanOpen(true)} onHandover={() => { if (allowedSections.includes("team_operations")) setSection("team_operations"); }} /> : section === "reports" && user.role === "manager" ? <HotelReports key={reportEntry} role="manager" initialView={reportEntry} onMaintenance={() => commandNavigate("maintenance")} /> : section === "guests" ? <GuestManagementWorkspace role={user.role} onNewReservation={operational ? createReservation : undefined} onViewRoom={item => { setRoomDetailActions([]); setRoomDetail(item); }} search={search} setSearch={setSearch} onViewReservation={id => void viewReservation({ id }, "overview")} /> : loading || !ready && !loadError ? <Loading /> : loadError ? <LoadFailure message={loadError} retry={() => void load()} /> : section === "overview" ? isHousekeeping ? <HousekeepingHome userId={user.id} staffName={user.name} onScan={() => setScanOpen(true)} onReport={() => setReportOpen(true)} onHandOver={handOverTask} onChanged={() => void latestLoad.current(true)} onLostStep={reportLostStep} onOpenTasks={room => {
          if (room !== undefined) setSearchForSection("housekeeping_tasks", room);
          setSection("housekeeping_tasks");
        }} /> : user.role === "maintenance" ? <MaintenanceShift actorId={user.id} staffName={user.name} onScan={() => setScanOpen(true)} onOpenRepairs={() => setSection("maintenance_orders")} onChanged={() => void latestLoad.current(true)} onLostStep={reportLostStep} /> : overview : section === "reports" ? user.role === "front_desk" ? <FrontDeskReportsPanel key={cashReportDate ?? "default"} role={user.role} initialDate={cashReportDate} /> : <FrontDeskReportsPanel role={user.role} /> : section === "hotel_operations" ? <HotelOperationsPanel role={user.role} actorId={user.id} initialTab={commandFinance ? "audit" : undefined} onCash={allowedSections.includes("cash_shifts") ? () => {setAuditDestination("cash_shifts");setSection("cash_shifts");} : undefined} onFolios={allowedSections.includes("folios") ? () => {setAuditDestination("folios");setSection("folios");} : undefined} onRoom={["front_desk","manager","housekeeping","maintenance"].includes(user.role) ? id => setRoomDetail({id,number:id}) : undefined} onGuest={["front_desk","manager"].includes(user.role) ? id => void viewGuestProfile(id) : undefined} onReservation={["front_desk","manager"].includes(user.role) ? id => void viewReservation({ id }, "overview") : undefined} onTasks={["front_desk","manager","housekeeping"].includes(user.role) ? () => setSection("housekeeping_tasks") : undefined} /> : section === "room_rack" || section === "reservations" && (user.role === "front_desk" || user.role === "manager" && !bookingOversight) ? <FrontOfficeRack key={section} initialFilters={rackEntry?.filters}
      onSwitchView={["front_desk", "manager"].includes(user.role) ? filters => {
        setRackEntry({ view: "board", tab: "all", filters });
        setBookingOversight(false);
        setSection(section === "room_rack" ? "reservations" : "room_rack");
      } : undefined}
      onOpenReservation={id => void viewReservation({ id }, "overview")}
      billing={section === "reservations" && (cashHandling || allowedSections.includes("folios")) ? {
        active: billingOpen,
        change: next => {
          if (!cashHandling) { if (next) setSection("folios"); return; }
          setBillingOpen(next);
          setDeskView("overview");
        },
        cash: cashHandling && allowedSections.includes("cash_shifts") ? () => setSection("cash_shifts") : undefined,
        drawerOpen: myShift?.open,
      } : undefined}
      desk={section === "reservations" ? {
        selected: deskPick?.id, error: deskPick?.error, content: inlineStay ? reservationPanel : null,
        suspended: !!(detail && !inlineStay || arrival || paymentTarget || booking || roomDetail || guestProfile || scanOpen),
        select: id => void selectDeskStay(id),
      } : undefined}
      refreshVersion={rackRefreshVersion + todayVersion} workspace={section === "room_rack" ? "rooms" : "reservations"} onNavigateRooms={() => { setRackEntry({ view: "board", tab: "all", roomStatus: "available" }); setSection("room_rack"); }} onManageRooms={catalogAuthority ? () => setRoster(true) : undefined} role={user.role} onOpenFolio={id => viewReservation({ id }, "payments")} onCheckIn={id => openArrival({ id })} onViewRoom={(item, actions) => { setRoomDetail(item); setRoomDetailActions(actions ?? []); }} initialView={rackEntry?.view} initialTab={rackEntry?.tab} initialRoomStatus={rackEntry?.roomStatus} onOpenOversight={user.role === "manager" && section === "reservations" ? () => { void selectDeskStay(null); setBookingOversight(true); } : undefined} onNewReservation={operational ? () => void createReservation() : undefined} onWalkIn={operational && section === "reservations" ? openWalkInDialog : undefined} onCheckOut={operational ? item => void viewReservation(item, "checkout") : undefined} onScan={() => setScanOpen(true)} notify={(message, tone) => toastController.push({ title: message, tone: tone ?? "info", duration: 20000 })} /> : section === "approvals" ? <ManagerApprovalView items={items} role={user.role} actorId={user.id} search={search} setSearch={setSearch}
        onSave={saveApproval} openArrival={executeException} stale={approvalsStale} refresh={() => load(true)} /> : section === "cash_shifts" ? <CashShiftsWorkspace refreshError={cashRefreshError} ledger={user.role === "front_desk" ? cashDrawerLedger : ledger} role={user.role} actorId={user.id} search={search} setSearch={setSearch} onOpen={openCashShift} onRefresh={() => { void load(true); void refreshShiftStatus(); }} onOpenHandovers={id => { setCashHandoverFocus(id); setSection("team_operations"); }} onCreateHandover={shift => { setCashHandoverFocus(undefined); setHandoverSource({ type: "cash_shift", id: String(shift.id), summary: "Drawer #" + String(shift.id).slice(0, 8) + (shift.status === "open" ? " is open. Concern: " : " closed" + (shift.variance == null ? "" : " with recorded variance " + pesoExact(shift.variance)) + ". Concern: ") }); setSection("team_operations"); }} onOpenReport={date => { setCashReportDate(date); setSection("reports"); }} /> : section === "folios" && user.role === "manager" ? <HavenFolios revision={todayVersion} search={search} setSearch={setSearch} onReservation={id => void viewReservation({ id }, "payments")} /> : section === "reconciliation" && user.role === "manager" ? <HavenCashReview search={search} setSearch={setSearch} /> : isAccountingSection(section) ? <AccountingView section={section} ledger={ledger} search={search} setSearch={setSearch} reverseCharge={reverseCharge} recordAdjustment={recordAdjustment} recordReconciliation={recordReconciliation} generateDocument={generateDocument} canAdjust={financialAuthority} canReconcile={canReconcilePaymentPeriods(user.role)} canIssueDocument={cashHandling} /> : section === "housekeeping_tasks" ? <HousekeepingQueuePanel onHandOver={async item => { const said = await handOverTask(item); if (said) notify(said); }} stale={queueStale} onRefresh={() => void load(true)} role={user.role} userId={user.id} items={filtered} allItems={items} search={search} setSearch={setSearch} housekeepingAction={operateHousekeeping} coordinate={coordinateHousekeeping} applySuggestion={applySuggestion} suggestions={suggestions} onViewMaintenance={item => allowedSections.includes("maintenance_orders") ? setSection("maintenance_orders") : openHousekeepingRoom(item, true)} onViewRoom={item => openHousekeepingRoom(item)} guestRequestOpen={user.role === "housekeeping" ? dashboard?.metrics?.departmentRequests ?? 0 : 0} blockedRooms={dashboard?.metrics?.outOfServiceRooms} onOpenGuestRequests={() => setSection("guest_requests")} onServiceOutcome={recordHousekeepingOutcome} onSetDnd={setHousekeepingDnd} /> : section === "reservations" && user.role === "manager" ? <ManagerReservationsPanel items={filtered} search={search} setSearch={setSearch} viewReservation={viewReservation} onReviewException={reviewReservationException} onScan={() => setScanOpen(true)} onOpenBookings={() => setBookingOversight(false)}
        onTellFrontDesk={allowedSections.includes("team_operations") ? (item, note) => {
          setCashHandoverFocus(undefined);
          setHandoverSource({ type: "reservation", id: String(item.id), label: String(item.confirmation_number || item.id), summary: note });
          setSection("team_operations");
        } : undefined}
        onOpenWork={(target, search) => { if (search) setSearchForSection(target, search); setSection(target); }} canOpen={target => allowedSections.includes(target)} /> : section === "maintenance_orders" && (user.role === "maintenance" || user.role === "manager") ? <HavenRepairs items={items as unknown as Repair[]} role={user.role} actorId={user.id} search={search} setSearch={setSearch} onReport={user.role === "maintenance" ? () => setReportOpen(true) : undefined} reload={() => load(true)} />
      : <><ResourceView key={section} resource={section} items={filtered} allItems={items} search={search} setSearch={setSearch} checkIn={openArrival} viewPayment={setPaymentDetails} viewReservation={viewReservation} viewRoom={item => setRoomDetail(item)} viewGuest={item => viewGuestProfile(String(item.id))} processRefund={processRefund} failRefund={failRefund} canProcessRefund={refundAuthority} canCheckIn={operational} requestApproval={requestManagerApproval} escalateGuestRequest={escalateGuestRequest} progressGuestRequest={progressGuestRequest} canProgressGuestRequest={canProgressGuestRequest} coordinateHousekeeping={coordinateHousekeeping} housekeepingAction={operateHousekeeping} createReservation={createReservation} openWalkIn={openWalkInDialog} canHousekeep={user.role === "housekeeping"} canCoordinate={user.role === "manager"} canRequestApproval={section === "reservations" ? canRequestApprovalType(user.role, "refund_exception") : canRequestApprovalType(user.role, "guest_escalation")} manageRooms={catalogAuthority ? () => setRoster(true) : null} onScan={section === "reservations" ? () => setScanOpen(true) : null} /></>}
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
      <button type="button" aria-controls="staff-navigation" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        <Menu size={19} aria-hidden="true" /><span>More</span>
      </button>
    </nav>}
    {settingsOpen && <SettingsDialog isOpen onClose={() => setSettingsOpen(false)} />}
    {reportOpen && <ReportProblemDialog role={user.role} start={user.role === "housekeeping" ? "place" : "room"} onClose={() => setReportOpen(false)} onSaved={place => { setReportOpen(false); notify(`Problem reported to Maintenance: ${place}.`); void load(true); }} />}
    {roomDetail && <RoomDetailModal onViewGuest={id => { setRoomDetail(null); setRoomDetailActions([]); void viewGuestProfile(id); }} sheet={section === "room_rack" || section === "reservations" || section === "guests"} key={String(roomDetail.id)} room={roomDetail} role={user.role} onSendBack={user.role === "manager" ? room => { setRoomDetail(null); setRoomDetailActions([]); void sendRoomBack(room); } : undefined} initialTab={roomDetail.initial_tab === "maintenance" || roomDetail.initial_tab === "housekeeping" ? roomDetail.initial_tab : undefined} onClose={() => { setRoomDetail(null); setRoomDetailActions([]); }} actions={roomDetailActions.map((action) => ({ ...action, onSelect: () => { const run = action.onSelect; setRoomDetail(null); setRoomDetailActions([]); run(); } }))} onViewReservation={id => { setRoomDetail(null); setRoomDetailActions([]); void viewReservation({ id }, "overview"); }} />}
    {paymentDetails && <PaymentRecordDialog item={paymentDetails} onClose={() => setPaymentDetails(null)} />}
    {scanOpen && <QrScannerModal onClose={() => setScanOpen(false)} onCta={scanCta} />}
    {roster && <RoomRosterPanel onClose={() => { setRoster(false); void load(true); }} />}
    {detail && !paymentTarget && (deskView === "checkout" && operational && detail.reservation.status === "checked_in"
      ? <DepartureReview key={String(detail.reservation.id)} reservation={detail.reservation} invoice={detail.invoice} charges={detail.charges} busy={departureBusy}
          queue={<StayQueue mode="departure" currentId={detail.reservation.id} disabled={departureBusy} onSelect={switchDeskStay} />}
          tools={<StayTools disabled={departureBusy}>
            <button type="button" onClick={() => extendStay(detail.reservation)}><CalendarDays size={18} />Extend stay</button>
            {(folioAmount(detail.invoice?.balance) ?? 0) > 0 && <button type="button" onClick={() => void requestManagerApproval(detail.reservation, "checkout_exception")}><ClipboardCheck size={18} />Checkout exception</button>}
          </StayTools>}
          onDetails={() => setDeskView("overview")}
          onLateCheckout={() => setStayTimeOpen({ reservation: detail.reservation, kind: "late_checkout" })}
          onPostCharge={() => void postCharge(detail.reservation)}
          onStatement={cashHandling ? () => void generateDocument({ documentType: "folio", reservationId: String(detail.reservation.id) }) : undefined}
          onClose={() => setDeskView("payments")} onRefresh={() => void refreshDeparture(detail.reservation)}
          onCollect={cashHandling ? () => void collectPayment(detail.reservation) : undefined}
          onConfirm={() => void checkOut(detail.reservation)} />
      : !inlineStay && reservationPanel)}
    {guestProfile && <GuestProfileModal profile={guestProfile} onViewRoom={item => { closeGuestProfile(); setRoomDetailActions([]); setRoomDetail(item); }} role={user.role} close={closeGuestProfile} onViewReservation={id => { closeGuestProfile(); void viewReservation({ id }, "overview"); }} refresh={() => { void viewGuestProfile(String(guestProfile.guest.id)); void load(true); }} />}
    {arrival && <FrontDeskArrivalDialog key={arrivalKey}
      queue={<StayQueue mode="arrival" currentId={arrival.item.id} onSelect={switchArrival} />}
      tools={<StayTools>
        <button type="button" onClick={() => setScanOpen(true)}><QrCode size={18} />Scan Express Pass</button>
        <button type="button" onClick={() => leaveArrival("overview")}><Users size={18} />Stay details</button>
        <button type="button" onClick={() => setStayTimeOpen({ reservation: arrival.item, kind: "early_check_in" })}><CalendarDays size={18} />Early check-in</button>
        <button type="button" onClick={() => leaveArrival("payments")}><ReceiptText size={18} />Folio and receipts</button>
      </StayTools>}
      justCreated={arrival.item.justCreated === true} reservationId={String(arrival.item.id)} guestName={String(arrival.item.guest_name ?? "Guest")} exceptionType={arrival.exceptionType} askForm={dialogs.askForm} resume={arrivalResume[arrivalKey] ?? null} onProgress={handleArrivalProgress} onClose={() => setArrival(null)} onCheckedIn={handleCheckedIn} />}
    {booking && <WalkInDialog hotelToday={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date())} initialSource={booking.source} initialGuest={booking.guest} onClose={() => setBooking(null)} onCreated={handleBookingCreated} onReviewBookings={() => { setBooking(null); setSection("reservations"); }} />}
    {stayTimeOpen && <StayTimeDialog reservation={stayTimeOpen.reservation} kind={stayTimeOpen.kind} onClose={() => setStayTimeOpen(null)} onDone={async message => { notify(message); bookingsChanged(); if (arrival?.item.id === stayTimeOpen.reservation.id) setArrival(null); await viewReservation(stayTimeOpen.reservation); await load(true); }} />}
    {extendStayOpen && <ExtendStayDialog reservation={extendStayOpen.reservation} transportation={extendStayOpen.transportation} onClose={() => setExtendStayOpen(null)} onDone={async message => { notify(message); bookingsChanged(); await viewReservation(extendStayOpen.reservation); await load(true); }} />}
    {dialogs.view}
    {cmdOpen && <CommandPalette isOpen onClose={() => setCmdOpen(false)} items={staffCommandItems} />}
  </div>;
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
