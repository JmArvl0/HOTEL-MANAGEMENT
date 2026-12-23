import { describe, expect, it } from "vitest";
import type { SystemHealth } from "@/lib/system-health";
import { buildAdminPosture, buildAdminReviewSignals, countAccountReviews } from "@/lib/admin-overview";

const healthySystem: SystemHealth = {
  db: { live: true, latencyMs: 24, checkedAt: "2026-12-08T02:00:00Z" },
  activity: { lastAuditAt: null, auditEvents24h: 0, pendingApprovals: 0 },
  migrations: { applied: [], appliedCount: 3, localCount: 3, status: "in_sync", pending: [] },
  storage: { status: "operational" },
  deployment: { provider: "Vercel", environment: "production", commit: null, branch: null, deploymentId: null, buildStatus: "ready", source: "api" },
};

describe("Admin overview signals", () => {
  it("counts each account once, by its Haven Governance state", () => {
    expect(countAccountReviews([
      { active: false, account_status: "suspended", recovery_required: true },
      { active: true, account_status: "active", recovery_required: true },
      { active: false, account_status: "inactive", recovery_required: true },
      { active: true, account_status: "active", recovery_required: false },
    ])).toEqual({ attention: 2, recoveryRequiredUsers: 1, suspendedUsers: 1 });
  });
  it("keeps distinct account and security evidence with real source modules", () => {
    const signals = buildAdminReviewSignals(
      { recoveryRequiredUsers: 2, suspendedUsers: 1, failedAuthEvents24h: 3 },
      healthySystem,
    );
    expect(signals.map(({ id, source }) => [id, source])).toEqual([
      ["recovery", "users"], ["suspended", "users"], ["failed-auth", "security"],
    ]);
    expect(signals[0].title).toContain("2");
    expect(signals[2].evidence.join(" ")).toContain("24 hours");
  });

  it("reports a behind migration ledger without treating unknown checks as healthy", () => {
    const behind: SystemHealth = {
      ...healthySystem,
      migrations: { applied: [], appliedCount: 2, localCount: 3, status: "remote_behind", pending: [{ version: "20261208010000", name: "admin_setup", appliedAt: null }] },
      storage: { status: "unknown" },
      deployment: { ...healthySystem.deployment!, buildStatus: "unknown" },
    };
    expect(buildAdminReviewSignals({}, behind).map((signal) => signal.id)).toEqual(["migrations"]);
    const posture = buildAdminPosture(behind);
    expect(posture.map(({ id, state }) => [id, state])).toEqual([
      ["database", "healthy"], ["storage", "unknown"], ["migrations", "attention"], ["deployment", "unknown"],
    ]);
  });

  it("shows an honest clear state only for verified zero signals", () => {
    expect(buildAdminReviewSignals({ recoveryRequiredUsers: 0, suspendedUsers: 0, failedAuthEvents24h: 0 }, healthySystem)).toEqual([]);
    expect(buildAdminPosture(null).every(({ state }) => state === "unknown")).toBe(true);
    expect(buildAdminReviewSignals({}, null)).toEqual([]);
  });

  it("escalates confirmed database, storage, and deployment failures", () => {
    const failed: SystemHealth = {
      ...healthySystem,
      db: { ...healthySystem.db, live: false },
      storage: { status: "unavailable" },
      deployment: { ...healthySystem.deployment!, buildStatus: "error" },
    };
    expect(buildAdminReviewSignals({}, failed).map((signal) => signal.id)).toEqual(["database", "storage", "deployment"]);
  });
});
