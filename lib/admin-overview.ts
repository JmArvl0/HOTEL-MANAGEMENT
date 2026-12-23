import { accountState, type Account } from "@/lib/access";
import type { SystemHealth } from "@/lib/system-health";

export type AdminReviewSignal = {
  id: string;
  category: "access" | "security" | "system";
  priority: "high" | "medium";
  title: string;
  summary: string;
  evidence: string[];
  next: string;
  source: "users" | "security" | "system";
};

export type AdminPostureRow = {
  id: string;
  label: string;
  detail: string;
  state: "healthy" | "attention" | "unknown";
  status: string;
};

const count = (value: unknown) => Number.isFinite(Number(value)) ? Math.max(0, Math.trunc(Number(value))) : 0;
const plural = (value: number, singular: string, many = `${singular}s`) => `${value} ${value === 1 ? singular : many}`;

/** Uses the same account states as Haven Governance, so an account waiting for its first password is not a recovery. */
export function countAccountReviews(accounts: Pick<Account, "active" | "account_status" | "recovery_required">[]) {
  const count = (...states: string[]) => accounts.filter(account => states.includes(accountState(account))).length;
  return {
    attention: count("Suspended", "Recovery required"),
    recoveryRequiredUsers: count("Recovery required"),
    suspendedUsers: count("Suspended"),
  };
}

export function buildAdminReviewSignals(metrics: Record<string, number>, system: SystemHealth | null): AdminReviewSignal[] {
  const signals: AdminReviewSignal[] = [];
  const recovery = count(metrics.recoveryRequiredUsers);
  const suspended = count(metrics.suspendedUsers);
  const failedAuth = count(metrics.failedAuthEvents24h);
  if (recovery) signals.push({
    id: "recovery", category: "access", priority: "high", source: "users",
    title: `${plural(recovery, "account")} require recovery`,
    summary: "These accounts cannot resume normal access until their recovery state is reviewed.",
    evidence: [`${plural(recovery, "recovery-required account")}`, "Account state comes from Users & Staff."],
    next: "Review affected accounts and recovery status in Users & Staff.",
  });
  if (suspended) signals.push({
    id: "suspended", category: "access", priority: "medium", source: "users",
    title: `${plural(suspended, "account")} suspended`,
    summary: "Suspended accounts remain unable to sign in until an authorized status change.",
    evidence: [`${plural(suspended, "suspended account")}`, "The account register is the status authority."],
    next: "Inspect the account record and audit trail before changing access.",
  });
  if (failedAuth) signals.push({
    id: "failed-auth", category: "security", priority: "medium", source: "security",
    title: `${plural(failedAuth, "failed authentication event")} recorded`,
    summary: "Sign-in or OTP failures were recorded in the last 24 hours.",
    evidence: [`${plural(failedAuth, "failed authentication event")} in the last 24 hours`, "Event details remain in Security events."],
    next: "Inspect the event trail before deciding whether account action is needed.",
  });
  if (!system) return signals;
  if (!system.db.live) signals.push({
    id: "database", category: "system", priority: "high", source: "system",
    title: "Database connection could not be verified",
    summary: "The latest System Health probe could not reach the database.",
    evidence: ["Database probe failed", `Checked ${system.db.checkedAt}`],
    next: "Open System Health to inspect the probe and recovery state.",
  });
  if (system.migrations.status === "remote_behind" || system.migrations.status === "different") {
    const pending = system.migrations.pending?.length || Math.max(0, (system.migrations.localCount ?? 0) - (system.migrations.appliedCount ?? 0));
    signals.push({
      id: "migrations", category: "system", priority: "medium", source: "system",
      title: pending ? `${plural(pending, "migration")} pending verification` : "Migration ledger needs review",
      summary: pending ? "The live ledger is missing local versions." : "The live ledger contains versions absent from local files.",
      evidence: [`${system.migrations.appliedCount} applied; ${system.migrations.localCount ?? "unknown"} local files`, "System Health holds the version-level ledger."],
      next: "Compare versions in System Health before applying any migration.",
    });
  }
  if (system.storage?.status === "unavailable") signals.push({
    id: "storage", category: "system", priority: "high", source: "system",
    title: "Room-photo storage is unavailable",
    summary: "The latest storage presence check did not succeed.",
    evidence: ["Storage probe returned unavailable", "The probe does not inspect file contents."],
    next: "Review storage connectivity in System Health.",
  });
  if (system.deployment?.buildStatus === "error") signals.push({
    id: "deployment", category: "system", priority: "high", source: "system",
    title: "Latest deployment build failed",
    summary: "The deployment provider reported an error for the newest build.",
    evidence: ["Deployment API reported an error", "System Health holds the reported build state."],
    next: "Inspect the deployment status in System Health.",
  });
  return signals;
}

export function buildAdminPosture(system: SystemHealth | null): AdminPostureRow[] {
  const storage = system?.storage?.status;
  const migration = system?.migrations.status;
  const deployment = system?.deployment?.buildStatus;
  return [
    { id: "database", label: "Database connectivity", detail: system?.db.live ? `${system.db.latencyMs ?? "—"} ms response` : "Latest connection probe", state: system ? system.db.live ? "healthy" : "attention" : "unknown", status: system ? system.db.live ? "Healthy" : "Unavailable" : "Unknown" },
    { id: "storage", label: "Room-photo storage", detail: "Storage presence check", state: storage === "operational" ? "healthy" : storage === "unavailable" ? "attention" : "unknown", status: storage === "operational" ? "Available" : storage === "unavailable" ? "Unavailable" : "Unknown" },
    { id: "migrations", label: "Migration ledger", detail: system && migration !== "unknown" && system.migrations.localCount !== null ? `${system.migrations.appliedCount} applied / ${system.migrations.localCount} local` : "Version comparison unavailable", state: migration === "in_sync" ? "healthy" : migration === "remote_behind" || migration === "different" ? "attention" : "unknown", status: migration === "in_sync" ? "In sync" : migration === "remote_behind" || migration === "different" ? "Check" : "Unknown" },
    { id: "deployment", label: "Latest deployment", detail: "Provider build status", state: deployment === "ready" ? "healthy" : deployment === "error" || deployment === "canceled" ? "attention" : "unknown", status: deployment === "ready" ? "Ready" : deployment === "error" ? "Failed" : deployment === "canceled" ? "Canceled" : deployment === "building" ? "Building" : deployment === "queued" ? "Queued" : "Unknown" },
  ];
}
