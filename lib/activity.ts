import { shiftDate } from "./analytics/types";
import { paginateTableRows } from "./table-pagination";

export type ActivityRole = "admin" | "owner";
export type ActivityView = "audit" | "security";
export const activityCategories = ["Authentication", "Recovery", "Access", "Configuration", "Operations"] as const;
export type ActivityCategory = typeof activityCategories[number];
export const activityQueues = ["all", "privileged", "failed", "accounts"] as const;
export const pageSize = 5;
export const activityDefaults = {
  period: "24h", compare: "", from: "", to: "", queue: "all", category: "", action: "", entity: "", search: "", interval: "", page: 1, asOf: "",
};
export type ActivityQuery = typeof activityDefaults;
export type ActivitySource = {
  id: number | string; created_at: string; action: string; entity_type: string; entity_id: string | null;
  user_id: string | null; actor?: { name: string; role: string } | null;
};
export type Evidence = {
  changes: { field: string; before: string; after: string }[];
  reason: string | null; address: string | null;
};
export const activityLabel = (text: string) => text.replaceAll("_", " ").replace(/^./, c => c.toUpperCase())
  .replace(/\botp\b/gi, "OTP").replace(/\bsmtp\b/gi, "SMTP");
const eventTitles: Record<string, string> = {
  admin_change_account_status: "Account status changed", admin_change_user_role: "Role changed",
  admin_update_user_metadata: "Account profile updated", admin_create_staff: "Staff account created",
  admin_initiate_account_recovery: "Account recovery started", change_own_password: "Password changed",
  admin_set_account_password: "Account password reset", auth_login_failed: "Sign-in failed",
  otp_verification_failed: "OTP verification failed", otp_verification_succeeded: "OTP verified",
  admin_update_room_metadata: "Room details updated", security_policy_updated: "Security policy updated",
  owner_update_payment_destination: "Payment destination updated", admin_update_operational_policy: "Hotel policy updated",
};
export const eventTitle = (action: string) => Object.hasOwn(eventTitles, action) ? eventTitles[action] : activityLabel(action);

const failed = new Set(["auth_login_failed", "otp_verification_failed"]);
const accountActions = new Set(["admin_create_staff", "admin_create_user", "admin_update_user_metadata",
  "admin_change_user_role", "admin_change_account_status", "admin_convert_guest_to_staff", "admin_convert_guest_to_staff_with_history"]);
export function activityCategory(action: string, entity: string): typeof activityCategories[number] {
  if (/recovery|password/.test(action)) return "Recovery";
  if (/^(auth_|otp_)/.test(action)) return "Authentication";
  if (accountActions.has(action) || (entity === "user_account" && /role|status|access/.test(action))) return "Access";
  if (/^(security_|smtp_)|policy|configuration|payment_destination|deposit_method/.test(action)) return "Configuration";
  return "Operations";
}

export function inAdminScope(action: string) {
  return /^(admin_|security_|otp_|smtp_|auth_)/.test(action) ||
    action === "account_recovery_completed" || action === "change_own_password";
}

export function activityWindow(query: ActivityQuery, zone: string, now: Date) {
  const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
  const day = (date: number) => dayFormat.format(date);
  const until = query.asOf ? Date.parse(query.asOf) : now.getTime();
  if (!Number.isFinite(until) || until > now.getTime()) return null;
  const today = day(until);
  const rolling = query.period === "24h";
  const custom = query.period === "custom";
  const hour = 3600000;
  const from = custom ? query.from : rolling ? day(until - 24 * hour) : shiftDate(today, 1 - Number(query.period));
  const to = custom ? query.to : today;
  if (from > to || to > today || shiftDate(from, 30) < to) return null;
  // UTC margins cover offset changes. Local calendar dates determine membership.
  const lower = rolling ? until - 24 * hour : Date.parse(from) - 24 * hour;
  const upper = Math.min(until, Date.parse(to) + 48 * hour);
  const asOf = new Date(until).toISOString();
  const clock = new Intl.DateTimeFormat("en-PH", { timeZone: zone, hour: "numeric", minute: "2-digit" });
  const label = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
  const count = rolling ? 12 : (Date.parse(to) - Date.parse(from)) / (24 * hour) + 1;
  const bins = Array.from({ length: count }, (_, index) => {
    const start = lower + index * 2 * hour;
    const date = shiftDate(from, index);
    return {
      key: rolling ? String(index) : date, count: 0,
      label: rolling ? clock.format(start) + " – " + clock.format(start + 2 * hour) : label.format(Date.parse(date)),
      date: rolling ? day(start) : date,
    };
  });
  return { from, to, today, lower, upper, asOf, zone, bins, day, rolling };
}

type Window = NonNullable<ReturnType<typeof activityWindow>> & { pastCutoff?: (time: number) => boolean };

// Calendar periods compare the same number of hotel days. A partial last day
// stops at the same local clock time, even across changes in UTC offset.
export function previousWindow(query: ActivityQuery, current: Window): Window | null {
  if (query.compare !== "previous") return null;
  const { rolling, from, to, zone, today, lower, asOf, bins } = current;
  const previous = activityWindow(rolling
    ? { ...query, asOf: new Date(lower).toISOString() }
    : { ...query, period: "custom", from: shiftDate(from, -bins.length), to: shiftDate(from, -1) },
    zone, new Date(asOf));
  if (!previous) return null;
  // The boundary itself belongs to the current 24-hour period.
  if (rolling) previous.upper = lower - 1;
  if (rolling || to !== today) return previous;
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3, hourCycle: "h23",
  });
  const cutoff = clock.format(Date.parse(asOf));
  return { ...previous, pastCutoff: time => clock.format(time) > cutoff };
}

function periodData(rows: ActivitySource[], role: ActivityRole, view: ActivityView, query: ActivityQuery,
  window: Window, binsOnly = false) {
  const { lower, upper, day, from, to, today, asOf, zone, rolling } = window;
  const categories = activityCategories.filter(category =>
    (view !== "security" || category !== "Operations") && (!query.category || query.category === category));
  const empty: Partial<Record<ActivityCategory, number>> = Object.fromEntries(categories.map(key => [key, 0]));
  const bins = window.bins.map(bin => ({ ...bin, byCategory: { ...empty } }));
  const counts = { all: 0, privileged: 0, failed: 0, accounts: 0 };
  const actions = new Set<string>(), entities = new Set<string>();
  const search = query.search.trim().toLowerCase();
  const matches = [];
  const recentStart = Date.parse(asOf) - 86400000;
  let recent = 0;
  for (const row of rows) {
    const time = Date.parse(row.created_at);
    if (!Number.isFinite(time) || time < lower || time > upper) continue;
    const date = day(time);
    if (date < from || date > to || (date === to && window.pastCutoff?.(time))) continue;
    const action = row.action;
    if (role === "admin" && !inAdminScope(action)) continue;
    const category = activityCategory(action, row.entity_type);
    if (view === "security" && category === "Operations") continue;
    const flags = { all: true, privileged: /^(admin_|owner_)/.test(action), failed: failed.has(action), accounts: category === "Access" };
    if (!binsOnly) {
      for (const key of activityQueues) if (flags[key]) counts[key]++;
      if (time >= recentStart) recent++;
      actions.add(action);
      entities.add(row.entity_type);
    }
    if (!flags[query.queue as keyof typeof flags] || (query.category && category !== query.category)
      || (query.action && action !== query.action) || (query.entity && row.entity_type !== query.entity)) continue;
    const actor = row.actor?.role === "guest" ? "Guest" : row.actor?.name && !row.actor.name.includes("@")
      ? row.actor.name : row.user_id ? "Unknown account" : "No actor recorded";
    const record = row.entity_id && !row.entity_id.includes("@") && !/otp|token|recovery|session|password|auth_login/.test(action)
      && /^[\w.:/-]{1,90}$/.test(row.entity_id) ? row.entity_id : null;
    if (search && ![actor, action, activityLabel(action), eventTitle(action), row.entity_type, activityLabel(row.entity_type), record, String(row.id)]
      .some(value => value?.toLowerCase().includes(search))) continue;
    const bin = bins[rolling ? Math.min(11, Math.floor((time - lower) / 7200000)) : (Date.parse(date) - Date.parse(from)) / 86400000];
    bin.count++;
    bin.byCategory[category] = (bin.byCategory[category] ?? 0) + 1;
    if (binsOnly || (query.interval && query.interval !== bin.key)) continue;
    matches.push({ id: String(row.id), date, time: row.created_at, action, category, actor, record,
      entity: row.entity_type, failure: flags.failed });
  }
  return {
    from, to, today, asOf, zone, rolling, bins, categories, counts, recent,
    actions: [...actions].sort(), entities: [...entities].sort(), ...paginateTableRows(matches, query.page, pageSize),
  };
}

export function activityPage(rows: ActivitySource[], role: ActivityRole, view: ActivityView, query: ActivityQuery,
  window: Window, previous = previousWindow(query, window)) {
  return {
    ...periodData(rows, role, view, query, window),
    comparison: previous ? periodData(rows, role, view, query, previous, true).bins : null,
  };
}

export type ActivityItem = ReturnType<typeof activityPage>["rows"][number] & Evidence;
export type ActivityData = Omit<ReturnType<typeof activityPage>, "rows"> & { rows: ActivityItem[] };
