import { z } from "zod";
import { activityDefaults, activityWindow, pageSize } from "./activity";
import type { AdminContext } from "./admin-route";
import { isCalendarDate } from "./input-validation";
import { publicJson } from "./server-errors";

const filters = z.object({
  period: z.enum(["all", "24h", "7", "30", "custom"]).default("24h"),
  from: z.string().max(10).default(""), to: z.string().max(10).default(""),
  asOf: z.union([z.string().datetime(), z.literal("")]).default(""),
  page: z.coerce.number().int().positive().max(1000000).default(1),
  status: z.enum(["", "requested", "otp_verified", "completed", "failed"]).default(""),
  search: z.string().trim().max(100).default(""),
});

// Find local date boundaries, including offset changes, before slicing the database page.
function startOfDay(key: string, day: (time: number) => string) {
  const midnight = Date.parse(key);
  let low = midnight - 86400000, high = midnight + 86400000;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (day(middle) < key) low = middle + 1;
    else high = middle;
  }
  return new Date(low).toISOString();
}

export async function resetAuditResponse(request: Request, db: AdminContext["client"]) {
  const input = filters.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  const invalid = () => publicJson({ error: "Check the filters and select up to 31 hotel days for a custom range." }, { status: 400 });
  if (!input.success) return invalid();
  const { period, page, status, search, from, to } = input.data;
  if (period === "custom" && (!isCalendarDate(from) || !isCalendarDate(to))) return invalid();
  try {
    const zone = await db.from("hotel_operational_policies").select("hotel_timezone").eq("key", "default").single();
    if (zone.error || !zone.data?.hotel_timezone) throw new Error();
    const range = activityWindow({ ...activityDefaults, ...input.data, period: period === "all" ? "7" : period },
      zone.data.hotel_timezone, new Date());
    if (!range) return invalid();
    const lower = range.rolling ? new Date(range.lower).toISOString() : startOfDay(range.from, range.day);
    const nextDay = new Date(Date.parse(range.to) + 86400000).toISOString().slice(0, 10);
    const upper = startOfDay(nextDay, range.day);
    const literal = search.replace(/[\\%_*]/g, "\\$&").replace(/["\\]/g, "\\$&");
    function select(state: string, head: boolean) {
      let rows = db.from("password_reset_logs")
        .select(head ? "id" : "id,email,ip_address,otp_verified,selfie_url,status,created_at,completed_at", { count: "exact", head })
        .lte("created_at", range!.asOf);
      if (period !== "all") rows = rows.gte("created_at", lower).lt("created_at", upper);
      if (state) rows = rows.eq("status", state);
      if (literal) rows = rows.or(["email", "ip_address", "status"].map(field => field + '.ilike."%' + literal + '%"').join(","));
      return rows;
    }
    const offset = (page - 1) * pageSize;
    const [result, ...counts] = await Promise.all([
      select(status, false).order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + pageSize - 1),
      ...["requested", "otp_verified", "completed", "failed"].map(state => select(state, true)),
    ]);
    if (result.error?.code === "42P01") return publicJson({ error: "The reset ledger is not available on this installation." }, { status: 503 });
    if (result.error || result.count == null || !result.data || counts.some(count => count.error || count.count == null)) throw new Error();
    const [requested, otp_verified, completed, failed] = counts.map(count => count.count);
    const rows = result.data.map(row => {
      const r = row as unknown as Record<string, unknown>;
      return { id: r.id, email: r.email, ip_address: r.ip_address, otp_verified: r.otp_verified, status: r.status,
        created_at: r.created_at, completed_at: r.completed_at, has_selfie: typeof r.selfie_url === "string" && r.selfie_url.length > 0 };
    });
    return publicJson({ data: { rows, total: result.count, counts: { requested, otp_verified, completed, failed },
      today: range.today, from: range.from, to: range.to, zone: range.zone, asOf: range.asOf } },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return publicJson({ error: "Unable to read the reset ledger. Try again." }, { status: 503 });
  }
}
