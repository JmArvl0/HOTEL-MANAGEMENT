import { z } from "zod";
import { adminGuardFailed, adminRpcFailure, guardAdmin } from "@/lib/admin-route";
import { reviewSchema } from "@/lib/integration-outbox-rules";
import { logServerError, publicJson } from "@/lib/server-errors";

export const runtime = "nodejs";

/** The next two messages that wait behind a parked one, in the order they would leave. Never selects a payload. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const c = await guardAdmin();
  if (adminGuardFailed(c)) return c;
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return publicJson({ error: "Message not found." }, { status: 404 });
  const failed = (error: unknown) => {
    logServerError("integration_outbox_waiting", error);
    return publicJson({ error: "The waiting messages could not be loaded." }, { status: 503 });
  };
  const parked = await c.client.from("integration_outbox").select("partner,delivery_mode,ordering_key,source_version,queue_no").eq("id", id.data).maybeSingle();
  if (parked.error) return failed(parked.error);
  const first = parked.data;
  if (!first?.ordering_key) return publicJson({ data: [] }, { headers: { "Cache-Control": "no-store" } });
  // The same rule as integration_outbox_held_back.
  const waiting = await c.client.from("integration_outbox").select("id,event_type,source_id")
    .eq("partner", first.partner).eq("delivery_mode", first.delivery_mode).eq("ordering_key", first.ordering_key)
    .not("status", "in", "(delivered,superseded,skipped,withdrawn)")
    .or(`source_version.gt.${first.source_version},and(source_version.eq.${first.source_version},queue_no.gt.${first.queue_no})`)
    .order("source_version").order("queue_no").limit(2);
  if (waiting.error) return failed(waiting.error);
  return publicJson({ data: waiting.data.map(row => ({ id: row.id, eventType: row.event_type, sourceId: row.source_id })) },
    { headers: { "Cache-Control": "no-store" } });
}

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
