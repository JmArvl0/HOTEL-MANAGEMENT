"use client";

import AiDrawerEntry from "@/components/ai/ai-drawer-entry";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";

import HotelOperationsPanel, { OperatingDateBanner } from "@/components/manager/hotel-operations-panel";


import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { signOut } from "next-auth/react";
import Link from "next/link";
import { Activity, BarChart3, BedDouble, Bell, Building2, CalendarDays, CarTaxiFront, ChevronDown, ChevronRight, CircleDollarSign, CircleDot, ClipboardCheck, Clock, Eye, FileText, Globe, Image, KeyRound, LogOut, Mail, MapPin, PanelLeftClose, Percent, Pencil, QrCode, Receipt, Search, Settings, ShieldCheck, Star, Tag, Timer, Users } from "lucide-react";
import { ArrowLeft, ArrowRight, Wallet } from "lucide-react";
import { CommandPalette, type CommandItem } from "@/components/ui/command-palette";
import { ThemeToggle } from "@/components/theme-toggle";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/Navigation";
import { HavenLogo } from "@/components/ui/haven-logo";
import HotelCommandCenter, { type CommandDestination } from "@/components/manager/hotel-command-center";
import { HotelReports } from "@/components/manager/analytical-report-panel";
import {
  OwnerToolbar,
  OwnerEmpty,
  OwnerSectionHead,
  OwnerCollapse,
  OwnerTabs,
  OwnerTablePanel,
  useOwnerSearch,
  formatOwnerDate,
  formatPolicyValue,
  summarizePolicyChanges,
  OWNER_ROLE_META,
} from "@/components/owner/owner-primitives";
import { SettingsDialog } from "@/components/ui/SettingsDialog";
import { ProfilePopover } from "@/components/ui/ProfilePopover";
import { useNotificationSound } from "@/components/ui/sound-toggle";
import RoomCatalogPanel from "@/components/catalog/room-catalog-panel";
import PaymentSettingsPanel from "@/components/owner/payment-settings-panel";
import OwnerCashShiftHistory from "@/components/owner/owner-cash-shift-history";
import TransportServicesPanel from "@/components/catalog/transport-vehicle-types-panel";
import WebsiteContentPanel from "@/components/admin/website-content-panel";
import LocationContentPanel from "@/components/admin/location-content-panel";
import TransportationPanel from "@/components/manager/transportation-panel";
import PredictiveInsightsPanel from "@/components/manager/predictive-insights-panel";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { TablePagination, sortTableRows, useTablePagination } from "@/components/ui/table-pagination";
import type { FormField } from "@/components/ui/FormDialog";
import type { AccountingLedger } from "@/lib/accounting";
import financeStyles from "./owner-financial-overview.module.css";

type Section = "overview" | "insights" | "operations" | "financial" | "departments" | "admins" | "roles" | "policy" | "payments" | "exceptions" | "audit" | "security" | "reports" | "website_content" | "website_location" | "room_types" | "transport_services" | "transportation";
type User = { id: string; name?: string | null; email?: string | null; role: "owner" };
type Row = Record<string, unknown>;

const nav: [Section, string, React.ElementType][] = [
  ["overview", "Dashboard", BarChart3], ["insights", "Predictive Analytics", BarChart3], ["operations", "Executive Operations", BedDouble], ["financial", "Financial Overview", CircleDollarSign], ["departments", "Departments", Building2], ["admins", "Admin Governance", Users], ["roles", "Roles & Permissions", ShieldCheck], ["policy", "Critical Policies", Settings], ["payments", "Payment Settings", QrCode], ["exceptions", "Owner Exceptions", ClipboardCheck], ["room_types", "Room Types & Photos", Image], ["transport_services", "Transfer Vehicles", CarTaxiFront], ["website_content", "Website Content", MapPin], ["website_location", "Location & Places", MapPin], ["transportation", "Transportation", CarTaxiFront], ["audit", "System Audit", FileText], ["security", "Security Events", KeyRound], ["reports", "Executive Reports", Activity]
];
// Presentational grouping only — every section stays reachable; no RBAC here (owner sees all modules).
export const NAV_GROUPS: { id: string; label: string; sections: Section[] }[] = [
  { id: "executive", label: "Executive", sections: ["overview", "insights", "operations", "financial", "departments"] },
  { id: "governance", label: "Governance", sections: ["admins", "roles", "policy", "payments", "exceptions", "audit", "security", "reports"] },
  { id: "catalog", label: "Catalog", sections: ["room_types", "transport_services", "transportation", "website_content", "website_location"] }
];
const label = (value: unknown) => String(value ?? "—").replace(/([a-z])([A-Z])/g, "$1 $2").replaceAll("_", " ");
// System Administrator display name: internal role id stays "admin".
const roleLabel = (role: unknown) => String(role) === "admin" ? "System Administrator" : label(role);
const money = (value: unknown) => new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(Number(value || 0));
const badge = (value: unknown) => <StatusBadge status={String(value ?? "")} label={label(value)} />;
const shortId = (value: unknown) => { const text = String(value ?? ""); return text.length > 12 ? `${text.slice(0, 8)}…` : text; };
const sub = (main: unknown, secondary: unknown) => <>{label(main)}{secondary !== null && secondary !== undefined && String(secondary) !== "" ? <><br /><small>{String(secondary)}</small></> : null}</>;
// Presentation-only value formatting (delegates to the shared primitive so
// day/hour counts and basis points never render as currency). Stored values
// are never touched.
const formatValue = (key: string, value: unknown) => formatPolicyValue(key, value);
const requiredText = (msg: string) => (value: unknown) => typeof value === "string" && value.trim() ? null : `${msg} is required`;
const requiredNumber = (msg: string) => (value: unknown) => { const n = value === "" ? NaN : Number(value); return Number.isFinite(n) ? null : `${msg} is required`; };
const emailField = (msg: string) => (value: unknown) => requiredText(msg)(value) ?? (typeof value === "string" && /^\S+@\S+\.\S+$/.test(value.trim()) ? null : "Enter a valid email address");
const timeField = (msg: string) => (value: unknown) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : `${msg} must be HH:MM (24-hour)`;
const STATUS_OPTIONS = [["active", "Active"], ["inactive", "Inactive"], ["suspended", "Suspended"]].map(([value, optLabel]) => ({ value, label: optLabel }));

export default function OwnerDashboardClient({ user, sessionExpiresAt }: { user: User; sessionExpiresAt?: string | null }) {
  const [section, setSection] = useState<Section>("overview");
  const [commandTransport, setCommandTransport] = useState(false);
  function commandNavigate(destination: CommandDestination) {
    if (destination === "transport") { setCommandTransport(true); setSection("transportation"); return; }
    const destinations = { rooms: "operations", arrivals: "operations", departures: "operations", housekeeping: "departments", maintenance: "operations", requests: "departments", finance: "financial", stock: "departments", approvals: "exceptions", forecast: "reports", reports: "reports" } as const;
    setSection(destinations[destination]);
  }
  const [data, setData] = useState<unknown>(null);
  const [loadedSection, setLoadedSection] = useState<Section | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const loadRequest = useRef(0);
  const toastController = useToasts();
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const changeAiOpen = useCallback((next: boolean) => {
    setAiOpen(next);
    if (!next) return;
    setMenu(false);
    setCollapsed(true);
  }, []);
  useEffect(() => { try { if (window.localStorage.getItem("haven-owner-sidebar-collapsed") === "true") setCollapsed(true); } catch { } }, []);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const toggleGroup = (id: string) => setOpenGroups((prev) => { const next = { ...prev, [id]: !(prev[id] ?? false) }; window.localStorage.setItem("haven-owner-sidebar-groups", JSON.stringify(next)); return next; });
  useEffect(() => { const timer = window.setTimeout(() => { try { const saved: unknown = JSON.parse(window.localStorage.getItem("haven-owner-sidebar-groups") ?? "{}"); if (saved && typeof saved === "object") setOpenGroups(saved as Record<string, boolean>); } catch { } }, 0); return () => window.clearTimeout(timer); }, []);
  const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => { toastController.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) }); };
  const dialogs = useActionDialogs();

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

  const ownerCommandItems: CommandItem[] = useMemo(() => {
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
        onSelect: () => { void createAdmin(); }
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
    return [...navItems, ...actionItems];
  }, []);
  const load = useCallback(async () => {
    const requestedSection = section;
    const requestId = ++loadRequest.current;
    if (section === "overview" || section === "insights" || section === "reports" || section === "website_content" || section === "website_location" || section === "room_types" || section === "transport_services" || section === "transportation" || section === "payments") { setLoading(false); return; }
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetchPublic(`/api/owner/data?section=${requestedSection}`, { cache: "no-store" });
      const body = await readResponse(response);
      if (requestId !== loadRequest.current) return;
      if (!response.ok || body.data == null) throw new Error(body.error ?? "Unable to load executive data.");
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
  async function createAdmin() {
    const data = await dialogs.askForm({
      title: "Create Admin account",
      description: "Admin starts inactive and requires a one-time secure recovery link to set a password.",
      submitText: "Create Admin",
      fields: [
        { key: "name", label: "Admin name", type: "text", required: true, validation: requiredText("Admin name") },
        { key: "email", label: "Admin email", type: "email", required: true, validation: emailField("Admin email") },
        { key: "department", label: "Department", type: "text", defaultValue: "Administration" },
        { key: "employeeReference", label: "Employee reference (optional)", type: "text" },
        { key: "reason", label: "Why is this Admin account required?", type: "textarea", required: true, validation: requiredText("Reason") },
      ],
    });
    if (!data) return;
    const email = String(data.email).trim();
    const body = await send("/api/admin/users", { name: String(data.name), email, role: "admin", department: String(data.department ?? ""), employeeReference: String(data.employeeReference ?? ""), reason: String(data.reason), idempotencyKey: crypto.randomUUID() });
    if (body) notify("Admin created inactive. Initiate secure recovery to issue a one-time setup link.");
  }
  async function adminAction(item: Row, action: "status" | "recovery") {
    const isStatus = action === "status";
    const fields: FormField[] = isStatus
      ? [
        { key: "status", label: "New status", type: "select", required: true, defaultValue: String(item.account_status ?? "active"), options: STATUS_OPTIONS },
        { key: "reason", label: "Reason for this Admin lifecycle change", type: "textarea", required: true, validation: requiredText("Reason") },
      ]
      : [{ key: "reason", label: "Reason for critical Admin recovery", type: "textarea", required: true, validation: requiredText("Reason") }];
    const data = await dialogs.askForm({
      title: isStatus ? "Change Admin lifecycle" : "Reset Admin access",
      description: `${label(item.name)} · ${label(item.email)}`,
      submitText: "Apply change",
      fields,
    });
    if (!data) return;
    const payload: Row = { action, reason: String(data.reason), version: item.auth_version };
    if (isStatus) payload.status = String(data.status);
    const body = await send(`/api/admin/users/${item.id}/action`, payload);
    if (body && action === "recovery") { await navigator.clipboard.writeText(String(body.data.recoveryUrl)); notify(`One-time recovery link copied. Expires ${new Date(body.data.expiresAt).toLocaleString()}.`); }
  }
  async function reviewException(item: Row, decision: "approve" | "reject") {
    const reason = await dialogs.askPrompt({
      title: decision === "approve" ? "Authorize exception" : "Reject exception",
      message: decision === "approve"
        ? "Authorizing permits the responsible department to execute this escalation. It does not perform their work."
        : "Rejecting records the decision and returns the exception to the responsible department.",
      label: `${decision === "approve" ? "Authorization" : "Rejection"} reason`,
      placeholder: "Record your executive justification…",
      required: true,
      submitText: decision === "approve" ? "Authorize" : "Reject",
    });
    if (!reason) return;
    const body = await send(`/api/owner/exceptions/${item.id}/review`, { decision, reason, version: item.version });
    if (body) notify(decision === "approve" ? "Exception authorized. The responsible department must execute it." : "Exception rejected and recorded.");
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

  const rows = Array.isArray(data) ? data as Row[] : [];
  const contentLoading = loading || loadedSection !== section;
  const toggleSidebar = () => { if (window.matchMedia("(max-width: 1000px)").matches) setMenu(false); else { const next = !collapsed; if (!next) setAiOpen(false); setCollapsed(next); window.localStorage.setItem("haven-owner-sidebar-collapsed", String(next)); } };
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [soundOn, setSoundOn] = useNotificationSound();
  const profileBtn = useRef<HTMLButtonElement>(null);
  return <div className={`app-shell owner-workspace${collapsed ? " sidebar-collapsed" : ""}`} data-owner-section={section}>
    <aside id="owner-navigation" className={`sidebar${menu ? " open" : ""}${collapsed ? " collapsed" : ""}`}>
      <div className="sidebar-top"><div className="brand"><button className="brand-mark sidebar-brand-toggle" onClick={toggleSidebar} aria-label={collapsed ? "Expand navigation" : "Collapse navigation"} aria-controls="owner-navigation" aria-expanded={!collapsed} title={collapsed ? "Expand navigation" : "Collapse navigation"}><HavenLogo size={48} small /></button><Link href="/" className="brand-copy" aria-label="Hotel homepage" title="Hotel homepage">HAVEN<small>OWNER GOVERNANCE</small></Link><button className="sidebar-collapse-button" onClick={toggleSidebar} aria-label="Collapse navigation" aria-controls="owner-navigation" aria-expanded={!collapsed} title="Collapse navigation"><PanelLeftClose size={16} /></button></div></div>
      <nav aria-label="Modules">{NAV_GROUPS.map((group) => {
        const open = (openGroups[group.id] ?? false) || group.sections.includes(section); return <div className="nav-group-wrap" key={group.id}>
          <button className="nav-caption nav-group-header" aria-expanded={open} aria-controls={`nav-group-${group.id}`} onClick={() => toggleGroup(group.id)}><span className="nav-group-label">{group.label}</span><ChevronRight size={13} className="nav-group-chevron" aria-hidden="true" /></button>
          <div className={`nav-group${open ? " open" : ""}`} id={`nav-group-${group.id}`}><div className="nav-group-items">{nav.filter(([key]) => group.sections.includes(key)).map(([key, text, Icon]) => <button key={key} className={section === key ? "active" : ""} onClick={() => { setSection(key); setMenu(false); }} title={text}><Icon size={18} /><span className="nav-label">{text}</span></button>)}</div></div>
        </div>;
      })}</nav>
    </aside>
    <main className="workspace"><header className="app-header"><button className="menu-btn brand-menu-btn" onClick={() => { setAiOpen(false); setMenu(true); }} aria-label="Open navigation"><span className="brand-mark"><HavenLogo size={31} small /></span></button><div><p>{nav.find((item) => item[0] === section)?.[1]}</p><small>Provisional Owner / Super Admin Governance Baseline</small></div><div className="header-actions"><button type="button" className="saas-header-search-btn" onClick={() => setCmdOpen(true)} aria-label="Search or jump to... (Press Cmd+K)" title="Search or jump to... (Cmd+K)"><Search size={14} /><span suppressHydrationWarning>Search...</span><kbd className="saas-kbd">⌘K</kbd></button><SessionExpiryGuard expiresAt={sessionExpiresAt} /><ThemeToggle /><div className="profile-menu-wrap"><button ref={profileBtn} type="button" className="profile-menu-btn" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen} aria-haspopup="menu" aria-label="Account menu"><b>{(user.name ?? "OW").slice(0, 2).toUpperCase()}</b><span>{user.name}</span><ChevronDown size={14} /></button><ProfilePopover variant="staff" user={user} roleLabel="Owner / Super Admin" triggerRef={profileBtn} open={profileOpen} onClose={() => setProfileOpen(false)} onSignOut={() => signOut({ callbackUrl: "/" })} onSettings={() => setSettingsOpen(true)} soundEnabled={soundOn} onSoundToggle={setSoundOn} /></div></div></header><OperatingDateBanner /><ToastStack controller={toastController} />
      <div className={`workspace-body owner-module${section === "transportation" ? " transportation-body" : ""}`}>{section === "insights" ? <PredictiveInsightsPanel role="owner" /> : section === "website_content" ? <WebsiteContentPanel /> : section === "website_location" ? <LocationContentPanel /> : section === "room_types" ? <RoomCatalogPanel role="owner" /> : section === "transport_services" ? <TransportServicesPanel /> : section === "transportation" ? <TransportationPanel role="owner" initialQueue={commandTransport ? "today" : "all"} /> : section === "payments" ? <PaymentSettingsPanel notify={notify} /> : section === "overview" ? <HotelCommandCenter role="owner" onNavigate={commandNavigate} /> : section === "reports" ? <HotelReports role="owner" /> : contentLoading ? <div className="empty"><Activity /><h3>Loading executive records…</h3></div> : loadError ? <OwnerEmpty icon={<Activity size={22} />} title="Executive data unavailable" body={loadError} action={<button type="button" className="btn btn-accent" onClick={() => void load()}>Try again</button>} /> : section === "operations" ? <><Operations data={data as { metrics: Record<string, number>; departmentSummary: Record<string, Record<string, number>>; risks: Record<string, Row[]>; trend: Row[] }} /><HotelOperationsPanel role="owner" /></> : section === "financial" ? <Financial data={data as AccountingLedger | null} /> : section === "departments" ? <Departments data={data as { departmentSummary: Record<string, Record<string, number>>; risks: Record<string, Row[]> }} /> : section === "admins" ? <Admins rows={rows} currentId={user.id} createAdmin={createAdmin} action={adminAction} /> : section === "roles" ? <Roles data={data as { catalogue: Record<string, string[]>; ownerPrinciples: string[] }} /> : section === "policy" ? <Policy item={((data as { policy?: Row } | null)?.policy ?? data) as Row} trail={((data as { trail?: Row[] } | null)?.trail ?? []) as Row[]} edit={editPolicy} /> : section === "exceptions" ? <Exceptions rows={rows} review={reviewException} /> : section === "audit" || section === "security" ? <Audit rows={rows} security={section === "security"} /> : null}</div>
    </main><AiDrawerEntry role="owner" module={nav.find(([key]) => key === section)?.[1] ?? "Dashboard"} open={aiOpen} onOpenChange={changeAiOpen} />{settingsOpen && <SettingsDialog isOpen onClose={() => setSettingsOpen(false)} />}{dialogs.view}<CommandPalette isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={ownerCommandItems} />
  </div>;
}

function Title({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: React.ReactNode }) { return <PageHeader variant="default" eyebrow={eyebrow} title={title} subtitle={subtitle} actions={action} />; }
function Cards({ items }: { items: [string, string | number, string, ("good" | "warn" | "bad")?][] }) { return <div className="metric-grid owner-metric-grid" role="list">{items.map(([name, value, hint, tone]) => <article className={`metric-card${tone ? ` tone-${tone}` : ""}`} key={name} role="listitem"><div><span>{name}</span><b>{value}</b><small>{hint}</small></div><i><ShieldCheck size={21} aria-hidden="true" /></i></article>)}</div>; }
function Operations({ data }: { data: { metrics: Record<string, number>; departmentSummary: Record<string, Record<string, number>>; risks: Record<string, Row[]>; trend: Row[] } }) { return <><Title eyebrow="Cross-department visibility" title="Executive operations" subtitle="Read-only operational truth. Front Desk, Housekeeping, Maintenance, Accounting, and Manager retain execution ownership." /><Cards items={[["Current occupancy", `${data.metrics.occupancy ?? 0}%`, "Live room rack · serviceable rooms"], ["Blocked rooms", data.metrics.blockedRooms ?? 0, "Maintenance technical truth", (data.metrics.blockedRooms ?? 0) > 0 ? "bad" : "good"], ["Overdue room care", data.metrics.overdueHousekeeping ?? 0, "Housekeeping remains responsible", (data.metrics.overdueHousekeeping ?? 0) > 0 ? "warn" : "good"], ["Critical repairs", data.metrics.criticalMaintenance ?? 0, "Maintenance remains responsible", (data.metrics.criticalMaintenance ?? 0) > 0 ? "bad" : "good"]]} /><div className="dashboard-grid owner-insight-grid"><SummaryPanel title="Department workload" values={data.departmentSummary} /><section className="data-panel owner-panel" aria-label="Attention required"><div className="panel-heading"><div><h3>Attention required</h3><p>Grouped risk queues — expand a group for detail</p></div></div><RiskPanels risks={data.risks} /></section></div></>; }
function Departments({ data }: { data: { departmentSummary: Record<string, Record<string, number>>; risks: Record<string, Row[]> } }) { const tabs: { key: string; label: string; count: number }[] = RISK_GROUPS.map(([key, title]) => ({ key, label: title, count: (data.risks?.[key] ?? []).length })); const [active, setActive] = useState(() => tabs.find((tab) => tab.count > 0)?.key ?? tabs[0].key); const activeTitle = tabs.find((tab) => tab.key === active)?.label ?? tabs[0].label; return <><Title eyebrow="Performance and risk" title="Department oversight" subtitle="Authoritative queue counts and high-risk drilldowns without duplicate operational task managers." /><SummaryPanel title="Department status" values={data.departmentSummary} /><OwnerSectionHead title="Operational issues" note="One queue at a time — counts update live, no refetch on switch" /><OwnerTabs tabs={tabs} active={active} onChange={setActive} label="Operational issue queues" /><Table title={activeTitle} rows={data.risks?.[active] ?? []} columns={riskColumns(active)} noun="records" note="Executive source order retained." /></>; }
const FINANCIAL_TITLES = {
  transactions: "Recent transactions",
  refunds: "Refund attention",
  cashShifts: "Cash shift history",
} as const;

type FinancialView = keyof typeof FINANCIAL_TITLES;

const financeReservationColumn = { key: "reservation_id", header: "Reservation", render: (row: Row) => <span className="owner-record-id" title={String(row.reservation_id ?? "")}>{shortId(row.reservation_id)}</span> };
const financeTimeColumn = { key: "created_at", header: "Time", render: (row: Row) => formatOwnerDate(row.created_at) };
const financeStatusColumn = { key: "status", header: "Status", render: (row: Row) => badge(row.status) };

const FINANCIAL_COLUMNS = {
  transactions: [
    financeTimeColumn, financeReservationColumn,
    { key: "purpose", header: "Purpose", render: (row: Row) => label(row.purpose) },
    { key: "method", header: "Method", render: (row: Row) => badge(row.method) },
    { key: "amount", header: "Amount", render: (row: Row) => money(row.amount) },
    financeStatusColumn,
  ],
  refunds: [
    financeTimeColumn, financeReservationColumn,
    { key: "eligible_amount", header: "Amount", render: (row: Row) => money(row.eligible_amount) },
    financeStatusColumn,
  ],
};

function Financial({ data }: { data: AccountingLedger | null }) {
  const [view, setView] = useState<FinancialView | null>(null);
  const returnTo = useRef<FinancialView | null>(null);
  const focusBack = useCallback((button: HTMLButtonElement | null) => { button?.focus(); }, []);
  const {
    netCollections = 0, grossCollected = 0, refundsIssued = 0, outstandingBalance = 0,
    openCashShifts = 0, unreconciledShifts = 0, cashVariance = 0, openReconciliationVariance = 0,
    pendingRefunds = 0, failedRefunds = 0,
  } = data?.metrics ?? {};
  const transactions = data?.transactions ?? [];
  const refunds = data?.refunds ?? [];
  const cashShifts = data?.cashShifts ?? [];

  const seeAll = (target: FinancialView) => (
    <button
      type="button"
      className={`btn btn-soft ${financeStyles.navigationButton}`}
      aria-label={`See all ${FINANCIAL_TITLES[target].toLowerCase()}`}
      onClick={() => setView(target)}
      ref={(button) => {
        if (button && returnTo.current === target) {
          button.focus();
          returnTo.current = null;
        }
      }}
    >
      See all <ArrowRight size={15} aria-hidden="true" />
    </button>
  );

  if (view) {
    return (
      <div className={financeStyles.detail}>
        <button
          ref={focusBack}
          type="button"
          className={`btn btn-soft ${financeStyles.navigationButton}`}
          onClick={() => {
            returnTo.current = view;
            setView(null);
          }}
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back to Financial Overview
        </button>
        {view === "cashShifts" ? (
          <OwnerCashShiftHistory shifts={cashShifts} transactions={transactions} />
        ) : (
          <Table
            heading="h1"
            title={FINANCIAL_TITLES[view]}
            rows={view === "transactions" ? transactions : refunds}
            columns={FINANCIAL_COLUMNS[view]}
            noun={view}
            note={view === "transactions" ? "Settled and pending ledger entries, newest first." : "Accounting owns settlement."}
          />
        )}
      </div>
    );
  }

  return (
    <div className={financeStyles.overview}>
      <PageHeader title="Financial overview" subtitle="Read-only view of the Accounting ledger." />
      <div className={`metric-grid owner-metric-grid ${financeStyles.kpis}`} role="list" aria-label="Collections and balances">
        <article className={`metric-card ${financeStyles.net}`} role="listitem">
          <i><Wallet size={22} aria-hidden="true" /></i>
          <div><span>Net collections</span><b>{money(netCollections)}</b><small>Collected less refunded</small></div>
        </article>
        <article className="metric-card" role="listitem"><div><span>Gross collected</span><b>{money(grossCollected)}</b><small>Settled non-refund payments</small></div></article>
        <article className="metric-card" role="listitem"><div><span>Refunds issued</span><b>{money(refundsIssued)}</b><small>Refunded to guests</small></div></article>
        <article className="metric-card" role="listitem"><div><span>Outstanding</span><b>{money(outstandingBalance)}</b><small>Open folio balances</small></div></article>
      </div>
      <div className={`dashboard-grid owner-dual-grid ${financeStyles.columns}`}>
        <section className={`data-panel ${financeStyles.summary}`} aria-labelledby="owner-cash-reconciliation">
          <h2 id="owner-cash-reconciliation">Cash &amp; reconciliation</h2>
          <dl className={financeStyles.cashMetrics}>
            <div><dt>Open cash shifts</dt><dd>{openCashShifts}</dd></div>
            <div><dt>Awaiting Accounting</dt><dd>{unreconciledShifts}</dd></div>
            <div><dt>Cash variance</dt><dd>{money(cashVariance)}</dd></div>
            <div><dt>Reconciliation variance</dt><dd>{money(openReconciliationVariance)}</dd></div>
          </dl>
        </section>
        <section className={`data-panel ${financeStyles.summary}`} aria-labelledby="owner-refund-status">
          <h2 id="owner-refund-status">Refund status</h2>
          <dl>
            <div><dt>Pending refunds</dt><dd>{pendingRefunds > 0 ? <span className={financeStyles.pending}>{pendingRefunds}</span> : pendingRefunds}</dd></div>
            <div><dt>Failed refunds</dt><dd>{failedRefunds > 0 ? <span className={financeStyles.failed}>{failedRefunds}</span> : failedRefunds}</dd></div>
          </dl>
        </section>
      </div>
      <div className={`dashboard-grid owner-dual-grid ${financeStyles.columns}`}>
        <Table heading="h2" title={FINANCIAL_TITLES.transactions} rows={transactions} columns={FINANCIAL_COLUMNS.transactions} preview={{ limit: 3, action: seeAll("transactions") }} />
        <Table heading="h2" title={FINANCIAL_TITLES.refunds} rows={refunds} columns={FINANCIAL_COLUMNS.refunds.slice(1)} preview={{ limit: 2, action: seeAll("refunds") }} />
      </div>
      <OwnerCashShiftHistory shifts={cashShifts} transactions={transactions} previewAction={seeAll("cashShifts")} />
    </div>
  );
}
function Admins({ rows, currentId, createAdmin, action }: { rows: Row[]; currentId: string; createAdmin: () => void; action: (item: Row, action: "status" | "recovery") => void }) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const searched = useOwnerSearch(rows, search);
  const visible = sortTableRows(searched.filter((item) => (role === "all" || String(item.role) === role) && (status === "all" || String(item.account_status) === status)), (item) => String(item.name ?? item.email ?? ""));
  const roleOptions = [{ value: "all", label: "All roles" }, ...Array.from(new Set(rows.map((item) => String(item.role ?? "")).filter(Boolean))).map((value) => ({ value, label: roleLabel(value) }))];
  const statusOptions = [{ value: "all", label: "All statuses" }, ...Array.from(new Set(rows.map((item) => String(item.account_status ?? "")).filter(Boolean))).map((value) => ({ value, label: label(value) }))];
  const clearAll = () => { setSearch(""); setRole("all"); setStatus("all"); };
  return <><Title eyebrow="Protected administration" title="Owner and Admin accounts" subtitle="Owner governs Admin accounts. Owner self-lockout and last-active-Owner protections are enforced server-side." action={<button className="btn btn-accent" onClick={createAdmin}>Create Admin</button>} /><Cards items={[["Owners", rows.filter((item) => item.role === "owner").length, "Protected executive authority"], ["System Administrators", rows.filter((item) => item.role === "admin").length, "Governed admin accounts"], ["Active privileged accounts", rows.filter((item) => item.active).length, "Can sign in today", "good"], ["Recovery required", rows.filter((item) => item.recovery_required).length, "Awaiting secure setup", rows.some((item) => item.recovery_required) ? "warn" : "good"]]} /><OwnerToolbar search={search} setSearch={setSearch} searchLabel="Search accounts" searchPlaceholder="Search by name or email…" filters={[{ label: "Role", value: role, onChange: setRole, options: roleOptions }, { label: "Status", value: status, onChange: setStatus, options: statusOptions }]} resultCount={visible.length} resultNoun="accounts" onClear={clearAll} /><Table title="Privileged accounts" rows={visible} columns={[{ key: "name", header: "Name", render: (item) => <strong>{label(item.name)}</strong> }, { key: "email", header: "Email", render: (item) => label(item.email) }, { key: "role", header: "Role", render: (item) => roleLabel(item.role) }, { key: "account_status", header: "Status", render: (item) => badge(item.account_status) }, { key: "recovery_required", header: "Recovery", render: (item) => (item.recovery_required ? "Required" : "No") }, { key: "actions", header: "Actions", render: (item) => (item.role === "admin" && item.id !== currentId ? <div className="reservation-actions"><button className="table-action" onClick={() => action(item, "status")}>Lifecycle</button><button className="table-action" onClick={() => action(item, "recovery")}>Recovery</button></div> : <span className="owner-protected">Protected Owner</span>) }]} noun="accounts" note="Alphabetical by account name." /></>;
}
function Roles({ data }: { data: { catalogue: Record<string, string[]>; ownerPrinciples: string[] } }) { const entries = Object.entries(data.catalogue ?? {}); const top = entries.filter(([role]) => role === "owner" || role === "admin"); const rest = entries.filter(([role]) => role !== "owner" && role !== "admin"); const allows = (data.ownerPrinciples ?? []).filter((item) => !/^no\s/i.test(item)); const limits = (data.ownerPrinciples ?? []).filter((item) => /^no\s/i.test(item)); const card = (role: string, capabilities: string[], featured: boolean) => { const meta = OWNER_ROLE_META[role]; const Icon = meta?.Icon ?? ShieldCheck; return <article className={`panel owner-role-card${featured ? " owner-role-featured" : ""}`} key={role}><header><span className="owner-role-icon" aria-hidden="true"><Icon size={18} /></span><div><h3>{roleLabel(role)}</h3><small>{meta?.summary ?? "Fixed system role"}</small></div><span className="owner-role-count">{capabilities.length}</span></header><ul>{capabilities.map((capability) => <li key={capability}>{capability}</li>)}</ul></article>; }; return <><Title eyebrow="Fixed permission catalogue" title="Authority hierarchy" subtitle="Who controls what in HAVEN. Owner controls protected governance but cannot inject arbitrary permissions or bypass departmental truth." /><OwnerSectionHead title="Highest authority" note="Protected executive roles" /><div className="dashboard-grid owner-role-grid owner-role-top">{top.map(([role, capabilities]) => card(role, capabilities, true))}</div><OwnerSectionHead title="Operational roles" note="Fixed capabilities — display only, never edited here" /><div className="dashboard-grid owner-role-grid">{rest.map(([role, capabilities]) => card(role, capabilities, false))}</div><article className="panel owner-boundaries" aria-label="Owner boundaries"><h3>Owner boundaries</h3><div className="owner-boundaries-grid"><ul>{allows.map((item) => <li className="is-allow" key={item}>{item}</li>)}</ul><ul>{limits.map((item) => <li className="is-deny" key={item}>{item}</li>)}</ul></div></article></>; }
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
function Exceptions({ rows, review }: { rows: Row[]; review: (item: Row, decision: "approve" | "reject") => void }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [department, setDepartment] = useState("all");
  const searched = useOwnerSearch(rows, search);
  const visible = searched.filter((item) => (status === "all" || String(item.status) === status) && (severity === "all" || String(item.severity) === severity) && (department === "all" || String(item.department) === department));
  const options = (values: unknown[], all: string) => [{ value: "all", label: all }, ...Array.from(new Set(values.map((value) => String(value ?? "")).filter(Boolean))).sort().map((value) => ({ value, label: label(value) }))];
  const clearAll = () => { setSearch(""); setStatus("all"); setSeverity("all"); setDepartment("all"); };
  const pending = rows.filter((item) => item.status === "pending");
  return <><Title eyebrow="Authorization, not execution" title="Owner-level exceptions" subtitle="High-risk Manager escalations. Approval authorizes the responsible department; it does not execute their work." /><Cards items={[["Pending", pending.length, "Awaiting Owner decision", pending.length > 0 ? "warn" : "good"], ["Authorized", rows.filter((item) => item.status === "approved").length, "Departments may execute", "good"], ["Rejected", rows.filter((item) => item.status === "rejected").length, "Returned with reason"], ["High severity", pending.filter((item) => ["high", "critical"].includes(String(item.severity))).length, "Pending high-risk decisions", pending.some((item) => ["high", "critical"].includes(String(item.severity))) ? "bad" : "good"]]} />{rows.length === 0 ? <OwnerEmpty icon={<ClipboardCheck size={22} aria-hidden="true" />} title="No Owner-level exceptions" body="No Manager escalation currently requires Owner authorization." /> : <><OwnerToolbar search={search} setSearch={setSearch} searchLabel="Search exceptions" searchPlaceholder="Search reservation, guest, reason…" filters={[{ label: "Status", value: status, onChange: setStatus, options: options(rows.map((item) => item.status), "All statuses") }, { label: "Severity", value: severity, onChange: setSeverity, options: options(rows.map((item) => item.severity), "All severities") }, { label: "Department", value: department, onChange: setDepartment, options: options(rows.map((item) => item.department), "All departments") }]} resultCount={visible.length} resultNoun="exceptions" onClear={clearAll} />{visible.length === 0 ? <OwnerEmpty icon={<ClipboardCheck size={22} aria-hidden="true" />} title="No exceptions match" body="Try clearing the search and filters to see every escalation." action={<button type="button" className="table-action" onClick={clearAll}>Clear filters</button>} /> : <Table title="Owner exception requests" rows={visible} columns={[{ key: "requested_at", header: "Requested", render: (item) => formatOwnerDate(item.requested_at) }, { key: "request_type", header: "Type", render: (item) => <strong>{label(item.request_type)}</strong> }, { key: "reservation_reference", header: "Reservation", render: (item) => sub(item.reservation_reference, item.guest_name) }, { key: "department", header: "Department", render: (item) => label(item.department) }, { key: "severity", header: "Severity", render: (item) => badge(item.severity) }, { key: "reason", header: "Reason", render: (item) => label(item.reason) }, { key: "owner_escalation_reason", header: "Escalation", render: (item) => sub(item.owner_escalation_reason, item.escalator_name) }, { key: "status", header: "Status", render: (item) => <>{badge(item.status)}<br /><small>{label(item.execution_status)}</small></> }, { key: "actions", header: "Actions", render: (item) => (item.status === "pending" ? <div className="reservation-actions"><button className="table-action" onClick={() => review(item, "approve")}>Authorize</button><button className="table-action danger-action" onClick={() => review(item, "reject")}>Reject</button></div> : <small>{label(item.decision_reason)}</small>) }]} noun="exceptions" note="Executive escalation order retained." />}</>}</>;
}
function Audit({ rows, security }: { rows: Row[]; security: boolean }) {
  const [search, setSearch] = useState("");
  const [eventType, setEventType] = useState("all");
  const [entity, setEntity] = useState("all");
  const [recency, setRecency] = useState("all");
  const [detail, setDetail] = useState<Row | null>(null);
  const dayMs = 86400000;
  const searched = useOwnerSearch(rows, search);
  const visible = searched.filter((item) => (eventType === "all" || String(item.action) === eventType) && (entity === "all" || String(item.entity_type) === entity) && (recency === "all" || (recency === "recent" ? new Date().getTime() - new Date(String(item.created_at)).getTime() < dayMs : new Date().getTime() - new Date(String(item.created_at)).getTime() >= dayMs)));
  const distinct = (pick: (row: Row) => unknown, all: string) => [{ value: "all", label: all }, ...Array.from(new Set(rows.map((row) => String(pick(row) ?? "")).filter(Boolean))).sort().map((value) => ({ value, label: label(value) }))];
  const clearAll = () => { setSearch(""); setEventType("all"); setEntity("all"); setRecency("all"); };
  const recent = rows.filter((item) => new Date().getTime() - new Date(String(item.created_at)).getTime() < dayMs);
  const privileged = rows.filter((item) => /^(admin_|owner_)/.test(String(item.action)));
  const recovery = rows.filter((item) => /recovery|password/i.test(String(item.action)));
  const accountChanges = rows.filter((item) => /status|role/i.test(String(item.action)));
  const meta = (value: unknown) => { try { const text = JSON.stringify(value, null, 2); return text.length > 3000 ? `${text.slice(0, 3000)}…` : text; } catch { return "—"; } };
  return <><Title eyebrow={security ? "Actual security records" : "Immutable governance history"} title={security ? "Security events" : "System audit"} subtitle={security ? "Recorded account, role, password, and recovery events only—no fabricated threat telemetry." : "Broad Owner visibility without update or deletion authority."} /><Cards items={security ? [["Events on record", rows.length, "Security-sensitive entries"], ["Recovery-related", recovery.length, "Recovery and password events", recovery.length > 0 ? "warn" : "good"], ["Account changes", accountChanges.length, "Role, status, and access updates"], ["Last 24 hours", recent.length, "Since this time yesterday", recent.length > 0 ? "warn" : "good"]] : [["Events on record", rows.length, "Immutable entries, newest first"], ["Last 24 hours", recent.length, "Since this time yesterday"], ["Privileged actions", privileged.length, "Admin and Owner operations"], ["Distinct action types", new Set(rows.map((item) => String(item.action))).size, "Recorded event vocabulary"]]} /><OwnerToolbar search={search} setSearch={setSearch} searchLabel={security ? "Search security events" : "Search audit events"} searchPlaceholder="Search action, entity, or record…" filters={[{ label: "Event type", value: eventType, onChange: setEventType, options: distinct((row) => row.action, "All event types") }, { label: "Entity", value: entity, onChange: setEntity, options: distinct((row) => row.entity_type, "All entities") }, { label: "Date", value: recency, onChange: setRecency, options: [{ value: "all", label: "All time" }, { value: "recent", label: "Last 24 hours" }, { value: "older", label: "Older" }] }]} resultCount={visible.length} resultNoun="events" onClear={clearAll} />{visible.length === 0 ? <OwnerEmpty icon={<FileText size={22} aria-hidden="true" />} title={rows.length === 0 ? (security ? "No security events" : "No audit events") : "No events match"} body={rows.length === 0 ? "Recorded activity will appear here as it is written." : "Try clearing the search and filters to see every event."} action={rows.length > 0 ? <button type="button" className="table-action" onClick={clearAll}>Clear filters</button> : undefined} /> : <Table title={security ? "Security-sensitive events" : "Audit events"} rows={visible} columns={[{ key: "created_at", header: "Time", render: (item) => formatOwnerDate(item.created_at) }, { key: "action", header: "Action", render: (item) => badge(item.action) }, { key: "entity_type", header: "Entity", render: (item) => label(item.entity_type) }, { key: "user_id", header: "Actor", render: (item) => (item.user_id ? <span className="owner-record-id">{shortId(item.user_id)}</span> : <small>System</small>) }, { key: "detail", header: "Detail", render: (item) => <button type="button" className="table-action" onClick={() => setDetail(item)} aria-label={`View details for ${label(item.action)}`}><Eye size={13} aria-hidden="true" />View</button> }]} noun="events" note="Newest first — the full history stays immutable in the database." />}<Modal isOpen={detail !== null} onClose={() => setDetail(null)} title={detail ? label(detail.action) : "Event detail"} description="Read-only evidence — nothing here can be edited." footer={<button type="button" className="btn btn-soft" onClick={() => setDetail(null)}>Close</button>}>{detail && <dl className="owner-audit-detail"><div><dt>Time</dt><dd>{formatOwnerDate(detail.created_at)}</dd></div><div><dt>Actor</dt><dd>{detail.user_id ? String(detail.user_id) : "System"}</dd></div><div><dt>Action</dt><dd>{label(detail.action)}</dd></div><div><dt>Entity type</dt><dd>{label(detail.entity_type)}</dd></div><div><dt>Record ID</dt><dd>{String(detail.entity_id ?? "—")}</dd></div><div><dt>IP address</dt><dd>{detail.ip_address ? String(detail.ip_address) : "—"}</dd></div>{detail.before_data !== null && detail.before_data !== undefined && <div><dt>Before</dt><dd><pre>{meta(detail.before_data)}</pre></dd></div>}{detail.after_data !== null && detail.after_data !== undefined && <div><dt>After</dt><dd><pre>{meta(detail.after_data)}</pre></dd></div>}</dl>}</Modal></>;
}
function SummaryPanel({ title, values }: { title: string; values: Record<string, Record<string, number>> }) { return <article className="panel owner-summary-panel"><div className="panel-heading"><div><h3>{title}</h3><p>Live authoritative counts</p></div></div><div className="owner-summary-grid">{Object.entries(values ?? {}).map(([department, metrics]) => <div key={department}><h4>{label(department)}</h4>{Object.entries(metrics).map(([key, value]) => <p key={key}><span>{label(key)}</span><strong>{formatValue(key, value)}</strong></p>)}</div>)}</div></article>; }
const RISK_GROUPS = [["blockedRooms", "Blocked rooms"], ["overdueHousekeeping", "Overdue housekeeping"], ["overdueGuestRequests", "Overdue guest requests"], ["criticalMaintenance", "Critical maintenance"]] as const;
type OwnerTableColumn = string | { key: string; header?: string; render: (row: Row) => ReactNode };
function riskColumns(key: string): OwnerTableColumn[] {
  if (key === "blockedRooms" || key === "criticalMaintenance") return ["room_number", "issue", { key: "priority", header: "Priority", render: (row) => badge(row.priority ?? row.severity) }, "serviceability_impact", { key: "status", header: "Status", render: (row) => badge(row.status) }, { key: "created_at", header: "Reported", render: (row) => formatOwnerDate(row.created_at) }];
  if (key === "overdueGuestRequests") return ["department", { key: "priority", header: "Priority", render: (row) => badge(row.priority) }, { key: "status", header: "Status", render: (row) => badge(row.status) }, "escalation_status", { key: "due_at", header: "Due", render: (row) => (row.due_at ? formatOwnerDate(row.due_at) : "—") }];
  return ["room_number", "task", { key: "priority", header: "Priority", render: (row) => badge(row.priority) }, { key: "status", header: "Status", render: (row) => badge(row.status) }, { key: "created_at", header: "Reported", render: (row) => formatOwnerDate(row.created_at) }];
}
function RiskPanels({ risks }: { risks: Record<string, Row[]> }) { const firstOpen = RISK_GROUPS.find(([key]) => (risks?.[key] ?? []).length > 0)?.[0]; return <div className="owner-risk-stack">{RISK_GROUPS.map(([key, title]) => { const rows = risks?.[key] ?? []; return <OwnerCollapse key={key} title={title} count={rows.length} defaultOpen={key === firstOpen}>{rows.length === 0 ? <p className="owner-collapse-note">Nothing in this queue.</p> : <Table title={title} rows={rows} columns={riskColumns(key)} bare pageSize={8} noun="records" note="Executive source order retained." />}</OwnerCollapse>; })}</div>; }
function Table({
  title, rows, columns, noun = "records", note = "Executive source order retained.",
  pageSize = 10, empty, bare = false, heading: Heading = "h3", preview,
}: {
  title: string;
  rows: Row[];
  columns: OwnerTableColumn[];
  noun?: string;
  note?: string;
  pageSize?: number;
  empty?: ReactNode;
  bare?: boolean;
  heading?: "h1" | "h2" | "h3";
  preview?: { limit: number; action: ReactNode };
}) {
  const page = useTablePagination(rows, preview?.limit ?? pageSize);
  const ledgerTable = Heading !== "h3";
  const cols = columns.map((column) => typeof column === "string" ? { key: column, header: label(column), render: (row: Row) => formatValue(column, row[column]) } : { key: column.key, header: column.header ?? label(column.key), render: column.render });
  const body = <>
    {rows.length === 0 ? (empty ?? <div className="empty"><p>No matching records.</p></div>) : (
      <div className="table-scroll" tabIndex={ledgerTable ? 0 : undefined} role={ledgerTable ? "region" : undefined} aria-label={ledgerTable ? `${title} table` : undefined}>
        <table aria-label={title}>
          <thead><tr>{cols.map((column) => <th key={column.key} scope="col">{column.header}</th>)}</tr></thead>
          <tbody>{page.rows.map((row, index) => <tr key={String(row.id ?? `${title}-${index}`)}>{cols.map((column) => <td key={column.key}>{column.render(row)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    )}
    {!preview && rows.length > 0 && <TablePagination {...page} onPageChange={page.setPage} noun={noun} note={note} />}
  </>;
  if (bare) return <div className="owner-bare-table">{body}</div>;
  return <article className={`data-panel owner-table${ledgerTable ? ` ${financeStyles.table}` : ""}`}>
    <div className="panel-heading">
      <div>
        <Heading>{title}</Heading>
        {!preview && <p>{rows.length} authoritative {rows.length === 1 ? noun.replace(/s$/, "") : noun}</p>}
      </div>
      {preview?.action}
    </div>
    {body}
  </article>;
}
