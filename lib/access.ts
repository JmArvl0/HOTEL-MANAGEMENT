import type { Role } from "./types";

/** What stays under a person's name when their access or role changes. */
export type OpenWork = { drawerOpenedAt: string | null; dayClose: "main" | "backup" | null; tasks: number };
export type AccessScope = "admin" | "owner";
export type Account = {
  id: string; name: string; email: string; role: Role; active: boolean;
  account_status: "active" | "inactive" | "suspended"; recovery_required: boolean;
  phone: string | null; department: string | null; employee_reference: string | null;
  auth_version: number; created_at: string; updated_at: string;
};
export const accessPageSize = 5;
export const initialFilters = { q: "", role: "", department: "", status: "", recovery: "" };
export type AccessFilters = typeof initialFilters;
export type AccessSummary = {
  total: number; staff: number; active: number; suspended: number; pending: number; recovery: number;
  departments: string[];
};
export const roleName = (role: string) => role === "admin" ? "System Administrator"
  : role.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
export function accountState(row: Pick<Account, "active" | "account_status" | "recovery_required">) {
  if (row.account_status === "suspended") return "Suspended";
  if (row.recovery_required) return row.account_status === "inactive" ? "Setup pending" : "Recovery required";
  return row.active ? "Active" : "Inactive";
}
export function accessRestriction(scope: AccessScope, actorId: string, row: Account) {
  if (actorId === row.id) return "Your account. Manage your own sign-in details in Account settings.";
  if (row.role === "owner") return "Owner access is protected. This profile is read-only.";
  if (scope === "owner" && row.role !== "admin") return "Only Admin accounts can be managed here.";
  if (scope === "admin" && row.role === "admin") return "Only an Owner can manage this account.";
  if (row.role === "accounting") return "Retired role. This profile is read-only.";
  return null;
}
export const accountEvents = {
  admin_create_staff: "Account created",
  admin_change_account_status: "Access status changed",
  admin_change_user_role: "Role changed",
  admin_update_user_metadata: "Profile updated",
  admin_initiate_account_recovery: "One-time link issued",
  admin_convert_guest_to_staff: "Converted to staff",
  admin_convert_guest_to_staff_with_history: "Converted to staff with history",
  account_recovery_completed: "Password setup completed",
};
export type AccessEvent = { id: string; action: keyof typeof accountEvents; created_at: string };
