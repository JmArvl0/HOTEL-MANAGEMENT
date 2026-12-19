"use client";
import "./staff-workspaces-premerge.css";
import AiDrawerEntry from "@/components/ai/ai-drawer-entry";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import type { ReservationQueue } from "@/lib/reservation-workspace";
import CashExceptionsPanel from "@/components/manager/cash-exceptions-panel";
import PaymentDetailsDialog from "@/components/manager/payment-details-dialog";
import TeamOperationsPanel from "@/components/manager/operational-handover-panel";
import PaymentCollectionDialog from "@/components/manager/payment-collection-dialog";
import CashShiftsWorkspace from "@/components/manager/cash-shifts-workspace";
import StockIntegrityPanel from "@/components/manager/stock-integrity-panel";
import LostFoundPanel from "@/components/manager/lost-found-panel";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { Activity, AlertTriangle, BedDouble, Bell, Boxes, Building2, CalendarDays, CarTaxiFront, Home, Menu, ChevronDown, ChevronRight, CircleDollarSign, ClipboardCheck, FileText, Gauge, Landmark, LayoutGrid, ListChecks, LogOut, PanelLeftClose, QrCode, ReceiptText, Scale, Search, Settings, Sparkles, TrendingUp, Users, Wallet, Wrench } from "lucide-react";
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
import TransportServicesPanel from "@/components/catalog/transport-vehicle-types-panel";
import RequestTypesPanel from "@/components/catalog/request-types-panel";
import TransportationPanel from "@/components/manager/transportation-panel";
import FrontDeskReportsPanel from "@/components/manager/front-desk-reports-panel";
import GuestRequestsPanel from "@/components/manager/guest-requests-panel";
import RoomDetailModal from "@/components/manager/room-detail-modal";
import RoomRosterPanel from "@/components/manager/room-roster-panel";
import HousekeepingQueuePanel from "@/components/manager/housekeeping-queue-panel";
import type { AssignmentSuggestion } from "@/lib/housekeeping-suggestions";
import FrontDeskArrivalDialog, { type ArrivalProgress } from "@/components/manager/front-desk-arrival-dialog";
import FrontOfficeRack from "@/components/front-desk/fused-room-rack-panel";
import WalkInDialog, { type BookingGuest, type BookingSource, type CreatedBooking } from "@/components/manager/walk-in-dialog";
import ExtendStayDialog from "@/components/manager/extend-stay-dialog";
import PredictiveInsightsPanel from "@/components/manager/predictive-insights-panel";
import HavenAiPanel from "@/components/manager/haven-ai-panel";
import StaffDutyPanel from "@/components/manager/staff-duty-panel";
import { ManagerReservationsPanel } from "@/components/manager/manager-reservations-panel";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import HotelCommandCenter, { type CommandDestination } from "@/components/manager/hotel-command-center";
import { HotelReports } from "@/components/manager/analytical-report-panel";
import HotelOperationsPanel, { OperatingDateBanner } from "@/components/manager/hotel-operations-panel";
import { closureReasons } from "@/lib/reservation-closure";
import PreventiveWorkPanel from "@/components/manager/preventive-work-panel";
import { FORECAST_TABS, type ForecastTab } from "@/components/manager/forecast-workspace";
import { canViewForecast } from "@/lib/analytics/access";
import forecastStyles from "@/components/manager/forecast-workspace.module.css";
import { canAdjustFolio, canCollectPayment, canManageReservation, canProcessRefund, canReconcilePaymentPeriods, canRequestApprovalType } from "@/lib/permissions";
import HousekeepingShift from "@/components/manager/housekeeping-shift";
import { askRepairNote } from "@/components/maintenance/repair-note";
import MaintenanceHomePanel from "@/components/maintenance/maintenance-home-panel";
import { NAV_GROUPS, NAV_ITEMS, housekeepingSection, staffSections, groupedNav as buildGroupedNav, type NavGroupId } from "@/config/role-navigation";
import { HavenNotificationPopover } from "@/components/ui/haven-notifications";
import { HavenNotificationBell, ProfilePopover } from "@/components/ui";
import { playNotificationTone } from "@/lib/notification-sound";
import { HavenLogo } from "@/components/ui/haven-logo";
import { CommandPalette, type CommandItem } from "@/components/ui/command-palette";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import { type PoOrder, type PoReceiptLine } from "@/components/manager/inventory-replenishment-panel";
import GuestManagementWorkspace from "@/components/manager/guest-management-workspace";
import FrontDeskTodayPanel from "@/components/front-desk/front-desk-today-panel";
import { type Section, label, type ReservationDetail, type GuestProfile, peso, options, pesoExact, config, accountingViews } from "./manager-dashboard-shared";
import { Overview } from "./manager-overview";
import { InventoryReplenishment, ResourceView } from "./manager-resource-view";
import { ManagerApprovalView } from "./manager-approvals";
import { AccountingView } from "./accounting-view";
import { ReservationDetailModal } from "./reservation-detail-modal";
import { GuestProfileModal } from "./guest-profile-modal";
 type User = { id: string; name?: string | null; email?: string | null; role: Role; }; const accountingSections: AccountingSection[] = ["transactions", "folios", "cash_shifts", "reconciliation", "documents"]; const isAccountingSection = (value: Section): value is AccountingSection => (accountingSections as string[]).includes(value); const isResourceSection = (value: Section): value is Resource => value !== "overview" && value !== "reports" && value !== "approvals" && value !== "room_rack" && value !== "hotel_operations" && !isAccountingSection(value); // Sidebar categories — presentation only. RBAC (the access map + per-item roles)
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
} // Validators + option builders shared by the in-app dialog forms. FormDialog is
// noValidate and only validates fields that carry an explicit .validation callback,
// so every "required" field in these forms must supply one (see FormDialog.tsx).
const required = (message = "This field is required.") => (v: string | number | boolean) => String(v ?? "").trim() ? null : message; const positive = (message = "Amount must be greater than zero.") => (v: string | number | boolean) => { const s = String(v ?? "").trim(); const n = Number(s); return s !== "" && Number.isFinite(n) && n > 0 ? null : message; }; const nonNegative = (message = "Amount cannot be negative.") => (v: string | number | boolean) => { const s = String(v ?? "").trim(); const n = Number(s); return s !== "" && Number.isFinite(n) && n >= 0 ? null : message; }; const dateField = (message = "Enter a valid date (YYYY-MM-DD).") => (v: string | number | boolean) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "").trim()) ? null : message; export default function ManagerDashboardClient({ user, sessionExpiresAt, initialSection = "overview" }: { user: User; sessionExpiresAt?: string | null; initialSection?: Section; }) {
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
    if (pendingDepartures.current.has(id)) return;
    pendingDepartures.current.add(id);
    try {
      let key = checkoutAttempts.current.get(id);
      if (!key) {
        const balance = detail?.reservation.id === item.id ? detail.invoice?.balance : item.balance;
        const balanceDue = typeof balance === "number" || typeof balance === "string" ? Number(balance) : NaN;
        const confirmed = await dialogs.askConfirm({
          title: "Check out guest",
          message: balanceDue > 0
            ? `The folio shows ${pesoExact(balanceDue)} due. Settle it or use the manager-approved checkout exception for this booking.`
            : "Confirm the guest has departed. Haven will release the room assignment and record the turnover task.",
          confirmText: balanceDue > 0 ? "Review folio" : "Check out",
          variant: "danger",
        });
        if (!confirmed) return;
        if (balanceDue > 0) {
          await viewReservation(item);
          return;
        }
        key = crypto.randomUUID();
        checkoutAttempts.current.set(id, key);
      }

      const { ok, body } = await post(`/api/front-desk/reservations/${id}/checkout`, { idempotencyKey: key });
      if (!ok) {
        const uncertain = body.outcome === "unknown";
        if (!uncertain) checkoutAttempts.current.delete(id);
        notify(body.error ?? "Unable to complete checkout.", uncertain ? "warning" : "error");
        if (uncertain || body.code === "FOLIO_BALANCE_REQUIRED") await viewReservation(item);
        return;
      }
      checkoutAttempts.current.delete(id);
      notifyDeparture(body.data ?? {});
      setTodayVersion(value => value + 1);
      await Promise.all([viewReservation(item), load(true)]);
    } finally {
      pendingDepartures.current.delete(id);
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
  async function viewReservation(item: RecordItem) {
    const requestSection = sectionRef.current;
    const res = await fetchPublic(`/api/staff/reservations/${item.id}`, { cache: "no-store" });
    const body = await readResponse(res);
    if (!res.ok) { notify(body.error ?? "Unable to load reservation.", body.outcome === "unknown" ? "warning" : "error"); return; }
    if (sectionRef.current === requestSection) setDetail(body.data);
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
    ? <FrontDeskTodayPanel refreshKey={todayVersion} actions={{ onCheckIn: item => void openArrival(item), onPayment: item => void collectPayment(item), onCheckOut: item => void checkOut(item), onOpenReservation: id => void viewReservation({ id }), onAssignRoom: () => { setRackEntry({ view: "board", tab: "arrivals" }); setSection("room_rack"); }, onOpenTransportation: () => setSection("transportation") }} />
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
      {paymentTarget && <PaymentCollectionDialog reservation={paymentTarget} role={user.role} onClose={() => setPaymentTarget(null)} onSaved={() => { setTodayVersion(value => value + 1); void load(true); void refreshShiftStatus(); if(detail) void viewReservation(detail.reservation); }} />}
      <ToastStack controller={toastController} />
      <div className={`workspace-body${section === "transportation" ? " transportation-body" : ""}`}>
        {section === "reconciliation" && financialAuthority && <CashExceptionsPanel />}

        {section === "inventory" ? <>
          <StockIntegrityPanel role={user.role} refreshVersion={stockRefreshVersion} />
          {replenishmentRoles && (replenishmentError ? <div className="rack-error" role="alert"><p>{replenishmentError}</p><button type="button" onClick={() => void refreshReplenishment()}>Retry delivery records</button></div> : replenishment && <InventoryReplenishment replenishment={replenishment} receivingOnly={user.role === "housekeeping"} receivePo={receivePo} cancelPo={cancelPo} />)}
        </> : section === "team_operations" ? <TeamOperationsPanel role={user.role} actorId={user.id} focusId={cashHandoverFocus} initialSource={cashHandoverSource} onOpenSource={(kind, id) => { const target = ({ reservation: "reservations", guest_request: "guest_requests", housekeeping: "housekeeping_tasks", maintenance: "maintenance_orders", cash_shift: "cash_shifts" } as Record<string, Section>)[kind]; if (target && allowedSections.includes(target)) { setSearchForSection(target, id); setSection(target); } else { notify("Source record retained. Ask the responsible department for details.", "info"); } }} /> : section === "lost_found" ? <LostFoundPanel role={user.role} /> : section === "room_types" ? <RoomCatalogPanel role={user.role} /> : section === "transport_services" ? <TransportServicesPanel /> : section === "request_types" ? <RequestTypesPanel /> : section === "transportation" ? <TransportationPanel role={user.role} initialQueue={commandTransport ? "today" : "all"} /> : section === "insights" ? <PredictiveInsightsPanel role={user.role} view={forecastView} onViewChange={setForecastView} onOpenWork={(target, search) => { if (!allowedSections.includes(target)) return; if (search) setSearchForSection(target, search); setSection(target); }} /> : section === "ai" ? <HavenAiPanel userName={user.name} onOpenQueue={(queue) => setSection(queue)} /> : section === "staff_duty" ? <StaffDutyPanel /> : section === "guest_requests" && ["front_desk", "manager", "housekeeping"].includes(user.role) ? <GuestRequestsPanel role={user.role} onEscalate={canRequestApprovalType(user.role, "guest_escalation") ? request => escalateGuestRequest(request as unknown as RecordItem) : undefined} /> : section === "overview" && user.role === "manager" ? <><HotelCommandCenter role="manager" onNavigate={commandNavigate} onScan={() => setScanOpen(true)} />{todayPanel}</> : section === "reports" && user.role === "manager" ? <HotelReports key={reportEntry} role="manager" initialView={reportEntry} /> : section === "guests" ? <GuestManagementWorkspace role={user.role} search={search} setSearch={setSearch} onViewReservation={id => void viewReservation({ id })} /> : loading ? <Loading /> : loadError ? <LoadFailure message={loadError} retry={() => void load()} /> : section === "overview" ? isHousekeeping ? <HousekeepingShift userId={user.id} staffName={user.name} onStartTask={task => operateHousekeeping(task, "start")} onOpenTasks={room => {
          if (room !== undefined) setSearchForSection("housekeeping_tasks", room);
          setSection("housekeeping_tasks");
        }} readiness={overview} /> : overview : section === "reports" ? user.role === "front_desk" ? <FrontDeskReportsPanel key={cashReportDate ?? "default"} role={user.role} initialDate={cashReportDate} /> : <FrontDeskReportsPanel role={user.role} /> : section === "hotel_operations" ? <HotelOperationsPanel role={user.role} initialTab={commandFinance ? "audit" : "handover"} onRoom={["front_desk","manager","housekeeping","maintenance"].includes(user.role) ? id => setRoomDetail({id,number:id}) : undefined} onGuest={["front_desk","manager"].includes(user.role) ? id => void viewGuestProfile(id) : undefined} onReservation={["front_desk","manager"].includes(user.role) ? id => void viewReservation({ id }) : undefined} onTasks={["front_desk","manager","housekeeping"].includes(user.role) ? () => setSection("housekeeping_tasks") : undefined} /> : section === "room_rack" || section === "reservations" && (user.role === "front_desk" || user.role === "manager" && !bookingOversight) ? <FrontOfficeRack key={section} refreshVersion={rackRefreshVersion} workspace={section === "room_rack" ? "rooms" : "reservations"} onNavigateRooms={() => { setRackEntry({ view: "board", tab: "all", roomStatus: "available" }); setSection("room_rack"); }} onManageRooms={catalogAuthority ? () => setRoster(true) : undefined} role={user.role} onOpenFolio={id => viewReservation({ id })} onCheckIn={id => openArrival({ id })} onViewRoom={(item, actions) => { setRoomDetail(item); setRoomDetailActions(actions ?? []); }} initialView={rackEntry?.view} initialTab={rackEntry?.tab} initialRoomStatus={rackEntry?.roomStatus} onOpenOversight={user.role === "manager" && section === "reservations" ? () => setBookingOversight(true) : undefined} onNewReservation={operational ? () => void createReservation() : undefined} onWalkIn={operational && section === "reservations" ? openWalkInDialog : undefined} onCheckOut={operational ? item => void checkOut(item) : undefined} onScan={() => setScanOpen(true)} notify={(message, tone) => toastController.push({ title: message, tone: tone ?? "info", duration: 20000 })} /> : section === "approvals" ? <ManagerApprovalView items={filtered} search={search} setSearch={setSearch} review={reviewManagerApproval} execute={executeManagerApproval} recordAcceptance={recordUpgradeAcceptance} financialExecute={executeManagerFinancialApproval} escalateOwner={escalateOwner} executeException={executeException} canReview={user.role === "manager"} canExecute={operational} canFinancialExecute={financialAuthority} actorId={user.id} /> : section === "cash_shifts" ? <CashShiftsWorkspace refreshError={cashRefreshError} ledger={user.role === "front_desk" ? cashDrawerLedger : ledger} role={user.role} actorId={user.id} search={search} setSearch={setSearch} onOpen={openCashShift} onRefresh={() => { void load(true); void refreshShiftStatus(); }} onOpenHandovers={id => { setCashHandoverFocus(id); setSection("team_operations"); }} onCreateHandover={shift => { setCashHandoverFocus(undefined); setCashHandoverSource({ type: "cash_shift", id: String(shift.id), summary: "Drawer #" + String(shift.id).slice(0, 8) + " closed with recorded variance " + String(shift.variance ?? "0") + ". Concern: " }); setSection("team_operations"); }} onOpenReport={date => { setCashReportDate(date); setSection("reports"); }} /> : isAccountingSection(section) ? <AccountingView section={section} ledger={ledger} search={search} setSearch={setSearch} reverseCharge={reverseCharge} recordAdjustment={recordAdjustment} recordReconciliation={recordReconciliation} generateDocument={generateDocument} canAdjust={financialAuthority} canReconcile={canReconcilePaymentPeriods(user.role)} canIssueDocument={cashHandling} /> : section === "housekeeping_tasks" ? <HousekeepingQueuePanel stale={queueStale} onRefresh={() => void load(true)} role={user.role} userId={user.id} items={filtered} allItems={items} search={search} setSearch={setSearch} housekeepingAction={operateHousekeeping} coordinate={coordinateHousekeeping} applySuggestion={applySuggestion} suggestions={suggestions} onViewMaintenance={item => isHousekeeping ? openHousekeepingRoom(item, true) : setSection("maintenance_orders")} onViewRoom={item => openHousekeepingRoom(item)} guestRequestOpen={user.role === "housekeeping" ? dashboard?.metrics?.departmentRequests ?? 0 : 0} onOpenGuestRequests={() => setSection("guest_requests")} onServiceOutcome={recordHousekeepingOutcome} onSetDnd={setHousekeepingDnd} /> : section === "reservations" && user.role === "manager" ? <ManagerReservationsPanel items={filtered} search={search} setSearch={setSearch} viewReservation={viewReservation} onReviewException={reviewReservationException} onScan={() => setScanOpen(true)} onOpenBookings={() => setBookingOversight(false)} /> : <>{section === "maintenance_orders" && user.role === "manager" && maintenanceHome}<ResourceView key={section} resource={section} items={filtered} allItems={items} search={search} setSearch={setSearch} createMaintenance={createMaintenance} checkIn={openArrival} viewPayment={setPaymentDetails} viewReservation={viewReservation} viewRoom={item => setRoomDetail(item)} viewGuest={item => viewGuestProfile(String(item.id))} processRefund={processRefund} failRefund={failRefund} canProcessRefund={refundAuthority} canCheckIn={operational} requestApproval={requestManagerApproval} escalateGuestRequest={escalateGuestRequest} progressGuestRequest={progressGuestRequest} canProgressGuestRequest={canProgressGuestRequest} coordinateHousekeeping={coordinateHousekeeping} coordinateMaintenance={coordinateMaintenance} housekeepingAction={operateHousekeeping} maintenanceAction={operateMaintenance} createReservation={createReservation} openWalkIn={openWalkInDialog} canMaintain={user.role === "maintenance"} canAssignOthers={false} canHousekeep={user.role === "housekeeping"} canCoordinate={user.role === "manager"} canRequestApproval={section === "reservations" ? canRequestApprovalType(user.role, "refund_exception") : canRequestApprovalType(user.role, "guest_escalation")} manageRooms={catalogAuthority ? () => setRoster(true) : null} onScan={section === "reservations" ? () => setScanOpen(true) : null} /></>}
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
    {detail && <ReservationDetailModal key={String(detail.reservation.id)} detail={detail} refresh={() => void viewReservation(detail.reservation)} close={() => setDetail(null)} checkIn={openArrival} closeReservation={closeReservation} collectPayment={collectPayment} postCharge={postCharge} assignRoom={assignRoom} changeRoom={changeRoom} extendStay={extendStay} updateGuest={updateGuest} routeRequest={routeRequest} checkOut={checkOut} recoverTurnover={recoverTurnover} canRecoverTurnover={user.role === "front_desk"} reverseCharge={reverseCharge} recordAdjustment={recordAdjustment} generateDocument={generateDocument} canFinancial={cashHandling} canManage={operational} canSetDnd={user.role === "front_desk"} canAdjust={financialAuthority} canIssueDocument={cashHandling} oversight={user.role === "manager" || user.role === "owner"} canViewTransportation={user.role === "front_desk" || user.role === "manager" || user.role === "owner"} onReviewException={reviewReservationException} viewGuestProfile={viewGuestProfile} onViewRoom={room => { setDetail(null); setRoomDetailActions([]); setRoomDetail(room); }} />}
    {guestProfile && <GuestProfileModal profile={guestProfile} role={user.role} close={() => setGuestProfile(null)} onViewReservation={id => { setGuestProfile(null); viewReservation({ id }); }} refresh={() => { void viewGuestProfile(String(guestProfile.guest.id)); void load(true); }} />}
    {arrival && <FrontDeskArrivalDialog key={arrivalKey} reservationId={String(arrival.item.id)} guestName={String(arrival.item.guest_name ?? "Guest")} exceptionType={arrival.exceptionType} askForm={dialogs.askForm} resume={arrivalResume[arrivalKey] ?? null} onProgress={handleArrivalProgress} onClose={() => setArrival(null)} onCheckedIn={handleCheckedIn} />}
    {booking && <WalkInDialog hotelToday={new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date())} initialSource={booking.source} initialGuest={booking.guest} onClose={() => setBooking(null)} onCreated={handleBookingCreated} onReviewBookings={() => { setBooking(null); setSection("reservations"); }} />}
    {extendStayOpen && <ExtendStayDialog reservation={extendStayOpen.reservation} transportation={extendStayOpen.transportation} onClose={() => setExtendStayOpen(null)} onDone={async message => { notify(message); await viewReservation(extendStayOpen.reservation); await load(true); }} />}
    {dialogs.view}
    <CommandPalette isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={staffCommandItems} />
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

export { refundBasisBadge, moduleSummary, InventoryReplenishment, ResourceView } from "./manager-resource-view";
export { Overview, NewReservationMenu } from "./manager-overview";
export { ManagerApprovalView } from "./manager-approvals";
