import { z } from "zod";
import { adminGuardFailed, adminRpcFailure, guardAdmin } from "@/lib/admin-route";
import { reviewSchema } from "@/lib/integration-outbox-rules";
import { logServerError, publicJson } from "@/lib/server-errors";

export const runtime = "nodejs";

/**
 * Retry (Admin or Owner) or skip (Owner) one parked message. It never sends
 * anything. The database checks the role again, the state the person saw and the
 * request key, and saves the audit row in the same transaction.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await guardAdmin();
  if (adminGuardFailed(c)) return c;
  const id = z.string().uuid().safeParse((await params).id);
  const body = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success) return publicJson({ error: "Enter a reason of 3 to 500 characters." }, { status: 400 });
  const { action, reason, expectedAttempts, idempotencyKey } = body.data;
  if (action === "skip" && c.role !== "owner") return publicJson({ error: "Only the Owner can skip a message." }, { status: 403 });

  const { data, error } = await c.client.rpc("integration_outbox_review", {
    p_key: idempotencyKey, p_id: id.data, p_actor: c.actorId, p_action: action,
    p_expected_attempts: expectedAttempts, p_reason: reason,
  });
  if (!error) return publicJson({ data }, { headers: { "Cache-Control": "no-store" } });
  if (error.message.includes("HOTEL_FORBIDDEN")) {
    return publicJson({ error: "Only an active Admin or Owner can review integration messages." }, { status: 403 });
  }
  if (error.message.includes("IDEMPOTENCY_CONFLICT")) {
    return publicJson({ error: "This request was already used with different details. Close this window and start again.", code: "IDEMPOTENCY_CONFLICT" }, { status: 409 });
  }
  logServerError("integration_outbox_review", error);
  return adminRpcFailure(error, "We couldn't confirm this change. Try again with the same reason. It won't be done twice.");
}
