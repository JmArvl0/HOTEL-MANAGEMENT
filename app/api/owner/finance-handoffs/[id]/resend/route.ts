import { z } from "zod";
import { validationBody } from "@/lib/errors";
import { financeOutcomeFailure, financeResendSchema } from "@/lib/finance-handoffs";
import { guardOwner, ownerGuardFailed } from "@/lib/owner-route";
import { publicJson } from "@/lib/server-errors";

/** Opens a refund that Finance returned again, on the same record, so it can be paid once. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await guardOwner();
  if (ownerGuardFailed(context)) return context;
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return publicJson({ error: "This Finance record no longer exists. Refresh the list." }, { status: 404 });
  const body = financeResendSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return publicJson(validationBody(body.error, { error: "Write what was fixed." }), { status: 400 });
  const { data, error } = await context.client.rpc("finance_resend_refund", {
    p_handoff_id: id.data, p_note: body.data.note, p_idempotency_key: body.data.idempotencyKey, p_actor: context.actorId,
  });
  if (error) return financeOutcomeFailure(error);
  return publicJson({ data });
}
