import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockTransport, enqueueIntegrationEvent, IntegrationOutboxError, mockTransports, outboxWorkerMode, runIntegrationOutboxWorker,
  type IntegrationTransport,
} from "@/lib/integration-outbox";
import {
  errorCode, jsonbTextBytes, logDetail, operationFingerprint, retryDelaySeconds, safeReference, statusAfter, utf8Bytes,
  type ClaimedMessage, type IntegrationEnvelope, type OutboxStatus,
} from "@/lib/integration-outbox-rules";

/**
 * In-memory stand-in for the outbox RPCs in migration 20261221030000. It
 * follows the SQL rules (natural-key idempotency, late versions superseded,
 * mode-separated single claims, lease expiry logged as unconfirmed and audited
 * when parked, idempotent finish per lease, mock/live refusal) so the worker's
 * contract can be tested without a database. The SQL itself is exercised by
 * scripts/integration-outbox-db-test.mjs.
 */
type Row = Omit<ClaimedMessage, "leaseUntil"> & {
  mode: "live" | "mock"; status: OutboxStatus; leaseId: string | null; leaseExpires: number;
  nextAttemptAt: number; lastError: string | null; reference: string | null; seq: number;
};
type Attempt = { id: string; attempt: number; lease: string; outcome: string; status: OutboxStatus; code: string | null; reference: string | null; detail: unknown; transport: string };
function fakeOutbox() {
  const rows: Row[] = [];
  const attempts: Attempt[] = [];
  const audits: { action: string; id: string }[] = [];
  const failures = { finish: 0 };
  let seq = 0;
  let now = 0;
  const key = (r: { partner: string; eventType: string; source: { table: string; id: string; version: number } }) =>
    [r.partner, r.eventType, r.source.table, r.source.id, r.source.version].join("|");
  const fail = (message: string) => ({ data: null, error: { message } });
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "integration_outbox_enqueue") {
      const candidate = {
        partner: args.p_partner as Row["partner"], eventType: args.p_event_type as string, schemaVersion: args.p_schema_version as number,
        source: { table: args.p_source_table as string, id: args.p_source_id as string, version: args.p_source_version as number },
        orderingKey: args.p_ordering_key as string | null, occurredAt: args.p_occurred_at as string,
        payload: args.p_payload as Record<string, unknown>, mode: args.p_delivery_mode as Row["mode"],
      };
      const existing = rows.find(r => key(r) === key(candidate));
      if (existing) {
        if (JSON.stringify(existing.payload) !== JSON.stringify(candidate.payload) || existing.mode !== candidate.mode) return fail("INTEGRATION_OUTBOX_CONFLICT");
        return { data: { id: existing.id, eventId: existing.eventId, status: existing.status, replayed: true }, error: null };
      }
      const late = candidate.orderingKey !== null && rows.some(r => r.partner === candidate.partner && r.orderingKey === candidate.orderingKey
        && r.source.version > candidate.source.version && r.status !== "superseded");
      seq++;
      const row: Row = { ...candidate, id: `m${seq}`, eventId: (args.p_event_id as string) ?? `aaaaaaaa-0000-4000-8000-${String(seq).padStart(12, "0")}`,
        attempt: 0, maxAttempts: 3, status: late ? "superseded" : "pending", leaseId: null, leaseExpires: 0, nextAttemptAt: now,
        lastError: late ? "STALE_VERSION" : null, reference: null, seq };
      rows.push(row);
      return { data: { id: row.id, eventId: row.eventId, status: row.status, replayed: false }, error: null };
    }
    if (name === "integration_outbox_claim") {
      for (const r of rows.filter(x => x.partner === args.p_partner && x.status === "delivering" && x.leaseExpires <= now)) {
        const status = r.attempt >= r.maxAttempts ? "dead" : "failed";
        attempts.push({ id: r.id, attempt: r.attempt, lease: r.leaseId!, outcome: "unconfirmed", status, code: "DELIVERY_UNCONFIRMED", reference: null, detail: {}, transport: "unknown" });
        if (status === "dead") audits.push({ action: "integration_message_parked", id: r.id });
        Object.assign(r, { status, leaseId: null, lastError: "DELIVERY_UNCONFIRMED", nextAttemptAt: now });
      }
      const next = rows.filter(r => r.partner === args.p_partner && r.mode === args.p_mode && ["pending", "failed"].includes(r.status) && r.nextAttemptAt <= now
        && (!r.orderingKey || !rows.some(e => e.partner === r.partner && e.orderingKey === r.orderingKey && !["delivered", "superseded"].includes(e.status)
          && (e.source.version < r.source.version || (e.source.version === r.source.version && e.seq < r.seq)))))
        .sort((a, b) => a.nextAttemptAt - b.nextAttemptAt || a.seq - b.seq)[0];
      if (!next) return { data: null, error: null };
      Object.assign(next, { status: "delivering", attempt: next.attempt + 1, leaseId: args.p_lease, leaseExpires: now + (args.p_lease_seconds as number), lastError: null });
      const { id, eventId, partner, eventType, schemaVersion, occurredAt, source, orderingKey, attempt, maxAttempts, payload } = next;
      return { data: structuredClone({ id, eventId, partner, eventType, schemaVersion, occurredAt, source, orderingKey, attempt, maxAttempts, payload,
        leaseUntil: new Date(Date.now() + 60_000).toISOString() }), error: null };
    }
    if (name === "integration_outbox_finish") {
      if (failures.finish > 0) { failures.finish--; return fail("connection reset"); }
      const previous = attempts.find(a => a.lease === args.p_lease);
      if (previous) {
        if (previous.outcome === "unconfirmed") return { data: { id: args.p_id, saved: false }, error: null };
        return { data: { id: args.p_id, saved: true, replayed: true, status: previous.status }, error: null };
      }
      const r = rows.find(x => x.id === args.p_id);
      if (!r || r.status !== "delivering" || r.leaseId !== args.p_lease) return { data: { id: args.p_id, saved: false }, error: null };
      if ((r.mode === "mock") !== String(args.p_transport).startsWith("mock-")) return fail("INTEGRATION_TRANSPORT_MODE_MISMATCH");
      const status = statusAfter(args.p_outcome as "delivered", r.attempt, r.maxAttempts);
      const reference = safeReference(args.p_partner_reference);
      Object.assign(r, { status, leaseId: null, lastError: status === "delivered" ? null : args.p_error_code, reference: reference ?? r.reference,
        nextAttemptAt: status === "failed" ? now + (args.p_retry_after_seconds as number) : r.nextAttemptAt });
      attempts.push({ id: r.id, attempt: r.attempt, lease: args.p_lease as string, outcome: args.p_outcome as string, status,
        code: args.p_error_code as string | null, reference, detail: args.p_detail, transport: args.p_transport as string });
      if (status === "dead") audits.push({ action: "integration_message_parked", id: r.id });
      return { data: { id: r.id, saved: true, replayed: false, status, attempt: r.attempt }, error: null };
    }
    throw new Error(`unexpected rpc ${name}`);
  });
  return { rows, attempts, audits, failures, client: { rpc } as never, rpc, advance: (seconds: number) => { now += seconds; } };
}

const event = (overrides: Record<string, unknown> = {}) => ({
  partner: "finance" as const, eventType: "finance_handoff.refund_request", deliveryMode: "mock" as const,
  source: { table: "finance_handoffs", id: "h-1" }, occurredAt: "2026-12-21T01:00:00+08:00",
  payload: { amountMinor: 150000, currency: "PHP" }, ...overrides,
});
const fetchSpy = vi.fn();
const claims = (box: ReturnType<typeof fakeOutbox>) => box.rpc.mock.calls.filter(([name]) => name === "integration_outbox_claim");

beforeEach(() => {
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => vi.unstubAllGlobals());

describe("enqueue", () => {
  it("saves one message per source event, replays the original on retry, and defaults to a real message", async () => {
    const box = fakeOutbox();
    const first = await enqueueIntegrationEvent(box.client, event());
    expect(await enqueueIntegrationEvent(box.client, event())).toEqual({ ...first, replayed: true });
    expect(box.rows).toHaveLength(1);
    await enqueueIntegrationEvent(box.client, event({ deliveryMode: undefined, source: { table: "finance_handoffs", id: "h-2" } }));
    expect(box.rpc).toHaveBeenLastCalledWith("integration_outbox_enqueue", expect.objectContaining({ p_delivery_mode: "live", p_source_version: 1 }));
  });

  it("reports changed content under the same identity as a conflict", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    await expect(enqueueIntegrationEvent(box.client, event({ payload: { amountMinor: 1 } }))).rejects.toMatchObject({ code: "INTEGRATION_OUTBOX_CONFLICT" });
    expect(box.rows).toHaveLength(1);
  });

  it("rejects an invalid envelope before reaching the database", async () => {
    const box = fakeOutbox();
    for (const bad of [event({ partner: "bank" }), event({ eventType: "Refund Ready" }), event({ occurredAt: "yesterday" }), event({ extra: true }), event({ deliveryMode: "http" })]) {
      await expect(enqueueIntegrationEvent(box.client, bad as never)).rejects.toBeInstanceOf(IntegrationOutboxError);
    }
    expect(box.rpc).not.toHaveBeenCalled();
  });

  it("M4: measures limits in UTF-8 bytes like PostgreSQL, not JavaScript string length", async () => {
    const box = fakeOutbox();
    const source = (id: string) => event({ source: { table: "finance_handoffs", id } });
    await expect(enqueueIntegrationEvent(box.client, source("ñ".repeat(101)))).rejects.toMatchObject({ code: "INTEGRATION_OUTBOX_INVALID" });
    await expect(enqueueIntegrationEvent(box.client, source("😀".repeat(51)))).rejects.toMatchObject({ code: "INTEGRATION_OUTBOX_INVALID" });
    await expect(enqueueIntegrationEvent(box.client, event({ orderingKey: "é".repeat(101) }))).rejects.toMatchObject({ code: "INTEGRATION_OUTBOX_INVALID" });
    expect((await enqueueIntegrationEvent(box.client, source("ñ".repeat(100)))).replayed).toBe(false);
    // 600,000 two-byte characters: 600 kB as JS length, 1.2 MB as stored.
    await expect(enqueueIntegrationEvent(box.client, event({ payload: { note: "é".repeat(600_000) } }))).rejects.toMatchObject({ code: "INTEGRATION_OUTBOX_INVALID" });
    expect(box.rpc).toHaveBeenCalledTimes(1);
  });

  it("M4: sizes a payload exactly as PostgreSQL prints jsonb", () => {
    // Output of select '<value>'::jsonb::text on PostgreSQL 18.
    const printed = '{"a": "q\\"\\\\u", "b": [1, 2, {"x": "ñé😀"}], "c": null, "d": true, "e": 1.5}';
    expect(utf8Bytes(printed)).toBe(79);
    expect(jsonbTextBytes({ b: [1, 2, { x: "ñé😀" }], a: 'q"\\u', c: null, d: true, e: 1.5 })).toBe(79);
    expect(jsonbTextBytes({})).toBe(2);
    expect(jsonbTextBytes({ a: undefined, b: [] })).toBe(utf8Bytes('{"b": []}'));
  });
});

describe("H1: a mock worker cannot finalize real messages", () => {
  it("claims only mock rows, so a real Finance message stays pending and unsent", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event({ deliveryMode: "live" }));
    const finance = createMockTransport("finance");
    expect((await runIntegrationOutboxWorker(box.client, { finance }))[0]).toMatchObject({ claimed: 0, delivered: 0 });
    expect(claims(box)[0][1]).toMatchObject({ p_partner: "finance", p_mode: "mock" });
    expect(box.rows[0]).toMatchObject({ status: "pending", attempt: 0 });
    expect(finance.received).toEqual([]);
  });

  it("the database refuses a mock finish on a real message even if one were claimed", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event({ deliveryMode: "live" }));
    const realLooking: IntegrationTransport = { name: "live-finance", mode: "live", deliver: async () => ({ outcome: "delivered" }) };
    await runIntegrationOutboxWorker(box.client, { finance: { ...realLooking, name: "mock-finance" } });
    expect(box.rows[0].status).toBe("delivering");
    expect(box.attempts).toEqual([]);
  });

  it("every shipped transport is a mock", () => {
    for (const transport of Object.values(mockTransports())) expect(transport).toMatchObject({ mode: "mock", name: expect.stringMatching(/^mock-/) });
  });
});

describe("delivery worker", () => {
  it("delivers the stable envelope once with the event ID as idempotency key", async () => {
    const box = fakeOutbox();
    const { eventId } = await enqueueIntegrationEvent(box.client, event());
    const finance = createMockTransport("finance");
    const deliver = vi.spyOn(finance, "deliver");
    expect((await runIntegrationOutboxWorker(box.client, { finance }))[0]).toMatchObject({ claimed: 1, delivered: 1, stopped: null });
    expect(finance.received).toEqual([{
      eventId, partner: "finance", eventType: "finance_handoff.refund_request", schemaVersion: 1,
      occurredAt: "2026-12-21T01:00:00+08:00", source: { table: "finance_handoffs", id: "h-1", version: 1 },
      orderingKey: null, attempt: 1, payload: { amountMinor: 150000, currency: "PHP" },
    }]);
    expect(deliver.mock.calls[0][1].idempotencyKey).toBe(eventId);
    expect(box.attempts[0]).toMatchObject({ outcome: "delivered", status: "delivered", transport: "mock-finance", reference: `mock-${eventId.replaceAll("-", "")}` });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("H2: claims one message right before each send, with a fresh lease, up to the limit", async () => {
    const box = fakeOutbox();
    for (const id of ["a", "b", "c"]) await enqueueIntegrationEvent(box.client, event({ source: { table: "finance_handoffs", id } }));
    const finance = createMockTransport("finance");
    finance.deliver = vi.fn(async (envelope, context) => {
      // Only the message being sent is leased; the others are untouched.
      expect(box.rows.filter(r => r.status === "delivering").map(r => r.eventId)).toEqual([envelope.eventId]);
      return createMockTransport("finance").deliver(envelope, context);
    });
    expect((await runIntegrationOutboxWorker(box.client, { finance }, { limit: 2 }))[0]).toMatchObject({ claimed: 2, delivered: 2 });
    expect(box.rows.map(r => r.attempt)).toEqual([1, 1, 0]);
    expect(new Set(claims(box).map(([, args]) => args.p_lease)).size).toBe(2);
  });

  it("H2: bounds a send by the lease, aborts it, and records an uncertain timeout", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    let signal: AbortSignal | undefined;
    const slow: IntegrationTransport = { name: "mock-finance", mode: "mock", deliver: (_envelope, context) => {
      signal = context.signal;
      return new Promise(() => undefined);
    } };
    const clock = [0, 44_980]; // claim at 0 ms, send starts 44.98 s later: 20 ms of lease budget left
    const [summary] = await runIntegrationOutboxWorker(box.client, { finance: slow }, { limit: 1, now: () => clock.shift() ?? 45_000 });
    expect(summary).toMatchObject({ claimed: 1, failed: 1 });
    expect(signal?.aborted).toBe(true);
    expect(box.attempts[0]).toMatchObject({ outcome: "uncertain", code: "DELIVERY_TIMEOUT", status: "failed" });
  });

  it("H2: stops the pass when it has lost the lease", async () => {
    const box = fakeOutbox();
    for (const id of ["a", "b"]) await enqueueIntegrationEvent(box.client, event({ source: { table: "finance_handoffs", id } }));
    const finance = createMockTransport("finance");
    const deliver = finance.deliver;
    finance.deliver = async (envelope, context) => {
      box.rows.find(r => r.eventId === envelope.eventId)!.leaseId = "taken-over";
      return deliver(envelope, context);
    };
    const [summary] = await runIntegrationOutboxWorker(box.client, { finance });
    expect(summary).toMatchObject({ claimed: 1, delivered: 0, stopped: "LEASE_LOST" });
    expect(claims(box)).toHaveLength(1);
    expect(box.rows[1].attempt).toBe(0);
  });

  it("H3: retries a lost result save with the same lease, recording one attempt", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    box.failures.finish = 2;
    const finance = createMockTransport("finance");
    expect((await runIntegrationOutboxWorker(box.client, { finance }))[0]).toMatchObject({ delivered: 1, stopped: null });
    const finishes = box.rpc.mock.calls.filter(([name]) => name === "integration_outbox_finish");
    expect(finishes).toHaveLength(3);
    expect(new Set(finishes.map(([, args]) => args.p_lease)).size).toBe(1);
    expect(box.attempts).toHaveLength(1);
  });

  it("H3: when the result cannot be saved it stops, spends no attempts on unsent rows, and the resend is deduplicated", async () => {
    const box = fakeOutbox();
    const first = await enqueueIntegrationEvent(box.client, event());
    await enqueueIntegrationEvent(box.client, event({ source: { table: "finance_handoffs", id: "h-2" } }));
    box.failures.finish = 3;
    const receiver = createMockTransport("finance");
    expect((await runIntegrationOutboxWorker(box.client, { finance: receiver }))[0]).toMatchObject({ claimed: 1, stopped: "RESULT_NOT_SAVED" });
    expect(receiver.effects).toBe(1);
    expect(box.rows.map(r => [r.status, r.attempt])).toEqual([["delivering", 1], ["pending", 0]]);

    box.advance(61); // the lease expires: logged as unconfirmed, then resent with the same event ID
    const [summary] = await runIntegrationOutboxWorker(box.client, { finance: receiver });
    expect(summary).toMatchObject({ delivered: 2, stopped: null });
    expect(receiver.received.filter(e => e.eventId === first.eventId).map(e => e.attempt)).toEqual([1, 2]);
    expect(receiver.effects).toBe(2); // one per message: the resend of the first had no second effect
    expect(box.attempts.filter(a => a.id === box.rows[0].id).map(a => [a.attempt, a.outcome, a.status])).toEqual([
      [1, "unconfirmed", "failed"], [2, "delivered", "delivered"],
    ]);
    expect(box.rows[0].reference).toBe(`mock-${first.eventId.replaceAll("-", "")}`);
  });

  it("H3: a receiver deduplicates by event ID while retry metadata changes, and refuses changed content", async () => {
    const receiver = createMockTransport("finance");
    const envelope: IntegrationEnvelope = { eventId: "11111111-1111-4111-8111-111111111111", partner: "finance", eventType: "finance_handoff.cash_shift",
      schemaVersion: 1, occurredAt: "2026-12-21T00:00:00Z", source: { table: "finance_handoffs", id: "h", version: 1 }, orderingKey: null, attempt: 1, payload: { amountMinor: 5 } };
    const context = { signal: new AbortController().signal, idempotencyKey: envelope.eventId };
    const first = await receiver.deliver(envelope, context);
    const retried = await receiver.deliver({ ...envelope, attempt: 7, payload: { amountMinor: 5 } }, context);
    expect(retried).toEqual(first);
    expect(receiver.effects).toBe(1);
    expect(operationFingerprint({ ...envelope, attempt: 9 })).toBe(operationFingerprint(envelope));
    expect(await receiver.deliver({ ...envelope, payload: { amountMinor: 6 } }, context)).toMatchObject({ outcome: "rejected", code: "IDEMPOTENCY_CONFLICT" });
    expect(receiver.effects).toBe(1);
  });

  it("retries a temporary failure after backoff, then parks it at the attempt limit", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    const retry = { outcome: "retry" as const, code: "PARTNER_UNAVAILABLE", httpStatus: 503 };
    const finance = createMockTransport("finance", [retry, retry, retry]);
    expect((await runIntegrationOutboxWorker(box.client, { finance }, { random: () => 0 }))[0].failed).toBe(1);
    expect((await runIntegrationOutboxWorker(box.client, { finance }))[0].claimed).toBe(0);
    box.advance(15);
    await runIntegrationOutboxWorker(box.client, { finance }, { random: () => 0 });
    box.advance(30);
    expect((await runIntegrationOutboxWorker(box.client, { finance }))[0].dead).toBe(1);
    expect(box.attempts.map(a => [a.attempt, a.status, a.code])).toEqual([
      [1, "failed", "PARTNER_UNAVAILABLE"], [2, "failed", "PARTNER_UNAVAILABLE"], [3, "dead", "PARTNER_UNAVAILABLE"],
    ]);
    expect(box.audits).toEqual([{ action: "integration_message_parked", id: box.rows[0].id }]);
  });

  it("M3: a final lease expiry parks the message and audits it", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    box.rows[0].maxAttempts = 1;
    box.failures.finish = 3;
    await runIntegrationOutboxWorker(box.client, mockTransports());
    box.advance(61);
    expect((await runIntegrationOutboxWorker(box.client, mockTransports()))[0].claimed).toBe(0);
    expect(box.rows[0].status).toBe("dead");
    expect(box.attempts).toEqual([expect.objectContaining({ outcome: "unconfirmed", status: "dead", code: "DELIVERY_UNCONFIRMED" })]);
    expect(box.audits).toEqual([{ action: "integration_message_parked", id: box.rows[0].id }]);
  });

  it("M1: an ordering key is released one message at a time; a late older version is superseded, never sent", async () => {
    const box = fakeOutbox();
    const trip = (id: string, version: number) => event({ partner: "fleet", eventType: "transport.status_changed",
      source: { table: "transportation_requests", id, version }, orderingKey: `transport:${id}` });
    await enqueueIntegrationEvent(box.client, trip("t-1", 1));
    await enqueueIntegrationEvent(box.client, trip("t-1", 2));
    await enqueueIntegrationEvent(box.client, trip("t-2", 1));
    const fleet = createMockTransport("fleet", [{ outcome: "retry", code: "PARTNER_UNAVAILABLE" }]);
    await runIntegrationOutboxWorker(box.client, { fleet }); // t-1@1 fails; t-1@2 must wait behind it
    expect(fleet.received.map(e => `${e.source.id}@${e.source.version}`)).toEqual(["t-1@1", "t-2@1"]);
    box.advance(60);
    await runIntegrationOutboxWorker(box.client, { fleet });
    expect(fleet.received.map(e => `${e.source.id}@${e.source.version}`)).toEqual(["t-1@1", "t-2@1", "t-1@1", "t-1@2"]);
    // A message for version 1 of t-1 that arrives after version 2 was queued is stale.
    const late = await enqueueIntegrationEvent(box.client, event({ partner: "fleet", eventType: "transport.status_corrected",
      source: { table: "transportation_requests", id: "t-1", version: 1 }, orderingKey: "transport:t-1" }));
    expect(late.status).toBe("superseded");
    await runIntegrationOutboxWorker(box.client, { fleet });
    expect(fleet.received).toHaveLength(4);
  });

  it("claims only for partners with a transport and stops with a coded error when the claim fails", async () => {
    const box = fakeOutbox();
    expect(await runIntegrationOutboxWorker(box.client, {})).toEqual([]);
    expect(box.rpc).not.toHaveBeenCalled();
    const client = { rpc: vi.fn(async () => ({ data: null, error: { message: "boom" } })) } as never;
    await expect(runIntegrationOutboxWorker(client, mockTransports())).rejects.toMatchObject({ code: "INTEGRATION_OUTBOX_CLAIM_FAILED" });
  });
});

describe("M5: the delivery log keeps an allowlist only", () => {
  it("keeps known error codes and turns any other text into DELIVERY_FAILED", () => {
    expect(errorCode("RATE_LIMITED")).toBe("RATE_LIMITED");
    for (const text of ["partner unavailable", "Juan Dela Cruz not found", "guest@example.com", "PARTNER_SAID_JUAN", "", 503, null]) {
      expect(errorCode(text)).toBe("DELIVERY_FAILED");
    }
  });

  it("keeps only an HTTP status and Retry-After as integers", () => {
    expect(logDetail({ outcome: "retry", code: "RATE_LIMITED", httpStatus: 429, retryAfterSeconds: 120 })).toEqual({ httpStatus: 429, retryAfterSeconds: 120 });
    const leaky = { outcome: "rejected", code: "SCHEMA_REJECTED", httpStatus: 4220, message: "guest Juan, +63 917 000 0000", guestName: "Juan", body: { email: "a@b.co" } };
    expect(logDetail(leaky as never)).toEqual({});
  });

  it("stores partner references only when they are plain identifiers", () => {
    for (const ok of ["FIN-2026-000123", "mock-1234abcd5678", "JRN:42.7"]) expect(safeReference(ok)).toBe(ok);
    for (const bad of ["juan@example.com", "Juan Dela Cruz", "+639170000000", "09170000000", "ref 09170000000", "x".repeat(101), "", 7]) {
      expect(safeReference(bad)).toBeNull();
    }
  });

  it("the worker never forwards partner text, names or unsafe references to the log", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    await enqueueIntegrationEvent(box.client, event({ source: { table: "finance_handoffs", id: "h-2" } }));
    const finance = createMockTransport("finance", [
      { outcome: "rejected", code: "Guest Juan Dela Cruz (juan@example.com) unknown", httpStatus: 422 },
      { outcome: "delivered", reference: "Juan Dela Cruz +639170000000" },
    ]);
    await runIntegrationOutboxWorker(box.client, { finance });
    const finishes = box.rpc.mock.calls.filter(([name]) => name === "integration_outbox_finish").map(([, args]) => args);
    expect(finishes.map(args => [args.p_error_code, args.p_partner_reference, args.p_detail])).toEqual([
      ["DELIVERY_FAILED", null, { httpStatus: 422 }], [null, null, {}],
    ]);
    expect(JSON.stringify(box.attempts)).not.toMatch(/Juan|example\.com|9170000000/);
  });
});

describe("rules", () => {
  it("backs off exponentially with jitter, capped, and honours a longer Retry-After", () => {
    expect([1, 2, 3, 8, 20].map(n => retryDelaySeconds(n, null, () => 0))).toEqual([15, 30, 60, 1800, 1800]);
    expect([1, 2, 3, 8].map(n => retryDelaySeconds(n, null, () => 1))).toEqual([30, 60, 120, 3600]);
    expect(retryDelaySeconds(1, 600, () => 0)).toBe(600);
    expect(retryDelaySeconds(1, 10 ** 9, () => 0)).toBe(86400);
  });

  it("matches the database's state transitions", () => {
    expect(statusAfter("delivered", 8, 8)).toBe("delivered");
    expect(statusAfter("retry", 7, 8)).toBe("failed");
    expect(statusAfter("uncertain", 7, 8)).toBe("failed");
    expect(statusAfter("retry", 8, 8)).toBe("dead");
    expect(statusAfter("rejected", 1, 8)).toBe("dead");
  });

  it("keeps the route's worker off unless explicitly switched to mock outside production", () => {
    expect(outboxWorkerMode({})).toBe("off");
    expect(outboxWorkerMode({ INTEGRATION_OUTBOX_WORKER: "http", NODE_ENV: "development" })).toBe("off");
    expect(outboxWorkerMode({ INTEGRATION_OUTBOX_WORKER: "mock", NODE_ENV: "production" })).toBe("off");
    expect(outboxWorkerMode({ INTEGRATION_OUTBOX_WORKER: "mock", NODE_ENV: "development" })).toBe("mock");
  });
});

describe("migration 20261221030000", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261221030000_integration_outbox.sql"), "utf8");
  const functions = [...sql.matchAll(/create function public\.(\w+)/g)].map(m => m[1]);
  const errorList = sql.slice(sql.indexOf("select p_code in ("), sql.indexOf("$$;", sql.indexOf("select p_code in (")));

  it("is additive, transactional and changes no existing function", () => {
    expect(sql).toMatch(/^begin;$/m);
    expect(sql.trimEnd().endsWith("commit;")).toBe(true);
    expect(sql).not.toMatch(/create or replace|drop (table|function|trigger)|alter function|truncate|delete from/i);
    expect(sql).not.toMatch(/\b(net\.|http_|pg_net|dblink)/i);
  });

  it("closes both tables and every function to browser roles, with a fixed search path", () => {
    for (const table of ["integration_outbox", "integration_delivery_attempts"]) expect(sql).toContain(`alter table public.${table} enable row level security;`);
    expect(sql).not.toMatch(/grant [^;]*to (anon|authenticated|public)/i);
    const revoke = sql.slice(sql.lastIndexOf("revoke all on function"));
    for (const name of functions) {
      expect(revoke).toContain(`public.${name}(`);
      const body = sql.slice(sql.indexOf(`create function public.${name}`));
      expect(body.slice(0, body.indexOf("$$")), name).toMatch(/set search_path = public as/);
    }
  });

  it("keeps the database's error-code allowlist identical to the application's", async () => {
    const { DELIVERY_ERROR_CODES } = await import("@/lib/integration-outbox-rules");
    expect([...errorList.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]).sort()).toEqual([...DELIVERY_ERROR_CODES].sort());
  });

  it("separates mock from real messages, claims one at a time, and audits every parking", () => {
    expect(sql).toContain("m.delivery_mode = p_mode");
    expect(sql).toContain("INTEGRATION_TRANSPORT_MODE_MISMATCH");
    expect(sql).toMatch(/limit 1\s+for update of m skip locked/);
    expect(sql.match(/'integration_message_parked'/g)).toHaveLength(2);
    expect(sql).toContain("INTEGRATION_OUTBOX_ATTEMPT_LIMIT");
    expect(sql).toContain("integration_outbox_waiting_claimable");
  });

  it("connects Finance handoffs as real messages by an additional insert trigger only", () => {
    expect(sql).toContain("create trigger integration_outbox_finance_handoff after insert on public.finance_handoffs");
    expect(sql).toMatch(/null, null, 'live'\);/);
    expect(sql).not.toMatch(/alter table public\.finance_handoffs|update finance_handoffs/);
  });
});

describe("migration 20261221040000", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261221040000_integration_outbox_review.sql"), "utf8");
  const code = sql.replace(/^--.*$/gm, "");

  it("knows the same statuses as the application", async () => {
    const { OUTBOX_STATUSES } = await import("@/lib/integration-outbox-rules");
    const listed = code.match(/integration_outbox_status_check\s+check \(status in \(([^)]*)\)/)![1];
    expect([...listed.matchAll(/'([a-z]+)'/g)].map(m => m[1])).toEqual([...OUTBOX_STATUSES]);
  });

  it("lets a skipped or withdrawn message stop holding back its key everywhere the key order is read", () => {
    expect(code.match(/'delivered','superseded','skipped','withdrawn'\)/g)).toHaveLength(3);
    expect(code).not.toMatch(/not in \('delivered','superseded'(,'skipped')?\)/);
  });

  it("changes the claim only in the ordering gate and by withdrawing answered Finance handoffs first", () => {
    const first = readFileSync(join(process.cwd(), "supabase/migrations/20261221030000_integration_outbox.sql"), "utf8").replaceAll("\r\n", "\n");
    const body = (text: string) => { const from = text.indexOf("function public.integration_outbox_claim("); return text.slice(from, text.indexOf("\n$$;", from)); };
    expect(body(sql.replaceAll("\r\n", "\n"))
      .replace(",'skipped','withdrawn'", "")
      .replace("  if p_partner = 'finance' then perform integration_outbox_withdraw_answered(null, p_mode); end if;\n\n", "")).toBe(body(first));
  });

  it("removes the retry without a request key and opens nothing to browsers", () => {
    expect(code).toContain("drop function public.integration_outbox_requeue(uuid, uuid, text, integer);");
    expect(code).not.toMatch(/grant [^;]*to (anon|authenticated|public)/i);
    for (const name of ["held_back", "withdraw_answered", "finance_answer", "review", "overview"]) {
      expect(code.slice(code.lastIndexOf("revoke all on function"))).toContain(`public.integration_outbox_${name}(`);
      const from = code.indexOf(`create function public.integration_outbox_${name}`);
      expect(code.slice(from, code.indexOf("$$", from))).toMatch(/security definer set search_path = public as/);
    }
  });
});

describe("review rules", () => {
  it("adds counts per status and says problems in plain words", async () => {
    const { countStatus, DELIVERY_ERROR_CODES, problemText, readableName } = await import("@/lib/integration-outbox-rules");
    const last = { eventType: "a.b", status: "dead" as const, createdAt: "" };
    expect(countStatus({ parked: [], partners: [{ partner: "finance", counts: { dead: 2 }, last }, { partner: "fleet", counts: { dead: 1, pending: 9 }, last }] }, "dead")).toBe(3);
    for (const code of [...DELIVERY_ERROR_CODES, "SOMETHING_NEW", null]) expect(problemText(code)).toMatch(/^[A-Z][^_]+\.$/);
    expect(readableName("finance_handoff.cash_shift")).toBe("Cash shift");
    expect(readableName("trip.booked")).toBe("Trip booked");
    expect(readableName("finance_handoffs")).toBe("Finance handoffs");
  });

  it("accepts only a known action, a real reason, the count seen and a request key", async () => {
    const { reviewSchema, canSkipPartner, canRetryAgain } = await import("@/lib/integration-outbox-rules");
    const valid = { action: "skip", reason: "  Not needed  ", expectedAttempts: 8, idempotencyKey: "e1e1e1e1-0000-4000-8000-000000000001" };
    expect(reviewSchema.parse(valid).reason).toBe("Not needed");
    for (const bad of [{ action: "delete" }, { reason: "  a " }, { reason: "x".repeat(501) }, { expectedAttempts: undefined }, { idempotencyKey: "1" }, { actorId: "someone" }]) {
      expect(reviewSchema.safeParse({ ...valid, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
    expect([canSkipPartner("finance"), canSkipPartner("fleet"), canRetryAgain(99), canRetryAgain(100)]).toEqual([false, true, true, false]);
  });
});
