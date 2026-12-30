"use client";
import { SecurityConfigView } from "@/components/security/haven-security";
import { PasswordResetAuditView } from "@/components/security/reset-inbox";
import { HavenAccess } from "@/components/access/haven-access";
import { RolesView } from "@/components/access/role-explorer";
import type { AccessFilters } from "@/lib/access";
import { HavenGovernance } from "./haven-governance";
export { RolesView, normalizeRoleCapabilities } from "@/components/access/role-explorer";
import { AccountSidebar, governanceGroups } from "@/components/ui/account-sidebar";
import { PageTabs } from "@/components/ui/page-tabs";
import { menuPlace, pageHeading, type MenuFamilies } from "@/config/menu-families";
import AskBar from "@/components/ai/ask-bar";
import { userMessage } from "@/lib/errors";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import { useCallback, useEffect, useRef, useState } from "react";
import { guardDashboardHistory, signOutAdmin } from "./dashboard-history";
import ForecastEvaluationPanel from "@/components/manager/forecast-evaluation-panel";import { BadgePercent, MapPin, Activity, Building2, ClipboardCheck, FileText, HeartPulse, KeyRound, LogOut, Send, Settings, ShieldCheck, User, UserCheck, Users } from "lucide-react"; import { ThemeToggle } from "@/components/theme-toggle"; import { ToastStack, useToasts } from "@/components/ui/toast-stack"; import { SettingsDialog } from "@/components/ui/SettingsDialog"; import type { RecordItem, Role } from "@/lib/types";
import { AccountButton } from "@/components/ui/account-button";
import { ProfilePopover } from "@/components/ui/ProfilePopover";
import { useNotificationSound } from "@/components/ui/sound-toggle";
import { CommandPalette, type CommandItem } from "@/components/ui/command-palette";
import { HavenActivity } from "@/components/activity/haven-activity";
import "./system-health.css";
import RoomRosterPanel from "@/components/manager/room-roster-panel";
import { HavenSkeletonCard, HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { hasUnsavedChanges, leaveQuestion } from "@/components/ui/unsaved-changes";
import { HavenLogo } from "@/components/ui/haven-logo";
import RoomCatalogPanel from "@/components/catalog/room-catalog-panel";
import BookingRulesPanel from "@/components/catalog/booking-rules-panel";
import WebsiteContentPanel from "@/components/admin/website-content-panel";
import LocationContentPanel from "@/components/admin/location-content-panel";
import IntegrationStatusPanel from "@/components/admin/integration-status-panel";
import { usePulse } from "./pulse/use-pulse";
import HotelPolicies from "@/components/policies/hotel-policies";
import { SystemHealthView } from "./pulse/haven-pulse";

import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import WorkforcePanel from "@/components/manager/workforce-panel";
import AdminOverview, { type AdminOverviewData } from "@/components/admin/admin-overview";
type Section = "overview" | "insights" | "users" | "roles" | "rooms" | "website_content" | "website_location" | "room_types" | "promo_codes" | "policy" | "audit" | "security" | "security_config" | "password_resets" | "reports" | "integration_status" | "system"; type User = { id: string; name?: string | null; email?: string | null; role: Role }; type Overview = AdminOverviewData;
export const nav: [Section, string, React.ElementType][] = [["overview", "Dashboard", Activity], ["insights", "Forecast Accuracy", Activity], ["users", "Users & Staff", Users], ["roles", "Roles & Permissions", ShieldCheck], ["rooms", "Room Configuration", Building2], ["room_types", "Room Types", Building2], ["promo_codes", "Promos & Stay Rules", BadgePercent], ["website_content", "Website Content", MapPin], ["website_location", "Location & Places", MapPin], ["policy", "Hotel Policies", Settings], ["audit", "Audit Logs", FileText], ["security", "Security events", KeyRound], ["security_config", "Security Configuration", ShieldCheck], ["password_resets", "Password reset audit", UserCheck], ["reports", "Admin Reports", ClipboardCheck], ["integration_status", "Integration Status", Send], ["system", "System Health", HeartPulse]];
// Presentational grouping only — admin sees every module; no RBAC filtering on this client.
export const NAV_GROUPS: { id: string; label: string; sections: Section[] }[] = [{ id: "workspace", label: "Workspace", sections: ["overview", "insights"] }, { id: "accounts", label: "Accounts", sections: ["users", "roles"] }, { id: "configuration", label: "Configuration", sections: ["rooms", "room_types", "promo_codes", "website_content", "website_location", "policy"] }, { id: "governance", label: "Governance", sections: ["audit", "security", "security_config", "password_resets", "reports", "integration_status", "system"] }];
/** Pages that share one menu entry. Audit Logs has its own switch to Security events. */
export const MENU_FAMILIES: MenuFamilies<Section> = [
  { main: "users", tabs: [["users", "Accounts"], ["roles", "Roles & Permissions"], ["reports", "Admin Reports"]] },
  { main: "rooms", label: "Rooms & Promos", tabs: [["rooms", "Room Configuration"], ["room_types", "Room Types"], ["promo_codes", "Promos & Stay Rules"]] },
  { main: "website_content", linked: ["website_location"] },
  { main: "audit", tabs: [["audit", "Activity"], ["password_resets", "Password reset audit"]], paired: ["security"] },
  { main: "system", tabs: [["system", "Services"], ["integration_status", "Integration Status"], ["insights", "Forecast Accuracy"]] },
];
const nameOf = (page: Section) => nav.find(([key]) => key === page)?.[1];
const label = (value: unknown) => String(value ?? "—").replaceAll("_", " ");
// System Administrator display name: internal role id stays "admin"; only
// user-facing role renders use this.
const roleLabel = (role: unknown) => String(role) === "admin" ? "System Administrator" : label(role);

export default function AdminDashboardClient({ user, sessionExpiresAt, signedInAt }: { user: User; sessionExpiresAt?: string | null; signedInAt?: number | null }) {
  const [section, showSection] = useState<Section>("overview"), [data, setData] = useState<unknown>(null), [loadedSection, setLoadedSection] = useState<Section | null>(null), [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(""), [menu, setMenu] = useState(false), [profileOpen, setProfileOpen] = useState(false), [settingsOpen, setSettingsOpen] = useState(false); const profileBtn = useRef<HTMLButtonElement>(null); const [soundOn, setSoundOn] = useNotificationSound(); const loadRequest = useRef(0);
  const pulse = usePulse(section === "system" || section === "overview");

  const dialogs = useActionDialogs();
  useEffect(guardDashboardHistory, []);
  async function endSession() {
    try {
      await signOutAdmin();
    } catch {
      notify("Could not confirm sign-out. Check your connection and try again.", "error");
    }
  }
  const [openPayments, setOpenPayments] = useState(false);
  function setSection(next: Section, then?: () => void) {
    const show = () => {
      if (next !== section) {
        setAccessStart(undefined);
        setOpenPayments(false);
      }
      showSection(next);
      then?.();
    };
    if (next === section || !hasUnsavedChanges()) show();
    else void dialogs.askConfirm(leaveQuestion).then(leave => { if (leave) show(); });
  }

  const [creating, setCreating] = useState(false);
  // Carry only the requested drill-through into the next view.
  const [accessStart, setAccessStart] = useState<{
    filters?: Partial<AccessFilters>;
    account?: { id: string; action?: "status" | "recovery" };
    role?: string;
  }>();
  const openDirectory = (filters: Partial<AccessFilters>) =>
    setSection("users", () => setAccessStart({ filters }));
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
      hint: menuPlace(MENU_FAMILIES, key, nameOf) ? `In ${menuPlace(MENU_FAMILIES, key, nameOf)}` : `Navigate to ${text}`,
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
        onSelect: () => { setSection("users", () => setCreating(true)); }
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
        onSelect: () => { void endSession(); }
      }
    ];
    return [...navItems, ...actionItems];
  })();

  const toastController = useToasts(); const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => { toastController.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) }); };

  const load = useCallback(async () => { const requestedSection = section; const requestId = ++loadRequest.current; if (requestedSection === "policy" || requestedSection === "rooms" || requestedSection === "system" || requestedSection === "integration_status" || requestedSection === "password_resets" || requestedSection === "users" || requestedSection === "reports" || requestedSection === "audit" || requestedSection === "security" || requestedSection === "website_content" || requestedSection === "website_location" || requestedSection === "room_types" || requestedSection === "promo_codes" || requestedSection === "insights") { setLoadedSection(requestedSection); setLoadError(""); setLoading(false); return } setLoading(true); setLoadError(""); const url = requestedSection === "security_config" ? "/api/admin/security-policy" : `/api/admin/data?section=${requestedSection}`; try { const response = await fetchPublic(url, { cache: "no-store" }), body = await readResponse(response).catch(() => ({})); if (requestId !== loadRequest.current) return; if (!response.ok) throw new Error(body.error ?? "Unable to load administrative data."); setData(body.data); setLoadedSection(requestedSection); setLoadError("") } catch (cause) { if (requestId !== loadRequest.current) return; setLoadError(userMessage(cause, "Unable to reach the administration service. Check your connection and try again.")) } finally { if (requestId === loadRequest.current) setLoading(false) } }, [section]); useEffect(() => { const timer = setTimeout(() => load(), 0); return () => clearTimeout(timer) }, [load]);
  const contentLoading = loading || (!loadError && loadedSection !== section); return <div className="app-shell">
    <AccountSidebar id="admin-navigation" role="admin" roleLabel="System Administrator" userId={user.id}
      groups={governanceGroups(NAV_GROUPS, nav)} families={MENU_FAMILIES} section={section} onSelect={key => setSection(key)}
      mobile={menu} onClose={() => setMenu(false)} onSearch={() => setCmdOpen(true)} />
    {menu && <button type="button" className="sidebar-backdrop" onClick={() => setMenu(false)} aria-label="Close navigation" />}<main className="workspace" aria-label="System Administration"><header className="app-header"><button className="menu-btn brand-menu-btn" aria-label={menu ? "Close navigation" : "Open navigation"} aria-controls="admin-navigation" aria-expanded={menu} onClick={() => setMenu(!menu)}><span className="brand-mark"><HavenLogo size={31} small /></span></button><div><p>{pageHeading(MENU_FAMILIES, section, nameOf)}</p><small>Secure hotel governance workspace</small></div><AskBar role="admin" page={section} userId={user.id} login={String(signedInAt ?? "")}
      pageName={place => nav.find(item => item[0] === place)?.[1]}
      onOpen={place => { const target = nav.find(item => item[0] === place)?.[0]; if (target) setSection(target); }} /><div className="header-actions"><ThemeToggle /><div className="profile-menu-wrap"><AccountButton ref={profileBtn} name={user.name} email={user.email} open={profileOpen} onToggle={() => setProfileOpen(value => !value)} /><ProfilePopover variant="staff" user={user} roleLabel={roleLabel(user.role)} triggerRef={profileBtn} open={profileOpen} onClose={() => setProfileOpen(false)} onSignOut={endSession} onSettings={() => setSettingsOpen(true)} soundEnabled={soundOn} onSoundToggle={setSoundOn} /></div></div></header>
      <PageTabs families={MENU_FAMILIES} page={section} nameOf={nameOf} onOpen={key => setSection(key)} /><SessionExpiryGuard expiresAt={sessionExpiresAt} /><ToastStack controller={toastController} /><div className={`workspace-body admin-workspace admin-section-${section}`} aria-busy={contentLoading}>{section === "integration_status" ? <IntegrationStatusPanel /> : section === "rooms" ? <RoomRosterPanel onOpenTypes={() => setSection("room_types")} /> : section === "system" ? <SystemHealthView openPayments={openPayments} onPaymentsOpened={() => setOpenPayments(false)} data={pulse.snapshot} stale={pulse.failed} checking={pulse.busy} onRefresh={() => pulse.check(true)} notify={notify} goSection={setSection} /> : section === "password_resets" ? <PasswordResetAuditView notify={notify} onSettings={() => setSection("security_config")} /> : section === "users" ? <><HavenAccess scope="admin" actorId={user.id} creating={creating} setCreating={setCreating} startWith={accessStart?.filters} openAccount={accessStart?.account}
        onCompare={role => setSection("roles", () => setAccessStart({ role }))} /><WorkforcePanel /></> : section === "audit" || section === "security" ? <HavenActivity role="admin" view={section} onView={setSection} /> : contentLoading ? <HavenSkeletonCard hasHeader /> : loadError ? <HavenErrorAlert title="Administrative data unavailable" body={loadError} action={<button className="btn btn-accent" onClick={() => void load()}>Try again</button>} variant="internal" /> : section === "insights" ? <ForecastEvaluationPanel snapshotAt={null} command /> : section === "overview" ? <AdminOverview data={data as Overview} system={pulse.snapshot ?? null} systemState={pulse.failed ? "error" : pulse.snapshot ? "ready" : "loading"} onNavigate={setSection} onRefresh={() => { void load(); void pulse.check(true); }} /> : section === "website_content" ? <WebsiteContentPanel /> : section === "website_location" ? <LocationContentPanel /> : section === "room_types" ? <RoomCatalogPanel role="admin" /> : section === "promo_codes" ? <BookingRulesPanel role="admin" /> : section === "security_config" ? <SecurityConfigView item={data as RecordItem} notify={notify} onRecovery={() => setSection("password_resets")} refresh={() => load()} /> : section === "policy" ? <HotelPolicies role="admin" notify={notify} onPaymentSettings={() => setSection("system", () => setOpenPayments(true))} /> : section === "roles" ? <RolesView data={data} startRole={accessStart?.role} openDirectory={openDirectory} />
        : <HavenGovernance actorId={user.id} openDirectory={openDirectory}
          openAccount={(account, action) => setSection("users", () => setAccessStart({
            filters: { q: account.email }, account: { id: account.id, action },
          }))} />}</div></main>{settingsOpen && <SettingsDialog user={user} isOpen onClose={() => setSettingsOpen(false)} />}{dialogs.view}<CommandPalette isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={adminCommandItems} /></div>
}
export { RoomsView } from "./spaces-directory";

// Audit Logs and Security share one immutable event stream; the section only
// changes the framing. Filters and cards are client-side over the loaded page
// of events, same pattern as UsersView.
export { PaymentHealthPanel } from "./system-health-ledger";
export { SystemHealthView } from "./pulse/haven-pulse";
