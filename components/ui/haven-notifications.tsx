"use client";

import { SlidingRail } from "@/components/ui/sliding-rail";
import Link from "next/link";
import { createContext, createElement, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { ArrowRight, ArrowUpRight, Bell, BellOff, CalendarDays, CheckCheck, ChevronLeft, ChevronRight, CloudOff, RotateCw, type LucideIcon } from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { HavenSkeleton } from "@/components/ui/haven-skeleton";
import { Modal } from "@/components/ui/Modal";
import {
  BELL_PREVIEW_LIMIT,
  NOTIFICATION_HOTEL_TIME_ZONE,
  NOTIFICATION_TYPE_ICONS,
  RECENCY_GROUP_LABELS,
  filterNotificationsByHotelDay,
  groupNotificationsByRecency,
  hotelDayKey,
  hotelTodayKey,
  notificationSeverity,
  previewNotifications,
  relativeTime,
  resolveNotificationDay,
  splitUnreadRead,
} from "@/lib/notification-display";

export interface HavenNotification {
  id: string;
  title: string;
  detail?: string | null;
  createdAt: string;
  href?: string | null;
  readAt?: string | null;
  type?: string | null;
  reference?: string | null;
}

export type HavenNotificationDensity = "customer" | "internal";

const clockFmt = new Intl.DateTimeFormat("en-PH", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: NOTIFICATION_HOTEL_TIME_ZONE,
});

function formatClock(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : clockFmt.format(date);
}

function formatDayLabel(dayKey: string): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return dayKey;
  return date.toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: NOTIFICATION_HOTEL_TIME_ZONE,
  });
}

function createdTime(value: unknown): number {
  const time = new Date(String(value ?? "")).getTime();
  return Number.isNaN(time) ? 0 : time;
}

type QueueAction = { label: string; onOpen: () => void };
const severityLabels = { critical: "Critical", attention: "Attention", success: "Success", info: "Info" };
const destinations: Record<string, string> = {
  reservation_confirmed: "Reservations", reservation_cancelled: "Reservations", reservation_change_submitted: "Reservations",
  pre_arrival_reminder: "Reservations", pre_departure_reminder: "My Stay",
  deposit_verified: "Payments", stay_payment_verified: "Payments", deposit_rejected: "Payments",
  stay_payment_rejected: "Payments", payment_link: "Payments", request_batch_reviewed: "My Requests",
  transportation_scheduled: "Transportation", transportation_cancelled: "Transportation",
  room_rack: "Room board", guest_requests: "Guest Requests", maintenance_orders: "Maintenance",
  approvals: "Approvals", transportation: "Transportation", reports: "Reports", housekeeping_tasks: "Housekeeping",
};

function destination(item: HavenNotification) {
  const path = item.href?.split(/[?#]/)[0];
  if (path === "/my-reservations") return "My Reservations";
  if (path?.startsWith("/my-reservations/")) return "reservation";
  if (path === "/account/payments") return "Payments & Folio";
  if (path === "/account/requests") return "My Requests";
  if (path === "/account") return "My Stay";
  return item.type && Object.hasOwn(destinations, item.type) ? destinations[item.type] : "";
}

function fullStamp(item: HavenNotification) {
  const day = hotelDayKey(item.createdAt);
  if (!day) return "Time unavailable";
  const label = new Date(item.createdAt).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric", timeZone: NOTIFICATION_HOTEL_TIME_ZONE});
  return label + " · " + formatClock(item.createdAt);
}

function topicIcon(item: HavenNotification): LucideIcon {
  return item.type && Object.hasOwn(NOTIFICATION_TYPE_ICONS, item.type) ? NOTIFICATION_TYPE_ICONS[item.type] : Bell;
}

function moveBetweenUpdates(event: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(".cnr.is-actionable"));
  const current = rows.indexOf(event.target as HTMLElement);
  if (current < 0) return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1
    : (current + rows.length + (event.key === "ArrowDown" ? 1 : -1)) % rows.length;
  rows[next].focus();
}

export function HavenNotificationItem({
  item, onOpen, variant = "relative", density = "customer", onDetails, selected,
}: {
  item: HavenNotification;
  onOpen?: (item: HavenNotification) => void;
  variant?: "relative" | "clock";
  density?: HavenNotificationDensity;
  onDetails?: (item: HavenNotification) => void;
  selected?: boolean;
}) {
  const unread = !item.readAt;
  const severity = notificationSeverity(item.type);
  const stamp = variant === "clock" ? formatClock(item.createdAt) : relativeTime(item.createdAt);
  const body = (
    <>
      <span className="cnr-icon" aria-hidden="true">{createElement(topicIcon(item), {size: 19})}</span>
      <span className="cnr-copy">
        <span className="cnr-title">
          {item.title}
          {unread && <i className="cnr-dot" role="img" aria-label="Unread" />}
        </span>
        {item.detail && <span className="cnr-detail">{item.detail}</span>}
        <span className="cnr-meta">
          <span className={`cnr-severity sev-${severity}`}>{severityLabels[severity]}</span>
          {item.reference && <span className="cnr-reference">{item.reference}</span>}
          {stamp && <time dateTime={item.createdAt} title={fullStamp(item)}>{stamp}</time>}
        </span>
      </span>
      {(onDetails || item.href || onOpen) && <ChevronRight size={17} aria-hidden="true" className="cnr-chevron" />}
    </>
  );
  const className = `cnr density-${density} is-sev-${severity}${unread ? " is-unread" : ""}${onDetails || item.href || onOpen ? " is-actionable" : ""}`;
  if (onDetails) {
    return <button type="button" className={className} aria-label={"Details for " + item.title + (unread ? ", unread" : "")} aria-current={selected} onClick={() => onDetails(item)}>{body}</button>;
  }
  if (item.href) {
    return <Link prefetch={false} className={className} href={item.href} onClick={() => onOpen?.(item)}>{body}</Link>;
  }
  if (onOpen) return <button type="button" className={className} onClick={() => onOpen(item)}>{body}</button>;
  return <div className={className}>{body}</div>;
}

function Recovery({ onRetry }: { onRetry?: () => void }) {
  return <div className="nh-recovery" role="alert">
    <CloudOff size={19} aria-hidden="true" />
    <span>We couldn&apos;t load your notifications.</span>
    {onRetry && <button type="button" className="nh-button" onClick={onRetry}><RotateCw size={16} />Try again</button>}
  </div>;
}

function QueueButton({ queue }: { queue: QueueAction }) {
  return <button className="nh-button" type="button" onClick={queue.onOpen}>{queue.label}<ArrowRight size={16} aria-hidden="true" /></button>;
}

export function HavenNotificationPopover({
  items,
  unreadCount,
  loading = false,
  error = false,
  density = "customer",
  onOpenItem,
  onMarkAllRead,
  onViewAll,
  onRetry,
  queue,
}: {
  items: readonly HavenNotification[];
  unreadCount: number;
  loading?: boolean;
  error?: boolean;
  density?: HavenNotificationDensity;
  onOpenItem?: (item: HavenNotification) => void;
  onMarkAllRead?: () => void;
  onViewAll: () => void;
  onRetry?: () => void;
  queue?: QueueAction;
}) {
  const preview = previewNotifications(items, BELL_PREVIEW_LIMIT);
  const { unread, read } = splitUnreadRead(preview);
  return (
    <div className={`nh-surface haven-notification-popover density-${density}`} role="dialog" aria-label="Recent notifications">
      <div className="haven-notification-popover-head">
        <strong>Notifications</strong>
        {unreadCount > 0 && onMarkAllRead && (
          <button type="button" className="haven-notification-mark-all" onClick={event => { event.currentTarget.closest("[role=dialog]")?.querySelector<HTMLElement>(".haven-notification-view-all")?.focus({preventScroll:true}); onMarkAllRead(); }}>Mark all as read</button>
        )}
      </div>
      <div className="haven-notification-preview" onKeyDown={moveBetweenUpdates}>
        {error && <Recovery onRetry={onRetry} />}
        {loading && !items.length ? (
          <div role="status" aria-label="Loading notifications">
            {Array.from({ length: 3 }, (_, index) => <div className="customer-notif-skeleton" key={index} aria-hidden="true"><HavenSkeleton size="sm" radius={8} width={28} height={28} /><HavenSkeleton height={12} radius={6} grow /></div>)}
          </div>
        ) : !preview.length ? error ? null : (
          <div className="customer-notifications-empty">
            <Bell size={22} aria-hidden="true" />
            <p>You&apos;re all caught up</p>
            {queue ? <QueueButton queue={queue} /> : null}
          </div>
        ) : (
          <>
            {unread.length > 0 && (
              <section className="customer-notif-group" aria-label="Unread notifications">
                <p className="customer-notif-group-label">Unread</p>
                <div className="customer-notif-rows">{unread.map((item) => <HavenNotificationItem key={item.id} item={item} density={density} onOpen={onOpenItem} />)}</div>
              </section>
            )}
            {read.length > 0 && (
              <section className="customer-notif-group" aria-label="Earlier notifications">
                <p className="customer-notif-group-label">Earlier</p>
                <div className="customer-notif-rows">{read.map((item) => <HavenNotificationItem key={item.id} item={item} density={density} onOpen={onOpenItem} />)}</div>
              </section>
            )}
          </>
        )}
      </div>
      <button type="button" className="haven-notification-view-all" onClick={onViewAll}>
        <span>View all notifications</span>
        <ArrowRight size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

type HistoryTab = "all" | "unread" | "read";

function AirportArt() {
  return (
  <svg viewBox="0 0 210 105" aria-hidden="true">
   <circle cx="128" cy="50" r="36" fill="#f5cc80"/>
   <g fill="none" stroke="#32567d" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 38h10q1-6 7-6q2-9 12-9t13 10q8 0 9 5h7M165 48h9q4-12 13-8t8 8h9" stroke="#8caacc"/>
    <path d="M4 90q41-30 92-39" strokeDasharray="3 5"/>
    <path d="M117 89v-14h8V55h6V39h5v16h6v37m9-3V73h15V54h9v38m3-14V63h13v25M87 89V60h12v31M22 90V75h10v17m3-6V70h6v18" stroke="#7f9dc0" fill="#c9dff5"/>
    <path d="M47 101l2-24-6-12h22l-5 12 2 24M49 77h11M54 65V54M44 70h19M53 70v7M58 70v7M74 101V83l53-13-8 10h85v21M74 83l46-3M78 90h126M32 101h174" fill="#f6fbff"/>
    <path d="M82 85h26m5 0h36m5 0h36M83 96h26m5 0h36m5 0h36M69 101h-55"/>
    <path fill="#23446b" d="M94 42l10 1 17-7-26-9 7-3 39 4 12-5q12-4 15 0q2 3-10 8l-17 6-14 19-7 2 4-16-18 6q-6 1-10-1l-9-10 4-1z"/>
   </g>
  </svg>
  );
}

// The hands show when the update was issued in Manila, never a guessed pickup time.
function ReceivedClock({ item }: { item: HavenNotification }) {
  const parts = formatClock(item.createdAt).match(/^(\d+):(\d+)/);
  if (!parts) return <Bell className="nh-clock" aria-hidden="true" />;
  const [, hours, minutes] = parts.map(Number);
  return (
    <svg className="nh-clock" viewBox="-94 -94 188 188" aria-hidden="true">
      <circle r="90" fill="#1f405c" stroke="#607b8e" />
      <circle r="83" fill="#16324e" stroke="#c4a873" />
      {Array.from({length:60}, (_,i) => <line key={i} x1="0" x2="0" y1="76" y2={i%5===0?67:73} stroke={i%5===0?"#ffe2a8":"#809eb3"} strokeWidth={i%5===0?2:1} transform={`rotate(${6*i})`} />)}
      <path d="M0 0V-41" stroke="white" strokeLinecap="round" strokeWidth="5" transform={`rotate(${hours*30+minutes/2})`} />
      <path d="M0 0V-59" stroke="white" strokeLinecap="round" strokeWidth="4" transform={`rotate(${minutes*6})`} />
      <circle fill="#ebc380" r="6" />
    </svg>
  );
}

type NotificationAction = (item: HavenNotification) => void;
function DestinationAction({item, onOpen}: {item: HavenNotification; onOpen?: NotificationAction}) {
  const target = destination(item);
  const label = target ? "Open " + target : "Open update";
  const content = <>{label}<ArrowUpRight size={17} aria-hidden="true" /></>;
  if (item.href) return <Link href={item.href} prefetch={false} className="nh-button nh-primary" onClick={() => onOpen?.(item)}>{content}</Link>;
  return onOpen && <button className="nh-button nh-primary" type="button" onClick={() => onOpen(item)}>{content}</button>;
}

function BriefLead({ item, onOpen, onDetails }: { item: HavenNotification; onOpen?: NotificationAction; onDetails: NotificationAction }) {
  const severity = notificationSeverity(item.type);
  return (
    <article className="nh-lead">
      <ReceivedClock item={item} />
      <div className="nh-origin">
        {createElement(topicIcon(item), {size: 19, "aria-hidden": true})}
        <span>{destination(item) || "Notification"}</span>
        {!item.readAt && <span className="nh-new">Unread</span>}
      </div>
      <h2>{item.title}</h2>
      {item.detail && <p>{item.detail}</p>}
      <div className="nh-lead-meta">
        {(severity === "critical" || severity === "attention") && <strong>{severityLabels[severity]}</strong>}
        {hotelDayKey(item.createdAt) && <time dateTime={item.createdAt}>Received {fullStamp(item)}</time>}
      </div>
      <div className="nh-actions">
        <DestinationAction item={item} onOpen={onOpen} />
        <button type="button" className="nh-button nh-details" onClick={() => onDetails(item)}>Details<ChevronRight size={16} aria-hidden="true" /></button>
      </div>
    </article>
  );
}

function NotificationInbox({ items, selected, density, onDetails, onOpen, onBack, onMark }:{
  items: readonly HavenNotification[];
  selected: HavenNotification;
  density: HavenNotificationDensity;
  onDetails: NotificationAction;
  onOpen?: NotificationAction;
  onBack: () => void;
  onMark?: NotificationAction;
}) {
  const index = items.indexOf(selected);
  const severity = notificationSeverity(selected.type);
  const activeRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    activeRow.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView?.({block: "nearest"});
  }, [selected.id]);
  const flight = selected.type?.startsWith("transportation") && /airport|naia|terminal/i.test(selected.detail ?? "");
  return <Modal isOpen onClose={onBack} title="Notification details" size={items.length > 1 ? "xl" : "md"} className="nh-modal nh-reader" confirmDiscard={false} portal>
    <div className="nh-surface">
      <div className="nh-inbox-head">
        <button type="button" className="nh-button" onClick={onBack}><ChevronLeft size={17} aria-hidden="true" />Back to brief</button>
        {items.length > 1 && <div>
          <button type="button" className="nh-button" aria-label="Previous notification" disabled={index <= 0} onClick={() => onDetails(items[index-1])}><ChevronLeft size={18} aria-hidden="true" /></button>
          <span>{index+1} of {items.length}</span>
          <button type="button" className="nh-button" aria-label="Next notification" disabled={index+1 >= items.length} onClick={() => onDetails(items[index+1])}><ChevronRight size={18} aria-hidden="true" /></button>
        </div>}
      </div>
      <div className="nh-inbox">
        {items.length > 1 && <div className="nh-inbox-list" ref={activeRow} onKeyDown={moveBetweenUpdates}>
          {items.map(item => <HavenNotificationItem key={item.id} density={density} item={item} onDetails={onDetails} selected={item.id === selected.id} />)}
        </div>}
        <article className="nh-detail" aria-live="polite">
          <div className="nh-origin">
            <span className={`cnr-icon is-sev-${severity}`}>{createElement(topicIcon(selected), {size: 19, "aria-hidden": true})}</span>
            <span>{destination(selected) || "Notification"}</span>
            <span className="nh-flag">{selected.readAt ? <><CheckCheck size={16} aria-hidden="true" />Read</> : <><i className="cnr-dot" />Unread</>}</span>
          </div>
          <h2>{selected.title}</h2>
          {flight && <div className="nh-airport"><AirportArt /></div>}
          {selected.detail && <p>{selected.detail}</p>}
          <dl>
            <div><dt>Received</dt><dd>{fullStamp(selected)}</dd></div>
            <div><dt>Type</dt><dd><span className={`cnr-severity sev-${severity}`}>{severityLabels[severity]}</span></dd></div>
            {selected.reference && <div><dt>Reference</dt><dd>{selected.reference}</dd></div>}
          </dl>
          <div className="nh-actions">
            {!selected.readAt && onMark && <button type="button" className="nh-button" onClick={() => onMark(selected)}><CheckCheck size={17} aria-hidden="true" />Mark as read</button>}
            <DestinationAction item={selected} onOpen={onOpen} />
          </div>
        </article>
      </div>
    </div>
  </Modal>;
}

type HistoryProps = {
  items: readonly HavenNotification[];
  loading?: boolean;
  density?: HavenNotificationDensity;
  onOpenItem?: (item: HavenNotification) => void;
  onMarkAllRead?: (ids: string[]) => void;
  onMarkRead?: (ids: string[]) => void;
  onMarkDayRead?: (dayKey: string, ids: string[]) => void;
  onLoadMore?: () => void;
  hasMore?: boolean;
  todayKey?: string;
  queue?: QueueAction;
  error?: boolean;
  onRetry?: () => void;
};

export function HavenNotificationModal({open, onClose, returnFocusRef, ...props}: HistoryProps & {
  open: boolean;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  if (!open) return null;
  return <Modal isOpen onClose={onClose} confirmDiscard={false} title="All notifications" size="xl"
    className={`nh-modal haven-notification-modal density-${props.density ?? "customer"}`} returnFocusRef={returnFocusRef} portal>
    <NotificationBrief {...props} />
  </Modal>;
}

// The full account route and the header share one read-state store. The server
// list renders immediately and seeds the store without a second request.
export const NotificationHistoryContext = createContext<(HistoryProps & {
  seed: (items: readonly HavenNotification[]) => void;
}) | null>(null);

export function GuestNotificationCenter({ initial }: { initial: readonly HavenNotification[] }) {
  const history = useContext(NotificationHistoryContext);
  const seed = history?.seed;
  useEffect(() => { seed?.(initial); }, [seed, initial]);
  return <section className="nh-page">
    <h1>Notifications</h1>
    <NotificationBrief {...history} items={history && history.items.length >= initial.length ? history.items : initial} />
  </section>;
}

function needsReview(item: HavenNotification) {
  const severity = notificationSeverity(item.type);
  return severity === "attention" || severity === "critical";
}

function NotificationBrief({
  items, loading = false, density = "customer", onOpenItem, onMarkAllRead, onMarkRead, onMarkDayRead, onLoadMore,
  hasMore = false, todayKey: todayKeyProp, queue, error, onRetry,
}: HistoryProps) {
  const [selectedId, select] = useState("");
  const todayKey = useMemo(() => todayKeyProp ?? hotelTodayKey(), [todayKeyProp]);
  const [tab, setTab] = useState<HistoryTab>("all");
  const [sortDir, setSortDir] = useState<"newest" | "oldest">("newest");
  const [daySel, setDaySel] = useState("all");
  const [specific, setSpecific] = useState("");
  const dayKey = daySel === "specific" ? resolveNotificationDay(specific || todayKey, todayKey) : daySel === "all" ? "" : resolveNotificationDay(daySel, todayKey);
  const dayItems = useMemo(() => dayKey ? filterNotificationsByHotelDay(items, dayKey) : items, [items, dayKey]);
  const tabItems = useMemo(() => {
    const filtered = tab === "unread" ? dayItems.filter((item) => !item.readAt) : tab === "read" ? dayItems.filter((item) => Boolean(item.readAt)) : dayItems;
    return [...filtered].sort((a, b) => {
      const first = createdTime(a.createdAt), second = createdTime(b.createdAt);
      if (!first || !second) return second - first;
      const delta = second - first;
      return sortDir === "newest" ? delta : -delta;
    });
  }, [dayItems, tab, sortDir]);
  const loadedDays = useMemo(() => [...new Set(items.map((item) => hotelDayKey(item.createdAt)).filter(Boolean))].sort().reverse(), [items]);
  const dayOptions = [
    { value: "all", label: "All dates" },
    { value: "today", label: "Today" },
    { value: "yesterday", label: "Yesterday" },
    ...loadedDays.filter((day) => day !== todayKey && day !== resolveNotificationDay("yesterday", todayKey)).slice(0, 7).map((day) => ({ value: day, label: formatDayLabel(day) })),
    { value: "specific", label: "Custom date…" },
  ];

  const unreadTotal = dayItems.filter(item => !item.readAt).length;
  const visibleUnread = tabItems.filter(item => !item.readAt);
  // Highlight an unread critical item first. Read status never resolves staff work.
  const lead = visibleUnread.find(item => notificationSeverity(item.type) === "critical")
    ?? visibleUnread.find(needsReview) ?? visibleUnread[0] ?? tabItems[0];
  const following = tabItems.filter(item => item !== lead);
  const upNext = following.filter(item => !item.readAt && needsReview(item));
  const updates = following.filter(item => item.readAt || !needsReview(item));
  const groups = dayKey ? [] : groupNotificationsByRecency(updates, todayKey);
  const mark = onMarkAllRead ?? onMarkRead ?? (onMarkDayRead ? (ids: string[]) => onMarkDayRead(dayKey || todayKey, ids) : undefined);
  const selected = items.find(item => item.id === selectedId);
  const show = (item: HavenNotification) => select(item.id);
  const renderRow = (item: HavenNotification) => (
    <HavenNotificationItem key={item.id} item={item} variant={dayKey || hotelDayKey(item.createdAt) === todayKey ? "clock" : "relative"} density={density} onDetails={show} />
  );
  const emptyCopy = dayKey
    ? tab === "unread" ? "No unread notifications for this date." : tab === "read" ? "No read notifications for this date." : "No notifications for this date."
    : tab === "unread" ? "You're all caught up." : tab === "read" ? "No read notifications yet." : "No notifications yet.";


  return (
    <div className="nh-surface nh-brief">
      {items.length > 0 && <div className="nh-filters">
        <SlidingRail active={tab} role="group" aria-label="Filter notifications" className="nh-tabs">
          {(["all", "unread", "read"] as const).map((value) => (
            <button key={value} type="button" className={`nh-tab${tab === value ? " is-active" : ""}`} aria-pressed={tab === value} onClick={() => setTab(value)}>
              {value === "all" ? "All" : value === "unread" ? "Unread" : "Read"}
              <b>{value === "all" ? dayItems.length : value === "unread" ? unreadTotal : dayItems.length - unreadTotal}</b>
            </button>
          ))}
        </SlidingRail>
        <div className="nh-date-sort">
          <HavenSelect value={daySel} onChange={setDaySel} ariaLabel="Filter notifications by date"
            leadingIcon={<CalendarDays size={16} aria-hidden="true" />} options={dayOptions} />
          <HavenSelect value={sortDir} onChange={(value) => setSortDir(value === "oldest" ? "oldest" : "newest")} ariaLabel="Sort notifications" className="nh-sort" options={[{ value: "newest", label: "Newest first" }, { value: "oldest", label: "Oldest first" }]} />
        </div>
        {daySel === "specific" && <input type="date" className="nh-date" aria-label="Choose a custom date" value={specific} max={todayKey} onChange={(event) => setSpecific(event.target.value)} />}
        {mark && unreadTotal > 0 && <button type="button" className="nh-button nh-mark" disabled={loading || !visibleUnread.length} onClick={() => mark(visibleUnread.map(item => item.id))}><CheckCheck size={17} aria-hidden="true" />Mark visible as read</button>}
      </div>}
      <div className="nh-body" aria-busy={loading || undefined} onKeyDown={moveBetweenUpdates}>
        {error && <Recovery onRetry={onRetry} />}
        {loading && !items.length ? (
          <><p role="status">Loading notifications…</p>{Array.from({ length: 4 }, (_, index) => <div className="nh-skeleton" key={index} aria-hidden="true"><HavenSkeleton radius={8} width={30} height={30} /><HavenSkeleton height={12} radius={6} grow /></div>)}</>
        ) : !lead ? !error && (
          <div className="nh-empty-state" role="status">
            <BellOff size={26} aria-hidden="true" /><strong>{emptyCopy}</strong>
            {(dayKey || tab !== "all") && <button type="button" className="nh-button" onClick={() => {setDaySel("all");setTab("all");}}>Clear filters</button>}
            {queue && !items.length && <QueueButton queue={queue} />}
          </div>
        ) : (
          <>
            {dayKey && <p className="nh-showing">Showing notifications from {formatDayLabel(dayKey)}</p>}
            <BriefLead item={lead} onDetails={show} onOpen={onOpenItem} />
            <div className="nh-columns">
              {upNext.length > 0 && <section className="nh-group">
                <h3>Up next</h3>{upNext.map(renderRow)}
              </section>}
              {updates.length > 0 && <section className="nh-group">
                <h3>Updates</h3>
                {dayKey ? updates.map(renderRow) : groups.map(group => (
                  <section key={group.key} aria-label={RECENCY_GROUP_LABELS[group.key]} className="nh-recency">
                    <h4 className="nh-section">{RECENCY_GROUP_LABELS[group.key]}</h4>{group.items.map(renderRow)}
                  </section>
                ))}
              </section>}
            </div>
          </>
        )}
        {density === "internal" && items.length > 0 && <p className="nh-device">Read status applies to this device only.</p>}
        {onLoadMore && hasMore && !error && <button type="button" className="nh-button nh-more" disabled={loading} onClick={onLoadMore}>{loading ? "Loading…" : "Load more"}</button>}
      </div>
      {selected && <NotificationInbox selected={selected} items={tabItems.includes(selected) ? tabItems : [selected]} density={density}
        onDetails={show} onBack={() => select("")} onOpen={onOpenItem ? item => {select(""); onOpenItem(item);} : undefined}
        onMark={mark ? item => mark([item.id]) : undefined} />}
    </div>
  );
}
