import type { Role } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { placementModuleId } from "./placement-policy";
import { placementTargets } from "./placement-events.server";

export const PLACEMENT_PROMPT_VERSION = "placement-v1";

export type PlacementStoredResult = {
  kind: "found";
  actionId: string | null;
  factIds: string[];
  sourceVersion: string;
  promptVersion: string;
  analyzedAt: string;
  expiresAt: string;
};
export type PlacementResultRead = PlacementStoredResult | { kind: "absent" | "unavailable" };

const demoResults = new Map<string, PlacementStoredResult>();

export async function readPlacementResult(role: Role, moduleName: string): Promise<PlacementResultRead> {
  const id = placementModuleId(role, moduleName);
  if (!supabase) return demoResults.get(id) ?? { kind: "absent" };
  const { data, error } = await supabase.from("ai_placement_results")
    .select("action_id,fact_ids,source_version,prompt_version,analyzed_at,expires_at")
    .eq("role", role).eq("module_id", id).maybeSingle();
  if (error) return { kind: "unavailable" };
  if (!data) return { kind: "absent" };
  if (typeof data.source_version !== "string" || typeof data.prompt_version !== "string" || typeof data.analyzed_at !== "string" || typeof data.expires_at !== "string" || !Array.isArray(data.fact_ids)) return { kind: "unavailable" };
  return { kind: "found", actionId: typeof data.action_id === "string" ? data.action_id : null,
    factIds: data.fact_ids.filter((value: unknown): value is string => typeof value === "string"),
    sourceVersion: data.source_version, promptVersion: data.prompt_version, analyzedAt: data.analyzed_at, expiresAt: data.expires_at };
}

export function classifyPlacementResult(result: PlacementResultRead, sourceVersion: string, now = new Date()): "current" | "stale" | "absent" | "unavailable" {
  if (result.kind !== "found") return result.kind;
  return result.sourceVersion === sourceVersion && result.promptVersion === PLACEMENT_PROMPT_VERSION && Date.parse(result.expiresAt) > now.getTime() ? "current" : "stale";
}

export function saveDemoPlacementResult(role: Role, moduleName: string, result: PlacementStoredResult): void {
  demoResults.set(placementModuleId(role, moduleName), result);
}

export type PlacementJob = { role: Role; module_name: string; module_id: string; generation: number };
export type PlacementReconcileTarget = Pick<PlacementJob, "role" | "module_name" | "module_id">;

/** Register the same reviewed role/module dependency map used by the source triggers. */
export async function syncPlacementTargets(): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from("ai_placement_targets").upsert(placementTargets(), { onConflict: "role,module_id" });
  return !error;
}

export async function claimPlacementReconciliation(limit = 6): Promise<PlacementReconcileTarget[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("claim_ai_placement_reconcile", { p_limit: limit });
  return error || !Array.isArray(data) ? null : data as PlacementReconcileTarget[];
}

export async function ensurePlacementWork(role: Role, moduleId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("ensure_ai_placement_work", { p_role: role, p_module_id: moduleId });
  return !error && data === true;
}

export async function enqueuePlacementWork(role: Role, moduleId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("enqueue_ai_placement_work", { p_role: role, p_module_id: moduleId });
  return !error && data === true;
}

export async function claimPlacementWork(limit = 2): Promise<PlacementJob[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("claim_ai_placement_work", { p_limit: limit });
  return error || !Array.isArray(data) ? null : data as PlacementJob[];
}

export async function reservePlacementCall(job: PlacementJob): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("reserve_ai_placement_call", { p_role: job.role, p_module_id: job.module_id, p_generation: job.generation });
  return !error && typeof data === "string" ? data : null;
}

export async function finishPlacementCall(id: string, outcome: string, model?: string): Promise<void> {
  if (!supabase) return;
  await supabase.from("ai_placement_attempts").update({ outcome, model: model ?? null }).eq("id", id);
}

export async function completePlacementWork(job: PlacementJob, data: {
  outcome: "selected" | "absent" | "unchanged"; sourceVersion?: string; actionId?: string; factIds?: string[]; model?: string;
}): Promise<boolean> {
  if (!supabase) return false;
  const { data: saved, error } = await supabase.rpc("finish_ai_placement_work", {
    p_role: job.role, p_module_id: job.module_id, p_generation: job.generation, p_outcome: data.outcome,
    p_source_version: data.sourceVersion ?? "", p_action_id: data.actionId ?? null,
    p_fact_ids: data.factIds ?? [], p_model: data.model ?? null, p_prompt_version: PLACEMENT_PROMPT_VERSION,
  });
  return !error && saved === true;
}

export async function releasePlacementWork(job: PlacementJob, outcome: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("release_ai_placement_work", { p_role: job.role, p_module_id: job.module_id, p_generation: job.generation, p_outcome: outcome });
  return !error && data === true;
}
