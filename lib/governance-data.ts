import { z } from "zod";
import type { AdminContext } from "./admin-route";
import { accessPageSize, accountState, type Account } from "./access";
import { ROLE_CAPABILITIES } from "./admin";
import { accessChecks, accountStates, matchesCheck, startingRole, summarize,
  type AccountFacts, type GovernanceReport, type Selection } from "./governance";
import { readAllRows } from "./read-all-rows";
import { logServerError, publicJson } from "./server-errors";
import type { Role } from "./types";

const roles = Object.keys(ROLE_CAPABILITIES) as Role[];
const query = z.object({
  page: z.coerce.number().int().min(1).max(1000000).default(1),
  role: z.enum(["", ...roles]).default(""),
  state: z.enum(["", ...accountStates]).default(""),
  check: z.enum(["", ...accessChecks]).default(""),
});

export async function governanceResponse(request: Request, db: AdminContext["client"]) {
  const params = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.success) return publicJson({ error: "Check the report filters." }, { status: 400 });
  const { page: requested, ...chosen } = params.data;
  try {
    const asOf = new Date().toISOString();
    const [accounts, links] = await Promise.all([
      readAllRows<AccountFacts>(() => db.from("user_accounts").select("id,name,role,active,account_status,recovery_required")),
      readAllRows<{ user_id: string }>(() => db.from("account_recovery_tokens").select("user_id").is("used_at", null).gt("expires_at", asOf)),
    ]);
    const linked = new Set(links.map(link => link.user_id));
    const summary = summarize(accounts, linked, roles, asOf);
    const selection: Selection = chosen.role || chosen.state || chosen.check ? chosen : { ...chosen, role: startingRole(summary.roles) };
    const { role, state, check } = selection;
    const matches = accounts.filter(row => (!role || row.role === role) && (!state || accountState(row) === state)
      && (!check || matchesCheck(check, row, linked)));
    // Accounts that cannot sign in come first.
    matches.sort((a, b) => Number(accountState(a) === "Active") - Number(accountState(b) === "Active")
      || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const pageCount = Math.max(1, Math.ceil(matches.length / accessPageSize));
    const page = Math.min(requested, pageCount);
    const ids = matches.slice((page - 1) * accessPageSize, page * accessPageSize).map(row => row.id);
    let rows: Account[] = [];
    if (ids.length) {
      const { data, error } = await db.from("user_accounts")
        .select("id,email,name,role,active,account_status,recovery_required,phone,department,employee_reference,auth_version,created_at,updated_at")
        .in("id", ids);
      if (error || !data) throw error ?? new Error("Account details unavailable");
      const details = new Map((data as Account[]).map(row => [row.id, row]));
      rows = ids.flatMap(id => details.get(id) ?? []);
    }
    const report: GovernanceReport = { summary, selection, rows, total: matches.length, page, pageCount };
    return publicJson({ data: report }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    logServerError("admin.governance", error);
    return publicJson({ error: "Accounts could not be checked. Try again." }, { status: 503 });
  }
}
