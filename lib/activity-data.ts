import { z } from "zod";
import { isCalendarDate } from "./input-validation";
import { activityCategories, activityDefaults, activityLabel, activityPage, activityQueues, activityWindow, previousWindow,
  type ActivityRole, type ActivitySource, type ActivityView, type Evidence } from "./activity";
import type { OwnerContext } from "./owner-route";
import { publicJson } from "./server-errors";

const filters = z.object({
  compare: z.enum(["", "previous"]), period: z.enum(["24h", "7", "30", "custom"]), from: z.string().max(10), to: z.string().max(10),
  queue: z.enum(activityQueues), category: z.union([z.enum(activityCategories), z.literal("")]),
  action: z.string().max(150), entity: z.string().max(120), search: z.string().trim().max(100),
  page: z.coerce.number().int().positive().max(1000000), interval: z.string().max(10),
  asOf: z.union([z.literal(""), z.string().datetime()]),
});
type Raw = { id: number | string; before_data: unknown; after_data: unknown; ip_address?: string | null };
type Client = OwnerContext["client"];
const fieldNames = new Set([
  "status", "role", "active", "account_status", "department", "recovery_required", "version", "priority",
  "decision", "approval_status", "execution_status", "identity_status", "inspection_status", "housekeeping",
  "login_otp_enabled", "otp_validity_minutes", "session_timeout_minutes", "hotel_timezone", "check_in_time",
  "check_out_time", "minimum_booking_age", "valid_id_required", "housekeeping_inspection_required",
  "minimum_stay", "maximum_stay", "administratively_active", "room_type", "floor", "capacity",
]);

function snapshot(raw: unknown) {
  const data: Record<string, string> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      const name = key.replace(/[A-Z]/g, letter => "_" + letter.toLowerCase());
      if (!fieldNames.has(name)) continue;
      if (value === null) data[name] = "Not set";
      else if (typeof value === "boolean") data[name] = value ? "Yes" : "No";
      else if (typeof value === "number") data[name] = String(value);
      else if (typeof value === "string" && /^[\p{L}\d ._:&/-]{1,70}$/u.test(value)) data[name] = value.replaceAll("_", " ");
    }
  }
  return data;
}

// Never pass the JSON snapshots to a browser. Unrecognized fields stay private.
export function evidence(raw: Raw, role: ActivityRole): Evidence {
  const before = snapshot(raw.before_data), after = snapshot(raw.after_data);
  const changes = [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(key => before[key] !== after[key])
    .map(key => ({ field: activityLabel(key), before: before[key] ?? "Not recorded", after: after[key] ?? "Not recorded" }));
  const note = (raw.after_data as { reason?: unknown } | null)?.reason;
  const reason = typeof note === "string" && note.trim() && note.length <= 320 &&
    !/password|passcode|secret|token|credential|key\b|\botp\b|bearer|@|https?:|\d{6}|[a-z\d_-]{30}/i.test(note) ? note.trim() : null;
  return { changes, reason, address: role === "owner" ? raw.ip_address || null : null };
}

export const adminActions = "action.ilike.admin_%,action.ilike.security_%,action.ilike.otp_%,action.ilike.smtp_%,action.ilike.auth_%,action.eq.account_recovery_completed,action.eq.change_own_password";

// Read only lightweight metadata in the bounded period. Event bodies are fetched for one visible page.
async function readIndex(db: Client, role: ActivityRole, lower: number, upper: number) {
  const rows: ActivitySource[] = [];
  let total: number | null = null;
  do {
    let query = db.from("audit_logs").select("id,user_id,action,entity_type,entity_id,created_at,actor:user_accounts!user_id(name,role)",
      rows.length === 0 ? { count: "exact" } : {})
      .gte("created_at", new Date(lower).toISOString()).lte("created_at", new Date(upper).toISOString());
    if (role === "admin") query = query.or(adminActions);
    const result = await query.order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(rows.length, rows.length + 499).returns<ActivitySource[]>();
    if (result.error || !result.data) throw new Error("Activity unavailable");
    total ??= result.count;
    if (total === null || (!result.data.length && rows.length < total)) throw new Error("Incomplete activity index");
    rows.push(...result.data);
  } while (rows.length < total);
  return rows;
}

export async function activityResponse(request: Request, db: Client, role: ActivityRole, view: ActivityView) {
  const input = filters.safeParse({ ...activityDefaults, ...Object.fromEntries(new URL(request.url).searchParams) });
  const invalid = () => publicJson({ error: "Choose a valid interval of up to 31 hotel days and check your filters." }, { status: 400 });
  if (!input.success || (input.data.period === "custom" &&
    (!isCalendarDate(input.data.from) || !isCalendarDate(input.data.to)))) return invalid();
  try {
    const policy = await db.from("hotel_operational_policies").select("hotel_timezone").eq("key", "default").single();
    if (policy.error || !policy.data?.hotel_timezone) throw new Error("Hotel time unavailable");
    const window = activityWindow(input.data, policy.data.hotel_timezone, new Date());
    if (!window || (input.data.interval && !window.bins.some(bin => bin.key === input.data.interval))) return invalid();
    const previous = previousWindow(input.data, window);
    const records = await readIndex(db, role, previous?.lower ?? window.lower, window.upper);
    const page = activityPage(records, role, view, input.data, window, previous);
    const ids = page.rows.map(item => item.id);
    const details = new Map<string, Evidence>();
    if (ids.length) {
      const result = await db.from("audit_logs").select(role === "owner" ? "id,before_data,after_data,ip_address" : "id,before_data,after_data")
        .in("id", ids).returns<Raw[]>();
      if (result.error || !result.data) throw new Error("Activity detail unavailable");
      for (const row of result.data) details.set(String(row.id), evidence(row, role));
      if (ids.some(id => !details.has(id))) throw new Error("Incomplete activity detail");
    }
    return publicJson({ data: { ...page, rows: page.rows.map(row => ({ ...row, ...details.get(row.id) })) } }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicJson({ error: "Activity could not be verified. Try again." }, { status: 503 });
  }
}
