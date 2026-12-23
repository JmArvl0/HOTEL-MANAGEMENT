import { accountState, roleName, type Account, type AccessFilters } from "./access";
import type { Role } from "./types";

export const accountStates = ["Active", "Setup pending", "Recovery required", "Suspended", "Inactive"] as const;
export type AccountState = typeof accountStates[number];
export const accessChecks = ["link", "reset", "block", "power"] as const;
export type AccessCheck = typeof accessChecks[number];

export type RoleRow = { role: Role; total: number; states: Record<AccountState, number> };
export type Selection = { role: "" | Role; state: "" | AccountState; check: "" | AccessCheck };
export type GovernanceSummary = {
  asOf: string; total: number; states: Record<AccountState, number>;
  roles: RoleRow[]; checks: Record<AccessCheck, number>;
};
export type GovernanceReport = {
  summary: GovernanceSummary; selection: Selection; rows: Account[]; total: number; page: number; pageCount: number;
};
export type AccountFacts = Pick<Account, "id" | "name" | "role" | "active" | "account_status" | "recovery_required">;

const emptyStates = () => Object.fromEntries(accountStates.map(state => [state, 0])) as Record<AccountState, number>;
export const blocked = (row: RoleRow) => row.total - row.states.Active;

/** One classifier for every count and list, so a number always matches the accounts it opens. */
export function matchesCheck(check: AccessCheck, row: AccountFacts, linked: ReadonlySet<string>) {
  const state = accountState(row);
  if (check === "link") return state === "Setup pending" && row.role !== "guest" && !linked.has(row.id);
  if (check === "reset") return state === "Recovery required";
  if (check === "block") return state === "Suspended";
  return row.role === "owner" || row.role === "admin";
}

export function summarize(accounts: AccountFacts[], linked: ReadonlySet<string>, roles: Role[], asOf: string): GovernanceSummary {
  const rows = new Map(roles.map(role => [role, { role, total: 0, states: emptyStates() }]));
  const states = emptyStates();
  const checks = { link: 0, reset: 0, block: 0, power: 0 };
  for (const account of accounts) {
    const row = rows.get(account.role);
    if (!row) throw new Error("Unknown account role");
    const state = accountState(account);
    row.total++;
    row.states[state]++;
    states[state]++;
    for (const check of accessChecks) if (matchesCheck(check, account, linked)) checks[check]++;
  }
  // The retired role only matters while an old account still holds it.
  return { asOf, total: accounts.length, states, checks,
    roles: [...rows.values()].filter(row => row.total > 0 || row.role !== "accounting") };
}

/** Open the staff role with the most blocked accounts. */
export function startingRole(roles: RoleRow[]): Role {
  return roles.filter(row => row.role !== "guest").reduce((top, row) => blocked(row) > blocked(top) ? row : top).role;
}

/** The closest People directory filters for the current list. */
export function directoryFilters({ role, state, check }: Selection): Partial<AccessFilters> {
  const target = check === "link" ? "Setup pending" : check === "reset" ? "Recovery required" : check === "block" ? "Suspended" : state;
  return {
    ...(role && { role }),
    ...(target === "Active" ? { status: "active" } : target === "Setup pending" ? { status: "pending" }
      : target === "Suspended" ? { status: "suspended" } : target === "Recovery required" ? { recovery: "yes" }
      : target === "Inactive" ? { status: "inactive", recovery: "no" } : {}),
  };
}

export function governanceCsv({ asOf, total, states, roles }: GovernanceSummary) {
  const line = (name: string, counts: Record<AccountState, number>, sum: number) =>
    [name, ...accountStates.map(state => counts[state]), sum];
  return [
    ["Generated (UTC)", asOf], ["Role", ...accountStates, "Total"],
    ...roles.map(row => line(roleName(row.role), row.states, row.total)), line("All accounts", states, total),
  ].map(cells => cells.map(cell => `"${cell}"`).join(",")).join("\r\n");
}
