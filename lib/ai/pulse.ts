import { canViewForecast } from "@/lib/analytics/access";
import type { Role } from "@/lib/types";
import type { GraphName } from "./graph";

export const pulseNames = { occupancy: "Occupancy", income: "Income", cleaning: "Cleaning", supplies: "Supplies", delivery: "Delivery" } satisfies Record<GraphName | "delivery", string>;
export type PulseName = keyof typeof pulseNames;

// This list only controls navigation. The server also authorizes each source tool.
export function pulseViews(role: Role): PulseName[] {
  const views: PulseName[] = [];
  if (canViewForecast(role, "occupancy")) views.push("occupancy");
  if (role === "owner") views.push("income");
  if (canViewForecast(role, "housekeeping")) views.push("cleaning");
  if (canViewForecast(role, "inventory")) views.push("supplies");
  if (role === "admin") views.push("delivery");
  return views;
}
