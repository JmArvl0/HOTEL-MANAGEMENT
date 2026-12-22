"use client";
import { HavenAccess } from "@/components/access/haven-access";
import { RolesView } from "@/components/access/role-explorer";
import { OwnerOversight, type OversightStart } from "./owner-oversight";
import type { OversightData } from "@/lib/owner-oversight";
import { OwnerDecisions } from "./owner-decisions";
import type { DecisionData } from "@/lib/owner-decisions";
import { PastCheckoutPanel } from "@/components/front-desk/past-checkout-panel";
import { AccountSidebar, governanceGroups } from "@/components/ui/account-sidebar";


import AiDrawerEntry from "@/components/ai/ai-drawer-entry";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";

import HotelOperationsPanel, { OperatingDateBanner } from "@/components/manager/hotel-operations-panel";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { signOut } from "next-auth/react";

import { BadgePercent, Activity, BarChart3, BedDouble, Bell, Building2, CalendarDays, CarTaxiFront, ChevronDown, CircleDollarSign, CircleDot, ClipboardCheck, Clock, FileText, Globe, Image, KeyRound, LogOut, Mail, MapPin, Percent, Pencil, QrCode, Receipt, Search, Settings, ShieldCheck, Star, Tag, Timer, Users } from "lucide-react";
import { CommandPalette, type CommandItem } from "@/components/ui/command-palette";
import { ThemeToggle } from "@/components/theme-toggle";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { HavenActivity } from "@/components/activity/haven-activity";
import { PageHeader } from "@/components/ui/Navigation";
import { HavenLogo } from "@/components/ui/haven-logo";
import HotelCommandCenter, { type CommandDestination } from "@/components/manager/hotel-command-center";
import { HotelReports } from "@/components/manager/analytical-report-panel";
import {
  OwnerEmpty,
  OwnerSectionHead,
  OwnerTablePanel,
  formatOwnerDate,
  formatPolicyValue,
  summarizePolicyChanges,
} from "@/components/owner/owner-primitives";
import { SettingsDialog } from "@/components/ui/SettingsDialog";
import { ProfilePopover } from "@/components/ui/ProfilePopover";
import { useNotificationSound } from "@/components/ui/sound-toggle";
import RoomCatalogPanel from "@/components/catalog/room-catalog-panel";
import BookingRulesPanel from "@/components/catalog/booking-rules-panel";
import PaymentSettingsPanel from "@/components/owner/payment-settings-panel";
import OwnerCashShiftHistory from "@/components/owner/owner-cash-shift-history";
import TransportServicesPanel from "@/components/catalog/transport-vehicle-types-panel";
import WebsiteContentPanel from "@/components/admin/website-content-panel";
import LocationContentPanel from "@/components/admin/location-content-panel";
import TransportationPanel from "@/components/manager/transportation-panel";
import PredictiveInsightsPanel from "@/components/manager/predictive-insights-panel";
import type { ForecastTab } from "@/components/manager/forecast-workspace";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { TablePagination, useTablePagination } from "@/components/ui/table-pagination";
import type { FormField } from "@/components/ui/FormDialog";

type Section = "overview" | "insights" | "operations" | "financial" | "departments" | "admins" | "roles" | "policy" | "payments" | "exceptions" | "audit" | "security" | "reports" | "website_content" | "website_location" | "room_types" | "promo_codes" | "transport_services" | "transportation";
type User = { id: string; name?: string | null; email?: string | null; role: "owner" };
type Row = Record<string, unknown>;

const nav: [Section, string, React.ElementType][] = [
  ["overview", "Dashboard", BarChart3], ["insights", "Predictive Analytics", BarChart3], ["operations", "Executive Operations", BedDouble], ["financial", "Financial Overview", CircleDollarSign], ["departments", "Departments", Building2], ["admins", "Admin Governance", Users], ["roles", "Roles & Permissions", ShieldCheck], ["policy", "Critical Policies", Settings], ["payments", "Payment Settings", QrCode], ["exceptions", "Owner Exceptions", ClipboardCheck], ["room_types", "Room Types & Photos", Image], ["promo_codes", "Promos & Stay Rules", BadgePercent], ["transport_services", "Transfer Vehicles", CarTaxiFront], ["website_content", "Website Content", MapPin], ["website_location", "Location & Places", MapPin], ["transportation", "Transportation", CarTaxiFront], ["audit", "System Audit", FileText], ["security", "Security Events", KeyRound], ["reports", "Executive Reports", Activity]
];
// Presentational grouping only — every section stays reachable; no RBAC here (owner sees all modules).
export const NAV_GROUPS: { id: string; label: string; sections: Section[] }[] = [
  { id: "executive", label: "Executive", sections: ["overview", "insights", "operations", "financial", "departments"] },
  { id: "governance", label: "Governance", sections: ["admins", "roles", "policy", "payments", "exceptions", "audit", "security", "reports"] },
  { id: "catalog", label: "Catalog", sections: ["room_types", "promo_codes", "transport_services", "transportation", "website_content", "website_location"] }
];
const label = (value: unknown) => String(value ?? "—").replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
// System Administrator display name: internal role id stays "admin".
const money = (value: unknown) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value || 0));
const badge = (value: unknown) => <StatusBadge status={String(value ?? "")} label={label(value)} />;
const shortId = (value: unknown) => { const text = String(value ?? ""); return text.length > 12 ? `${text.slice(0, 8)}…` : text; };
// Presentation-only value formatting (delegates to the shared primitive so
// day/hour counts and basis points never render as currency). Stored values
// are never touched.
const formatValue = (key: string, value: unknown) => formatPolicyValue(key, value);
const requiredText = (msg: string) => (value: unknown) => typeof value === "string" && value.trim() ? null : `${msg} is required`;
const requiredNumber = (msg: string) => (value: unknown) => { const n = value === "" ? NaN : Number(value); return Number.isFinite(n) ? null : `${msg} is required`; };
const timeField = (msg: string) => (value: unknown) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : `${msg} must be HH:MM (24-hour)`;

export default function OwnerDashboardClient({ user, sessionExpiresAt }: { user: User; sessionExpiresAt?: string | null }) {
  const [section, selectSection] = useState<Section>("overview");
  const [start, setStart] = useState<OversightStart>({});
  function setSection(next: Section) {
    setStart({});
    selectSection(next);
  }
  const [commandTransport, setCommandTransport] = useState(false);
  const [forecastTab, setForecastTab] = useState<ForecastTab>("occupancy");
  function commandNavigate(destination: CommandDestination, detail?: string) {
    if (destination === "forecast") {
      setForecastTab(detail === "revenue" ? "revenue" : "occupancy");
      setSection("insights");
      return;
    }
    if (destination === "transport") { setCommandTransport(true); setSection("transportation"); return; }
    if (destination === "rooms" || destination === "arrivals" || destination === "departures" || (destination === "maintenance" && detail === "critical")) {
      const scope = destination === "rooms" ? (detail === "ready" ? "ready" : "occupied")
        : destination === "maintenance" ? "critical" : destination;
      setStart({ scope });
      selectSection("operations");
      return;
    }
    if (destination === "stock" || destination === "housekeeping" || destination === "maintenance" || destination === "requests") {
      setStart({ department: destination });
      selectSection("departments");
      return;
    }
    const destinations = { finance: "financial", approvals: "exceptions", reports: "reports" } as const;
    setSection(destinations[destination]);
  }
  const [data, setData] = useState<unknown>(null);
  const [loadedSection, setLoadedSection] = useState<Section | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const loadRequest = useRef(0);
  const toastController = useToasts();

  const [menu, setMenu] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const changeAiOpen = useCallback((next: boolean) => {
    setAiOpen(next);
    if (!next) return;
    setMenu(false);
  }, []);

  const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => { toastController.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) }); };
  const dialogs = useActionDialogs();

  const [creating, setCreating] = useState(false);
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

  const navItems: CommandItem[] = nav.map(([key, text, Icon]) => ({
    id: `nav-${key}`,
    label: text,
    category: "Navigation",
    hint: `Navigate to ${text}`,
    icon: Icon,
    onSelect: () => {
      setSection(key);
      setMenu(false);
    }
  }));
  const actionItems: CommandItem[] = [
    {
      id: "action-create-admin",
      label: "Create Admin Account",
      category: "Actions",
      hint: "Create a new inactive admin account",
      icon: Users,
      onSelect: () => { setSection("admins"); setCreating(true); }
    },
    {
      id: "action-exceptions",
      label: "Review Exceptions",
      category: "Actions",
      hint: "Jump to Owner exceptions queue",
      icon: ClipboardCheck,
      onSelect: () => setSection("exceptions")
    },
    {
      id: "action-settings",
      label: "Settings & Preferences",
      category: "Actions",
      hint: "Configure preferences & sound",
      icon: Settings,
      onSelect: () => setSettingsOpen(true)
    },
    {
      id: "action-signout",
      label: "Sign Out",
      category: "Security & System",
      hint: "End executive session securely",
      icon: LogOut,
      onSelect: () => { void signOut({ callbackUrl: "/" }); }
    }
  ];
  const ownerCommandItems = [...navItems, ...actionItems];
  const load = useCallback(async (refresh = false) => {
    const requestedSection = section;
    const requestId = ++loadRequest.current;
    if (section === "admins" || section === "audit" || section === "security" || section === "overview" || section === "insights" || section === "reports" || section === "website_content" || section === "website_location" || section === "room_types" || section === "promo_codes" || section === "transport_services" || section === "transportation" || section === "payments") { setLoading(false); return; }
    if (!refresh) { setData(null); setLoadedSection(null); }
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetchPublic(`/api/owner/data?section=${requestedSection}`, { cache: "no-store" });
      const body = await readResponse(response);
      if (requestId !== loadRequest.current) return;
      if (!response.ok || body.data == null || (requestedSection === "exceptions" && !Array.isArray(body.data.items))) {
        if (response.status === 401 || response.status === 403) setData(null);
        throw new Error(body.error ?? "Unable to load executive data.");
      }
      setData(body.data);
      setLoadedSection(requestedSection);
    } catch (cause) {
      if (requestId !== loadRequest.current) return;
      setLoadError(userMessage(cause, "Unable to load executive data. Try again."));
      setLoadedSection(requestedSection);
    } finally {
      if (requestId === loadRequest.current) setLoading(false);
    }
  }, [section]);
  useEffect(() => { const timer = window.setTimeout(load, 0); return () => window.clearTimeout(timer); }, [load]);

  async function send(url: string, payload: Row, method = "POST") {
    const response = await fetchPublic(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const body = await readResponse(response);
    if (!response.ok) { notify(body.error ?? "Executive action failed.", body.outcome === "unknown" ? "warning" : "error"); return null; }
    await load(); return body;
  }
  async function editPolicy(item: Row, groupTitle?: string) {
    const time = (raw: unknown) => String(raw ?? "").slice(0, 5);
    const pct = Number(item.cancellation_partial_refund_basis_points) / 100;
    // Master dialog fields tagged by policy group. Scoped edits show one
    // group's fields + reason; submit merges with live values (full RPC payload).
    const master: (FormField & { group: string })[] = [
      { key: "hotelTimezone", group: "Stay & arrival", label: "Hotel timezone", type: "text", required: true, defaultValue: String(item.hotel_timezone ?? ""), validation: requiredText("Hotel timezone") },
      { key: "checkInTime", group: "Stay & arrival", label: "Check-in time", type: "text", required: true, defaultValue: time(item.check_in_time), validation: timeField("Check-in time") },
      { key: "checkOutTime", group: "Stay & arrival", label: "Checkout time", type: "text", required: true, defaultValue: time(item.check_out_time), validation: timeField("Checkout time") },
      { key: "noShowCutoffTime", group: "Stay & arrival", label: "No-show cutoff", type: "text", required: true, defaultValue: time(item.no_show_cutoff_time), validation: timeField("No-show cutoff") },
      { key: "minimumBookingAge", group: "Stay & arrival", label: "Minimum booking age", type: "number", required: true, defaultValue: Number(item.minimum_booking_age), min: 0, validation: requiredNumber("Minimum booking age") },
      { key: "full", group: "Cancellation & self-service", label: "Full-refund days", type: "number", required: true, defaultValue: Number(item.cancellation_full_refund_days), min: 0, validation: requiredNumber("Full-refund days") },
      { key: "partial", group: "Cancellation & self-service", label: "Partial-refund days", type: "number", required: true, defaultValue: Number(item.cancellation_partial_refund_days), min: 0, validation: requiredNumber("Partial-refund days") },
      { key: "percent", group: "Cancellation & self-service", label: "Partial refund percent", type: "number", required: true, defaultValue: pct, min: 0, max: 100, step: 0.01, validation: requiredNumber("Partial refund percent") },
      { key: "modification", group: "Cancellation & self-service", label: "Self-service modification days", type: "number", required: true, defaultValue: Number(item.self_service_modification_days), min: 0, validation: requiredNumber("Self-service modification days") },
      { key: "vat", group: "Financial documents", label: "VAT rate (%) — inclusive, shown on documents", type: "number", required: true, defaultValue: Number(item.vat_rate_bp ?? 1200) / 100, min: 0, max: 100, step: 0.01, validation: requiredNumber("VAT rate") },
      { key: "serviceCharge", group: "Financial documents", label: "Service charge (%) — inclusive, shown on documents", type: "number", required: true, defaultValue: Number(item.service_charge_bp ?? 1000) / 100, min: 0, max: 100, step: 0.01, validation: requiredNumber("Service charge rate") },
    ];
    const scoped = groupTitle ? master.filter((field) => field.group === groupTitle) : master;
    if (!scoped.length) return;
    const form = await dialogs.askForm({
      title: groupTitle ? `Update ${groupTitle}` : "Update critical hotel policy",
      description: "Applies to future operations only — historical reservation and financial snapshots remain unchanged.",
      size: "lg",
      submitText: "Save changes",
      fields: [
        ...scoped,
        { key: "reason", label: "Reason for this critical policy change", type: "textarea", required: true, validation: requiredText("Reason") },
      ],
    });
    if (!form) return;
    // Scoped edits submit one card; untouched fields fall back to live values
    // so the full-payload RPC contract is preserved either way.
    const data = Object.fromEntries(master.map((field) => [field.key, field.key in form ? form[field.key] : field.defaultValue]));
    data.reason = form.reason;
    const body = await send("/api/admin/policy", { hotelTimezone: String(data.hotelTimezone), checkInTime: String(data.checkInTime), checkOutTime: String(data.checkOutTime), noShowCutoffTime: String(data.noShowCutoffTime), validIdRequired: Boolean(item.valid_id_required), minimumBookingAge: Number(data.minimumBookingAge), cancellationFullRefundDays: Number(data.full), cancellationPartialRefundDays: Number(data.partial), cancellationPartialRefundBasisPoints: Math.round(Number(data.percent) * 100), selfServiceModificationDays: Number(data.modification), earlyCheckInAllowed: Boolean(item.early_check_in_allowed), housekeepingInspectionRequired: Boolean(item.housekeeping_inspection_required), vatRateBp: Math.round(Number(data.vat) * 100), serviceChargeBp: Math.round(Number(data.serviceCharge) * 100), depositSlaHours: Number(item.deposit_sla_hours ?? 4), reason: String(data.reason), version: item.version }, "PATCH");
    if (body) notify("Critical policy updated for future transactions; historical snapshots remain unchanged.");
  }

  const oversight = section === "operations" || section === "departments";
  const hasOversight = oversight && loadedSection === section && data != null;
  const hasDecisions = section === "exceptions" && loadedSection === section && data != null;
  const contentLoading = !hasOversight && !hasDecisions && (loading || loadedSection !== section);

  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [soundOn, setSoundOn] = useNotificationSound();
  const profileBtn = useRef<HTMLButtonElement>(null);
  return <div className="app-shell owner-workspace">
    <AccountSidebar id="owner-navigation" role="owner" roleLabel="Owner" userId={user.id}
      groups={governanceGroups(NAV_GROUPS, nav)} section={section} onSelect={setSection}
      mobile={menu} onClose={() => setMenu(false)} onSearch={() => setCmdOpen(true)}
      assistantOpen={aiOpen} onExpand={() => setAiOpen(false)} />
    {menu && <button type="button" className="sidebar-backdrop" onClick={() => setMenu(false)} aria-label="Close navigation" />}

    <main className="workspace"><header className="app-header"><button className="menu-btn brand-menu-btn" onClick={() => { setAiOpen(false); setMenu(true); }} aria-label="Open navigation" aria-controls="owner-navigation" aria-expanded={menu}><span className="brand-mark"><HavenLogo size={31} small /></span></button><div><p>{nav.find((item) => item[0] === section)?.[1]}</p><small>Provisional Owner / Super Admin Governance Baseline</small></div><div className="header-actions"><button type="button" className="saas-header-search-btn" onClick={() => setCmdOpen(true)} aria-label="Search or jump to... (Press Cmd+K)" title="Search or jump to... (Cmd+K)"><Search size={14} /><span suppressHydrationWarning>Search...</span><kbd className="saas-kbd">⌘K</kbd></button><SessionExpiryGuard expiresAt={sessionExpiresAt} /><ThemeToggle /><div className="profile-menu-wrap"><button ref={profileBtn} type="button" className="profile-menu-btn" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen} aria-haspopup="menu" aria-label="Account menu"><b>{(user.name ?? "OW").slice(0, 2).toUpperCase()}</b><span>{user.name}</span><ChevronDown size={14} /></button><ProfilePopover variant="staff" user={user} roleLabel="Owner / Super Admin" triggerRef={profileBtn} open={profileOpen} onClose={() => setProfileOpen(false)} onSignOut={() => signOut({ callbackUrl: "/" })} onSettings={() => setSettingsOpen(true)} soundEnabled={soundOn} onSoundToggle={setSoundOn} /></div></div></header><OperatingDateBanner /><ToastStack controller={toastController} />
      <div className={`workspace-body owner-module${section === "transportation" ? " transportation-body" : ""}`}>{(section === "overview" || section === "exceptions") && <PastCheckoutPanel role="owner" />}{section === "admins" ? <><HavenAccess scope="owner" actorId={user.id} creating={creating} setCreating={setCreating} /></> : section === "audit" || section === "security" ? <HavenActivity role="owner" view={section} onView={setSection} /> : section === "insights" ? <PredictiveInsightsPanel role="owner" view={forecastTab} onViewChange={setForecastTab} /> : section === "website_content" ? <WebsiteContentPanel /> : section === "website_location" ? <LocationContentPanel /> : section === "room_types" ? <RoomCatalogPanel role="owner" /> : section === "promo_codes" ? <BookingRulesPanel role="owner" /> : section === "transport_services" ? <TransportServicesPanel /> : section === "transportation" ? <TransportationPanel role="owner" initialQueue={commandTransport ? "today" : "all"} /> : section === "payments" ? <PaymentSettingsPanel notify={notify} /> : section === "overview" ? <HotelCommandCenter role="owner" onNavigate={commandNavigate} /> : section === "reports" ? <HotelReports role="owner" onMaintenance={() => commandNavigate("maintenance")} /> : hasOversight ? <>
        <OwnerOversight key={section} mode={section} start={start} data={data as OversightData}
          busy={loading} error={loadError} refresh={() => void load(true)} open={setSection} />
        {section === "operations" && <HotelOperationsPanel role="owner" actorId={user.id} />}
      </> : hasDecisions ? <OwnerDecisions data={data as DecisionData} actorId={user.id} busy={loading} error={loadError}
        refresh={() => load(true)} /> : contentLoading ? <div className="empty"><Activity /><h3>Loading executive records…</h3></div> : loadError ? <OwnerEmpty icon={<Activity size={22} />} title="Executive data unavailable" body={loadError} action={<button type="button" className="btn btn-accent" onClick={() => void load()}>Try again</button>} /> : section === "financial" ? <Financial data={data as Row} /> : section === "roles" ? <RolesView data={(data as Row)?.catalogue} principles={(data as Row)?.ownerPrinciples as string[]} /> : section === "policy" ? <Policy item={((data as { policy?: Row } | null)?.policy ?? data) as Row} trail={((data as { trail?: Row[] } | null)?.trail ?? []) as Row[]} edit={editPolicy} /> : null}</div>
    </main><AiDrawerEntry role="owner" module={nav.find(([key]) => key === section)?.[1] ?? "Dashboard"} open={aiOpen} onOpenChange={changeAiOpen} />{settingsOpen && <SettingsDialog isOpen onClose={() => setSettingsOpen(false)} />}{dialogs.view}<CommandPalette isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={ownerCommandItems} />
  </div>;
}

function Title({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) { return <PageHeader variant="default" eyebrow={eyebrow} title={title} subtitle={subtitle} actions={action} />; }
function Cards({ items }: { items: [string, string | number, string, ("good" | "warn" | "bad")?][] }) { return <div className="metric-grid owner-metric-grid" role="list">{items.map(([name, value, hint, tone]) => <article className={`metric-card${tone ? ` tone-${tone}` : ""}`} key={name} role="listitem"><div><span>{name}</span><b>{value}</b><small>{hint}</small></div><i><ShieldCheck size={21} aria-hidden="true" /></i></article>)}</div>; }
function Financial({ data }: { data: Row }) { const metrics = (data?.metrics ?? {}) as Record<string, number>, transactions = (data?.transactions ?? []) as Row[], refunds = (data?.refunds ?? []) as Row[]; const txn = [{ key: "created_at", header: "Time", render: (row: Row) => formatOwnerDate(row.created_at) }, { key: "reservation_id", header: "Reservation", render: (row: Row) => <span className="owner-record-id">{shortId(row.reservation_id)}</span> }, { key: "purpose", header: "Purpose", render: (row: Row) => label(row.purpose) }, { key: "method", header: "Method", render: (row: Row) => badge(row.method) }, { key: "amount", header: "Amount", render: (row: Row) => money(row.amount) }, { key: "status", header: "Status", render: (row: Row) => badge(row.status) }]; return <><Title eyebrow="Executive financial visibility" title="Financial overview" subtitle="Read-only hotel ledger. The day-close Manager corrects folios within your limit and reconciles drawers; Finance pays refunds." /><Cards items={[["Gross collected", money(metrics.grossCollected), "Settled non-refund payments", "good"], ["Refunds issued", money(metrics.refundsIssued), "Separate immutable transactions"], ["Net collections", money(metrics.netCollections), "Collected less refunded", "good"], ["Outstanding", money(metrics.outstandingBalance), "Open folio balances", (metrics.outstandingBalance ?? 0) > 0 ? "warn" : "good"], ["Open cash shifts", metrics.openCashShifts ?? 0, "Shared drawer status", (metrics.openCashShifts ?? 0) > 0 ? "warn" : "good"], ["Awaiting Manager review", metrics.unreconciledShifts ?? 0, "Closed shifts pending review", (metrics.unreconciledShifts ?? 0) > 0 ? "warn" : "good"], ["Cash variance", money(metrics.cashVariance), "Closed shifts", (metrics.cashVariance ?? 0) !== 0 ? "warn" : "good"], ["Reconciliation variance", money(metrics.openReconciliationVariance), "Unresolved statement variance", (metrics.openReconciliationVariance ?? 0) !== 0 ? "warn" : "good"], ["Pending refunds", metrics.pendingRefunds ?? 0, "Sent to Finance", (metrics.pendingRefunds ?? 0) > 0 ? "warn" : "good"], ["Failed refunds", metrics.failedRefunds ?? 0, "Finance follow-up", (metrics.failedRefunds ?? 0) > 0 ? "bad" : "good"]]} /><OwnerCashShiftHistory shifts={(data?.cashShifts ?? []) as Row[]} transactions={transactions} /><div className="dashboard-grid owner-dual-grid owner-finance-grid"><Table title="Recent transactions" rows={transactions} columns={txn} noun="transactions" note="Settled and pending ledger entries, newest first." /><Table title="Refund attention" rows={refunds} columns={[{ key: "created_at", header: "Time", render: (row: Row) => formatOwnerDate(row.created_at) }, { key: "reservation_id", header: "Reservation", render: (row: Row) => <span className="owner-record-id">{shortId(row.reservation_id)}</span> }, { key: "eligible_amount", header: "Amount", render: (row: Row) => money(row.eligible_amount) }, { key: "status", header: "Status", render: (row: Row) => badge(row.status) }]} noun="refunds" note="Finance owns refund payouts — record outcomes in Finance handoffs." /></div></>; }
const POLICY_GROUPS: { title: string; note: string; fields: [string, string][] }[] = [
  { title: "Stay & arrival", note: "Identity, schedule, and eligibility for every new reservation", fields: [["hotel_timezone", "Hotel timezone"], ["check_in_time", "Check-in time"], ["check_out_time", "Checkout time"], ["no_show_cutoff_time", "No-show cutoff"], ["minimum_booking_age", "Minimum booking age"], ["valid_id_required", "Valid ID required at check-in"]] },
  { title: "Cancellation & self-service", note: "Windows count back from the arrival date", fields: [["cancellation_full_refund_days", "Full-refund window"], ["cancellation_partial_refund_days", "Partial-refund window"], ["cancellation_partial_refund_basis_points", "Partial refund rate"], ["self_service_modification_days", "Self-service modification window"]] },
  { title: "Hotel operations", note: "What guests and staff may do without approval", fields: [["early_check_in_allowed", "Early check-in allowed"], ["housekeeping_inspection_required", "Inspection before re-occupancy"], ["incidentals_due", "Incidentals due"], ["pets_allowed", "Pets allowed"], ["smoking_allowed", "Smoking allowed"], ["special_requests_guaranteed", "Special requests guaranteed"], ["email_verification_required", "Email verification required"], ["manager_arrival_risk_minutes", "Arrival risk window"], ["guest_request_overdue_minutes", "Guest-request overdue threshold"], ["housekeeping_turnover_overdue_minutes", "Turnover overdue threshold"]] },
  { title: "Financial documents", note: "Inclusive rates — displayed prices are the full amount guests pay", fields: [["vat_rate_bp", "VAT rate"], ["service_charge_bp", "Service charge rate"]] },
  { title: "Transportation", note: "Hotel-side endpoints for transfer requests", fields: [["transfer_hotel_label", "Hotel label"], ["transfer_hotel_lat", "Hotel latitude"], ["transfer_hotel_lon", "Hotel longitude"]] },
  { title: "Payment destination", note: "Owner-controlled GCash configuration (managed in Payment Settings)", fields: [["gcash_enabled", "GCash deposits enabled"], ["gcash_account_name", "Account name"], ["gcash_mobile_number", "Mobile number"], ["gcash_qr_storage_path", "Official QR"]] },
];
const POLICY_GROUP_ICONS: Record<string, React.ElementType> = {
  "Stay & arrival": Clock,
  "Cancellation & self-service": CalendarDays,
  "Hotel operations": Settings,
  "Financial documents": Receipt,
  "Transportation": CarTaxiFront,
  "Payment destination": QrCode,
  "Additional settings": Tag,
};
const POLICY_EDITABLE_GROUPS = new Set(["Stay & arrival", "Cancellation & self-service", "Hotel operations", "Financial documents"]);
function policyFieldIcon(key: string): React.ElementType {
  if (key.includes("timezone")) return Globe;
  if (key.includes("time") || key.includes("cutoff") || key.includes("sla") || key.includes("minutes")) return key.includes("sla") || key.includes("minutes") ? Timer : Clock;
  if (key.includes("days")) return CalendarDays;
  if (key.includes("basis_points") || key.includes("percent") || key.includes("rate")) return Percent;
  if (key.includes("lat") || key.includes("lon") || key.includes("label")) return key.includes("label") ? Tag : MapPin;
  if (key.includes("age")) return Users;
  if (key.includes("email")) return Mail;
  if (key.includes("request") || key.includes("arrival_risk")) return Bell;
  if (key.includes("allowed") || key.includes("required") || key.includes("guaranteed")) return ShieldCheck;
  if (key.includes("amount") || key.includes("balance") || key.includes("revenue") || key.includes("refund") || key.includes("credit")) return Receipt;
  if (key.includes("pets") || key.includes("special")) return Star;
  return CircleDot;
}
function Policy({ item, trail, edit }: { item: Row; trail?: Row[]; edit: (item: Row, group?: string) => void }) { const known = new Set(POLICY_GROUPS.flatMap((group) => group.fields.map(([key]) => key))); const extras = Object.entries(item ?? {}).filter(([key]) => !known.has(key) && !["key", "version", "updated_at"].includes(key)); const groups = [...POLICY_GROUPS, ...(extras.length ? [{ title: "Additional settings", note: "Recorded on the policy row", fields: extras.map(([key]) => [key, label(key)] as [string, string]) }] : [])]; const value = (key: string) => key === "gcash_qr_storage_path" ? (item?.[key] ? "Configured" : "Not configured") : formatValue(key, item?.[key]); const changes = (trail ?? []).map((entry) => ({ ...entry, id: String(entry.id ?? entry.created_at) })); return <><Title eyebrow="Final policy authority" title="Critical hotel policy" subtitle="Updates affect future operations only. Historical reservation and financial snapshots remain unchanged." action={<button className="btn btn-accent" onClick={() => edit(item)}>Update critical policy</button>} />{item?.updated_at && <p className="owner-policy-meta">Version {label(item.version)} · updated {formatOwnerDate(item.updated_at)}</p>}<div className="owner-policy-groups">{groups.map((group) => { const GroupIcon = POLICY_GROUP_ICONS[group.title] ?? Tag; const editable = POLICY_EDITABLE_GROUPS.has(group.title); return <section className="data-panel owner-panel owner-policy-card" key={group.title} aria-label={group.title}><div className="panel-heading owner-policy-head"><span className="owner-policy-icon" aria-hidden="true"><GroupIcon size={18} /></span><div><h3>{group.title}</h3><p>{group.note}</p></div>{editable && <button type="button" className="table-action" onClick={() => edit(item, group.title)} aria-label={`Edit ${group.title}`}><Pencil size={13} aria-hidden="true" />Edit</button>}</div><dl>{group.fields.filter(([key]) => key in (item ?? {})).map(([key, name]) => { const FieldIcon = policyFieldIcon(key); return <div key={key} className="owner-policy-field"><span className="owner-policy-field-icon" aria-hidden="true"><FieldIcon size={15} /></span><div className="owner-policy-field-copy"><dt>{name}</dt><dd>{value(key)}</dd></div></div>; })}</dl></section>; })}</div><OwnerSectionHead title="Policy change history" note="Every policy update is recorded with its reason." /><OwnerTablePanel title="Policy change history" noun="changes" note="Newest first · Executive source order retained." rows={changes} columns={[{ key: "created_at", header: "When", render: (row) => formatOwnerDate(row.created_at) }, { key: "actorName", header: "Changed by", render: (row) => String(row.actorName ?? "—") }, { key: "after_data", header: "New values", render: (row) => <span>{summarizePolicyChanges((row.after_data ?? {}) as Row).map((line) => <span key={line} className="owner-change-line">{line}</span>)}</span> }, { key: "reason", header: "Reason", render: (row) => String(((row.after_data ?? {}) as Row).reason ?? "—") }]} empty={<OwnerEmpty icon={<FileText size={22} />} title="No policy changes" body="Recorded policy updates will appear here." />} /></>; }
type OwnerTableColumn = string | { key: string; header?: string; render: (row: Row) => ReactNode };
function Table({ title, rows, columns, noun = "records", note = "Executive source order retained.", pageSize = 10, empty, bare = false }: { title: string; rows: Row[]; columns: OwnerTableColumn[]; noun?: string; note?: string; pageSize?: number; empty?: ReactNode; bare?: boolean }) {
  const page = useTablePagination(rows, pageSize);
  const cols = columns.map((column) => typeof column === "string" ? { key: column, header: label(column), render: (row: Row) => formatValue(column, row[column]) } : { key: column.key, header: column.header ?? label(column.key), render: column.render });
  const body = <>{rows.length === 0 ? (empty ?? <div className="empty"><p>No matching records.</p></div>) : <div className="table-scroll"><table aria-label={title}><thead><tr>{cols.map((column) => <th key={column.key} scope="col">{column.header}</th>)}</tr></thead><tbody>{page.rows.map((row, index) => <tr key={String(row.id ?? `${title}-${index}`)}>{cols.map((column) => <td key={column.key}>{column.render(row)}</td>)}</tr>)}</tbody></table></div>}{rows.length > 0 && <TablePagination {...page} onPageChange={page.setPage} noun={noun} note={note} />}</>;
  if (bare) return <div className="owner-bare-table">{body}</div>;
  return <article className="data-panel owner-table"><div className="panel-heading"><div><h3>{title}</h3><p>{rows.length} authoritative {rows.length === 1 ? noun.replace(/s$/, "") : noun}</p></div></div>{body}</article>;
}
