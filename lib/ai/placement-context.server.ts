import { createHash } from "node:crypto";
import type { Role } from "@/lib/types";
import { getModuleAssistant, type ModuleAssistantDefinition } from "./modules.server";
import type { ModuleFact } from "./module-metadata";
import { contextIdForPlacement, placementForRole } from "./placement-policy";

export type PlacementContextOutcome =
  | { kind: "supported"; definition: ModuleAssistantDefinition; actionIds: string[] }
  | { kind: "no_safe_source" }
  | { kind: "forbidden" };

/** A placement without an approved, role-scoped fact builder cannot receive generated advice. */
export function authorizedPlacementContext(role: Role, moduleName: string): PlacementContextOutcome {
  if (!placementForRole(role, moduleName)) return { kind: "forbidden" };
  const id = contextIdForPlacement(role, moduleName);
  const definition = id ? getModuleAssistant(id) : null;
  if (!definition || !definition.metadata.roles.includes(role)) return { kind: "no_safe_source" };
  const narrow: Record<string, string[]> = {
    Bookings: ["review_arrivals", "check_room_readiness", "review_maintenance"],
    "Room Management": ["check_room_readiness", "review_maintenance"],
    Transportation: ["review_transportation"],
    "Deposit Verification": ["review_verifications"],
    Refunds: ["review_refunds"],
    "Financial Documents": [],
  };
  const actionIds = (narrow[moduleName] ?? Object.keys(definition.actions)).filter((action) => action in definition.actions);
  return actionIds.length ? { kind: "supported", definition, actionIds } : { kind: "no_safe_source" };
}

/** Read timestamps change on every request; only source content determines freshness. */
export function fingerprintFacts(facts: ModuleFact[]): string {
  const canonical = facts.map(({ id, label, display, basis, source, note }) =>
    [id, label, display, basis, source, note ?? ""]
  ).sort((a, b) => a[0].localeCompare(b[0]));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export async function buildPlacementFacts(role: Role, moduleName: string): Promise<
  | { kind: "supported"; definition: ModuleAssistantDefinition; actionIds: string[]; facts: ModuleFact[]; sourceVersion: string }
  | { kind: "no_safe_source" | "forbidden" | "unavailable" }
> {
  const outcome = authorizedPlacementContext(role, moduleName);
  if (outcome.kind !== "supported") return outcome;
  try {
    const context = await outcome.definition.buildContext(role);
    const facts = scopeFacts(moduleName, context.facts);
    if (!facts.length) return { kind: "unavailable" };
    return { kind: "supported", definition: outcome.definition, actionIds: outcome.actionIds, facts, sourceVersion: fingerprintFacts(facts) };
  } catch {
    return { kind: "unavailable" };
  }
}

function scopeFacts(moduleName: string, facts: ModuleFact[]): ModuleFact[] {
  const narrow: Record<string, string[]> = {
    Bookings: ["front_desk.date", "front_desk.arrivals_today", "front_desk.departures_today", "front_desk.arrivals_tomorrow", "front_desk.rooms_ready", "front_desk.rooms_dirty", "front_desk.rooms_maintenance", "front_desk.maintenance_open"],
    "Room Management": ["front_desk.date", "front_desk.rooms_ready", "front_desk.rooms_dirty", "front_desk.rooms_maintenance", "front_desk.maintenance_open"],
    Transportation: ["front_desk.date", "front_desk.transportation_pending"],
  };
  const ids = narrow[moduleName];
  return ids ? facts.filter((fact) => ids.includes(fact.id)) : facts;
}
