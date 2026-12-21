import { z } from "zod";
import { adminGuardFailed, guardAdmin } from "@/lib/admin-route";
import { mockTransports, outboxWorkerMode, runIntegrationOutboxWorker } from "@/lib/integration-outbox";
import { OUTBOX_STATUSES } from "@/lib/integration-outbox-rules";
import { logServerError, publicJson } from "@/lib/server-errors";

export const runtime = "nodejs";

const MESSAGE_FIELDS = "id,event_id,partner,event_type,schema_version,source_table,source_id,source_version,status,attempts,max_attempts,next_attempt_at,last_error,partner_reference,delivered_at,created_at";

/**
 * Admin/Owner read of the shared integration outbox: counts per status and the
 * latest undelivered messages. Payloads are never returned here.
 */
export async function GET() {
  const c = await guardAdmin();
  if (adminGuardFailed(c)) return c;
  const counts = await Promise.all(OUTBOX_STATUSES.map(status =>
    c.client.from("integration_outbox").select("id", { count: "exact", head: true }).eq("status", status)));
  const recent = await c.client.from("integration_outbox").select(MESSAGE_FIELDS)
    .neq("status", "delivered").order("created_at", { ascending: false }).limit(25);
  if (recent.error || counts.some(result => result.error)) {
    logServerError("integration_outbox_read", recent.error ?? counts.find(result => result.error)?.error);
    return publicJson({ error: "The integration outbox could not be loaded. Try again shortly." }, { status: 503 });
  }
  return publicJson({
    data: {
      worker: outboxWorkerMode(),
      counts: Object.fromEntries(OUTBOX_STATUSES.map((status, i) => [status, counts[i].count ?? 0])),
      undelivered: recent.data,
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

const runSchema = z.object({ action: z.literal("run"), limit: z.number().int().min(1).max(50).optional() }).strict();

/**
 * Run one delivery pass with the mock transports. Disabled (503) unless
 * INTEGRATION_OUTBOX_WORKER=mock outside production; no scheduler calls it.
 */
export async function POST(request: Request) {
  const c = await guardAdmin();
  if (adminGuardFailed(c)) return c;
  if (outboxWorkerMode() !== "mock") return publicJson({ error: "The integration delivery worker is turned off." }, { status: 503 });
  const body = runSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return publicJson({ error: "Invalid delivery request." }, { status: 400 });
  try {
    const partners = await runIntegrationOutboxWorker(c.client, mockTransports(), { limit: body.data.limit });
    await c.client.from("audit_logs").insert({
      user_id: c.actorId, action: "integration_outbox_mock_run", entity_type: "integration_outbox",
      entity_id: "mock", after_data: { partners },
    });
    return publicJson({ data: { transport: "mock", partners } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    logServerError("integration_outbox_run", error);
    return publicJson({ error: "The delivery pass did not finish. Messages stay queued and can be retried." }, { status: 503 });
  }
}
