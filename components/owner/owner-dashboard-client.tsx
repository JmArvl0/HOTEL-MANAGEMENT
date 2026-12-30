"use client";
import HotelPolicies from "@/components/policies/hotel-policies";
import { HotelDate } from "@/components/ui/hotel-date";
import type { AccessFilters } from "@/lib/access";
import { HavenAccess } from "@/components/access/haven-access";
import { RolesView } from "@/components/access/role-explorer";
import { OwnerOversight, type OversightStart } from "./owner-oversight";
import type { OversightData } from "@/lib/owner-oversight";
import { OwnerDecisions } from "./owner-decisions";
import type { DecisionData } from "@/lib/owner-decisions";
import { PastCheckoutPanel } from "@/components/front-desk/past-checkout-panel";
import { AccountSidebar, governanceGroups } from "@/components/ui/account-sidebar";
import { PageTabs } from "@/components/ui/page-tabs";
import { menuPlace, pageHeading, type MenuFamilies } from "@/config/menu-families";


import AskBar from "@/components/ai/ask-bar";
import type { Place } from "@/lib/ai/attention";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";

import HotelOperationsPanel, { OperatingDateBanner } from "@/components/manager/hotel-operations-panel";

import { useCallback, useEffect, useRef, useState } from "react";
import { signOut } from "next-auth/react";

import { ArrowLeft, BadgePercent, Activity, BarChart3, BedDouble, Building2, CarTaxiFront, CircleDollarSign, ClipboardCheck, FileText, Image, KeyRound, LogOut, MapPin, QrCode, Send, Settings, ShieldCheck, Users } from "lucide-react";
import IntegrationStatusPanel from "@/components/admin/integration-status-panel";
import { CommandPalette, commandShortcut, type CommandItem } from "@/components/ui/command-palette";
import { ThemeToggle } from "@/components/theme-toggle";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import { ToastStack, useToasts } from "@/components/ui/toast-stack";
import { HavenActivity } from "@/components/activity/haven-activity";
import { HavenLogo } from "@/components/ui/haven-logo";
import HotelCommandCenter, { type CommandDestination } from "@/components/manager/hotel-command-center";
import { HotelReports } from "@/components/manager/analytical-report-panel";
import { OwnerEmpty } from "@/components/owner/owner-primitives";
import { SettingsDialog } from "@/components/ui/SettingsDialog";
import { AccountButton } from "@/components/ui/account-button";
import { ProfilePopover } from "@/components/ui/ProfilePopover";
import { useNotificationSound } from "@/components/ui/sound-toggle";
import RoomCatalogPanel from "@/components/catalog/room-catalog-panel";
import BookingRulesPanel from "@/components/catalog/booking-rules-panel";
import PaymentSettingsPanel from "@/components/owner/payment-settings-panel";
import HavenMoney from "@/components/owner-money/haven-money";
import WebsiteContentPanel from "@/components/admin/website-content-panel";
import LocationContentPanel from "@/components/admin/location-content-panel";
import TransportationPanel from "@/components/manager/transportation-panel";
import PredictiveInsightsPanel from "@/components/manager/predictive-insights-panel";
import type { ForecastTab } from "@/components/manager/forecast-workspace";
import { useActionDialogs } from "@/components/ui/action-dialogs";
import { hasUnsavedChanges, leaveQuestion } from "@/components/ui/unsaved-changes";

type Section = "overview" | "insights" | "operations" | "financial" | "departments" | "admins" | "roles" | "policy" | "payments" | "exceptions" | "audit" | "security" | "integration_status" | "reports" | "website_content" | "website_location" | "room_types" | "promo_codes" | "transportation";
type User = { id: string; name?: string | null; email?: string | null; role: "owner" };
type Row = Record<string, unknown>;

export const nav: [Section, string, React.ElementType][] = [
  ["overview", "Dashboard", BarChart3], ["insights", "Predictive Analytics", BarChart3], ["operations", "Executive Operations", BedDouble], ["financial", "Haven Money", CircleDollarSign], ["departments", "Departments", Building2], ["admins", "Admin Governance", Users], ["roles", "Roles & Permissions", ShieldCheck], ["policy", "Critical Policies", Settings], ["payments", "Payment Settings", QrCode], ["exceptions", "Owner Exceptions", ClipboardCheck], ["room_types", "Room Types & Photos", Image], ["promo_codes", "Promos & Stay Rules", BadgePercent], ["website_content", "Website Content", MapPin], ["website_location", "Location & Places", MapPin], ["transportation", "Transportation", CarTaxiFront], ["audit", "System Audit", FileText], ["security", "Security Events", KeyRound], ["integration_status", "Integration Status", Send], ["reports", "Executive Reports", Activity]
];
// Presentational grouping only — every section stays reachable; no RBAC here (owner sees all modules).
export const NAV_GROUPS: { id: string; label: string; sections: Section[] }[] = [
  { id: "executive", label: "Executive", sections: ["overview", "insights", "operations", "financial", "departments"] },
  { id: "governance", label: "Governance", sections: ["admins", "roles", "policy", "payments", "exceptions", "audit", "security", "integration_status", "reports"] },
  { id: "catalog", label: "Catalog", sections: ["room_types", "promo_codes", "transportation", "website_content", "website_location"] }
];
/** Pages that share one menu entry. System Audit has its own switch to Security Events. */
export const MENU_FAMILIES: MenuFamilies<Section> = [
  { main: "operations", tabs: [["operations", "Operations"], ["departments", "Departments"]] },
  { main: "admins", tabs: [["admins", "Accounts"], ["roles", "Roles & Permissions"]] },
  { main: "policy", label: "Policies & Payments", tabs: [["policy", "Critical Policies"], ["payments", "Payment Settings"]] },
  { main: "audit", paired: ["security"] },
  { main: "room_types", label: "Room Types & Promos", tabs: [["room_types", "Room Types & Photos"], ["promo_codes", "Promos & Stay Rules"]] },
  { main: "website_content", linked: ["website_location"] },
];
const nameOf = (page: Section) => nav.find(([key]) => key === page)?.[1];
// System Administrator display name: internal role id stays "admin".
// Presentation-only value formatting (delegates to the shared primitive so
// day/hour counts and basis points never render as currency). Stored values
// are never touched.

export default function OwnerDashboardClient({ user, sessionExpiresAt, signedInAt }: { user: User; sessionExpiresAt?: string | null; signedInAt?: number }) {
  const [section, selectSection] = useState<Section>("overview");
  const [start, setStart] = useState<OversightStart>({});
  const [moneyRules, setMoneyRules] = useState(false);
  const [operationsLink, setOperationsLink] = useState<"audit" | "fees">();
  const [rulesFeeCode, setRulesFeeCode] = useState<string>();
  const dialogs = useActionDialogs();
  const [accessStart, setAccessStart] = useState<{ filters?: Partial<AccessFilters>; role?: string }>();
  function setSection(next: Section, then?: () => void) {
    const show = () => { if (next !== section) setAccessStart(undefined); setStart({}); setMoneyRules(false); setOperationsLink(undefined); selectSection(next); then?.(); };
    if (next === section || !hasUnsavedChanges()) show();
    else void dialogs.askConfirm(leaveQuestion).then(leave => { if (leave) show(); });
  }
  const openRules = (from?: "audit" | "fees", feeCode?: string) => setSection("financial", () => {
    setMoneyRules(true);
    setOperationsLink(from);
    setRulesFeeCode(feeCode);
  });
  function openPlace(place: Place) {
    const target = nav.find(([key]) => key === place)?.[0];
    if (target) setSection(target);
  }
  const [commandTransport, setCommandTransport] = useState(false);
  const [forecastTab, setForecastTab] = useState<ForecastTab>("plan");
  function commandNavigate(destination: CommandDestination, detail?: string) {
    if (destination === "forecast") {
      setForecastTab(detail === "revenue" ? "revenue" : "occupancy");
      setSection("insights");
      return;
    }
    if (destination === "rules") { openRules(); return; }
    if (destination === "transport") { setCommandTransport(true); setSection("transportation"); return; }
    if (destination === "rooms" || destination === "arrivals" || destination === "departures" || (destination === "maintenance" && detail === "critical")) {
      const scope = destination === "rooms" ? (detail === "ready" ? "ready" : "occupied")
        : destination === "maintenance" ? "critical" : destination;
      setStart({ scope });
      setOperationsLink(undefined);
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
  const notify = (message: string, tone: "info" | "success" | "warning" | "error" = "success") => { toastController.push({ title: message, tone, ...(tone === "error" || tone === "warning" ? { duration: 0 } : {}) }); };

  const [creating, setCreating] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (commandShortcut(e)) {
        setMenu(false); setCmdOpen(v => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navItems: CommandItem[] = nav.map(([key, text, Icon]) => ({
    id: `nav-${key}`,
    label: text,
    category: "Navigation",
    hint: menuPlace(MENU_FAMILIES, key, nameOf) ? `In ${menuPlace(MENU_FAMILIES, key, nameOf)}` : undefined,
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
      onSelect: () => { setSection("admins", () => setCreating(true)); }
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
      hint: "Photo, password and preferences",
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
    if (section === "admins" || section === "audit" || section === "security" || section === "integration_status" || section === "overview" || section === "insights" || section === "reports" || section === "website_content" || section === "website_location" || section === "room_types" || section === "promo_codes" || section === "transportation" || section === "payments" || section === "policy" || section === "financial") { setLoading(false); return; }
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
      groups={governanceGroups(NAV_GROUPS, nav)} families={MENU_FAMILIES} section={section} onSelect={setSection}
      mobile={menu} onClose={() => setMenu(false)} onSearch={() => setCmdOpen(true)} />
    {menu && <button type="button" className="sidebar-backdrop" onClick={() => setMenu(false)} aria-label="Close navigation" />}

    <main className="workspace"><header className="app-header"><button className="menu-btn brand-menu-btn" onClick={() => setMenu(true)} aria-label="Open navigation" aria-controls="owner-navigation" aria-expanded={menu}><span className="brand-mark"><HavenLogo size={31} small /></span></button><div><p>{pageHeading(MENU_FAMILIES, section, nameOf)}</p><HotelDate /></div><AskBar role="owner" page={section} onSaved={() => void load(true)} userId={user.id} login={String(signedInAt ?? "")} pageName={place => nav.find(([key]) => key === place)?.[1]} onOpen={openPlace} /><div className="header-actions"><ThemeToggle /><div className="profile-menu-wrap"><AccountButton ref={profileBtn} name={user.name} email={user.email} open={profileOpen} onToggle={() => setProfileOpen(value => !value)} /><ProfilePopover variant="staff" user={user} roleLabel="Owner / Super Admin" triggerRef={profileBtn} open={profileOpen} onClose={() => setProfileOpen(false)} onSignOut={() => signOut({ callbackUrl: "/" })} onSettings={() => setSettingsOpen(true)} soundEnabled={soundOn} onSoundToggle={setSoundOn} /></div></div></header>
      <PageTabs families={MENU_FAMILIES} page={section} nameOf={nameOf} onOpen={setSection} /><SessionExpiryGuard expiresAt={sessionExpiresAt} /><OperatingDateBanner /><ToastStack controller={toastController} />
      <div className={`workspace-body owner-module${section === "transportation" ? " transportation-body" : ""}`}>{(section === "overview" || section === "exceptions") && <PastCheckoutPanel role="owner" />}{section === "admins" ? <><HavenAccess scope="owner" actorId={user.id} creating={creating} setCreating={setCreating}
        startWith={accessStart?.filters} onCompare={role => setSection("roles", () => setAccessStart({ role }))} /></> : section === "audit" || section === "security" ? <HavenActivity role="owner" view={section} onView={setSection} /> : section === "integration_status" ? <IntegrationStatusPanel /> : section === "insights" ? <PredictiveInsightsPanel role="owner" view={forecastTab} onViewChange={setForecastTab} /> : section === "website_content" ? <WebsiteContentPanel /> : section === "website_location" ? <LocationContentPanel /> : section === "room_types" ? <RoomCatalogPanel role="owner" /> : section === "promo_codes" ? <BookingRulesPanel role="owner" /> : section === "transportation" ? <TransportationPanel role="owner" initialQueue={commandTransport ? "today" : "all"} /> : section === "financial" ? <>
        {operationsLink && <div><button type="button" className="btn btn-soft"
          onClick={() => setSection("operations", () => setOperationsLink(operationsLink))}>
          <ArrowLeft size={16} aria-hidden />Back to {operationsLink === "audit" ? "day close" : "fee catalog"}
        </button></div>}
        <HavenMoney startAtRules={moneyRules} startFeeCode={moneyRules ? rulesFeeCode : undefined} />
      </> : section === "policy" ? <HotelPolicies role="owner" notify={notify} onPaymentSettings={() => setSection("payments")} /> : section === "payments" ? <PaymentSettingsPanel notify={notify} /> : section === "overview" ? <HotelCommandCenter role="owner" onNavigate={commandNavigate} /> : section === "reports" ? <HotelReports role="owner" onMaintenance={() => commandNavigate("maintenance")} /> : hasOversight ? <>
        <OwnerOversight key={section} mode={section} start={start} data={data as OversightData}
          busy={loading} error={loadError} refresh={() => void load(true)} open={setSection} />
        {section === "operations" && <HotelOperationsPanel role="owner" actorId={user.id} initialTab={operationsLink} onRules={openRules} />}
      </> : hasDecisions ? <OwnerDecisions data={data as DecisionData} actorId={user.id} busy={loading} error={loadError}
        refresh={() => load(true)} /> : contentLoading ? <div className="empty"><Activity /><h3>Loading executive records…</h3></div> : loadError ? <OwnerEmpty icon={<Activity size={22} />} title="Executive data unavailable" body={loadError} action={<button type="button" className="btn btn-accent" onClick={() => void load()}>Try again</button>} /> : section === "roles" ? <RolesView data={(data as Row)?.catalogue} principles={(data as Row)?.ownerPrinciples as string[]}
          startRole={accessStart?.role} openDirectory={filters => setSection("admins", () => setAccessStart({ filters }))} /> : null}</div>
    </main>{settingsOpen && <SettingsDialog user={user} isOpen onClose={() => setSettingsOpen(false)} />}{dialogs.view}<CommandPalette pinScope={`${user.role}:${user.id}`} isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={ownerCommandItems} />
  </div>;
}

