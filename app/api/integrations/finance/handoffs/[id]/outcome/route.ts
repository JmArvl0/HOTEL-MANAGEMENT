import { z } from "zod";
import { env } from "@/lib/env";
import { financeOutcomeFailure, financeOutcomeSchema, financeTokenMatches } from "@/lib/finance-handoffs";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

export const runtime = "nodejs";

/**
 * Placeholder inbound route for the future Finance subsystem. Disabled (503)
 * until FINANCE_HANDOFF_TOKEN is configured. Finance may accept or reject a
 * record; a refund payout still needs the Owner because it posts to the folio.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!env.financeHandoffToken || !supabase) return publicJson({ error: "The Finance handoff receiver is not configured." }, { status: 503 });
  if (!financeTokenMatches(request, env.financeHandoffToken)) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  const id = z.string().uuid().safeParse((await params).id);
  if (!id.success) return publicJson({ error: "Finance record not found." }, { status: 404 });
  const body = financeOutcomeSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return publicJson({ error: "Invalid Finance outcome." }, { status: 422 });
  const { data, error } = await supabase.rpc("finance_record_handoff_outcome", {
    p_handoff_id: id.data, p_status: body.data.status, p_reference: body.data.reference ?? null,
    p_note: body.data.note ?? null, p_idempotency_key: body.data.idempotencyKey, p_actor: null, p_channel: "finance",
  });
  if (error) return financeOutcomeFailure(error);
  return publicJson({ data }, { headers: { "Cache-Control": "no-store" } });
}
