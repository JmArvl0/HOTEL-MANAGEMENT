import { z } from "zod";

/**
 * Client-safe rules for the shared integration outbox (plan Task 31,
 * migration 20261221030000). The database is authoritative for state; these
 * pure helpers build the envelope, choose retry delays and redact what the
 * delivery log may keep, so they can be unit-tested without a database.
 */
export const INTEGRATION_PARTNERS = ["finance", "workforce", "fleet", "restaurant", "inventory", "facilities"] as const;
export type IntegrationPartner = (typeof INTEGRATION_PARTNERS)[number];

export const OUTBOX_STATUSES = ["pending", "delivering", "delivered", "failed", "dead"] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

/** Same patterns and limits as the table's check constraints. */
export const integrationEventSchema = z.object({
  partner: z.enum(INTEGRATION_PARTNERS),
  eventType: z.string().max(80).regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*){1,3}$/),
  schemaVersion: z.number().int().min(1).max(1000).default(1),
  source: z.object({
    table: z.string().regex(/^[a-z][a-z0-9_]{1,62}$/),
    id: z.string().min(1).max(200),
    version: z.number().int().min(1).default(1),
  }).strict(),
  orderingKey: z.string().min(1).max(200).nullable().default(null),
  occurredAt: z.string().datetime({ offset: true }),
  payload: z.record(z.string(), z.unknown()),
  eventId: z.string().uuid().optional(),
}).strict();
export type IntegrationEventInput = z.input<typeof integrationEventSchema>;
export type IntegrationEvent = z.output<typeof integrationEventSchema>;

/** The stable message every partner transport receives. */
export type IntegrationEnvelope = {
  eventId: string;
  partner: IntegrationPartner;
  eventType: string;
  schemaVersion: number;
  occurredAt: string;
  source: { table: string; id: string; version: number };
  orderingKey: string | null;
  attempt: number;
  payload: Record<string, unknown>;
};

/** A row returned by integration_outbox_claim. */
export type ClaimedMessage = IntegrationEnvelope & { id: string; maxAttempts: number };

export function envelopeOf(message: ClaimedMessage): IntegrationEnvelope {
  const { eventId, partner, eventType, schemaVersion, occurredAt, source, orderingKey, attempt, payload } = message;
  return { eventId, partner, eventType, schemaVersion, occurredAt, source, orderingKey, attempt, payload };
}

/** What a transport reports for one attempt. */
export type TransportResult =
  | { outcome: "delivered"; reference?: string | null; detail?: Record<string, unknown> }
  | { outcome: "retry"; code: string; retryAfterSeconds?: number | null; detail?: Record<string, unknown> }
  | { outcome: "rejected"; code: string; detail?: Record<string, unknown> };

export const RETRY_BASE_SECONDS = 30;
export const RETRY_MAX_SECONDS = 3600;
export const DEFAULT_MAX_ATTEMPTS = 8;

/**
 * Exponential backoff with full jitter in the upper half: attempt 1 waits
 * 15-30 s, attempt 2 30-60 s, ... capped at one hour. A partner's Retry-After
 * wins when it asks for longer, up to one day (the database clamps the same way).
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

/** Error codes are the only error text the log keeps: UPPER_SNAKE, at most 64 characters. */
export function errorCode(value: unknown, fallback = "DELIVERY_FAILED") {
  // Free text that may carry an email or phone number is never turned into a code.
  if (typeof value === "string" && (value.includes("@") || /\d[\d\s().-]{6,}\d/.test(value))) return fallback;
  const code = typeof value === "string" ? value.trim().toUpperCase().replace(/[^A-Z0-9_]+/g, "_").replace(/^_+|_+$/g, "") : "";
  return /^[A-Z][A-Z0-9_]{1,63}$/.test(code) ? code : fallback;
}

const SENSITIVE_KEY = /name|email|phone|mobile|address|contact|passport|identity|id_?image|photo|selfie|birth|token|secret|password|authorization|cookie|api_?key|credential|card|account_?number/i;
const EMAIL = /[^\s@",;<>()]+@[^\s@",;<>()]+\.[A-Za-z]{2,}/g;
const PHONE = /\+?\d[\d\s().-]{7,}\d/g;
const BEARER = /bearer\s+[\w.~+/=-]+/gi;

/**
 * Keep the delivery log free of personal data and credentials: sensitive keys
 * are replaced, emails, phone numbers and bearer tokens inside text are masked,
 * and depth, array length and string length are bounded.
 */
export function redactForLog(value: unknown, depth = 0): unknown {
  if (value === null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") {
    return value.replace(BEARER, "[redacted]").replace(EMAIL, "[redacted]").replace(PHONE, "[redacted]").slice(0, 200);
  }
  if (depth >= 4) return "[truncated]";
  if (Array.isArray(value)) return value.slice(0, 20).map(item => redactForLog(item, depth + 1));
  if (typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).slice(0, 30).map(([key, item]) =>
      [key, SENSITIVE_KEY.test(key) ? "[redacted]" : redactForLog(item, depth + 1)]));
  }
  return undefined;
}

/** Redacted detail that also fits the log's 4 KB column limit. */
export function logDetail(detail: Record<string, unknown> | undefined): Record<string, unknown> {
  const safe = redactForLog(detail ?? {}) as Record<string, unknown>;
  return JSON.stringify(safe).length <= 3500 ? safe : { truncated: true };
}
