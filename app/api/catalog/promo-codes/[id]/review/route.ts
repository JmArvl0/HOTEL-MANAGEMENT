import { z } from "zod";
import { guardCatalog, adminGuardFailed, adminRpcFailure } from "@/lib/admin-route";
import { validationBody } from "@/lib/errors";
import { canReviewPromoCode } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";

const schema = z.object({ decision: z.enum(["approve", "reject"]), reason: z.string().trim().min(3).max(1000) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  if (!canReviewPromoCode(c.role)) return publicJson({ error: "Only Owner or Admin can review promo codes." }, { status: 403 });
  const p = schema.safeParse(await request.json().catch(() => null));
  if (!p.success) return publicJson(validationBody(p.error, { error: "Enter a decision and a reason." }), { status: 400 });
  const { data, error } = await c.client.rpc("admin_review_promo_code", {
    p_promo_id: (await params).id, p_decision: p.data.decision, p_reason: p.data.reason, p_actor_user_id: c.actorId,
  });
  if (error) return adminRpcFailure(error, "Unable to review the promo code.");
  return publicJson({ data });
}
