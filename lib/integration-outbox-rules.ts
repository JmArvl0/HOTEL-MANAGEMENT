import { z } from "zod";

/**
 * Client-safe rules for the shared integration outbox (plan Tasks 31 and 34,
 * migrations 20261221030000 and 20261221040000). The database is authoritative for state; these
 * pure helpers mirror its limits in UTF-8 bytes, choose retry delays, define
 * the receiver's deduplication identity and keep logs to an allowlist.
 */
export const INTEGRATION_PARTNERS = ["finance", "workforce", "fleet", "restaurant", "inventory", "facilities"] as const;
export type IntegrationPartner = (typeof INTEGRATION_PARTNERS)[number];

export const OUTBOX_STATUSES = ["pending", "delivering", "delivered", "failed", "dead", "superseded", "skipped", "withdrawn"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/** 'live' messages are real; 'mock' rows exist only when enqueued as such, for mock transports. */
export const DELIVERY_MODES = ["live", "mock"] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const PAYLOAD_MAX_BYTES = 1_048_576;
const encoder = new TextEncoder();
export const utf8Bytes = (value: string) => encoder.encode(value).length;
const withinBytes = (max: number) => (value: string) => utf8Bytes(value) <= max;

/**
 * Byte length of `value` as PostgreSQL prints jsonb (`payload::text`), which
 * the table's size check measures: jsonb adds a space after every `:` and `,`.
 */
export function jsonbTextBytes(value: unknown): number {
  if (value === null || typeof value !== "object") return utf8Bytes(JSON.stringify(value) ?? "null");
  if (Array.isArray(value)) {
    return 2 + value.reduce<number>((sum, item, i) => sum + jsonbTextBytes(item === undefined ? null : item) + (i ? 2 : 0), 0);
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(([, item]) => item !== undefined);
  return 2 + entries.reduce((sum, [key, item], i) => sum + utf8Bytes(JSON.stringify(key)) + 2 + jsonbTextBytes(item) + (i ? 2 : 0), 0);
}

/** Same patterns and byte limits as the table's check constraints. */
export const integrationEventSchema = z.object({
  partner: z.enum(INTEGRATION_PARTNERS),
  eventType: z.string().max(80).regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,3}$/),
  schemaVersion: z.number().int().min(1).max(1000).default(1),
  source: z.object({
    table: z.string().regex(/^[a-z][a-z0-9_]{1,62}$/),
    id: z.string().min(1).refine(withinBytes(200), "at most 200 bytes"),
    version: z.number().int().min(1).default(1),
  }).strict(),
  orderingKey: z.string().min(1).refine(withinBytes(200), "at most 200 bytes").nullable().default(null),
  occurredAt: z.string().datetime({ offset: true }),
  payload: z.record(z.string(), z.unknown()).refine(value => jsonbTextBytes(value) <= PAYLOAD_MAX_BYTES, "payload over 1 MB"),
  eventId: z.string().uuid().optional(),
  deliveryMode: z.enum(DELIVERY_MODES).default("live"),
}).strict();
export type IntegrationEventInput = z.input<typeof integrationEventSchema>;

/** The stable message every partner transport receives. */
export type IntegrationEnvelope = {
  eventId: string;
  partner: IntegrationPartner;
  eventType: string;
  schemaVersion: number;
  occurredAt: string;
  source: { table: string; id: string; version: number };
  orderingKey: string | null;
  /** Retry metadata: changes on every attempt and is never part of the operation identity. */
  attempt: number;
  payload: Record<string, unknown>;
};

/** A row returned by integration_outbox_claim. */
export type ClaimedMessage = IntegrationEnvelope & { id: string; maxAttempts: number; leaseUntil: string };

export function envelopeOf(message: ClaimedMessage): IntegrationEnvelope {
  const { eventId, partner, eventType, schemaVersion, occurredAt, source, orderingKey, attempt, payload } = message;
  return { eventId, partner, eventType, schemaVersion, occurredAt, source, orderingKey, attempt, payload };
}

const stable = (value: unknown): string => Array.isArray(value) ? `[${value.map(stable).join(",")}]`
  : value && typeof value === "object"
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable((value as Record<string, unknown>)[key])}`).join(",")}}`
    : JSON.stringify(value ?? null);

/**
 * What a receiver compares when the same `eventId` arrives again: everything
 * except retry metadata. Same event ID and fingerprint is a replay (return the
 * original result); same event ID with a different fingerprint is a conflict.
 */
export function operationFingerprint(envelope: IntegrationEnvelope): string {
  const { attempt: _attempt, ...operation } = envelope;
  void _attempt;
  return stable(operation);
}

/** Error codes the log may keep (same list as integration_error_code_allowed). */
export const DELIVERY_ERROR_CODES = [
  "DELIVERY_FAILED", "DELIVERY_UNCERTAIN", "DELIVERY_TIMEOUT", "DELIVERY_UNCONFIRMED", "PARTNER_UNAVAILABLE",
  "RATE_LIMITED", "AUTH_FAILED", "SCOPE_FORBIDDEN", "SCHEMA_REJECTED", "MAPPING_MISSING", "STATE_CONFLICT",
  "IDEMPOTENCY_CONFLICT", "REFERENCE_NOT_SAFE",
] as const;
export type DeliveryErrorCode = (typeof DELIVERY_ERROR_CODES)[number];

/** Anything not on the list, including partner free text, becomes DELIVERY_FAILED. */
export function errorCode(value: unknown): DeliveryErrorCode {
  return (DELIVERY_ERROR_CODES as readonly unknown[]).includes(value) ? value as DeliveryErrorCode : "DELIVERY_FAILED";
}

/** What a transport reports for one attempt. `uncertain`: it may have been sent; the result is unknown. */
export type TransportResult =
  | { outcome: "delivered"; reference?: string | null; httpStatus?: number }
  | { outcome: "retry" | "uncertain"; code: DeliveryErrorCode | string; retryAfterSeconds?: number | null; httpStatus?: number }
  | { outcome: "rejected"; code: DeliveryErrorCode | string; httpStatus?: number };

/** Partner references are identifiers only (same rule as integration_reference_safe). */
export function safeReference(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(value) && !/(^|[^A-Za-z0-9])[0-9]{10,}([^A-Za-z0-9]|$)/.test(value) ? value : null;
}

/** The only detail the delivery log keeps: an HTTP status and a Retry-After, as bounded integers. */
export function logDetail(result: TransportResult): { httpStatus?: number; retryAfterSeconds?: number } {
  const detail: { httpStatus?: number; retryAfterSeconds?: number } = {};
  if (Number.isInteger(result.httpStatus) && result.httpStatus! >= 100 && result.httpStatus! <= 599) detail.httpStatus = result.httpStatus;
  const retryAfter = "retryAfterSeconds" in result ? result.retryAfterSeconds : null;
  if (Number.isInteger(retryAfter) && retryAfter! >= 0 && retryAfter! <= 86400) detail.retryAfterSeconds = retryAfter!;
  return detail;
}

export const RETRY_BASE_SECONDS = 30;
export const RETRY_MAX_SECONDS = 3600;

/**
 * Exponential backoff with jitter in the upper half: attempt 1 waits 15-30 s,
 * attempt 2 30-60 s, ... capped at one hour. A partner's Retry-After wins when
 * it asks for longer, up to one day (the database clamps the same way).
 */
export function retryDelaySeconds(attempt: number, retryAfterSeconds?: number | null, random: () => number = Math.random) {
  const ceiling = Math.min(RETRY_MAX_SECONDS, RETRY_BASE_SECONDS * 2 ** Math.max(0, Math.min(attempt, 20) - 1));
  const backoff = Math.max(1, Math.round(ceiling / 2 + (ceiling / 2) * random()));
  const asked = retryAfterSeconds && Number.isFinite(retryAfterSeconds) ? Math.min(86400, Math.ceil(retryAfterSeconds)) : 0;
  return Math.max(backoff, asked);
}

/** Mirrors integration_outbox_finish: the status a finished attempt leaves. */
export function statusAfter(outcome: TransportResult["outcome"], attempt: number, maxAttempts: number): OutboxStatus {
  if (outcome === "delivered") return "delivered";
  if (outcome === "rejected" || attempt >= maxAttempts) return "dead";
  return "failed";
}

/**
 * What the Owner or Admin decides for a parked message (integration_outbox_review).
 * `expectedAttempts` is the count on their screen, so an old screen is refused.
 */
export const reviewSchema = z.object({
  action: z.enum(["retry", "skip"]),
  reason: z.string().trim().min(3).max(500),
  expectedAttempts: z.number().int().min(0).max(100),
  idempotencyKey: z.string().uuid(),
}).strict();
export type ReviewAction = z.infer<typeof reviewSchema>["action"];

/** The database refuses the same cases: INTEGRATION_OUTBOX_FINANCE_SKIP_BLOCKED and INTEGRATION_OUTBOX_ATTEMPT_LIMIT. */
export const canSkipPartner = (partner: string) => partner !== "finance";
export const canRetryAgain = (attempts: number) => attempts < 100;

/** integration_outbox_overview, for one delivery mode. Never contains a payload. */
export type OutboxOverview = {
  partners: {
    partner: IntegrationPartner;
    counts: Partial<Record<OutboxStatus, number>>;
    last: { eventType: string; status: OutboxStatus; createdAt: string };
  }[];
  /** The oldest 100. */
  parked: ParkedMessage[];
};
export type ParkedMessage = {
  id: string; eventId: string; partner: IntegrationPartner; eventType: string;
  source: { table: string; id: string; version: number };
  attempts: number; maxAttempts: number; lastError: string | null; parkedAt: string; heldBack: number;
  /** Newest first, up to 20. */
  history: { attempt: number; outcome: TransportResult["outcome"] | "unconfirmed"; errorCode: string | null; finishedAt: string }[];
};

export function countStatus(overview: OutboxOverview, status: OutboxStatus): number {
  return overview.partners.reduce((sum, partner) => sum + (partner.counts[status] ?? 0), 0);
}

export const PARTNER_LABELS: Record<IntegrationPartner, string> = {
  finance: "Finance", workforce: "Workforce", fleet: "Fleet", restaurant: "Restaurant", inventory: "Inventory", facilities: "Facilities",
};

export const STATUS_LABELS: Record<OutboxStatus, string> = {
  pending: "Waiting", delivering: "Sending", delivered: "Delivered", failed: "Trying again", dead: "Needs review",
  superseded: "Replaced by a newer version", skipped: "Skipped",
  withdrawn: "Not sent, already answered",
};

/** The last problem in plain words. Unknown codes never reach the screen as codes. */
const PROBLEMS: Record<DeliveryErrorCode, string> = {
  DELIVERY_FAILED: "The message could not be delivered.",
  DELIVERY_UNCERTAIN: "We don't know if the partner received it.",
  DELIVERY_TIMEOUT: "The partner took too long to answer. It may have received the message.",
  DELIVERY_UNCONFIRMED: "Sending stopped before a result was saved. The partner may have received the message.",
  PARTNER_UNAVAILABLE: "The partner's system was not available.",
  RATE_LIMITED: "The partner asked us to slow down.",
  AUTH_FAILED: "The partner did not accept our sign-in.",
  SCOPE_FORBIDDEN: "The partner does not allow us to send this message.",
  SCHEMA_REJECTED: "The partner did not accept the message format.",
  MAPPING_MISSING: "The partner is missing a matching code or record.",
  STATE_CONFLICT: "The partner's record is in a state that blocks this message.",
  IDEMPOTENCY_CONFLICT: "The partner already has a different message with the same ID.",
  REFERENCE_NOT_SAFE: "The partner's reference could not be saved.",
};
export const problemText = (code: string | null) => PROBLEMS[errorCode(code)];

/** "trip.booked" reads as "Trip booked" and "finance_handoff.cash_shift" as "Cash shift". */
export function readableName(value: string): string {
  const words = value.replace(/^[a-z]+_handoff\./, "").replace(/[._]/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
