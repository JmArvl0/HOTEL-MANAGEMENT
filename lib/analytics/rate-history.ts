import type { SupabaseClient } from "@supabase/supabase-js";
import type { RatePlan } from "@/lib/rate-plans";
import { readAllRows } from "@/lib/read-all-rows";
import { analyticsDay } from "./types";

/** A rate that really went live, with the time it started and, if it was withdrawn, when it stopped. */
export type ApprovedRate = RatePlan & { approvedAt: string; retiredAt: string | null };

/** Retiring a rate replaces its decision time, so the approval time comes from the activity log. */
export async function readApprovedRates(client: SupabaseClient, plans: readonly RatePlan[]): Promise<ApprovedRate[]> {
  const retired = plans.some(plan => plan.status === "retired");
  const approvals = retired ? await readAllRows<{ entity_id: string; created_at: string }>(() =>
    client.from("audit_logs").select("id,entity_id,created_at").eq("entity_type", "room_rate_plan")
      .eq("action", "review_room_rate_plan").eq("after_data->>decision", "approve")) : [];
  const logged = new Map(approvals.map(row => [row.entity_id, row.created_at]));
  return plans.flatMap(plan => {
    const approvedAt = plan.status === "active" ? plan.decided_at : plan.status === "retired" ? logged.get(plan.id) : null;
    return approvedAt ? [{ ...plan, approvedAt, retiredAt: plan.status === "retired" ? plan.decided_at ?? null : null }] : [];
  });
}

/** The rates that were live when a past day began. */
export const ratesAsOf = (rates: readonly ApprovedRate[], day: string): RatePlan[] => rates
  .filter(rate => analyticsDay(rate.approvedAt) < day && (!rate.retiredAt || analyticsDay(rate.retiredAt) >= day))
  .map(rate => ({ ...rate, status: "active" }));
