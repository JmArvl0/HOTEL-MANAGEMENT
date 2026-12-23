import { z } from "zod";
import { adminGuardFailed, guardAdmin } from "@/lib/admin-route";
import { mockTransports, outboxWorkerMode, runIntegrationOutboxWorker } from "@/lib/integration-outbox";
import { DELIVERY_MODES } from "@/lib/integration-outbox-rules";
import { logServerError, publicJson } from "@/lib/server-errors";

export const runtime = "nodejs";

/**
 * Admin/Owner read of the shared integration outbox. Real and test messages are
 * read separately and never added together. The database function never selects
 * a payload.
 */
export async function GET() {
  const c = await guardAdmin();
  if (adminGuardFailed(c)) return c;
  const [live, mock] = await Promise.all(DELIVERY_MODES.map(mode => c.client.rpc("integration_outbox_overview", { p_mode: mode })));
  if (live.error || mock.error) {
    logServerError("integration_outbox_read", live.error ?? mock.error);
    return publicJson({ error: "The integration status could not be loaded. Try again shortly." }, { status: 503 });
  }
  return publicJson({ data: { canSkip: c.role === "owner", worker: outboxWorkerMode(), live: live.data, mock: mock.data } },
    { headers: { "Cache-Control": "no-store" } });
}

const runSchema = z.object({ action: z.literal("run"), limit: z.number().int().min(1).max(50).optional() }).strict();

/**
 * Run one delivery pass with the mock transports. Disabled (503) unless
 * INTEGRATION_OUTBOX_WORKER=mock outside production; no scheduler calls it.
 * Mock transports can only claim rows enqueued as 'mock', never real messages.
 * The run is audited before it starts (no audit, no run) and after it ends.
 */
export async function POST(request: Request) {
  const c = await guardAdmin();
  if (adminGuardFailed(c)) return c;
  if (outboxWorkerMode() !== "mock") return publicJson({ error: "The integration delivery worker is turned off." }, { status: 503 });
  const body = runSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return publicJson({ error: "Invalid delivery request." }, { status: 400 });
  const runId = crypto.randomUUID();
  const audit = (action: string, after: Record<string, unknown>) => c.client.from("audit_logs").insert({
    user_id: c.actorId, action, entity_type: "integration_outbox", entity_id: runId, after_data: { transport: "mock", ...after },
  }).then(result => !result.error, () => false);
  if (!await audit("integration_outbox_mock_run_started", { limit: body.data.limit ?? 10 })) {
    return publicJson({ error: "The delivery pass was not started because it could not be audited." }, { status: 503 });
  }
  let partners;
  try {
    partners = await runIntegrationOutboxWorker(c.client, mockTransports(), { limit: body.data.limit });
  } catch (error) {
    logServerError("integration_outbox_run", error);
    await audit("integration_outbox_mock_run_failed", {});
    return publicJson({ error: "The delivery pass did not finish. Messages stay queued and can be retried." }, { status: 503 });
  }
  if (!await audit("integration_outbox_mock_run_finished", { partners })) {
    return publicJson({ error: "The delivery pass ran, but its summary could not be audited. Each attempt is in the delivery log.", code: "AUDIT_NOT_SAVED", outcome: "unknown" }, { status: 500 });
  }
  return publicJson({ data: { runId, transport: "mock", partners } }, { headers: { "Cache-Control": "no-store" } });
}
