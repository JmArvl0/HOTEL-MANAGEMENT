"use client";
import { fetchPublic, readResponse } from "@/lib/client-errors";

import "@/app/customer-portal.css";
import "./my-stay.css";
import "./guest-experience.css";
import "@/app/sidebar-navigation.css";
import "./notification-history.css";
import "./guest-navigation.css";
import "@/components/auth/session-expiry.css";
import "@/components/ui/haven-account-modal.css";
import "@/components/ui/profile-popover.css";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { Award, Bell, BookOpenText, CalendarDays, CarTaxiFront, ChevronDown, ChevronRight, CircleHelp, Compass, Home, LogOut, Menu, PanelLeftClose, ReceiptText, Search, Settings, UserRound, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { CUSTOMER_SIDEBAR_KEY, isBookingFlow, isCustomerNavActive, parseSidebarCollapsed } from "@/lib/customer-nav";
import { HavenNotificationPopover, HavenNotificationModal, type HavenNotification } from "@/components/ui/haven-notifications";
import { HavenNotificationBell } from "@/components/ui";
import { CustomerToastProvider } from "@/components/customer/customer-toast";
import { SessionExpiryGuard } from "@/components/auth/session-expiry-guard";
import { HavenLogo } from "@/components/ui/haven-logo"; import ConciergeFloat from "@/components/customer/concierge-float";
import { CommandPalette, type CommandItem } from "@/components/ui/command-palette";
import { canLeaveBooking } from "@/lib/booking-leave";

// Context-aware nav labels for guest portal
const getGuestNavLabels = () => ({
  requests: "My Requests",
  // Add more context-aware labels here if needed
});

const NAV = [{ href: "/account", label: "My Stay", icon: Home, exact: true }, { href: "/account/find-room", label: "Find a Room", icon: Compass }, { href: "/my-reservations", label: "My Reservations", icon: CalendarDays }, { href: "/account/transportation", label: "Transportation", icon: CarTaxiFront }, { href: "/account/payments", label: "Payments & Folio", icon: ReceiptText }, { href: "/account/requests", label: getGuestNavLabels().requests, icon: BookOpenText }, { href: "/account/loyalty", label: "Rewards", icon: Award }];
const HELP = { href: "/account/help", label: "Help & Support", icon: CircleHelp };
// Pages reachable from the account menu or header still need a header title.
const TITLES = [...NAV, { href: "/account/notifications", label: "Notifications" }, { href: "/account/profile", label: "My account" }, { href: "/account/loyalty", label: "HAVEN Rewards" }, { href: "/account/stay-guide", label: "Stay guide" }, HELP, { href: "/account/settings", label: "My account" }, { href: "/booking/details", label: "Guest details" }, { href: "/booking/review", label: "Review" }, { href: "/booking/payment", label: "Reservation deposit" }, { href: "/booking/confirmation", label: "Confirmation" }];
export type CustomerNotification = HavenNotification;
export function CustomerShell({ user, notifications, initialUnreadCount, sessionExpiresAt, children }: { user: { name?: string | null; email?: string | null }; notifications?: CustomerNotification[]; initialUnreadCount?: number; sessionExpiresAt?: string | null; children: React.ReactNode }) {
  const pathname = usePathname(); const router = useRouter(); const [collapsed, setCollapsed] = useState(false); const [mobile, setMobile] = useState(false); const [accountOpen, setAccountOpen] = useState(false);  const [bellPinned, setBellPinned] = useState(false); const [cmdOpen, setCmdOpen] = useState(false); const account = useRef<HTMLDivElement>(null); const bell = useRef<HTMLDivElement>(null); const bellOpen = bellPinned; const [historyOpen, setHistoryOpen] = useState(false); const [historyLoading, setHistoryLoading] = useState(false); const [historyLoaded, setHistoryLoaded] = useState(false); const [historyExhausted, setHistoryExhausted] = useState(false); const [historyError, setHistoryError] = useState(false); const [historyItems, setHistoryItems] = useState(notifications ?? []); const unreadCountState = useState(initialUnreadCount ?? historyItems.filter((item) => !item.readAt).length); const unreadCount = unreadCountState[0]; const setUnreadCount = unreadCountState[1]; const bellBtn = useRef<HTMLButtonElement>(null);
  // Bell preview: authoritative rows grouped unread-first then read, capped at
  // the shared preview limit. Click-to-open only — hover keeps the tooltip and
  // the header highlight (never opens the dropdown).
  function closeBell() { setBellPinned(false) }
  // First bell open (or View-all) pulls the authoritative history; the preview
  // cap keeps the dropdown small while the modal gains the full set.
  function startHistoryFetch(force = false) { if (historyLoading || (historyLoaded && !force)) return; setHistoryLoading(true); setHistoryError(false); fetchPublic("/api/account/notifications?limit=100", { cache: "no-store" }).then((res) => { if (res.ok === false) throw new Error(); return readResponse(res) }).then((body) => { const rows = Array.isArray(body?.data) ? body.data : null; if (rows) { setHistoryExhausted(rows.length < 100); if (typeof body.unreadCount === "number") setUnreadCount(body.unreadCount); setHistoryItems((prev) => { const localRead = new Map(prev.map((item) => [item.id, item.readAt ?? null])); return rows.map((row: CustomerNotification) => row.readAt ? row : localRead.get(row.id) ? { ...row, readAt: localRead.get(row.id) } : row) }) } else setHistoryError(true) }).catch(() => setHistoryError(true)).finally(() => { setHistoryLoading(false); setHistoryLoaded(true) }) }
  function openHistory() { closeBell(); setHistoryOpen(true); startHistoryFetch() }
  function loadMoreHistory() { if (historyLoading) return; const offset = historyItems.length; if (offset === 0) return; setHistoryLoading(true); fetchPublic(`/api/account/notifications?limit=100&offset=${offset}`, { cache: "no-store" }).then((res) => readResponse(res)).then((body) => { const rows = Array.isArray(body?.data) ? body.data : []; setHistoryExhausted(rows.length < 100); if (!rows.length) return; setHistoryItems((prev) => { const seen = new Set(prev.map((item) => item.id)); return [...prev, ...rows.filter((row: CustomerNotification) => !seen.has(row.id))] }) }).catch(() => { }).finally(() => setHistoryLoading(false)) }
  function markHistoryRead(ids: string[]) { const pending = new Set(historyItems.filter((item) => ids.includes(item.id) && !item.readAt).map((item) => item.id)); if (!pending.size) return; const stamped = new Date().toISOString(); setHistoryItems((prev) => prev.map((item) => pending.has(item.id) ? { ...item, readAt: stamped } : item)); setUnreadCount((count) => Math.max(0, count - pending.size)); fetchPublic("/api/account/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...pending] }) }).then((res) => res.ok ? readResponse(res) : null).then((body) => { if (typeof body?.unreadCount === "number") setUnreadCount(body.unreadCount) }).catch(() => startHistoryFetch(true)) }
  function markAllHistoryRead() { if (!unreadCount) return; const stamped = new Date().toISOString(); setHistoryItems((prev) => prev.map((item) => item.readAt ? item : { ...item, readAt: stamped })); setUnreadCount(0); fetchPublic("/api/account/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ all: true }) }).then((res) => res.ok ? readResponse(res) : null).then((body) => { if (typeof body?.unreadCount === "number") setUnreadCount(body.unreadCount) }).catch(() => startHistoryFetch(true)) }
  useEffect(() => { const frame = requestAnimationFrame(() => setCollapsed(parseSidebarCollapsed(localStorage.getItem(CUSTOMER_SIDEBAR_KEY)))); return () => cancelAnimationFrame(frame) }, []);
  useEffect(() => { const onKeyDown = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setMobile(false); setCmdOpen((v) => !v) } }; window.addEventListener("keydown", onKeyDown); return () => window.removeEventListener("keydown", onKeyDown) }, []);
  useEffect(() => { if (!bellPinned) return; const outside = (event: Event) => { if (bell.current && !bell.current.contains(event.target as Node)) setBellPinned(false) }; const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setBellPinned(false) }; document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape); return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape) } }, [bellPinned]);
  useEffect(() => { if (!accountOpen) return; const outside = (event: Event) => { if (account.current && !account.current.contains(event.target as Node)) setAccountOpen(false) }; const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setAccountOpen(false) }; document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape); return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape) } }, [accountOpen]);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuClose = useRef<HTMLButtonElement>(null);
  const [shortcut, setShortcut] = useState("Ctrl K");
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut("⌘ K");
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!mobile) return;
    const opener = menuButton.current;
    const screen = window.matchMedia("(max-width: 900px)");
    const closeOnDesktop = () => { if (!screen.matches) setMobile(false); };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setMobile(false);
    };
    screen.addEventListener("change", closeOnDesktop);
    document.addEventListener("keydown", closeOnEscape);
    // Let the narrow sidebar become visible before moving focus off the opener.
    const frame = requestAnimationFrame(() => menuClose.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", closeOnEscape);
      screen.removeEventListener("change", closeOnDesktop);
      if (screen.matches) opener?.focus({ preventScroll: true });
    };
  }, [mobile]);

  function handleDrawerKey(event: React.KeyboardEvent<HTMLElement>) {
    if (!mobile) return;
    if (event.key === "Tab") {
      const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)"))
        .filter(item => item.getClientRects().length > 0);
      const first = items[0];
      const last = items.at(-1);
      if (event.shiftKey && event.target === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && event.target === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  }

  function toggle() { if (window.matchMedia("(max-width: 900px)").matches) { setMobile(false); return } const next = !collapsed; setCollapsed(next); localStorage.setItem(CUSTOMER_SIDEBAR_KEY, String(next)) }
  function toggleBell() { const next = !bellPinned; setBellPinned(next); if (next) startHistoryFetch() }
  const initials = (user.name ?? user.email ?? "G").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase(); const helpActive = isCustomerNavActive(pathname, HELP.href); const notificationsActive = isCustomerNavActive(pathname, "/account/notifications");
  function buildCommands(): CommandItem[] {
    const labels = getGuestNavLabels();
    const navigate = (href: string) => { if (canLeaveBooking()) router.push(href); };
    return [
      { id: "overview", label: "My Stay", category: "Navigation", hint: "Your reservations and next steps", icon: Home, onSelect: () => navigate("/account") },
      { id: "find-room", label: "Find a Room", category: "Navigation", hint: "Browse and book rooms", icon: Compass, onSelect: () => navigate("/account/find-room") },
      { id: "reservations", label: "My Reservations", category: "Navigation", hint: "View your bookings and stays", icon: CalendarDays, onSelect: () => navigate("/my-reservations") },
      { id: "transportation", label: "Transportation", category: "Navigation", hint: "Airport transfers and rides", icon: CarTaxiFront, onSelect: () => navigate("/account/transportation") },
      { id: "payments", label: "Payments & Folio", category: "Navigation", hint: "Folio charges and receipts", icon: ReceiptText, onSelect: () => navigate("/account/payments") },
      { id: "requests", label: labels.requests, category: "Navigation", hint: "Room services and assistance", icon: BookOpenText, onSelect: () => navigate("/account/requests") },
      { id: "rewards", label: "HAVEN Rewards", category: "Navigation", hint: "Points and membership tier", icon: Award, onSelect: () => navigate("/account/loyalty") },
      { id: "profile", label: "My Profile", category: "Navigation", hint: "Personal details and contact", icon: UserRound, onSelect: () => navigate("/account/profile") },
      { id: "help", label: "Help & Support", category: "Navigation", hint: "FAQs and concierge support", icon: CircleHelp, onSelect: () => navigate("/account/help") },
      { id: "security", label: "Account Security", category: "Navigation", hint: "Change password & sound", icon: Settings, onSelect: () => navigate("/account/settings") },
      { id: "notifications", label: "View Notifications", category: "Actions", hint: "Open notification inbox", icon: Bell, onSelect: openHistory },
      { id: "signout", label: "Sign Out", category: "Actions", hint: "Sign out of your Haven account", icon: LogOut, onSelect: () => { if (canLeaveBooking()) void signOut({ callbackUrl: "/" }); } },
    ];
  }
  const commandItems = buildCommands();
  const title = TITLES.find((item) => isCustomerNavActive(pathname, item.href, "exact" in item && Boolean(item.exact)))?.label ?? "Your stay";
  return (
    <div className={`customer-shell${collapsed ? " customer-collapsed" : ""}${isBookingFlow(pathname) ? " customer-booking-flow" : ""}`}>
      <button type="button" ref={menuButton} className="customer-mobile-menu" onClick={() => setMobile(true)}
        aria-label="Open customer navigation" aria-expanded={mobile} aria-controls="customer-navigation" inert={mobile}>
        <Menu aria-hidden="true" />
      </button>
      {mobile && <div className="customer-drawer-backdrop" aria-hidden="true" onClick={() => setMobile(false)} />}
      <aside id="customer-navigation" className={`customer-sidebar${mobile ? " mobile-open" : ""}${collapsed && !mobile ? " collapsed" : ""}`}
        role={mobile ? "dialog" : undefined} aria-modal={mobile || undefined} aria-label="Guest navigation" onKeyDown={handleDrawerKey}>
        <div className="customer-sidebar-top">
        <div className="customer-brand">{mobile ? <HavenLogo size={44} small /> : <button className="brand-mark" onClick={toggle} aria-label={collapsed ? "Expand customer navigation" : "Collapse customer navigation"} aria-controls="customer-navigation" aria-expanded={!collapsed} title={collapsed ? "Expand navigation" : "Collapse navigation"}>
        <HavenLogo size={48} small /></button>}<Link href="/" className="customer-brand-copy" onClick={() => setMobile(false)}>HAVEN<small>HOTEL &amp; RESIDENCES</small></Link>
        <button className="customer-sidebar-collapse" onClick={toggle} aria-label="Collapse customer navigation" aria-controls="customer-navigation" aria-expanded={!collapsed} title="Collapse navigation">
        <PanelLeftClose size={16} /></button>
        </div>{mobile && <button ref={menuClose} className="customer-mobile-close" onClick={() => setMobile(false)} aria-label="Close navigation">
        <X size={18} /></button>}</div>
        <p className="customer-nav-label">Your stay</p>
        <button type="button" className="customer-mobile-search btn btn-soft" onClick={() => { setMobile(false); setCmdOpen(true); }}>
        <Search size={16} aria-hidden="true" />Search portal</button>
        <nav>{NAV.map(({ href, label, icon: Icon, exact }) => { const active = isCustomerNavActive(pathname, href, exact) || (href === "/account/find-room" && isBookingFlow(pathname)); return <Link href={href} key={href} className={active ? "active" : ""} onClick={() => setMobile(false)} title={collapsed ? label : undefined} aria-current={active ? "page" : undefined}>
        <Icon size={18} /><span>{label}</span></Link> })}</nav>
        <div className="customer-sidebar-bottom">
        <Link href={HELP.href} className={helpActive ? "customer-bottom-link active" : "customer-bottom-link"} onClick={() => setMobile(false)} title={collapsed ? HELP.label : undefined} aria-current={helpActive ? "page" : undefined}>
        <CircleHelp size={18} /><span>{HELP.label}</span></Link>
        </div>
      </aside>
      <main className="customer-main" inert={mobile}>
        <header className="customer-content-header">
          <div className="guest-page-context"><strong>{title}</strong></div>
          <div className="customer-header-actions">
            <ConciergeFloat />
            <button type="button" className="saas-header-search-btn" onClick={() => setCmdOpen(true)}
              aria-label={`Search portal (${shortcut})`} title={`Search portal (${shortcut})`}>
              <Search size={15} aria-hidden="true" /><span>Search portal</span><kbd className="saas-kbd">{shortcut}</kbd>
            </button>
            <SessionExpiryGuard showCountdown={false} expiresAt={sessionExpiresAt} />
            <ThemeToggle className="customer-header-theme" />
            <div className="customer-identity customer-notifications" ref={bell}>
            <HavenNotificationBell ref={bellBtn} count={unreadCount} expanded={bellOpen} onToggle={toggleBell} className={`customer-header-link${notificationsActive ? " active" : ""}`} badgeClassName="customer-bell-badge" />{bellOpen && <div className="customer-popover-gap">
            <HavenNotificationPopover items={historyItems} unreadCount={unreadCount} loading={historyLoading} error={historyError} density="customer" onOpenItem={(item) => { closeBell(); markHistoryRead([item.id]) }} onMarkAllRead={markAllHistoryRead} onViewAll={openHistory} onRetry={() => startHistoryFetch(true)} />
            </div>}</div>
            <div className="customer-identity" ref={account}>
            <button type="button" onClick={() => setAccountOpen((value) => !value)} aria-expanded={accountOpen} aria-haspopup="menu" aria-label="Account menu">
            <b>{initials}</b><span>{user.name ?? "Haven guest"}</span>
            <ChevronDown size={14} /></button>{accountOpen && <div className="customer-account-popover">
            <p><strong>{user.name ?? "Haven guest"}</strong><small>{user.email ?? "Signed in"}</small>
            </p>
            <Link href="/account/profile" className="haven-account-row-item" onClick={() => setAccountOpen(false)}><span className="haven-account-row-icon" aria-hidden="true">
            <UserRound size={16} /></span>
            <div className="haven-account-row-copy"><span className="haven-account-row-title">My account</span><small className="haven-account-row-hint" aria-hidden="true">Profile, security &amp; sound</small>
            </div>
            <ChevronRight size={15} className="haven-account-row-chevron" aria-hidden="true" /></Link>
            <button type="button" className="haven-account-row-item haven-account-row-danger" onClick={() => { if (canLeaveBooking()) void signOut({ callbackUrl: "/" }); }}><span className="haven-account-row-icon" aria-hidden="true">
            <LogOut size={16} /></span>
            <div className="haven-account-row-copy"><span className="haven-account-row-title">Sign Out</span><small className="haven-account-row-hint" aria-hidden="true">End your current session</small>
            </div>
            <ChevronRight size={15} className="haven-account-row-chevron" aria-hidden="true" /></button>
            </div>}</div>
            </div>
        </header>
        <CustomerToastProvider>
        <div className="customer-content">{children}</div>
        </CustomerToastProvider>
        <HavenNotificationModal open={historyOpen} onClose={() => setHistoryOpen(false)} items={historyItems} loading={historyLoading} onLoadMore={loadMoreHistory} hasMore={!historyExhausted} onOpenItem={(item) => { markHistoryRead([item.id]); setHistoryOpen(false) }} onMarkRead={markHistoryRead} returnFocusRef={bellBtn} density="customer" />
        <CommandPalette isOpen={cmdOpen} onClose={() => setCmdOpen(false)} items={commandItems} />
      </main>
    </div>
  );
}
