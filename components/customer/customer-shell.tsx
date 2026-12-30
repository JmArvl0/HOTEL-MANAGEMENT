"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ProfilePhoto, ProfilePhotoProvider } from "@/components/ui/profile-photo";
import { AccountSidebar } from "@/components/ui/account-sidebar";

import "@/app/customer-portal.css";
import "./my-stay.css";
import "./guest-experience.css";
import "@/app/sidebar-navigation.css";
import "./notification-history.css";
import "./guest-navigation.css";
import "@/components/auth/session-expiry.css";
import "@/components/ui/haven-account-modal.css";
import "@/components/ui/profile-popover.css";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { Award, Bell, ConciergeBell, CalendarDays, CarTaxiFront, ChevronDown, ChevronRight, CircleHelp, Compass, Home, LogOut, MapPinned, Menu, ReceiptText, Search, Settings, UserRound } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { isBookingFlow, isCustomerNavActive } from "@/lib/customer-nav";
import { HavenNotificationPopover, HavenNotificationModal, NotificationHistoryContext, type HavenNotification } from "@/components/ui/haven-notifications";
import { HavenNotificationBell } from "@/components/ui";
import { CustomerToastProvider } from "@/components/customer/customer-toast";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import ConciergeFloat from "@/components/customer/concierge-float";
import { CommandPalette, commandShortcut, type CommandItem } from "@/components/ui/command-palette";
import { leaveBooking } from "@/lib/booking-leave";

const stayLink = { href: "/account", label: "My Stay", icon: Home, exact: true };
const paymentsLink = { href: "/account/payments", label: "Payments & Folio", icon: ReceiptText };
const requestsLink = { href: "/account/requests", label: "My Requests", icon: ConciergeBell };
const NAV = [stayLink, { href: "/account/find-room", label: "Find a Room", icon: Compass }, { href: "/my-reservations", label: "My Reservations", icon: CalendarDays }, { href: "/account/transportation", label: "Transportation", icon: CarTaxiFront }, paymentsLink, requestsLink, { href: "/account/loyalty", label: "Rewards", icon: Award }];
const guestTabs = [
  stayLink,
  { ...requestsLink, label: "Requests" },
  { ...paymentsLink, label: "Payments" },
  { href: "/account/profile", label: "Account", icon: UserRound },
];
const GUIDE = { href: "/account/stay-guide", label: "Stay guide", icon: MapPinned };
const HELP = { href: "/account/help", label: "Help & Support", icon: CircleHelp };
const guestGroups = [
  { id: "stay", label: "Your stay", items: NAV.slice(0, 3) },
  { id: "services", label: "Guest services", items: NAV.slice(3, 6) },
  { id: "support", label: "Rewards & help", items: [...NAV.slice(6), GUIDE, HELP] },
].map(group => ({ ...group, items: group.items.map(item => ({ ...item, section: item.href })) }));
// Pages reachable from the account menu or header still need a header title.
const TITLES = [...NAV, { href: "/account/notifications", label: "Notifications" }, { href: "/account/profile", label: "My account" }, { href: "/account/loyalty", label: "HAVEN Rewards" }, GUIDE, HELP, { href: "/account/settings", label: "My account" }, { href: "/booking/details", label: "Guest details" }, { href: "/booking/review", label: "Review" }, { href: "/booking/payment", label: "Reservation deposit" }, { href: "/booking/confirmation", label: "Confirmation" }];
export type CustomerNotification = HavenNotification;
export function CustomerShell({ user, notifications, initialUnreadCount, sessionExpiresAt, children }: { user: { id?: string; name?: string | null; email?: string | null }; notifications?: CustomerNotification[]; initialUnreadCount?: number; sessionExpiresAt?: string | null; children: React.ReactNode }) {
  const pathname = usePathname(); const router = useRouter(); const [mobile, setMobile] = useState(false); const [accountOpen, setAccountOpen] = useState(false);  const [bellPinned, setBellPinned] = useState(false); const [cmdOpen, setCmdOpen] = useState(false); const account = useRef<HTMLDivElement>(null); const bell = useRef<HTMLDivElement>(null); const bellOpen = bellPinned; const [historyOpen, setHistoryOpen] = useState(false); const [historyLoading, setHistoryLoading] = useState(false); const [historyLoaded, setHistoryLoaded] = useState(false); const [historyExhausted, setHistoryExhausted] = useState(false); const [historyError, setHistoryError] = useState(false); const [historyItems, setHistoryItems] = useState(notifications ?? []); const unreadCountState = useState(initialUnreadCount ?? historyItems.filter((item) => !item.readAt).length); const unreadCount = unreadCountState[0]; const setUnreadCount = unreadCountState[1]; const bellBtn = useRef<HTMLButtonElement>(null);
  // Bell preview: authoritative rows grouped unread-first then read, capped at
  // the shared preview limit. Click-to-open only — hover keeps the tooltip and
  // the header highlight (never opens the dropdown).
  function closeBell() { setBellPinned(false) }
  // First bell open (or View-all) pulls the authoritative history; the preview
  // cap keeps the dropdown small while the modal gains the full set.
  function startHistoryFetch(force = false) { if (historyLoading || (historyLoaded && !force)) return; setHistoryLoading(true); setHistoryError(false); fetchPublic("/api/account/notifications?limit=100", { cache: "no-store" }).then((res) => { if (res.ok === false) throw new Error(); return readResponse(res) }).then((body) => { const rows = Array.isArray(body?.data) ? body.data : null; if (rows) { setHistoryExhausted(rows.length < 100); if (typeof body.unreadCount === "number") setUnreadCount(body.unreadCount); setHistoryItems((prev) => { const localRead = new Map(prev.map((item) => [item.id, item.readAt ?? null])); return rows.map((row: CustomerNotification) => row.readAt ? row : localRead.get(row.id) ? { ...row, readAt: localRead.get(row.id) } : row) }) } else setHistoryError(true) }).catch(() => setHistoryError(true)).finally(() => { setHistoryLoading(false); setHistoryLoaded(true) }) }
  const seedNotifications = useCallback((rows: readonly CustomerNotification[]) => {
    setHistoryItems(previous => {
      const localRead = new Map(previous.map(item => [item.id, item.readAt]));
      return rows.map(item => item.readAt || !localRead.get(item.id) ? item : { ...item, readAt: localRead.get(item.id) });
    });
    setHistoryLoaded(true);
    setHistoryError(false);
    setHistoryExhausted(rows.length < 100);
  }, []);
  function openHistory() { closeBell(); setHistoryOpen(true); startHistoryFetch() }
  const [pageError, setPageError] = useState(false);
  async function loadMoreHistory() {
    if (historyLoading || !historyItems.length) return;
    setHistoryLoading(true);
    setPageError(false);
    try {
      const response = await fetchPublic(`/api/account/notifications?limit=100&offset=${historyItems.length}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const body = await readResponse(response);
      if (!Array.isArray(body?.data)) throw new Error();
      const rows: CustomerNotification[] = body.data;
      setHistoryExhausted(rows.length < 100);
      setHistoryItems(prev => {
        const seen = new Set(prev.map(item => item.id));
        return [...prev, ...rows.filter(item => !seen.has(item.id))];
      });
    } catch { setPageError(true); }
    finally { setHistoryLoading(false); }
  }
  async function markHistoryRead(ids?: string[]) {
    const all = !ids;
    const requested = new Set(ids);
    const pending = historyItems.filter(item => (all || requested.has(item.id)) && !item.readAt).map(item => item.id);
    if (all ? !unreadCount : !pending.length) return;
    // The mark-read endpoint accepts at most 200 explicit IDs per request.
    const batch = new Set(pending);
    const stamp = new Date().toISOString();
    setHistoryItems(prev => prev.map(item => batch.has(item.id) ? {...item, readAt: stamp} : item));
    setUnreadCount(count => all ? 0 : Math.max(0, count - pending.length));
    try {
      do {
        const ids = pending.slice(0, 200);
        const res = await fetchPublic("/api/account/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(all ? {all: true} : {ids}) });
        if (!res.ok) throw new Error();
        const body = await readResponse(res);
        pending.splice(0, all ? pending.length : ids.length);
        if (!pending.length && typeof body?.unreadCount === "number") setUnreadCount(body.unreadCount);
      } while (pending.length);
    } catch {
      const failed = new Set(pending);
      setHistoryItems(prev => prev.map(item => failed.has(item.id) && item.readAt === stamp ? {...item, readAt:null} : item));
      setUnreadCount(count => all ? unreadCount : count + failed.size);
      setHistoryError(true);
    }
  }
  const markAllHistoryRead = () => void markHistoryRead();
  const history = {
    items: historyItems, loading: historyLoading, onLoadMore: loadMoreHistory, hasMore: !historyExhausted,
    error: historyError || pageError, onRetry: pageError ? loadMoreHistory : () => startHistoryFetch(true),
    onMarkRead: markHistoryRead,
    onOpenItem: (item: CustomerNotification) => { void markHistoryRead([item.id]); setHistoryOpen(false); },
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!commandShortcut(event)) return;
      setMobile(false); setBellPinned(false); setAccountOpen(false); setCmdOpen(v => !v);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  useEffect(() => { if (!bellPinned) return; const outside = (event: Event) => { if (bell.current && !bell.current.contains(event.target as Node)) setBellPinned(false) }; const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setBellPinned(false); bellBtn.current?.focus(); } }; document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape); return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape) } }, [bellPinned]);
  useEffect(() => { if (!accountOpen) return; const outside = (event: Event) => { if (account.current && !account.current.contains(event.target as Node)) setAccountOpen(false) }; const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setAccountOpen(false) }; document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape); return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape) } }, [accountOpen]);
  // An open ride page announces a Fleet update; pull the matching notice into the bell.
  const refreshBell = useRef<() => void>(() => {});
  useEffect(() => { refreshBell.current = () => startHistoryFetch(true); });
  useEffect(() => { const changed = () => refreshBell.current(); window.addEventListener("haven-notifications-changed", changed); return () => window.removeEventListener("haven-notifications-changed", changed); }, []);
  const menuButton = useRef<HTMLButtonElement>(null);

  const [shortcut, setShortcut] = useState("Ctrl K");
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut("⌘ K");
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function toggleBell() { const next = !bellPinned; setBellPinned(next); if (next) startHistoryFetch() }
  const shortcutPath = pathname === "/account/settings" ? "/account/profile" : pathname;
  const notificationsActive = isCustomerNavActive(pathname, "/account/notifications");
  function buildCommands(): CommandItem[] {
    const navigate = (href: string) => leaveBooking(() => router.push(href));
    return [
      { id: "overview", label: "My Stay", category: "Navigation", hint: "Your reservations and next steps", icon: Home, onSelect: () => navigate("/account") },
      { id: "find-room", label: "Find a Room", category: "Navigation", hint: "Browse and book rooms", icon: Compass, onSelect: () => navigate("/account/find-room") },
      { id: "reservations", label: "My Reservations", category: "Navigation", hint: "View your bookings and stays", icon: CalendarDays, onSelect: () => navigate("/my-reservations") },
      { id: "transportation", label: "Transportation", category: "Navigation", hint: "Airport transfers and rides", icon: CarTaxiFront, onSelect: () => navigate("/account/transportation") },
      { id: "payments", label: "Payments & Folio", category: "Navigation", hint: "Folio charges and receipts", icon: ReceiptText, onSelect: () => navigate("/account/payments") },
      { id: "requests", label: requestsLink.label, category: "Navigation", hint: "Room services and assistance", icon: requestsLink.icon, onSelect: () => navigate(requestsLink.href) },
      { id: "rewards", label: "HAVEN Rewards", category: "Navigation", hint: "Points and membership tier", icon: Award, onSelect: () => navigate("/account/loyalty") },
      { id: "profile", label: "My Profile", category: "Navigation", hint: "Personal details and contact", icon: UserRound, onSelect: () => navigate("/account/profile") },
      { id: "stay-guide", label: "Stay guide", category: "Navigation", hint: "Breakfast, facilities and directions", icon: MapPinned, onSelect: () => navigate(GUIDE.href) },
      { id: "help", label: "Help & Support", category: "Navigation", hint: "Hotel questions and Front Desk contact", icon: CircleHelp, onSelect: () => navigate("/account/help") },
      { id: "security", label: "Settings", category: "Navigation", hint: "Profile photo, password and sound", icon: Settings, onSelect: () => navigate("/account/settings") },
      { id: "notifications", label: "View Notifications", category: "Actions", hint: "Open notification inbox", icon: Bell, onSelect: openHistory },
      { id: "signout", label: "Sign Out", category: "Actions", hint: "Sign out of your Haven account", icon: LogOut, onSelect: () => leaveBooking(() => void signOut({ callbackUrl: "/" })) },
    ];
  }
  const commandItems = buildCommands();
  const title = TITLES.find((item) => isCustomerNavActive(pathname, item.href, "exact" in item && Boolean(item.exact)))?.label ?? "Your stay";
  const activeHref = [...NAV, GUIDE, HELP].find(item => isCustomerNavActive(pathname, item.href, "exact" in item && !!item.exact)
    || (item.href === "/account/find-room" && isBookingFlow(pathname)))?.href;
  return (
    <ProfilePhotoProvider viewerId={user.id}>
    <div className={`customer-shell${isBookingFlow(pathname) ? " customer-booking-flow" : ""}`}>
      <button type="button" ref={menuButton} className="customer-mobile-menu" onClick={() => setMobile(true)}
        aria-label="Open customer navigation" aria-expanded={mobile} aria-controls="customer-navigation" inert={mobile}>
        <Menu aria-hidden="true" />
      </button>
      {mobile && <div className="customer-drawer-backdrop" aria-hidden="true" onClick={() => setMobile(false)} />}
      <AccountSidebar id="customer-navigation" role="customer" roleLabel="Guest" userId={user.id ?? "guest"}
        groups={guestGroups} section={activeHref} mobile={mobile}
        onClose={() => setMobile(false)} onSearch={() => setCmdOpen(true)} />

      <main className="customer-main" inert={mobile}>
        <header className="customer-content-header">
          <div className="guest-page-context"><strong>{title}</strong></div>
          <div className="customer-header-actions">
            <ConciergeFloat />
            <button type="button" className="saas-header-search-btn" onClick={() => setCmdOpen(true)}
              aria-label={`Search portal (${shortcut})`} title={`Search portal (${shortcut})`}>
              <Search size={15} aria-hidden="true" /><span>Search portal</span><kbd className="saas-kbd">{shortcut}</kbd>
            </button>
            <SessionExpiryGuard showWarning={false} expiresAt={sessionExpiresAt} />
            <ThemeToggle className="customer-header-theme" />
            <div className="customer-identity customer-notifications" ref={bell}>
            <HavenNotificationBell ref={bellBtn} count={unreadCount} expanded={bellOpen} onToggle={toggleBell} className={`customer-header-link${notificationsActive ? " active" : ""}`} badgeClassName="customer-bell-badge" />{bellOpen && <div className="customer-popover-gap">
            <HavenNotificationPopover items={historyItems} unreadCount={unreadCount} loading={historyLoading} error={historyError} density="customer" onOpenItem={(item) => { closeBell(); markHistoryRead([item.id]) }} onMarkAllRead={markAllHistoryRead} onViewAll={openHistory} onRetry={() => startHistoryFetch(true)} />
            </div>}</div>
            <div className="customer-identity" ref={account}>
            <button type="button" onClick={() => setAccountOpen((value) => !value)} aria-expanded={accountOpen} aria-haspopup="menu" aria-label="Account menu">
            <b><ProfilePhoto self size={30} /></b><span>{user.name ?? "Haven guest"}</span>
            <ChevronDown size={14} /></button>{accountOpen && <div className="customer-account-popover">
            <p><ProfilePhoto self size={42} className="guest-menu-photo" /><strong>{user.name ?? "Haven guest"}</strong><small>{user.email ?? "Signed in"}</small>
            </p>
            <Link href="/account/profile" className="haven-account-row-item" onClick={() => setAccountOpen(false)}><span className="haven-account-row-icon" aria-hidden="true">
            <UserRound size={16} /></span>
            <div className="haven-account-row-copy"><span className="haven-account-row-title">My account</span><small className="haven-account-row-hint" aria-hidden="true">Personal details</small>
            </div>
            <ChevronRight size={15} className="haven-account-row-chevron" aria-hidden="true" /></Link>
            <Link href="/account/settings" className="haven-account-row-item" onClick={() => setAccountOpen(false)}>
              <span className="haven-account-row-icon" aria-hidden="true"><Settings size={16} /></span>
              <div className="haven-account-row-copy"><span className="haven-account-row-title">Settings</span><small className="haven-account-row-hint" aria-hidden="true">Profile photo, security and sound</small></div>
              <ChevronRight size={15} className="haven-account-row-chevron" aria-hidden="true" />
            </Link>
            <button type="button" className="haven-account-row-item haven-account-row-danger" onClick={() => leaveBooking(() => void signOut({ callbackUrl: "/" }))}><span className="haven-account-row-icon" aria-hidden="true">
            <LogOut size={16} /></span>
            <div className="haven-account-row-copy"><span className="haven-account-row-title">Sign Out</span><small className="haven-account-row-hint" aria-hidden="true">End your current session</small>
            </div>
            <ChevronRight size={15} className="haven-account-row-chevron" aria-hidden="true" /></button>
            </div>}</div>
            </div>
        </header>
        <CustomerToastProvider>
        <div className="customer-content">
          <NotificationHistoryContext.Provider value={{ ...history, seed: seedNotifications }}>{children}</NotificationHistoryContext.Provider>
        </div>
        </CustomerToastProvider>
        {guestTabs.some(tab => tab.href === shortcutPath) && (
          <nav aria-label="Guest shortcuts" className="guest-quick-tabs">
            {guestTabs.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} prefetch={false} aria-current={shortcutPath === href ? "page" : undefined}>
                <Icon size={19} aria-hidden="true" />{label}
              </Link>
            ))}
          </nav>
        )}
        <HavenNotificationModal {...history} open={historyOpen} onClose={() => setHistoryOpen(false)} returnFocusRef={bellBtn} density="customer" />
        <CommandPalette pinScope={user.id ? `guest:${user.id}` : undefined} isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={commandItems} />
      </main>
    </div>
    </ProfilePhotoProvider>
  );
}
