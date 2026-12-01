import { placementForRole } from "./placement-policy";
import { buildPlacementFacts } from "./placement-context.server";
import { selectPlacementRecommendation } from "./placement-recommendation.server";
import {
  claimPlacementReconciliation, claimPlacementWork, classifyPlacementResult, completePlacementWork,
  enqueuePlacementWork, ensurePlacementWork, finishPlacementCall, readPlacementResult,
  releasePlacementWork, reservePlacementCall, syncPlacementTargets, type PlacementJob,
} from "./placement-results.server";

export async function runPlacementJob(job: PlacementJob): Promise<string> {
  try {
    const context = await buildPlacementFacts(job.role, job.module_name);
    if (context.kind !== "supported") {
      await releasePlacementWork(job, context.kind);
      return context.kind;
    }
    const stored = await readPlacementResult(job.role, job.module_name);
    if (stored.kind === "unavailable") {
      await releasePlacementWork(job, "storage_unavailable");
      return "storage_unavailable";
    }
    if (classifyPlacementResult(stored, context.sourceVersion) === "current") {
      await completePlacementWork(job, { outcome: "unchanged" });
      return "unchanged";
    }
    const placement = placementForRole(job.role, job.module_name);
    if (!placement) {
      await releasePlacementWork(job, "forbidden");
      return "forbidden";
    }
    const auditId = await reservePlacementCall(job);
    if (!auditId) {
      await releasePlacementWork(job, "budget_or_audit_unavailable");
      return "budget_or_audit_unavailable";
    }
    const selection = await selectPlacementRecommendation(job.module_name, placement.purpose, context);
    if (selection.kind === "invalid" || selection.kind === "unavailable") {
      await finishPlacementCall(auditId, selection.kind);
      await releasePlacementWork(job, selection.kind);
      return selection.kind;
    }
    const fresh = await buildPlacementFacts(job.role, job.module_name);
    if (fresh.kind !== "supported" || fresh.sourceVersion !== context.sourceVersion) {
      await finishPlacementCall(auditId, "source_changed");
      await enqueuePlacementWork(job.role, job.module_id);
      return "source_changed";
    }
    const completed = await completePlacementWork(job, {
      outcome: selection.kind === "selected" ? "selected" : "absent",
      sourceVersion: context.sourceVersion,
      actionId: selection.kind === "selected" ? selection.actionId : undefined,
      factIds: selection.kind === "selected" ? selection.factIds : [],
      model: selection.kind === "selected" ? selection.model : undefined,
    });
    await finishPlacementCall(auditId, completed ? selection.kind : "superseded", selection.kind === "selected" ? selection.model : undefined);
    return completed ? selection.kind : "superseded";
  } catch {
    await releasePlacementWork(job, "error");
    return "error";
  }
}

/** Bounded reconciliation repairs missed triggers and establishes initial guidance. */
export async function runRecommendationWorker(): Promise<{ ok: boolean; outcomes: string[]; reason?: string }> {
  if (!(await syncPlacementTargets())) return { ok: false, outcomes: [], reason: "target_storage_unavailable" };
  const targets = await claimPlacementReconciliation(6);
  if (!targets) return { ok: false, outcomes: [], reason: "reconciliation_unavailable" };
  for (const target of targets) {
    const context = await buildPlacementFacts(target.role, target.module_name);
    if (context.kind !== "supported") continue;
    const stored = await readPlacementResult(target.role, target.module_name);
    if (stored.kind !== "unavailable" && classifyPlacementResult(stored, context.sourceVersion) !== "current") {
      await ensurePlacementWork(target.role, target.module_id);
    }
  }
  const jobs = await claimPlacementWork(2);
  if (!jobs) return { ok: false, outcomes: [], reason: "queue_unavailable" };
  const outcomes: string[] = [];
  for (const job of jobs) outcomes.push(await runPlacementJob(job));
  return { ok: true, outcomes };
}
