import { randomUUID } from "node:crypto";
import type { supabase } from "@/lib/supabase";
import {
  envelopeOf, errorCode, integrationEventSchema, logDetail, operationFingerprint, retryDelaySeconds, safeReference,
  type ClaimedMessage, type DeliveryMode, type IntegrationEnvelope, type IntegrationEventInput, type IntegrationPartner,
  type OutboxStatus, type TransportResult,
} from "@/lib/integration-outbox-rules";

/**
 * Server side of the shared integration outbox (plan Task 31). Producers
 * enqueue through `integration_outbox_enqueue` (or a database trigger, as the
 * Finance handoff does). The worker claims ONE message at a time right before
 * sending it, bounds the send by the lease, saves the result, and stops the
 * pass when it loses the lease or cannot save a result.
 *
 * Guarantee: at-least-once attempts only, never exactly-once delivery and never
 * guaranteed eventual delivery. Unknown results are resent with the same event
 * ID, so receivers must deduplicate by `eventId` (see `createMockTransport`).
 *
 * Only mock transports exist, and the database lets a mock transport claim and
 * finish only rows enqueued as 'mock': real ('live') messages, such as the
 * Finance handoffs, are never finalized by a mock.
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
    p_ordering_key: event.orderingKey, p_event_id: event.eventId ?? null, p_delivery_mode: event.deliveryMode,
  });
  if (error) {
    const code = ["INTEGRATION_OUTBOX_CONFLICT", "check constraint"].find(text => error.message.includes(text));
    throw new IntegrationOutboxError(code === "INTEGRATION_OUTBOX_CONFLICT" ? code : code ? "INTEGRATION_OUTBOX_INVALID" : "INTEGRATION_OUTBOX_ENQUEUE_FAILED");
  }
  return data as EnqueueResult;
}

/**
 * One partner's delivery mechanism. `deliver` must send `idempotencyKey`
 * (the event ID) to the receiver and stop when `signal` aborts.
 */
export type IntegrationTransport = {
  name: string;
  mode: DeliveryMode;
  deliver(envelope: IntegrationEnvelope, context: { signal: AbortSignal; idempotencyKey: string }): Promise<TransportResult>;
};
export type TransportRegistry = Partial<Record<IntegrationPartner, IntegrationTransport>>;

/**
 * In-memory stand-in for a partner that behaves like a correct receiver: it
 * deduplicates durably (for its lifetime) by event ID, compares the operation
 * fingerprint without retry metadata, returns the original reference on a
 * replay and refuses changed content. `effects` counts business effects.
 * Scripted results (for retries and refusals) are answered before any effect.
 */
export function createMockTransport(partner: IntegrationPartner, script: TransportResult[] = []) {
  const seen = new Map<string, { fingerprint: string; reference: string }>();
  const queue = [...script];
  const transport = {
    name: `mock-${partner}`,
    mode: "mock" as const,
    received: [] as IntegrationEnvelope[],
    effects: 0,
    async deliver(envelope: IntegrationEnvelope, context: { signal: AbortSignal; idempotencyKey: string }): Promise<TransportResult> {
      transport.received.push(structuredClone(envelope));
      const scripted = queue.shift();
      if (scripted) return scripted;
      const fingerprint = operationFingerprint(envelope);
      const previous = seen.get(context.idempotencyKey);
      if (previous) {
        return previous.fingerprint === fingerprint
          ? { outcome: "delivered", reference: previous.reference }
          : { outcome: "rejected", code: "IDEMPOTENCY_CONFLICT", httpStatus: 409 };
      }
      const reference = `mock-${context.idempotencyKey.replaceAll("-", "")}`;
      seen.set(context.idempotencyKey, { fingerprint, reference });
      transport.effects++;
      return { outcome: "delivered", reference };
    },
  };
  return transport;
}

/** The only registry this task ships: a mock for every partner that has outgoing messages. */
export function mockTransports(): TransportRegistry {
  return { finance: createMockTransport("finance") };
}

/**
 * The route runs the worker only when INTEGRATION_OUTBOX_WORKER=mock and never
 * in production. This is a second guard: the database itself refuses to let a
 * mock transport claim or finish a real message.
 */
export function outboxWorkerMode(env: Partial<NodeJS.ProcessEnv> = process.env): "off" | "mock" {
  return env.INTEGRATION_OUTBOX_WORKER === "mock" && env.NODE_ENV !== "production" ? "mock" : "off";
}

export const LEASE_SECONDS = 60;
/** The send must end this long before the lease does, so the result is saved while the lease is held. */
export const LEASE_SAFETY_MS = 15_000;
const FINISH_TRIES = 3;

export type WorkerSummary = {
  partner: IntegrationPartner; claimed: number; delivered: number; failed: number; dead: number;
  stopped: null | "LEASE_LOST" | "RESULT_NOT_SAVED";
};

/** Claim and send one message at a time for each partner that has a transport. */
export async function runIntegrationOutboxWorker(client: Client, transports: TransportRegistry,
  options: { limit?: number; random?: () => number; now?: () => number } = {}) {
  const now = options.now ?? Date.now;
  const summaries: WorkerSummary[] = [];
  for (const [partner, transport] of Object.entries(transports) as [IntegrationPartner, IntegrationTransport | undefined][]) {
    if (!transport) continue;
    const summary: WorkerSummary = { partner, claimed: 0, delivered: 0, failed: 0, dead: 0, stopped: null };
    summaries.push(summary);
    for (let i = 0; i < Math.min(Math.max(options.limit ?? 10, 1), 50); i++) {
      const lease = randomUUID();
      // Measured on this clock from before the claim, so database clock skew cannot stretch the send.
      const claimStartedAt = now();
      const claimed = await client.rpc("integration_outbox_claim", { p_partner: partner, p_mode: transport.mode, p_lease: lease, p_lease_seconds: LEASE_SECONDS });
      if (claimed.error) throw new IntegrationOutboxError("INTEGRATION_OUTBOX_CLAIM_FAILED");
      const message = claimed.data as ClaimedMessage | null;
      if (!message) break;
      summary.claimed++;
      const status = await deliverOne(client, transport, message, lease, claimStartedAt, now, options.random);
      if (status === "LEASE_LOST" || status === "RESULT_NOT_SAVED") { summary.stopped = status; break; }
      if (status === "delivered") summary.delivered++;
      else if (status === "dead") summary.dead++;
      else summary.failed++;
    }
  }
  return summaries;
}

async function deliverOne(client: Client, transport: IntegrationTransport, message: ClaimedMessage, lease: string,
  claimStartedAt: number, now: () => number, random?: () => number): Promise<OutboxStatus | "LEASE_LOST" | "RESULT_NOT_SAVED"> {
  const started = now();
  const budget = LEASE_SECONDS * 1000 - LEASE_SAFETY_MS - (started - claimStartedAt);
  let result: TransportResult;
  if (!(budget > 0)) {
    // Too little lease left to send safely: give the attempt back as a retry without sending.
    result = { outcome: "retry", code: "DELIVERY_TIMEOUT" };
  } else {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<TransportResult>(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve({ outcome: "uncertain", code: "DELIVERY_TIMEOUT" }); }, budget);
    });
    try {
      result = await Promise.race([transport.deliver(envelopeOf(message), { signal: controller.signal, idempotencyKey: message.eventId }), deadline]);
    } catch {
      // A thrown transport error means the outcome is unknown: retry later with the same event ID.
      result = { outcome: "uncertain", code: "DELIVERY_UNCERTAIN" };
    } finally {
      clearTimeout(timer);
    }
  }
  const args = {
    p_id: message.id, p_lease: lease, p_transport: transport.name, p_outcome: result.outcome,
    p_error_code: result.outcome === "delivered" ? null : errorCode(result.code),
    p_partner_reference: result.outcome === "delivered" ? safeReference(result.reference) : null,
    p_retry_after_seconds: result.outcome === "retry" || result.outcome === "uncertain"
      ? retryDelaySeconds(message.attempt, result.retryAfterSeconds, random) : null,
    p_detail: logDetail(result),
    p_duration_ms: Math.min(600000, Math.max(0, now() - started)),
  };
  // Finishing is idempotent per lease, so a lost response can be retried safely.
  for (let attempt = 0; attempt < FINISH_TRIES; attempt++) {
    const finished = await client.rpc("integration_outbox_finish", args).then(value => value, () => null);
    if (!finished || finished.error) continue;
    const saved = finished.data as { saved: boolean; status?: OutboxStatus } | null;
    if (!saved?.saved) return "LEASE_LOST";
    return saved.status ?? "failed";
  }
  // The send may have succeeded. The lease will expire, the attempt will be logged
  // as unconfirmed and the message resent with the same event ID.
  return "RESULT_NOT_SAVED";
}
