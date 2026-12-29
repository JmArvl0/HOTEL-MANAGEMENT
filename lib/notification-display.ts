import {
  Bell,
  BedDouble,
  Boxes,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  CarTaxiFront,
  CreditCard,
  ClipboardCheck,
  FileText,
  Link2,
  MessageSquare,
  RefreshCw,
  TriangleAlert,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";

/** Authoritative hotel timezone for day-bucketing notification history. */
export const NOTIFICATION_HOTEL_TIME_ZONE = "Asia/Manila";

const hotelDayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: NOTIFICATION_HOTEL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD hotel-day key for an ISO timestamp ("" when unparseable). */
export function hotelDayKey(value: unknown): string {
  const date = new Date(String(value ?? ""));
  if (Number.isNaN(date.getTime())) return "";
  return hotelDayFmt.format(date);
}

/** Today's hotel-day key. */
export function hotelTodayKey(now: Date = new Date()): string {
  return hotelDayFmt.format(now);
}

export type NotificationDayFilter = "today" | "yesterday" | string;

/** Resolve a day-filter selection to a YYYY-MM-DD hotel-day key. */
export function resolveNotificationDay(filter: NotificationDayFilter, todayKey: string): string {
  if (filter === "today") return todayKey;
  if (filter === "yesterday") {
    const date = new Date(`${todayKey}T00:00:00Z`);
    if (Number.isNaN(date.getTime())) return todayKey;
    return hotelDayFmt.format(new Date(date.getTime() - 86400000));
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(filter) ? filter : todayKey;
}

export interface HistoryItemLike {
  id: string;
  createdAt?: string | null;
  readAt?: string | null;
}

/** Bell dropdown preview size: recent unread + read, never the whole history. */
export const BELL_PREVIEW_LIMIT = 7;

/** Bell preview set: unread first (newest), then read (newest), capped. */
export function previewNotifications<T extends HistoryItemLike>(items: readonly T[], cap: number = BELL_PREVIEW_LIMIT): T[] {
  const { unread, read } = splitUnreadRead(items);
  return [...unread, ...read].slice(0, Math.max(0, cap));
}

/** Keep only items created on the given hotel day (missing dates never match). */
export function filterNotificationsByHotelDay<T extends HistoryItemLike>(items: readonly T[], dayKey: string): T[] {
  if (!dayKey) return [];
  return items.filter((item) => hotelDayKey(item.createdAt) === dayKey);
}

function createdTime(value: unknown): number {
  const time = new Date(String(value ?? "")).getTime();
  return Number.isNaN(time) ? 0 : time;
}

/** Split into unread-first / read-second, each newest-first by createdAt. */
export function splitUnreadRead<T extends HistoryItemLike>(items: readonly T[]): { unread: T[]; read: T[] } {
  const unread = items.filter((item) => !item.readAt);
  const read = items.filter((item) => Boolean(item.readAt));
  const newestFirst = (a: T, b: T) => createdTime(b.createdAt) - createdTime(a.createdAt);
  return { unread: [...unread].sort(newestFirst), read: [...read].sort(newestFirst) };
}

/** Customer-friendly relative time ("2h ago", "Yesterday", "Sep 15"), hotel-day aware. */
export function relativeTime(value: unknown, now: Date = new Date()): string {
  const date = new Date(String(value ?? ""));
  if (Number.isNaN(date.getTime())) return "";
  const diffMs = now.getTime() - date.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return "Just now";
  const dayKey = hotelDayKey(date);
  const today = hotelTodayKey(now);
  if (dayKey === today) {
    // Same hotel day is always < 24h old, so minutes/hours cover everything.
    if (diffMs >= 0) return diffMs < 3_600_000 ? `${Math.max(1, Math.floor(diffMs / 60_000))}m ago` : `${Math.floor(diffMs / 3_600_000)}h ago`;
    return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: NOTIFICATION_HOTEL_TIME_ZONE }).format(date);
  }
  if (dayKey === resolveNotificationDay("yesterday", today)) return "Yesterday";
  return new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: NOTIFICATION_HOTEL_TIME_ZONE }).format(date);
}

export type NotificationRecencyGroup = "today" | "yesterday" | "week" | "earlier";
export const RECENCY_GROUP_LABELS: Record<NotificationRecencyGroup, string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "Earlier this week",
  earlier: "Earlier",
};

/** Bucket items into Today / Yesterday / Earlier-this-week / Earlier (hotel days, newest-first preserved). */
export function groupNotificationsByRecency<T extends HistoryItemLike>(
  items: readonly T[],
  todayKey: string = hotelTodayKey()
): { key: NotificationRecencyGroup; items: T[] }[] {
  const buckets: Record<NotificationRecencyGroup, T[]> = { today: [], yesterday: [], week: [], earlier: [] };
  const todayStart = new Date(`${todayKey}T00:00:00Z`).getTime();
  const weekStart = todayStart - 6 * 86_400_000;
  for (const item of items) {
    const key = hotelDayKey(item.createdAt);
    const dayStart = new Date(`${key}T00:00:00Z`).getTime();
    if (!key || Number.isNaN(dayStart)) buckets.earlier.push(item);
    else if (key === todayKey) buckets.today.push(item);
    else if (key === resolveNotificationDay("yesterday", todayKey)) buckets.yesterday.push(item);
    else if (dayStart >= weekStart && dayStart < todayStart) buckets.week.push(item);
    else buckets.earlier.push(item);
  }
  return (Object.keys(buckets) as NotificationRecencyGroup[])
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, items: buckets[key] }));
}

/** One semantic icon per notification type — the single source for the bell dropdown and history modal. */
export const NOTIFICATION_TYPE_ICONS: Record<string, LucideIcon> = {
  reservation_confirmed: CalendarCheck,
  deposit_verified: CreditCard,
  stay_payment_verified: CreditCard,
  deposit_rejected: TriangleAlert,
  stay_payment_rejected: TriangleAlert,
  request_batch_reviewed: MessageSquare,
  transportation_scheduled: CarTaxiFront,
  transportation_cancelled: CarTaxiFront,
  payment_link: Link2,
  pre_arrival_reminder: CalendarClock,
  pre_departure_reminder: CalendarClock,
  reservation_change_submitted: RefreshCw,
  reservation_cancelled: CalendarX,
  reservations: CalendarCheck,
  rooms: BedDouble,
  room_rack: BedDouble,
  reports: FileText,
  guests: Users,
  guest_requests: MessageSquare,
  transportation: CarTaxiFront,
  approvals: ClipboardCheck,
  housekeeping_tasks: BedDouble,
  maintenance_orders: Wrench,
  inventory: Boxes,
  invoices: CreditCard,
  payments: CreditCard,
  refunds: RefreshCw,
  transactions: CreditCard,
  folios: CreditCard,
};

export function notificationIcon(type: unknown): LucideIcon {
  return (typeof type === "string" && type in NOTIFICATION_TYPE_ICONS
    ? NOTIFICATION_TYPE_ICONS[type]
    : Bell) as LucideIcon;
}

/**
 * Canonical notification severity — the system-wide color code (DESIGN.md
 * §21): critical/red (act now), attention/amber (needs attention this
 * cycle), success/green (completed well), info/blue (informing). Unknown
 * types default to info: never alarming on an unrecognised type.
 */
export type NotificationSeverity = "critical" | "attention" | "success" | "info";

export const NOTIFICATION_SEVERITY: Record<string, NotificationSeverity> = {
  deposit_rejected: "critical",
  stay_payment_rejected: "critical",
  reservation_cancelled: "critical",
  transportation_cancelled: "attention",
  reservation_change_submitted: "attention",
  payment_link: "attention",
  approvals: "attention",
  guest_requests: "attention",
  maintenance_orders: "attention",
  housekeeping_tasks: "attention",
  deposit_verified: "success",
  stay_payment_verified: "success",
  reservation_confirmed: "success",
  request_batch_reviewed: "success",
  refunds: "success",
  transportation_scheduled: "success",
  pre_arrival_reminder: "info",
  pre_departure_reminder: "info",
  reservations: "info",
  rooms: "info",
  room_rack: "info",
  reports: "info",
  guests: "info",
  transportation: "info",
  inventory: "info",
  invoices: "info",
  payments: "info",
  transactions: "info",
  folios: "info",
};

export function notificationSeverity(type: unknown): NotificationSeverity {
  return typeof type === "string" && type in NOTIFICATION_SEVERITY
    ? NOTIFICATION_SEVERITY[type]
    : "info";
}
