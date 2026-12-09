import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";

import { z } from "zod";
import { guardCatalog, adminGuardFailed, adminRpcFailure } from "@/lib/admin-route";
import { canSetRoomTypeRate } from "@/lib/permissions";
import { canApprovePredictiveRates } from "@/lib/analytics/access";

const schema = z.object({
  decision: z.enum(["approve", "reject"]),
  reason: z.string().trim().min(3).max(1000),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  if (!canSetRoomTypeRate(c.role)) return publicJson({ error: "Only Owner or Admin can review rate plans." }, { status: 403 });
  const planId = (await params).id;
  // Predictive rate proposals are the Owner's decision alone (access policy).
  // Other rate plans keep the Owner/Admin authority above.
  const { data: plan, error: planError } = await c.client.from("room_rate_plans").select("created_from_analytics").eq("id", planId).maybeSingle();
  if (planError) return publicJson({ error: "Unable to review the rate plan." }, { status: 500 });
  if (plan?.created_from_analytics && !canApprovePredictiveRates(c.role)) {
    return publicJson({ error: "Only the Owner can review predictive rate proposals." }, { status: 403 });
  }
  const p = schema.safeParse(await request.json().catch(() => null));
  if (!p.success) return publicJson(validationBody(p.error, { error: "Enter a decision and a reason." }), { status: 400 });
  const v = p.data;
  const { data, error } = await c.client.rpc("admin_review_room_rate_plan", {
    p_plan_id: planId,
    p_decision: v.decision,
    p_reason: v.reason,
    p_actor_user_id: c.actorId,
  });
  if (error) return adminRpcFailure(error, "Unable to review the rate plan.");
  return publicJson({ data });
}
