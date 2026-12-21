"use client";
import { SecurityConfigView, PolicyReview, type PolicyDraft } from "@/components/security/haven-security";
import { PasswordResetAuditView } from "@/components/security/reset-inbox";
import { HavenAccess } from "@/components/access/haven-access";
import { RolesView } from "@/components/access/role-explorer";
export { RolesView, normalizeRoleCapabilities } from "@/components/access/role-explorer";
import { AccountSidebar, governanceGroups } from "@/components/ui/account-sidebar";
import AiDrawerEntry from "@/components/ai/ai-drawer-entry";
import { userMessage } from "@/lib/errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { useCallback, useEffect, useRef, useState, type ElementType } from "react"; import { signOut } from "next-auth/react";
import ForecastEvaluationPanel from "@/components/manager/forecast-evaluation-panel";import { MapPin, Activity, AlertTriangle, BedDouble, Building2, CarTaxiFront, CheckCircle2, CheckSquare, ChevronDown, ClipboardCheck, Clock, Cpu, CreditCard, Database, FileText, Globe, HardDrive, HeartPulse, Info, KeyRound, Layers, LogOut, Mail, Pencil, Percent, Receipt, RefreshCw, Search, Settings, ShieldCheck, Tag, Timer, User, UserCheck, Users, CalendarDays, CircleDot } from "lucide-react"; import { ThemeToggle } from "@/components/theme-toggle"; import { ToastStack, useToasts } from "@/components/ui/toast-stack"; import { SettingsDialog } from "@/components/ui/SettingsDialog"; import type { RecordItem, Role } from "@/lib/types";
import { ProfilePopover } from "@/components/ui/ProfilePopover";
import { useNotificationSound } from "@/components/ui/sound-toggle";
import { CommandPalette, type CommandItem } from "@/components/ui/command-palette";
import { HavenActivity } from "@/components/activity/haven-activity";
import { ModuleSummaryCards } from "@/components/manager/module-summary-cards";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { PageHeader } from "@/components/ui/Navigation";
import { formatHotelDateTime } from "@/lib/format";
import "./security-config.css";
import "./system-health.css";
import { HavenSelect } from "@/components/ui/haven-select";
import { HavenSearchInput, HavenSkeletonCard, HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { HavenLogo } from "@/components/ui/haven-logo";
import type { FormField } from "@/components/ui/FormDialog";
import { TablePagination, sortTableRows, useTablePagination } from "@/components/ui/table-pagination";
import RoomCatalogPanel from "@/components/catalog/room-catalog-panel";
import TransportServicesPanel from "@/components/catalog/transport-vehicle-types-panel";
import WebsiteContentPanel from "@/components/admin/website-content-panel";
import LocationContentPanel from "@/components/admin/location-content-panel";
import { PendingMigrationsModal } from "@/components/admin/pending-migrations-modal";
import OccupantPolicySection from "@/components/admin/occupant-policy-section";
import { SystemHealthLedger } from "@/components/admin/system-health-ledger";
import { migrationStatus, type SystemHealth } from "@/lib/system-health";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import WorkforcePanel from "@/components/manager/workforce-panel";
import AdminOverview, { type AdminOverviewData } from "@/components/admin/admin-overview";
type Section = "overview" | "insights" | "users" | "roles" | "rooms" | "website_content" | "website_location" | "room_types" | "transport_services" | "policy" | "audit" | "security" | "security_config" | "password_resets" | "reports" | "system"; type User = { id: string; name?: string | null; email?: string | null; role: Role }; type Overview = AdminOverviewData;
const nav: [Section, string, React.ElementType][] = [["overview", "Dashboard", Activity], ["insights", "Forecast Accuracy", Activity], ["users", "Users & Staff", Users], ["roles", "Roles & Permissions", ShieldCheck], ["rooms", "Room Configuration", Building2], ["room_types", "Room Types", Building2], ["transport_services", "Transfer Vehicles", CarTaxiFront], ["website_content", "Website Content", MapPin], ["website_location", "Location & Places", MapPin], ["policy", "Hotel Policies", Settings], ["audit", "Audit Logs", FileText], ["security", "Security events", KeyRound], ["security_config", "Security Configuration", ShieldCheck], ["password_resets", "Password reset audit", UserCheck], ["reports", "Admin Reports", ClipboardCheck], ["system", "System Health", HeartPulse]];
// Presentational grouping only — admin sees every module; no RBAC filtering on this client.
export const NAV_GROUPS: { id: string; label: string; sections: Section[] }[] = [{ id: "workspace", label: "Workspace", sections: ["overview", "insights"] }, { id: "accounts", label: "Accounts", sections: ["users", "roles"] }, { id: "configuration", label: "Configuration", sections: ["rooms", "room_types", "transport_services", "website_content", "website_location", "policy"] }, { id: "governance", label: "Governance", sections: ["audit", "security", "security_config", "password_resets", "reports", "system"] }];
const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
// System Administrator display name: internal role id stays "admin"; only
// user-facing role renders use this.
const roleLabel = (role: unknown) => String(role) === "admin" ? "System Administrator" : label(role);
const requiredText = (msg: string) => (value: unknown) => typeof value === "string" && value.trim() ? null : `${msg} is required`;
const requiredNumber = (msg: string) => (value: unknown) => { const n = value === "" ? NaN : Number(value); return Number.isFinite(n) ? null : `${msg} is required` };
const timeField = (msg: string) => (value: unknown) => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : `${msg} must be HH:MM (24-hour)`;

export default function AdminDashboardClient({ user, sessionExpiresAt }: { user: User; sessionExpiresAt?: string | null }) {
  const [section, setSection] = useState<Section>("overview"), [data, setData] = useState<unknown>(null), [loadedSection, setLoadedSection] = useState<Section | null>(null), [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(""), [menu, setMenu] = useState(false), [aiOpen, setAiOpen] = useState(false), [profileOpen, setProfileOpen] = useState(false), [settingsOpen, setSettingsOpen] = useState(false); const profileBtn = useRef<HTMLButtonElement>(null); const [soundOn, setSoundOn] = useNotificationSound(); const loadRequest = useRef(0);
  const [overviewSystem, setOverviewSystem] = useState<SystemHealth | null>(null);
  const [overviewSystemState, setOverviewSystemState] = useState<"loading" | "ready" | "error">("loading");
  const changeAiOpen = useCallback((next: boolean) => {
    setAiOpen(next);
    if (!next) return;
    setMenu(false);
  }, []);

  const dialogs = useActionDialogs();

  const [review, setReview] = useState<PolicyDraft>();
  const [creating, setCreating] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen(v => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const adminCommandItems: CommandItem[] = (() => {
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
        id: "action-create-staff",
        label: "Create Staff Account",
        category: "Actions",
        hint: "Create a new inactive staff account",
        icon: Users,
        onSelect: () => { setSection("users"); setCreating(true); }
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
        hint: "End administration session securely",
        icon: LogOut,
        onSelect: () => { void signOut({ callbackUrl: "/" }); }
      }
    ];
    return [...navItems, ...actionItems];
  })();

  const toastController = useToasts(); const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => { toastController.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) }); };

  const load = useCallback(async (silent = false) => { const requestedSection = section; const requestId = ++loadRequest.current; if (requestedSection === "password_resets" || requestedSection === "users" || requestedSection === "audit" || requestedSection === "security" || requestedSection === "website_content" || requestedSection === "website_location" || requestedSection === "room_types" || requestedSection === "transport_services" || requestedSection === "insights") { setLoadedSection(requestedSection); setLoadError(""); setLoading(false); return } if (!silent) { setLoading(true); setLoadError("") } const url = requestedSection === "security_config" ? "/api/admin/security-policy" : `/api/admin/data?section=${requestedSection}`; try { const response = await fetchPublic(url, { cache: "no-store" }), body = await readResponse(response).catch(() => ({})); if (requestId !== loadRequest.current) return; if (!response.ok) throw new Error(body.error ?? "Unable to load administrative data."); setData(body.data); setLoadedSection(requestedSection); setLoadError("") } catch (cause) { if (requestId !== loadRequest.current || silent) return; setLoadError(userMessage(cause, "Unable to reach the administration service. Check your connection and try again.")) } finally { if (requestId === loadRequest.current && !silent) setLoading(false) } }, [section]); useEffect(() => { const timer = setTimeout(() => load(), 0); return () => clearTimeout(timer) }, [load]);
  // System Health re-probes every minute while open; the silent flag keeps the
  // loading state off so the refresh does not blank the cards.
  useEffect(() => { if (section !== "system") return; const timer = setInterval(() => { load(true) }, 60000); return () => clearInterval(timer) }, [section, load]);
  // The overview's account and audit snapshot remains usable if a technical
  // probe fails. System Health keeps its own guarded endpoint and refresh cycle.
  useEffect(() => {
    if (section !== "overview") return;
    let active = true;
    const loadOverviewSystem = async () => {
      try {
        const response = await fetchPublic("/api/admin/data?section=system", { cache: "no-store" });
        const body = await readResponse(response);
        if (!response.ok || !body.data) throw new Error("System Health unavailable");
        if (active) { setOverviewSystem(body.data as SystemHealth); setOverviewSystemState("ready") }
      } catch { if (active) { setOverviewSystem(null); setOverviewSystemState("error") } }
    };
    const start = window.setTimeout(() => { setOverviewSystem(null); setOverviewSystemState("loading"); void loadOverviewSystem() }, 0);
    const interval = window.setInterval(() => { void loadOverviewSystem() }, 60000);
    return () => { active = false; window.clearTimeout(start); window.clearInterval(interval) };
  }, [section]);
  async function patch(url: string, payload: Record<string, unknown>) { const response = await fetchPublic(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }), body = await readResponse(response); if (!response.ok) { notify(body.error ?? "Configuration update failed.", body.outcome === "unknown" ? "warning" : "error"); return null } await load(); return body }
  async function editRoom(item: RecordItem) {
    const data = await dialogs.askForm({
      title: `Configure room ${item.number}`,
      description: "Administrative metadata only — occupancy, Housekeeping, and Maintenance state are never touched.",
      submitText: "Save configuration",
      fields: [
        { key: "floor", label: "Floor", type: "number", required: true, defaultValue: Number(item.floor), min: 0, max: 99, validation: requiredNumber("Floor") },
        { key: "type", label: "Room type", type: "text", required: true, defaultValue: String(item.type ?? ""), validation: requiredText("Room type") },
        { key: "wing", label: "Wing", type: "text", defaultValue: String(item.wing ?? "") },
        { key: "designation", label: "Administrative designation", type: "text", defaultValue: String(item.administrative_designation ?? "") },
        { key: "active", label: "Administrative status", type: "select", required: true, defaultValue: item.administratively_active ? "active" : "inactive", options: [{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }] },
        { key: "reason", label: "Configuration reason", type: "textarea", required: true, validation: requiredText("Configuration reason") },
      ],
    });
    if (!data) return;
    const body = await patch(`/api/admin/rooms/${item.id}`, { floor: Number(data.floor), type: String(data.type), wing: String(data.wing ?? ""), designation: String(data.designation ?? ""), active: data.active === "active", reason: String(data.reason), version: item.configuration_version });
    if (body) notify("Room metadata updated without changing occupancy, Housekeeping, or Maintenance state.")
  }
  async function editPolicy(item: RecordItem, groupTitle?: string) {
    const time = (raw: unknown) => String(raw ?? "").slice(0, 5);
    const pct = Number(item.cancellation_partial_refund_basis_points) / 100;
    // Master dialog fields tagged by admin policy group. Scoped edits show one
    // card's fields + reason; submit merges with live values (full RPC payload).
    const master: (FormField & { group: string })[] = [
      { key: "hotelTimezone", group: "Locale and daily schedule", label: "Hotel timezone", type: "text", required: true, defaultValue: String(item.hotel_timezone ?? ""), validation: requiredText("Hotel timezone") },
      { key: "checkInTime", group: "Locale and daily schedule", label: "Check-in time", type: "text", required: true, defaultValue: time(item.check_in_time), validation: timeField("Check-in time") },
      { key: "checkOutTime", group: "Locale and daily schedule", label: "Checkout time", type: "text", required: true, defaultValue: time(item.check_out_time), validation: timeField("Checkout time") },
      { key: "noShowCutoffTime", group: "Locale and daily schedule", label: "No-show cutoff", type: "text", required: true, defaultValue: time(item.no_show_cutoff_time), validation: timeField("No-show cutoff") },
      { key: "minimumBookingAge", group: "Booking eligibility", label: "Minimum booking age", type: "number", required: true, defaultValue: Number(item.minimum_booking_age), min: 0, validation: requiredNumber("Minimum booking age") },
      { key: "full", group: "Cancellation and refunds", label: "Full-refund days", type: "number", required: true, defaultValue: Number(item.cancellation_full_refund_days), min: 0, validation: requiredNumber("Full-refund days") },
      { key: "partial", group: "Cancellation and refunds", label: "Partial-refund days", type: "number", required: true, defaultValue: Number(item.cancellation_partial_refund_days), min: 0, validation: requiredNumber("Partial-refund days") },
      { key: "percent", group: "Cancellation and refunds", label: "Partial refund percent", type: "number", required: true, defaultValue: pct, min: 0, max: 100, step: 0.01, validation: requiredNumber("Partial refund percent") },
      { key: "modification", group: "Self-service and operations", label: "Self-service modification days", type: "number", required: true, defaultValue: Number(item.self_service_modification_days), min: 0, validation: requiredNumber("Self-service modification days") },
      { key: "vat", group: "Tax and financial documents", label: "VAT rate (%) — inclusive, shown on documents", type: "number", required: true, defaultValue: Number(item.vat_rate_bp ?? 1200) / 100, min: 0, max: 100, step: 0.01, validation: requiredNumber("VAT rate") },
      { key: "serviceCharge", group: "Tax and financial documents", label: "Service charge (%) — inclusive, shown on documents", type: "number", required: true, defaultValue: Number(item.service_charge_bp ?? 1000) / 100, min: 0, max: 100, step: 0.01, validation: requiredNumber("Service charge rate") },
    ];
    const scoped = groupTitle ? master.filter(field => field.group === groupTitle) : master;
    if (!scoped.length) return;
    const form = await dialogs.askForm({
      title: groupTitle ? `Update ${groupTitle}` : "Update operational policy",
      description: "Applies to future transactions only — existing reservation snapshots are unchanged.",
      size: "lg",
      submitText: "Save changes",
      fields: [
        ...scoped,
        { key: "reason", label: "Policy change reason", type: "textarea", required: true, validation: requiredText("Policy change reason") },
      ],
    });
    if (!form) return;
    const data = Object.fromEntries(master.map(field => [field.key, field.key in form ? form[field.key] : field.defaultValue]));
    data.reason = form.reason;
    const body = await patch("/api/admin/policy", { hotelTimezone: String(data.hotelTimezone), checkInTime: String(data.checkInTime), checkOutTime: String(data.checkOutTime), noShowCutoffTime: String(data.noShowCutoffTime), validIdRequired: Boolean(item.valid_id_required), minimumBookingAge: Number(data.minimumBookingAge), cancellationFullRefundDays: Number(data.full), cancellationPartialRefundDays: Number(data.partial), cancellationPartialRefundBasisPoints: Math.round(Number(data.percent) * 100), selfServiceModificationDays: Number(data.modification), earlyCheckInAllowed: Boolean(item.early_check_in_allowed), housekeepingInspectionRequired: Boolean(item.housekeeping_inspection_required), vatRateBp: Math.round(Number(data.vat) * 100), serviceChargeBp: Math.round(Number(data.serviceCharge) * 100), depositSlaHours: Number(item.deposit_sla_hours ?? 4), reason: String(data.reason), version: item.version });
    if (body) notify("Policy updated for future transactions; existing reservation snapshots were unchanged.")
  }
  function validateSecurityReason(value: unknown) {
    const reason = String(value ?? "").trim();
    return reason.length >= 3 && reason.length <= 500 ? null : "Enter a reason using 3 to 500 characters.";
  }

  async function saveSessionPolicy(item: RecordItem) {
    const idleOpts = [["1", "1 minute"], ["2", "2 minutes"], ["3", "3 minutes"], ["4", "4 minutes"], ["5", "5 minutes"], ["10", "10 minutes"], ["15", "15 minutes"], ["20", "20 minutes"], ["25", "25 minutes"], ["30", "30 minutes"], ["35", "35 minutes"], ["40", "40 minutes"], ["45", "45 minutes"], ["50", "50 minutes"], ["55", "55 minutes"], ["59", "59 minutes"], ["60", "1 hour"], ["120", "2 hours"], ["240", "4 hours"], ["480", "8 hours"]].map(([value, optLabel]) => ({ value, label: optLabel }));
    const absoluteOpts = [["5", "5 minutes"], ["10", "10 minutes"], ["15", "15 minutes"], ["30", "30 minutes"], ["60", "1 hour"], ["120", "2 hours"], ["240", "4 hours"], ["480", "8 hours"], ["720", "12 hours"], ["1440", "24 hours"]].map(([value, optLabel]) => ({ value, label: optLabel }));
    const data = await dialogs.askForm({
      title: "Configure session settings",
      description: "Changes apply on session validation. Shorter limits can sign people out.",
      size: "lg",
      submitText: "Review changes",
      fields: [
        { key: "cookie", label: "Cookie policy", type: "select", required: true, defaultValue: item.cookie_enabled !== false ? "on" : "off", helpText: "Off: session policy is suspended — browser-session cookies only, no countdown, no \"Keep me signed in\". On: full session policy with persistence and timeouts below.", options: [{ value: "on", label: "Enabled — Session policy on" }, { value: "off", label: "Disabled — Session policy off" }] },
        { key: "idle", label: "Inactivity timeout", type: "select", required: true, defaultValue: String(item.idle_timeout_minutes ?? 30), options: idleOpts },
        { key: "absolute", label: "Maximum session lifetime", type: "select", required: true, defaultValue: String(item.absolute_session_minutes ?? 480), options: absoluteOpts },
        { key: "reason", label: "Reason for change", type: "textarea", required: true, validation: validateSecurityReason },
      ],
    });
    if (!data) return;
    // Remember Me is always available by default — the cookie-policy toggle is
    // the single session-policy switch, so persistence is always submitted on.
    const cookie = String(data.cookie) !== "off", idle = Number(data.idle), absolute = Number(data.absolute);
    if (!Number.isInteger(idle) || idle < 1 || idle > 480 || !Number.isInteger(absolute) || absolute < idle) { notify("Maximum session lifetime must not be shorter than the inactivity timeout.", "warning"); return }
    setReview({ title: "Session settings", before: item, payload: { persistentSessionEnabled: true, cookieEnabled: cookie, idleTimeoutMinutes: idle, absoluteSessionMinutes: absolute, loginOtpEnabled: Boolean(item.login_otp_enabled), otpTtlSeconds: Number(item.otp_ttl_seconds ?? 300), otpResendCooldownSeconds: Number(item.otp_resend_cooldown_seconds ?? 60), otpMaxAttempts: Number(item.otp_max_attempts ?? 5), reason: String(data.reason), version: item.version } });
  }

  async function saveOtpPolicy(item: RecordItem) {
    const data = await dialogs.askForm({
      title: "Manage OTP policy",
      description: "Password plus a single-use emailed code at login. Takes effect for new sign-ins.",
      size: "lg",
      submitText: "Review changes",
      fields: [
        { key: "otp", label: "Login OTP security", type: "select", required: true, defaultValue: item.login_otp_enabled ? "on" : "off", helpText: "Off: unverified guests still confirm their email once. On: every login requires an emailed code.", options: [{ value: "on", label: "Enabled — Require Email OTP at Login (On)" }, { value: "off", label: "Disabled — First guest verification still applies" }] },
        { key: "ttl", label: "OTP validity", type: "select", required: true, defaultValue: String(item.otp_ttl_seconds ?? 300), helpText: "Preserved when login OTP is disabled. Password resets still use this limit.", options: [["180", "3 minutes"], ["300", "5 minutes"], ["600", "10 minutes"]].map(([value, optLabel]) => ({ value, label: optLabel })) },
        { key: "cooldown", label: "Resend cooldown", type: "select", required: true, defaultValue: String(item.otp_resend_cooldown_seconds ?? 60), options: [["30", "30 seconds"], ["60", "60 seconds"], ["120", "120 seconds"]].map(([value, optLabel]) => ({ value, label: optLabel })) },
        { key: "attempts", label: "Maximum attempts", type: "select", required: true, defaultValue: String(item.otp_max_attempts ?? 5), options: [["3", "3 attempts"], ["5", "5 attempts"], ["10", "10 attempts"]].map(([value, optLabel]) => ({ value, label: optLabel })) },
        { key: "reason", label: "Reason for change", type: "textarea", required: true, validation: validateSecurityReason },
      ],
    });
    if (!data) return;
    const otp = String(data.otp) === "on", ttl = Number(data.ttl), cooldown = Number(data.cooldown), attempts = Number(data.attempts);
    setReview({ title: "OTP policy", before: item, payload: { persistentSessionEnabled: true, cookieEnabled: item.cookie_enabled !== false, idleTimeoutMinutes: Number(item.idle_timeout_minutes), absoluteSessionMinutes: Number(item.absolute_session_minutes), loginOtpEnabled: otp, otpTtlSeconds: ttl, otpResendCooldownSeconds: cooldown, otpMaxAttempts: attempts, reason: String(data.reason), version: item.version } });
  }

  const rows = Array.isArray(data) ? data as RecordItem[] : []; const contentLoading = loading || (!loadError && loadedSection !== section); return <div className="app-shell">
    <AccountSidebar id="admin-navigation" role="admin" roleLabel="System Administrator" userId={user.id}
      groups={governanceGroups(NAV_GROUPS, nav)} section={section} onSelect={setSection}
      mobile={menu} onClose={() => setMenu(false)} onSearch={() => setCmdOpen(true)}
      assistantOpen={aiOpen} onExpand={() => setAiOpen(false)} />
    {menu && <button type="button" className="sidebar-backdrop" onClick={() => setMenu(false)} aria-label="Close navigation" />}<main className="workspace"><header className="app-header"><button className="menu-btn brand-menu-btn" aria-label={menu ? "Close navigation" : "Open navigation"} aria-controls="admin-navigation" aria-expanded={menu} onClick={() => { if (!menu) setAiOpen(false); setMenu(!menu); }}><span className="brand-mark"><HavenLogo size={31} small /></span></button><div><p>{nav.find(x => x[0] === section)?.[1]}</p><small>Secure hotel governance workspace</small></div><div className="header-actions"><button type="button" className="saas-header-search-btn" onClick={() => setCmdOpen(true)} aria-label="Search or jump to... (Press Cmd+K)" title="Search or jump to... (Cmd+K)"><Search size={14} /><span>Search...</span><kbd className="saas-kbd">⌘K</kbd></button><SessionExpiryGuard expiresAt={sessionExpiresAt} /><ThemeToggle /><div className="profile-menu-wrap"><button ref={profileBtn} type="button" className="profile-menu-btn" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen} aria-haspopup="menu" aria-label="Account menu"><b>{(user.name ?? "A").slice(0, 2).toUpperCase()}</b><span>{user.name}</span><ChevronDown size={14} /></button><ProfilePopover variant="staff" user={user} roleLabel={roleLabel(user.role)} triggerRef={profileBtn} open={profileOpen} onClose={() => setProfileOpen(false)} onSignOut={() => signOut({ callbackUrl: "/" })} onSettings={() => setSettingsOpen(true)} soundEnabled={soundOn} onSoundToggle={setSoundOn} /></div></div></header><ToastStack controller={toastController} /><div className={`workspace-body admin-workspace admin-section-${section}`} aria-busy={contentLoading}>{section === "password_resets" ? <PasswordResetAuditView notify={notify} onSettings={() => setSection("security_config")} /> : section === "users" ? <><HavenAccess scope="admin" actorId={user.id} creating={creating} setCreating={setCreating} /><WorkforcePanel /></> : section === "audit" || section === "security" ? <HavenActivity role="admin" view={section} onView={setSection} /> : contentLoading ? <HavenSkeletonCard hasHeader /> : loadError ? <HavenErrorAlert title="Administrative data unavailable" body={loadError} action={<button className="btn btn-accent" onClick={() => void load()}>Try again</button>} variant="internal" /> : section === "insights" ? <ForecastEvaluationPanel snapshotAt={null} /> : section === "overview" ? <AdminOverview data={data as Overview} system={overviewSystem} systemState={overviewSystemState} onNavigate={setSection} /> : section === "rooms" ? <RoomsView rows={rows} configure={editRoom} /> : section === "website_content" ? <WebsiteContentPanel /> : section === "website_location" ? <LocationContentPanel /> : section === "room_types" ? <RoomCatalogPanel role="admin" /> : section === "transport_services" ? <TransportServicesPanel /> : section === "security_config" ? <SecurityConfigView item={data as RecordItem} saveSession={saveSessionPolicy} saveOtp={saveOtpPolicy} notify={notify} onRecovery={() => setSection("password_resets")} refresh={() => load()} /> : section === "policy" ? <PolicyView item={data as RecordItem} edit={editPolicy} /> : section === "roles" ? <RolesView data={data} /> : section === "system" ? <SystemHealthView data={data as SystemHealth} onRefresh={() => load()} notify={notify} goSection={(s) => setSection(s)} /> : <Reports data={data as Overview} />}</div></main><AiDrawerEntry role="admin" module={nav.find(([key]) => key === section)?.[1] ?? "Dashboard"} open={aiOpen} onOpenChange={changeAiOpen} />{settingsOpen && <SettingsDialog isOpen onClose={() => setSettingsOpen(false)} />}{dialogs.view}{review && <PolicyReview draft={review} close={() => setReview(undefined)} onRefresh={async () => { setReview(undefined); await load() }} saved={() => notify("Security policy updated and audited.")} />}<CommandPalette isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={adminCommandItems} /></div>
}
// Room metadata workspace. Operational state (status, housekeeping) is shown
// read-only for orientation; the only write path is administrative metadata
// (editRoom). Filters, cards, and the footer all count the same loaded rows.
export function RoomsView({ rows, configure }: { rows: RecordItem[]; configure: (x: RecordItem) => void }) {
  const [active, setActive] = useState("all"); const [type, setType] = useState("all"); const [wing, setWing] = useState("all"); const [search, setSearch] = useState("");
  const types = Array.from(new Set(rows.map(item => String(item.type ?? "")).filter(Boolean))); const wings = Array.from(new Set(rows.map(item => String(item.wing ?? "")).filter(Boolean))); const floors = new Set(rows.map(item => String(item.floor ?? ""))).size;
  const visible = sortTableRows(rows.filter(item => (active === "all" || (active === "active") === Boolean(item.administratively_active)) && (type === "all" || String(item.type) === type) && (wing === "all" || String(item.wing) === wing) && [item.number, item.type, item.wing, item.administrative_designation].some(value => String(value ?? "").toLowerCase().includes(search.toLowerCase()))), item => String(item.number ?? ""));
  const page = useTablePagination(visible);
  const clearFilters = () => { setActive("all"); setType("all"); setWing("all"); setSearch("") };
  const inactive = rows.filter(item => !item.administratively_active).length;
  return <><PageHeader variant="band" eyebrow="Hotel configuration" title="Physical room metadata" subtitle="Administrative configuration only — occupancy, Housekeeping, and Maintenance state are read-only." />
    <ModuleSummaryCards ariaLabel="Room configuration summary" activeQueue={active} onSelect={setActive} cards={[
      { label: "Rooms on record", value: rows.length, hint: "Every physical room", icon: BedDouble, tone: "active" },
      { label: "Administratively inactive", value: inactive, hint: "Disabled for governance reasons", icon: Building2, tone: inactive > 0 ? "attention" : "done", queue: "inactive" },
      { label: "Room types", value: types.length, hint: "Types present in inventory", icon: Building2 },
      { label: "Floors", value: floors, hint: "Distinct floor levels", icon: Building2, tone: "today" },
    ]} />
    <div className="reservation-filters approval-toolbar"><div className="approval-filters">
      <HavenSearchInput value={search} onValueChange={setSearch} label="Search rooms" placeholder="Search number, type, wing, or designation..." />
      <div className="haven-filter"><HavenSelect value={active} onChange={setActive} ariaLabel="Filter by administrative status" options={[{ value: "all", label: "All statuses" }, { value: "active", label: "Administratively active" }, { value: "inactive", label: "Administratively inactive" }]} /></div>
      <div className="haven-filter"><HavenSelect value={type} onChange={setType} ariaLabel="Filter by room type" options={[{ value: "all", label: "All types" }, ...types.map(value => ({ value, label: value }))]} /></div>
      <div className="haven-filter"><HavenSelect value={wing} onChange={setWing} ariaLabel="Filter by wing" options={[{ value: "all", label: "All wings" }, ...wings.map(value => ({ value, label: label(value) }))]} /></div>
    </div></div>
    <div className="data-panel"><div className="table-scroll"><table aria-label="Room configuration"><thead><tr>{["Room", "Floor", "Type", "Wing", "Designation", "Admin status", "Operational status", "Housekeeping", "Actions"].map(x => <th key={x}>{x}</th>)}</tr></thead><tbody>{page.rows.map(item => <tr key={item.id}><td><strong>{label(item.number)}</strong></td><td>{label(item.floor)}</td><td>{label(item.type)}</td><td>{label(item.wing)}</td><td>{label(item.administrative_designation)}</td><td><span className={`badge ${item.administratively_active ? "active" : "inactive"}`}>{item.administratively_active ? "Active" : "Inactive"}</span></td><td><span className={`badge ${item.status}`}>{label(item.status)}</span></td><td><span className={`badge ${item.housekeeping}`}>{label(item.housekeeping)}</span></td><td><div className="reservation-actions"><button className="table-action" onClick={() => configure(item)}>Configure</button></div></td></tr>)}</tbody></table></div>
      {visible.length === 0 && <div className="empty"><Search /><h3>No rooms match these filters</h3><p>Try clearing the filters to see every room.</p><button className="table-action" onClick={clearFilters}>Clear filters</button></div>}
      <TablePagination {...page} onPageChange={page.setPage} noun={`room${rows.length !== 1 ? "s" : ""}`} allTotal={rows.length} note="Occupancy and housekeeping state change only through their own departments." /></div></>
}
// Audit Logs and Security share one immutable event stream; the section only
// changes the framing. Filters and cards are client-side over the loaded page
// of events, same pattern as UsersView.
// Policy display: raw snake_case columns become grouped, labeled, formatted
// sections. Unknown keys (schema additions) fall into "Additional settings"
// so nothing is ever hidden. The edit form (editPolicy) is untouched.
const POLICY_GROUPS: { title: string; note: string; fields: [string, string][] }[] = [
  { title: "Locale and daily schedule", note: "Times are enforced in the hotel timezone", fields: [["hotel_timezone", "Hotel timezone"], ["check_in_time", "Check-in time"], ["check_out_time", "Checkout time"], ["no_show_cutoff_time", "No-show cutoff"]] },
  { title: "Booking eligibility", note: "Applies to every new public reservation", fields: [["minimum_booking_age", "Minimum booking age"], ["valid_id_required", "Valid ID required at check-in"]] },
  { title: "Cancellation and refunds", note: "Windows count back from the arrival date", fields: [["cancellation_full_refund_days", "Full-refund window (days)"], ["cancellation_partial_refund_days", "Partial-refund window (days)"], ["cancellation_partial_refund_basis_points", "Partial refund rate"]] },
  { title: "Self-service and operations", note: "What guests and staff may do without approval", fields: [["self_service_modification_days", "Self-service modification window (days)"], ["early_check_in_allowed", "Early check-in allowed"], ["housekeeping_inspection_required", "Inspection before re-occupancy"]] },
  { title: "Tax and financial documents", note: "Inclusive rates — displayed prices are the full amount guests pay; documents derive the breakdown", fields: [["vat_rate_bp", "VAT rate"], ["service_charge_bp", "Service charge rate"]] },
];
const policyValue = (key: string, value: unknown) => { if (key === "cancellation_partial_refund_basis_points" || key === "vat_rate_bp" || key === "service_charge_bp") return `${Number(value) / 100}%`; if (typeof value === "boolean") return value ? "Yes" : "No"; if (key.endsWith("_time")) return String(value ?? "").slice(0, 5); return label(value) };
const ADMIN_POLICY_GROUP_ICONS: Record<string, ElementType> = { "Locale and daily schedule": Clock, "Booking eligibility": ShieldCheck, "Cancellation and refunds": CalendarDays, "Self-service and operations": Settings, "Tax and financial documents": Receipt, "Additional settings": Tag };
const ADMIN_POLICY_EDITABLE_GROUPS = new Set(["Locale and daily schedule", "Booking eligibility", "Cancellation and refunds", "Self-service and operations", "Tax and financial documents"]);
function adminPolicyFieldIcon(key: string): ElementType {
  if (key.includes("timezone")) return Globe;
  if (key.includes("time") || key.includes("sla")) return key.includes("sla") ? Timer : Clock;
  if (key.includes("days")) return CalendarDays;
  if (key.includes("basis_points") || key.includes("rate")) return Percent;
  if (key.includes("age")) return Users;
  if (key.includes("allowed") || key.includes("required")) return ShieldCheck;
  return CircleDot;
}
// Exported for the jsdom render test (admin-views.test.tsx).
export function PolicyView({ item, edit }: { item: RecordItem; edit: (x: RecordItem, group?: string) => void }) { const entries = Object.entries(item ?? {}).filter(([key]) => !["key", "version"].includes(key)); const known = new Set(POLICY_GROUPS.flatMap(group => group.fields.map(([key]) => key))); const extras = entries.filter(([key]) => !known.has(key) && key !== "updated_at"); const groups = [...POLICY_GROUPS, ...extras.length ? [{ title: "Additional settings", note: "Recorded on the policy row", fields: extras.map(([key]) => [key, label(key).replace(/^./, c => c.toUpperCase())] as [string, string]) }] : []]; return <><PageHeader variant="band" eyebrow="Future operations" title="Operational policy" subtitle="Updates affect future transactions. Existing reservation snapshots remain unchanged." actions={<button className="btn btn-accent" onClick={() => edit(item)}>Update policy</button>} /><div className="data-panel admin-policy-panel">{item?.updated_at && <p className="admin-policy-meta">Version {label(item.version)} · updated {new Date(String(item.updated_at)).toLocaleString("en-PH", { dateStyle: "medium", timeStyle: "short" })}</p>}<div className="admin-policy-groups">{groups.map(group => { const GroupIcon = ADMIN_POLICY_GROUP_ICONS[group.title] ?? Tag; const editable = ADMIN_POLICY_EDITABLE_GROUPS.has(group.title); return <section key={group.title} className="admin-policy-card"><div className="admin-policy-head"><span className="admin-policy-icon" aria-hidden="true"><GroupIcon size={17} /></span><div><h4>{group.title}</h4><p>{group.note}</p></div>{editable && <button type="button" className="table-action" onClick={() => edit(item, group.title)} aria-label={`Edit ${group.title}`}><Pencil size={13} aria-hidden="true" />Edit</button>}</div><dl>{group.fields.filter(([key]) => key in (item ?? {})).map(([key, name]) => { const FieldIcon = adminPolicyFieldIcon(key); return <div key={key} className="admin-policy-field"><span className="admin-policy-field-icon" aria-hidden="true"><FieldIcon size={14} aria-hidden="true" /></span><div className="admin-policy-field-copy"><dt>{name}</dt><dd>{policyValue(key, item?.[key])}</dd></div></div> })}</dl></section> })}</div></div><OccupantPolicySection/></> }
// Governance report over the same overview payload the landing section uses:
// account totals, role distribution with shares, and configuration state.
// Reporting only — operational and financial execution stay in departments.
function Reports({ data }: { data: Overview }) {
  const m = data?.metrics ?? {}; const total = Number(m.activeUsers ?? 0) + Number(m.inactiveUsers ?? 0); const roles = sortTableRows(Object.entries(data?.roleCounts ?? {}), ([role]) => role); const page = useTablePagination(roles); return <><PageHeader variant="band" eyebrow="Administrative reporting" title="Account and configuration summary" subtitle="Governance reporting only — operational and financial execution remain in their departments." />
    <ModuleSummaryCards ariaLabel="Governance report summary" cards={[
      { label: "Accounts on record", value: total, hint: "Every account ever created", icon: Users, tone: "active" },
      { label: "Staff accounts", value: Number(m.staffAccounts ?? 0), hint: "Operational and governance roles", icon: ShieldCheck },
      { label: "Guest accounts", value: Number(m.guestAccounts ?? 0), hint: "Customer portal users", icon: User },
      { label: "Needs attention", value: Number(m.attention ?? 0), hint: "Suspended or recovery-required", icon: KeyRound, tone: Number(m.attention ?? 0) > 0 ? "attention" : "done" },
      { label: "Rooms disabled", value: Number(m.inactiveRooms ?? 0), hint: "Administratively inactive", icon: Building2, tone: Number(m.inactiveRooms ?? 0) > 0 ? "today" : "done" },
      { label: "Room types inactive", value: Number(m.inactiveRoomTypes ?? 0), hint: "Hidden from the catalogue", icon: Building2, tone: Number(m.inactiveRoomTypes ?? 0) > 0 ? "today" : "done" },
    ]} />
    <div className="admin-report-lower">
      <section className="data-panel" aria-labelledby="admin-report-roles"><div className="panel-heading"><div><h3 id="admin-report-roles">Accounts by role</h3><p>Current distribution across the fixed role catalogue</p></div></div><div className="table-scroll"><table aria-label="Accounts by role"><thead><tr><th>Role</th><th>Accounts</th><th>Share</th></tr></thead><tbody>{page.rows.map(([role, count]) => <tr key={role}><td><strong>{roleLabel(role)}</strong></td><td>{count}</td><td>{total ? `${Math.round(count / total * 100)}%` : "—"}</td></tr>)}</tbody></table></div><TablePagination {...page} onPageChange={page.setPage} noun="roles" note={`${total} account${total !== 1 ? "s" : ""} on record · one fixed role per account`} /></section>
      <section className="data-panel" aria-labelledby="admin-report-config"><div className="panel-heading"><div><h3 id="admin-report-config">Configuration summary</h3><p>Live hotel configuration state</p></div></div><ul className="admin-config-list"><li><span>Room types in catalogue</span><b>{Number(m.roomTypes ?? 0)}</b></li><li><span>Room types inactive</span><b>{Number(m.inactiveRoomTypes ?? 0)}</b></li><li><span>Rooms administratively inactive</span><b>{Number(m.inactiveRooms ?? 0)}</b></li><li><span>Unused recovery links</span><b>{Number(m.activeRecoveryTokens ?? 0)}</b></li><li><span>Accounts needing attention</span><b>{Number(m.attention ?? 0)}</b></li></ul></section>
    </div></>
}
// Exported for the jsdom render test (system-health-view.test.tsx). All
// figures arrive server-computed; the view only formats them. Auto-refreshes
// Payment configuration health: Owner-controlled business values are masked
// and read-only here; System Administration maintains only the technical
// integration status below. No control exists on this panel that could
// redirect customer funds.
// PaymentHealthPanel lives in ./system-health-ledger (single definition);
// re-exported here so governance-contract tests and external readers keep one name.
export { PaymentHealthPanel } from "./system-health-ledger";

// every minute while the section is open (AdminDashboardClient interval).
// Tiers, in reading order: verdict → 8 service cards → the items no card
// already reports → the evidence ledger beside the automations rail. Every
// figure arrives server-computed; the view only formats. Tabs switch visibility
// only — no refetch, the single `data` prop feeds all three.
export function SystemHealthView({ data, onRefresh, notify, goSection }: { data: SystemHealth; onRefresh: () => void | Promise<unknown>; notify?: (message: string, tone?: "info" | "success" | "warning" | "error") => void; goSection?: (s: "security_config") => void }) {
  // Shape-safe: during a section switch the view renders once with the previous
  // section's data before the new fetch lands (and a failed fetch keeps it), so
  // every field is defaulted rather than assumed.
  const db = data?.db ?? {}, activity = data?.activity ?? {}, rows = data?.migrations?.applied ?? [];
  const appliedCount = data?.migrations?.appliedCount ?? rows.length, localCount = data?.migrations?.localCount ?? null;
  const status = migrationStatus(appliedCount, localCount);
  const behind = (localCount ?? 0) - appliedCount;
  const checked = db.checkedAt ? new Date(db.checkedAt).toLocaleTimeString() : "—";
  // Extended sections default to honest Unknowns while data is still loading.
  const app = data?.application ?? { environment: "Unknown", version: "Unknown", commit: null };
  const storageStatus = data?.storage?.status ?? "unknown";
  const emailLabel = !data?.email ? "Unknown" : data.email.status === "configured" ? "Configured" : "Not configured";
  const automations = data?.automations ?? [];
  const gateway = data?.gateway ?? null;
  const gatewayLabel = !gateway ? "Unknown" : gateway.xenditConfigured ? "Configured · Test" : "Not configured";
  const deploy = data?.deployment ?? null;
  const domainStatus = data?.domain?.status ?? "not_connected";
  const issues = data?.issues ?? [];
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(false);
  const [runningJob, setRunningJob] = useState<string | null>(null);
  const pending = data?.migrations?.pending ?? [];
  const refresh = async () => { if (isRefreshing) return; setIsRefreshing(true); try { await onRefresh(); notify?.("System probes refreshed successfully.") } finally { setIsRefreshing(false) } };
  // A manual run reports through the toast only. The durable record of what
  // happened is the server-side run timestamp the panel reads on refresh —
  // keeping a second, weaker "did it run" flag in local state meant two
  // sources of truth for the same fact.
  const runJob = async (job: string, retryFailed = false) => {
    if (runningJob) return; setRunningJob(job); try {
      const url = job === "Guest reminders" ? "/api/guest-reminders" : "/api/analytics/generate";
      const response = await fetchPublic(retryFailed ? url + "?retryFailed=1" : url, { method: "POST" }); const body = await readResponse(response); const ok = response.ok;
      notify?.(ok ? `${job} triggered successfully.` : body.outcome === "unknown" ? "We couldn't confirm this job. Refresh System Health to check its latest run before trying again." : userMessage(body.error, `${job} could not run. Please review System Health.`), ok ? "success" : body.outcome === "unknown" ? "warning" : "error");
    } catch { notify?.("We couldn't confirm this job. Refresh System Health to check its latest run before trying again.", "warning") } finally { setRunningJob(null) }
  };
  const verifyEmail = async () => { try { const response = await fetchPublic("/api/admin/email-delivery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "verify" }) }); const body = await readResponse(response).catch(() => ({})); notify?.(response.ok ? "SMTP connection passed." : (body?.error ?? "Delivery check failed."), response.ok ? "success" : "error") } catch { notify?.("Delivery check failed.", "error") } };
  // Overall posture is a pure count over the existing probe states — no
  // invented health algorithm. Deployment now reports a real state when the
  // Vercel API is reachable (VERCEL_TOKEN); without it the serving deployment's
  // own facts are shown but the newest build's outcome stays Unknown, so it is
  // counted as undetermined rather than healthy.
  const svcStates: { key: string; state: "healthy" | "attention" | "unknown" | "critical" }[] = [
    { key: "db", state: !db.checkedAt ? "unknown" : db.live ? "healthy" : "critical" },
    { key: "storage", state: storageStatus === "operational" ? "healthy" : storageStatus === "unavailable" ? "attention" : "unknown" },
    { key: "email", state: !data?.email ? "unknown" : data.email.status === "configured" ? "healthy" : "attention" },
    { key: "gateway", state: gateway?.xenditConfigured ? "attention" : "unknown" },
    { key: "migrations", state: status === "in_sync" ? "healthy" : status === "remote_behind" ? "attention" : "unknown" },
    { key: "app", state: app.environment === "Unknown" ? "unknown" : "healthy" },
    { key: "deployment", state: !deploy || deploy.buildStatus === "unknown" ? "unknown" : deploy.buildStatus === "ready" ? "healthy" : "attention" },
  ];
  const svcCount = (s: string) => svcStates.filter(svc => svc.state === s).length;
  const verdict = !db.live && db.checkedAt ? "critical" : svcCount("attention") > 0 ? "attention" : "steady";
  const verdictCopy = verdict === "critical" ? "Critical infrastructure issue detected." : verdict === "attention" ? `${svcCount("attention")} monitored service${svcCount("attention") === 1 ? " requires" : "s require"} attention.` : "No critical issues. Statuses the system cannot determine are listed as Unknown.";
  // Only the facts the service cards above do NOT already carry. An item earns a
  // place here by adding information, not by restating a card: drift, storage,
  // gateway test-mode and unconfigured email were all removed because their card
  // already states them (with the same action) — repeating them three times is
  // what made this page read as noise. What remains is genuinely different in
  // kind: an unreachable database (role="alert"), the public domain, which has
  // no card at all, and free-form server notices.
  const alertItems: { severity: "critical" | "attention" | "info"; title: string; body: string; action?: { label: string; run: () => void } }[] = [
    ...(!db.live && db.checkedAt ? [{ severity: "critical" as const, title: "Database unreachable", body: db.error ?? "The live database did not respond to the health probe." }] : []),
    ...(domainStatus === "not_connected" ? [{ severity: "info" as const, title: "Public domain", body: "Not connected — no domain feed exists, so domain health is not measured here." }] : []),
    ...issues.filter(issue => !issue.startsWith("Database unreachable") && !issue.includes("not applied")).map(issue => ({ severity: "info" as const, title: "System notice", body: issue })),
  ];
  const alertSeverity = alertItems.some(item => item.severity === "critical") ? "critical" : alertItems.length > 0 ? "attention" : "clear";
  // Service-health rows: name + real state words + honest explanation + the
  // one existing action, if any. Tone is text + icon, never color alone. The
  // tone class lands on the value line only (see the markup below) — tinting a
  // whole card turned every label and paragraph into colored body text, which
  // both looked like noise and failed contrast at those sizes.
  type CardTone = "ok" | "warn" | "bad" | "neutral";
  type HealthCard = { name: string; Icon: React.ElementType; value: string; tone: CardTone; explain: string; action?: { label: string; aria: string; run: () => void } };
  const cardIcon = (tone: CardTone) => tone === "ok" ? <CheckCircle2 size={14} aria-hidden="true" /> : tone === "neutral" ? <Info size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />;
  const dbTone: CardTone = !db.checkedAt ? "neutral" : db.live ? "ok" : "bad";
  // Deployment: the headline is the newest build's outcome, which is the signal
  // that actually matters. Without VERCEL_TOKEN the newest build cannot be read,
  // so the card reports the facts of the deployment serving this request and
  // says plainly which part is missing — an honest partial, not a bare Unknown
  // and not a claim of health.
  const buildTone: CardTone = !deploy || deploy.buildStatus === "unknown" ? "neutral" : deploy.buildStatus === "ready" ? "ok" : deploy.buildStatus === "error" || deploy.buildStatus === "canceled" ? "bad" : "warn";
  const buildValue = !deploy || deploy.buildStatus === "unknown" ? (deploy?.environment ? "Serving" : "Undetermined") : ({ ready: "Ready", building: "Building", error: "Build failed", canceled: "Canceled", queued: "Queued" } as const)[deploy.buildStatus];
  const deployFacts = [deploy?.environment, deploy?.branch && deploy?.commit ? `${deploy.branch}@${deploy.commit}` : deploy?.commit].filter(Boolean).join(" · ");
  const deployExplain = !deploy ? "No deployment facts available." : deploy.source === "api" ? `${deployFacts} · newest build status read from the Vercel API` : deploy.source === "environment" ? `${deployFacts} · serving this request — newest build status needs VERCEL_TOKEN` : "No deployment facts — running outside Vercel, or without its environment variables.";
  const cards: HealthCard[] = [
    { name: "Database (Postgres)", Icon: Database, value: db.checkedAt ? (db.live ? "Connected" : "Unreachable") : "Checking…", tone: dbTone, explain: db.live ? `${db.latencyMs !== null ? `${db.latencyMs} ms response · ` : ""}Supabase PostgreSQL` : db.checkedAt ? "Connection failed — the live database did not respond." : "Waiting for first probe", action: { label: "Re-probe", aria: "Re-probe database connectivity", run: () => void refresh() } },
    { name: "Application Env", Icon: Cpu, value: app.environment, tone: app.environment === "Unknown" ? "neutral" : "ok", explain: `v${app.version}${app.commit ? ` · ${app.commit}` : " · commit unknown"}` },
    { name: "Storage Bucket", Icon: HardDrive, value: storageStatus === "operational" ? "Operational" : storageStatus === "unavailable" ? "Unavailable" : "Unknown", tone: storageStatus === "operational" ? "ok" : storageStatus === "unavailable" ? "warn" : "neutral", explain: storageStatus === "unknown" ? "Photo bucket probe has not reported yet" : "Photo bucket probe" },
    { name: "Email Service (SMTP)", Icon: Mail, value: emailLabel, tone: !data?.email ? "neutral" : data.email.status === "configured" ? "ok" : "warn", explain: !data?.email ? "Delivery state not reported yet" : data.email.status === "configured" ? "Delivery configured" : "SMTP configuration is not available — guest email copies are skipped, in-app notifications are unaffected", action: { label: "Test connection", aria: "Test email delivery connection", run: () => void verifyEmail() } },
    { name: "Deployment (Vercel)", Icon: Globe, value: buildValue, tone: buildTone, explain: deployExplain },
    { name: "Xendit sandbox", Icon: CreditCard, value: gatewayLabel, tone: gateway?.xenditConfigured ? "warn" : "neutral", explain: "Test GCash and Maya payments · /api/webhooks/xendit" },
    { name: "Migrations Applied", Icon: Layers, value: `${appliedCount}${localCount !== null ? ` / ${localCount}` : ""}`, tone: status === "in_sync" ? "ok" : status === "remote_behind" ? "warn" : "neutral", explain: status === "in_sync" ? "Schema in sync" : status === "remote_behind" ? `${behind} local migration${behind === 1 ? " is" : "s are"} not applied to the live database` : "Local files unavailable — status could not be determined", action: status === "remote_behind" ? { label: "View pending", aria: `View ${behind} pending migrations`, run: () => setPendingOpen(true) } : undefined },
    { name: "Pending Approvals", Icon: CheckSquare, value: `${activity.pendingApprovals ?? 0} Pending`, tone: (activity.pendingApprovals ?? 0) > 0 ? "warn" : "neutral", explain: "Awaiting Manager review in the approvals queue" },
  ];
  const verdictWord = verdict === "critical" ? "Critical" : verdict === "attention" ? "Attention required" : "System steady";
  return <><PageHeader variant="band" className="sys-health-title" eyebrow="Technical operations" title={<><span className="sys-ico" aria-hidden="true"><Activity size={18} /></span>System Health & Infrastructure</>} subtitle={`${verdictWord} · ${svcStates.length} monitored · ${svcCount("healthy")} healthy · ${svcCount("attention")} need attention · ${svcCount("unknown")} undetermined · Last checked ${checked} · auto-refresh every 60 seconds.`} actions={<>
          <button className="btn btn-accent" onClick={() => void refresh()} disabled={isRefreshing} aria-busy={isRefreshing}><RefreshCw size={15} aria-hidden="true" className={isRefreshing ? "sys-spin" : ""} />Run Health Probes</button>
          <button type="button" className="btn btn-soft" onClick={() => goSection?.("security_config")}><ShieldCheck size={14} aria-hidden="true" />Open Security Configuration</button>
        </>} />
    <div className="sys-health-grid-4" role="list" aria-label="Service health indicators">{cards.map(card => (
      <article key={card.name} role="listitem" className="data-panel sys-health-card"><p className="sys-card-name"><span className={`sys-ico sys-ico-${card.tone}`} aria-hidden="true"><card.Icon size={15} /></span>{card.name}</p><p className={`sys-card-value sys-tone-${card.tone}`}>{cardIcon(card.tone)}<b>{card.value}</b></p><p className="sys-card-explain">{card.explain}</p><div className="sys-card-action">{card.action ? <button type="button" className="table-action" onClick={card.action.run} aria-label={card.action.aria}>{card.action.label}</button> : null}</div></article>))}
    </div>
    <div className="sys-lower-split">
      <div className="sys-main">
        <SystemHealthLedger data={data} checked={checked} onProbe={() => void refresh()} notify={notify} />
      </div>
      <aside className="sys-rail" aria-label="Operational panels">
        {alertItems.length > 0 ?
          <section className="data-panel sys-attention" aria-labelledby="sys-attention"><div className="panel-heading"><div><h3 id="sys-attention"><span className="sys-ico" aria-hidden="true"><AlertTriangle size={16} /></span>Needs attention</h3><p>Only what the service cards above do not already report. Most urgent first.</p></div><StatusBadge status={alertSeverity === "critical" ? "expired" : "pending"} label={alertSeverity === "critical" ? "Critical" : "Attention"} /></div>
            <ul className="sys-queue">{alertItems.map(item => <li key={item.title} className={`sys-queue-row sys-sev-${item.severity}`} {...(item.severity === "critical" ? { role: "alert" } : {})}><StatusBadge status={item.severity === "critical" ? "expired" : item.severity === "attention" ? "pending" : "info"} label={item.severity === "critical" ? "Critical" : item.severity === "attention" ? "Attention" : "Info"} /><div><strong>{item.title}</strong><p>{item.body}</p>{item.action && <button type="button" className="table-action" onClick={item.action.run}>{item.action.label}</button>}</div></li>)}</ul></section>
          : <section className="data-panel sys-attention" aria-labelledby="sys-attention"><div className="panel-heading"><div><h3 id="sys-attention"><span className="sys-ico" aria-hidden="true"><CheckCircle2 size={16} /></span>Needs attention</h3></div><StatusBadge status="healthy" label="Clear" /></div><p className="sys-steady"><CheckCircle2 size={14} aria-hidden="true" />Nothing beyond the service cards needs attention. {verdictCopy} Last checked {checked}.</p></section>}
        <section className="data-panel sys-automations" aria-labelledby="sys-automations"><div className="panel-heading"><div><h3 id="sys-automations"><span className="sys-ico" aria-hidden="true"><Clock size={16} /></span>Scheduled Automations</h3><p>Last run is read from the table each job writes</p></div></div>{automations.length > 0 ? <ul className="sys-jobs" aria-label="Scheduled automations">{automations.map(job => { const runCopy = job.lastRun ? `${job.lastRunLabel} ${formatHotelDateTime(job.lastRun)}` : job.lastRunLabel === "Last send" ? "No sends recorded" : "No runs recorded"; return <li key={job.name} className="sys-job"><div className="sys-job-main"><strong>{job.name}</strong><span>{job.schedule}</span></div><div className="sys-job-foot"><span className="sys-job-status">{runCopy}</span><div className="sys-job-tail">{job.lastStatus !== "unknown" && <StatusBadge status={job.lastStatus === "succeeded" ? "succeeded" : "failed"} label={job.lastStatus === "succeeded" ? "Succeeded" : "Failed"} />}<button type="button" className="table-action" onClick={() => void runJob(job.name)} disabled={runningJob === job.name} aria-label={`Run ${job.name} now`}>{runningJob === job.name ? <RefreshCw size={12} aria-hidden="true" className="sys-spin" /> : <Clock size={12} aria-hidden="true" />}{runningJob === job.name ? "Running…" : "Run Now"}</button>{job.name === "Guest reminders" && <button type="button" className="table-action" onClick={() => void runJob(job.name, true)} disabled={Boolean(runningJob)}>Retry failed reminders</button>}</div></div></li> })}</ul> : <p>No scheduled jobs registered.</p>}</section>
      </aside>
    </div><PendingMigrationsModal open={pendingOpen} onClose={() => setPendingOpen(false)} pending={pending} onCopied={() => notify?.("Deploy command copied to clipboard.")} /></>
}
