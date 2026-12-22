import { z } from "zod";
import { guardCatalog, adminGuardFailed, adminRpcFailure } from "@/lib/admin-route";
import { validationBody } from "@/lib/errors";
import { publicJson } from "@/lib/server-errors";

const schema = z.object({ reason: z.string().trim().min(3).max(1000) });

/** New bookings no longer follow the rule. Nothing that is already booked changes. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await guardCatalog();
  if (adminGuardFailed(c)) return c;
  const p = schema.safeParse(await request.json().catch(() => null));
  if (!p.success) return publicJson(validationBody(p.error, { error: "Enter a reason for stopping the rule." }), { status: 400 });
  const { data, error } = await c.client.rpc("manager_retire_stay_rule", {
    p_rule_id: (await params).id, p_reason: p.data.reason, p_actor_user_id: c.actorId,
  });
  if (error) return adminRpcFailure(error, "Unable to stop the stay rule.");
  return publicJson({ data });
}
