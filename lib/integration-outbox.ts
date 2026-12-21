import { randomUUID } from "node:crypto";
import type { supabase } from "@/lib/supabase";
import {
  envelopeOf, errorCode, integrationEventSchema, logDetail, retryDelaySeconds, statusAfter,
  type ClaimedMessage, type IntegrationEnvelope, type IntegrationEventInput, type IntegrationPartner,
  type OutboxStatus, type TransportResult,
} from "@/lib/integration-outbox-rules";

/**
 * Server side of the shared integration outbox (plan Task 31). Producers
 * enqueue through `integration_outbox_enqueue` (or a database trigger, as the
 * Finance handoff does); the worker claims due messages per partner, hands
 * each envelope to that partner's transport and records the result.
 *
 * Transports are pluggable per partner. Only the mock transport exists: no
 * HTTP transport, credential or partner address is configured anywhere.
 */
type Client = Pick<NonNullable<typeof supabase>, "rpc">;

export class IntegrationOutboxError extends Error {
  constructor(public code: string) { super(code); this.name = "IntegrationOutboxError"; }
}

export type EnqueueResult = { id: string; eventId: string; status: OutboxStatus; replayed: boolean };

/** Idempotent: the same event returns the original message; changed content is INTEGRATION_OUTBOX_CONFLICT. */
export async function enqueueIntegrationEvent(client: Client, input: IntegrationEventInput): Promise<EnqueueResult> {
  const parsed = integrationEventSchema.safeParse(input);
  if (!parsed.success) throw new IntegrationOutboxError("INTEGRATION_OUTBOX_INVALID");
  const event = parsed.data;
  const { data, error } = await client.rpc("integration_outbox_enqueue", {
    p_partner: event.partner, p_event_type: event.eventType, p_schema_version: event.schemaVersion,
    p_source_table: event.source.table, p_source_id: event.source.id, p_source_version: event.source.version,
    p_occurred_at: event.occurredAt, p_payload: event.payload,
    p_ordering_key: event.orderingKey, p_event_id: event.eventId ?? null,
  });
  if (error) throw new IntegrationOutboxError(error.message.includes("INTEGRATION_OUTBOX_CONFLICT") ? "INTEGRATION_OUTBOX_CONFLICT" : "INTEGRATION_OUTBOX_ENQUEUE_FAILED");
  return data as EnqueueResult;
}

/** One partner's delivery mechanism. `deliver` must not throw for expected refusals; return a result. */
export type IntegrationTransport = {
  name: string;
  deliver(envelope: IntegrationEnvelope): Promise<TransportResult>;
};
export type TransportRegistry = Partial<Record<IntegrationPartner, IntegrationTransport>>;

/**
 * In-memory stand-in for a partner. It never touches the network: it records
 * each envelope it receives and answers with the scripted results (delivered
 * when the script runs out), so retries, refusals and replays can be exercised.
 */
export function createMockTransport(partner: IntegrationPartner, script: TransportResult[] = []) {
  const received: IntegrationEnvelope[] = [];
  const queue = [...script];
  const transport: IntegrationTransport & { received: IntegrationEnvelope[] } = {
    name: `mock-${partner}`,
    received,
    async deliver(envelope) {
      received.push(structuredClone(envelope));
      return queue.shift() ?? { outcome: "delivered", reference: `mock-${envelope.eventId}` };
    },
  };
  return transport;
}

/** The only registry this task ships: a mock for every partner that has outgoing messages. */
export function mockTransports(): TransportRegistry {
  return { finance: createMockTransport("finance") };
}

/**
 * The worker runs only when INTEGRATION_OUTBOX_WORKER=mock and never in
 * production, where marking a message delivered by a mock would be false.
 */
export function outboxWorkerMode(env: Partial<NodeJS.ProcessEnv> = process.env): "off" | "mock" {
  return env.INTEGRATION_OUTBOX_WORKER === "mock" && env.NODE_ENV !== "production" ? "mock" : "off";
}

export type WorkerSummary = { partner: IntegrationPartner; claimed: number; delivered: number; failed: number; dead: number; stale: number };

/** Claim due messages for each partner that has a transport, deliver them one by one, save each result. */
export async function runIntegrationOutboxWorker(client: Client, transports: TransportRegistry, options: { limit?: number; random?: () => number } = {}) {
  const summaries: WorkerSummary[] = [];
  for (const [partner, transport] of Object.entries(transports) as [IntegrationPartner, IntegrationTransport | undefined][]) {
    if (!transport) continue;
    const lease = randomUUID();
    const claimed = await client.rpc("integration_outbox_claim", { p_partner: partner, p_lease: lease, p_limit: options.limit ?? 10, p_lease_seconds: 60 });
    if (claimed.error) throw new IntegrationOutboxError("INTEGRATION_OUTBOX_CLAIM_FAILED");
    const messages = (claimed.data ?? []) as ClaimedMessage[];
    const summary: WorkerSummary = { partner, claimed: messages.length, delivered: 0, failed: 0, dead: 0, stale: 0 };
    // Sequential on purpose: claimed messages are in order, and ordered keys must stay in order.
    for (const message of messages) {
      const status = await deliverOne(client, transport, message, lease, options.random);
      if (status === "stale") summary.stale++;
      else if (status === "delivered") summary.delivered++;
      else if (status === "dead") summary.dead++;
      else summary.failed++;
    }
    summaries.push(summary);
  }
  return summaries;
}

async function deliverOne(client: Client, transport: IntegrationTransport, message: ClaimedMessage, lease: string, random?: () => number) {
  const started = Date.now();
  let result: TransportResult;
  try {
    result = await transport.deliver(envelopeOf(message));
  } catch {
    // A thrown transport error means the outcome is unknown: retry with the same event ID.
    result = { outcome: "retry", code: "DELIVERY_UNCERTAIN" };
  }
  const finished = await client.rpc("integration_outbox_finish", {
    p_id: message.id, p_lease: lease, p_transport: transport.name, p_outcome: result.outcome,
    p_error_code: result.outcome === "delivered" ? null : errorCode(result.code),
    p_partner_reference: result.outcome === "delivered" ? result.reference?.slice(0, 200) ?? null : null,
    p_retry_after_seconds: result.outcome === "retry" ? retryDelaySeconds(message.attempt, result.retryAfterSeconds, random) : null,
    p_detail: logDetail(result.detail),
    p_duration_ms: Math.min(600000, Date.now() - started),
  });
  if (finished.error) throw new IntegrationOutboxError("INTEGRATION_OUTBOX_RESULT_SAVE_FAILED");
  const saved = finished.data as { saved: boolean; status?: OutboxStatus } | null;
  if (!saved?.saved) return "stale" as const;
  return saved.status ?? statusAfter(result.outcome, message.attempt, message.maxAttempts);
}
