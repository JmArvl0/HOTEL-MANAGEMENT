import type { DepositMethod } from "@/lib/online-checkout";

// Admin System Health: shared types for /api/admin/data?section=system and the
// dashboard view. Pure derivation only — all I/O lives in the route.
//
// Unknown-first rule: every section the system cannot honestly measure reports
// "unknown" (or "not configured" / "not connected") instead of fabricated
// health. No section ever carries a secret value — presence flags only.

export type MigrationLedgerRow = {
  version: string;
  name: string;
  // First-seen date tracked by migration_apply_log (see 20261024010000).
  // Null when the ledger predates tracking; approximate rows were backfilled
  // and mark the first recording, not the true apply time.
  appliedAt: string | null;
  approximate?: boolean;
};

export type SystemHealth = {
  db: { live: boolean; latencyMs: number | null; checkedAt: string; error?: string };
  zone?: string;
  activity: { lastAuditAt: string | null; auditEvents24h: number | null; pendingApprovals: number | null };
  migrations: {
    applied: MigrationLedgerRow[];
    appliedCount: number | null;
    remoteOnly?: MigrationLedgerRow[];
    localCount: number | null; // null when local migration files are unavailable
    status: MigrationStatus;
    pending?: MigrationLedgerRow[];
  };
  // Extended sections (Q2). All optional so older payloads still render.
  application?: { environment: string; version: string; commit: string | null };
  storage?: { status: "operational" | "unavailable" | "unknown" };
  email?: { status: "configured" | "not_configured"; connection?: MailCheck | null; historyUnavailable?: boolean };
  // A recorded delivery is evidence about one message, not an entire scheduled run.
  automations?: {
    name: string;
    schedule: string;
    lastRun: string | null;
    lastRunLabel: string;
    lastStatus: AutomationRunStatus;
    unavailable?: boolean;
    cooldownUntil?: string | null;
    localSchedule?: string;
  }[];
  gateway?: { xenditConfigured: boolean };
  // Recent audit rows backing the Audit Trail tab. Safe columns only — no
  // payloads, no secrets, newest first, capped server-side. Actor is the
  // display name + role resolved from user_id, null for system rows.
  recentProbes?: null | { action: string; entity: string; at: string; actor: string | null }[];
  // Deployment facts, two tiers. Tier 1 ("environment") is always available
  // because Vercel injects the running deployment's own identifiers into the
  // function — so the card reports the environment/commit/branch actually
  // serving this request instead of a permanent Unknown. Tier 2 ("api") adds
  // the newest deployment's readyState when VERCEL_TOKEN is configured, which
  // is the only real "did the last build succeed" signal. A missing token is
  // not an error: the card falls back to tier 1. Public identifiers only — the
  // token never enters the payload.
  deployment?: {
    provider: string;
    environment: string | null;
    commit: string | null;
    branch: string | null;
    deploymentId: string | null;
    buildStatus: DeploymentBuildStatus;
    latestBranch?: string | null;
    latestCommit?: string | null;
    source: "api" | "environment" | "none";
  };
  domain?: { status: "not_connected" };
  issues?: string[];
  payments?: {
    status: "Active" | "Inactive";
    configuredBy: string | null;
    lastUpdated: string | null;
    depositMethod: DepositMethod;
    version: number;
  };
};

export type MailCheck = { at: string; kind: "connection" | "send"; result: "passed" | "failed" | "unknown" };
export type MigrationStatus = "in_sync" | "remote_behind" | "different" | "unknown";

// "succeeded" covers both meanings honestly: an analytics model run reaching
// "completed" and a guest reminder reaching "sent".
export type AutomationRunStatus = "succeeded" | "failed" | "unknown";

export type DeploymentBuildStatus = "ready" | "building" | "error" | "canceled" | "queued" | "unknown";

// Vercel's readyState vocabulary, narrowed. Anything unrecognised stays
// "unknown" rather than being guessed into a healthy state.
export const deploymentBuildStatus = (readyState: unknown): DeploymentBuildStatus => {
  switch (String(readyState ?? "").toUpperCase()) {
    case "READY": return "ready";
    case "BUILDING": return "building";
    case "ERROR": return "error";
    case "CANCELED": return "canceled";
    case "QUEUED": return "queued";
    default: return "unknown";
  }
};

// A job's recorded outcome. Guest reminders write 'sent'/'failed'; analytics
// model runs write 'completed'/'failed'. No row means the job has never
// recorded anything — "unknown", never a success.
export const automationRunStatus = (status: unknown): AutomationRunStatus =>
  status === "failed" ? "failed" : status === "sent" || status === "completed" ? "succeeded" : "unknown";

export function compareMigrations(local: MigrationLedgerRow[] | null, remote: MigrationLedgerRow[] | null): SystemHealth["migrations"] {
  const pending = local && remote ? pendingMigrations(local, remote) : [];
  const remoteOnly = local && remote ? pendingMigrations(remote, local) : [];
  const status = !local || !remote ? "unknown" : pending.length ? "remote_behind" : remoteOnly.length ? "different" : "in_sync";
  return { applied: remote ?? [], appliedCount: remote?.length ?? null, localCount: local?.length ?? null,
    pending, remoteOnly, status };
}

// Filenames present locally but missing from the remote ledger, by version.
export const pendingMigrations = (local: MigrationLedgerRow[], applied: MigrationLedgerRow[]): MigrationLedgerRow[] => {
  const seen = new Set(applied.map((row) => row.version));
  return local.filter((row) => !seen.has(row.version));
};
