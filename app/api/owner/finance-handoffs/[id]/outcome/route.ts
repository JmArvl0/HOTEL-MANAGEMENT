import { z } from "zod";
import { validationBody } from "@/lib/errors";
import { financeOutcomeFailure, financeOutcomeSchema } from "@/lib/finance-handoffs";
import { guardOwner, ownerGuardFailed } from "@/lib/owner-route";
import { publicJson } from "@/lib/server-errors";

/**
 * Owner stand-in for Finance: records Finance's outcome for one handoff.
 * A paid refund settles through the existing process_refund path in the same
 * transaction; a rejected record stays visible and its refund stays pending.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await guardOwner();
  if (ownerGuardFailed(context)) return context;
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return publicJson({ error: "This Finance record no longer exists. Refresh the list." }, { status: 404 });
  const body = financeOutcomeSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return publicJson(validationBody(body.error, { error: "Choose an outcome and enter the Finance details." }), { status: 400 });
  const { data, error } = await context.client.rpc("finance_record_handoff_outcome", {
    p_handoff_id: id.data, p_status: body.data.status, p_reference: body.data.reference ?? null,
    p_note: body.data.note ?? null, p_idempotency_key: body.data.idempotencyKey, p_actor: context.actorId, p_channel: "owner",
  });
  if (error) return financeOutcomeFailure(error);
  return publicJson({ data });
}
