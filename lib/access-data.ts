import { z } from "zod";
import type { AdminContext } from "./admin-route";
import { accessPageSize, accountEvents, type AccessScope } from "./access";
import { ROLE_CAPABILITIES } from "./admin";
import { readAllRows } from "./read-all-rows";
import { publicJson } from "./server-errors";

type DB = AdminContext["client"];
const query = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  q: z.string().trim().max(200).default(""),
  role: z.string().refine(value => !value || Object.hasOwn(ROLE_CAPABILITIES, value)).default(""),
  department: z.string().max(80).default(""),
  status: z.enum(["", "active", "inactive", "suspended", "pending"]).default(""),
  recovery: z.enum(["", "yes", "no"]).default(""),
  account: z.string().uuid().optional(),
  sort: z.enum(["name", "role", "department", "account_status", "updated_at"]).default("name"),
  dir: z.enum(["asc", "desc"]).default("asc"),
  summary: z.enum(["0", "1"]).default("1"),
});
const respond = (data: unknown) => publicJson({ data }, { headers: { "Cache-Control": "private, no-store" } });

export async function accessResponse(request: Request, db: DB, scope: AccessScope) {
  const params = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.success) return publicJson({ error: "Check the directory filters." }, { status: 400 });
  const { page, role, department, q, status, recovery, account, summary, sort, dir } = params.data;
  const select = (fields: string, head = false) => {
    const rows = db.from("user_accounts").select(fields, { count: "exact", head });
    return scope === "owner" ? rows.in("role", ["owner", "admin"]) : rows;
  };
  function filter(rows: ReturnType<typeof select>, state: string, reset = "") {
    if (state === "active") rows = rows.eq("active", true).eq("recovery_required", false);
    else if (state === "pending") rows = rows.eq("account_status", "inactive").eq("recovery_required", true);
    else if (state) rows = rows.eq("account_status", state);
    // Same rule as accountState: setup pending and suspended accounts are not "Recovery required".
    if (reset === "yes") rows = rows.eq("recovery_required", true).eq("account_status", "active");
    else if (reset) rows = rows.eq("recovery_required", false);
    return rows;
  }
  async function count(rows: ReturnType<typeof select>) {
    const result = await rows;
    if (result.error || result.count === null) throw new Error("Directory count unavailable");
    return result.count;
  }
  async function totals() {
    const all = () => select("id", true);
    const [total, staff, active, suspended, pending, required, teams] = await Promise.all([
      count(all()), count(scope === "owner" ? all().eq("role", "admin") : all().neq("role", "guest")),
      count(filter(all(), "active")), count(filter(all(), "suspended")),
      count(filter(all(), "pending")), count(filter(all(), "", "yes")),
      readAllRows<{department: string}>(() => {
        const rows = db.from("user_accounts").select("department").not("department", "is", null);
        return scope === "owner" ? rows.in("role", ["owner", "admin"]) : rows;
      }),
    ]);
    return { total, staff, active, suspended, pending, recovery: required,
      departments: [...new Set(teams.map(row => row.department).filter(Boolean))].sort() };
  }
  try {
    if (account) {
      const target = await select("id").eq("id", account).maybeSingle();
      if (target.error) throw target.error;
      if (!target.data) return publicJson({ error: "Account unavailable." }, { status: 404 });
      const events = await db.from("audit_logs").select("id,action,created_at")
        .eq("entity_type", "user_account").eq("entity_id", account).in("action", Object.keys(accountEvents))
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(5);
      if (events.error) throw events.error;
      return respond(events.data);
    }
    let rows = filter(select("id,email,name,role,active,account_status,recovery_required,phone,department,employee_reference,auth_version,created_at,updated_at"), status, recovery);
    if (role) rows = rows.eq("role", role);
    if (department) rows = rows.eq("department", department);
    if (q) {
      // Quote PostgREST values and escape LIKE wildcards, including PostgREST's * alias.
      const literal = q.replace(/[\\%_*]/g, "\\$&").replace(/["\\]/g, "\\$&");
      rows = rows.or(["name", "email", "employee_reference"].map(field => field + '.ilike."%' + literal + '%"').join(","));
    }
    const offset = (page - 1) * accessPageSize;
    // Order before pagination. Separate setup and recovery from their underlying account statuses.
    const ascending = dir === "asc";
    rows = rows.order(sort, { ascending, nullsFirst: false });
    if (sort === "account_status") rows = rows.order("recovery_required", { ascending });
    if (sort !== "name") rows = rows.order("name");
    const [result, counts] = await Promise.all([
      rows.order("id").range(offset, offset + accessPageSize - 1),
      summary === "1" ? totals() : undefined,
    ]);
    if (result.error || result.count === null) throw new Error("Directory unavailable");
    return respond({ rows: result.data, total: result.count, summary: counts });
  } catch {
    return publicJson({ error: "Unable to load account records. Try again." }, { status: 503 });
  }
}
