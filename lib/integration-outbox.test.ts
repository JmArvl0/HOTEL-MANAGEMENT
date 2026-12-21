import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createMockTransport, enqueueIntegrationEvent, IntegrationOutboxError, mockTransports, outboxWorkerMode, runIntegrationOutboxWorker,
} from "@/lib/integration-outbox";
import {
  errorCode, logDetail, redactForLog, retryDelaySeconds, statusAfter, type ClaimedMessage, type OutboxStatus,
} from "@/lib/integration-outbox-rules";

/**
 * In-memory stand-in for the three outbox RPCs in migration 20261221030000.
 * It follows the SQL rules (natural-key idempotency, lease, ordering key,
 * attempts and max attempts) so the worker's contract can be tested without
 * a database. The SQL itself is exercised by scripts/integration-outbox-db-test.mjs.
 */
type Row = ClaimedMessage & { status: OutboxStatus; leaseId: string | null; nextAttemptAt: number; lastError: string | null; createdSeq: number };
function fakeOutbox() {
  const rows: Row[] = [];
  const attempts: { id: string; attempt: number; outcome: string; status: OutboxStatus; code: string | null; detail: unknown; transport: string }[] = [];
  let seq = 0;
  let now = 0;
  const key = (r: { partner: string; eventType: string; source: { table: string; id: string; version: number } }) =>
    [r.partner, r.eventType, r.source.table, r.source.id, r.source.version].join("|");
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "integration_outbox_enqueue") {
      const candidate = {
        partner: args.p_partner as ClaimedMessage["partner"], eventType: args.p_event_type as string, schemaVersion: args.p_schema_version as number,
        source: { table: args.p_source_table as string, id: args.p_source_id as string, version: args.p_source_version as number },
        orderingKey: args.p_ordering_key as string | null, occurredAt: args.p_occurred_at as string, payload: args.p_payload as Record<string, unknown>,
      };
      const existing = rows.find(r => key(r) === key(candidate));
      if (existing) {
        if (JSON.stringify(existing.payload) !== JSON.stringify(candidate.payload) || existing.occurredAt !== candidate.occurredAt) {
          return { data: null, error: { message: "INTEGRATION_OUTBOX_CONFLICT" } };
        }
        return { data: { id: existing.id, eventId: existing.eventId, status: existing.status, replayed: true }, error: null };
      }
      const row: Row = { ...candidate, id: `m${++seq}`, eventId: (args.p_event_id as string) ?? `e${seq}`, attempt: 0, maxAttempts: 3,
        status: "pending", leaseId: null, nextAttemptAt: now, lastError: null, createdSeq: seq };
      rows.push(row);
      return { data: { id: row.id, eventId: row.eventId, status: row.status, replayed: false }, error: null };
    }
    if (name === "integration_outbox_claim") {
      const due = rows.filter(r => r.partner === args.p_partner && (r.status === "pending" || r.status === "failed")
        && r.nextAttemptAt <= now && r.attempt < r.maxAttempts
        && (!r.orderingKey || !rows.some(e => e.partner === r.partner && e.orderingKey === r.orderingKey && e.status !== "delivered"
          && (e.source.version < r.source.version || (e.source.version === r.source.version && e.createdSeq < r.createdSeq)))))
        .slice(0, args.p_limit as number);
      for (const r of due) Object.assign(r, { status: "delivering", attempt: r.attempt + 1, leaseId: args.p_lease, lastError: null });
      return { data: due.map(r => ({ ...r })), error: null };
    }
    if (name === "integration_outbox_finish") {
      const r = rows.find(x => x.id === args.p_id);
      if (!r || r.status !== "delivering" || r.leaseId !== args.p_lease) return { data: { id: args.p_id, saved: false }, error: null };
      const status = statusAfter(args.p_outcome as "delivered", r.attempt, r.maxAttempts);
      Object.assign(r, { status, leaseId: null, lastError: args.p_error_code ?? null,
        nextAttemptAt: status === "failed" ? now + (args.p_retry_after_seconds as number) : r.nextAttemptAt });
      attempts.push({ id: r.id, attempt: r.attempt, outcome: args.p_outcome as string, status, code: args.p_error_code as string | null,
        detail: args.p_detail, transport: args.p_transport as string });
      return { data: { id: r.id, saved: true, status, attempt: r.attempt }, error: null };
    }
    throw new Error(`unexpected rpc ${name}`);
  });
  return { rows, attempts, client: { rpc } as never, rpc, advance: (seconds: number) => { now += seconds; } };
}

const event = (overrides: Record<string, unknown> = {}) => ({
  partner: "finance" as const, eventType: "finance_handoff.refund_request",
  source: { table: "finance_handoffs", id: "h-1" }, occurredAt: "2026-12-21T01:00:00+08:00",
  payload: { amountMinor: 150000, currency: "PHP" }, ...overrides,
});
const fetchSpy = vi.fn();

beforeEach(() => {
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => vi.unstubAllGlobals());

describe("enqueue", () => {
  it("saves one message per source event and replays the original on retry", async () => {
    const box = fakeOutbox();
    const first = await enqueueIntegrationEvent(box.client, event());
    const again = await enqueueIntegrationEvent(box.client, event());
    expect(first.replayed).toBe(false);
    expect(again).toEqual({ ...first, replayed: true });
    expect(box.rows).toHaveLength(1);
    expect(box.rpc).toHaveBeenCalledWith("integration_outbox_enqueue", expect.objectContaining({
      p_partner: "finance", p_schema_version: 1, p_source_version: 1, p_ordering_key: null, p_event_id: null,
    }));
  });

  it("reports changed content under the same identity as a conflict", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    await expect(enqueueIntegrationEvent(box.client, event({ payload: { amountMinor: 1 } })))
      .rejects.toMatchObject({ code: "INTEGRATION_OUTBOX_CONFLICT" });
    expect(box.rows).toHaveLength(1);
  });

  it("rejects an invalid envelope before reaching the database", async () => {
    const box = fakeOutbox();
    for (const bad of [event({ partner: "bank" }), event({ eventType: "Refund Ready" }), event({ occurredAt: "yesterday" }), event({ extra: true })]) {
      await expect(enqueueIntegrationEvent(box.client, bad as never)).rejects.toBeInstanceOf(IntegrationOutboxError);
    }
    expect(box.rpc).not.toHaveBeenCalled();
  });
});

describe("delivery worker with mock transports", () => {
  it("delivers the stable envelope once and records the mock reference", async () => {
    const box = fakeOutbox();
    const { eventId } = await enqueueIntegrationEvent(box.client, event());
    const finance = createMockTransport("finance");
    const [summary] = await runIntegrationOutboxWorker(box.client, { finance });
    expect(summary).toMatchObject({ partner: "finance", claimed: 1, delivered: 1 });
    expect(finance.received).toEqual([{
      eventId, partner: "finance", eventType: "finance_handoff.refund_request", schemaVersion: 1,
      occurredAt: "2026-12-21T01:00:00+08:00", source: { table: "finance_handoffs", id: "h-1", version: 1 },
      orderingKey: null, attempt: 1, payload: { amountMinor: 150000, currency: "PHP" },
    }]);
    expect(box.attempts[0]).toMatchObject({ outcome: "delivered", status: "delivered", transport: "mock-finance" });
    expect((await runIntegrationOutboxWorker(box.client, { finance }))[0].claimed).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("retries a temporary failure after backoff, then parks it as dead at the attempt limit", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    const retry = { outcome: "retry" as const, code: "partner unavailable" };
    const finance = createMockTransport("finance", [retry, retry, retry]);
    expect((await runIntegrationOutboxWorker(box.client, { finance }, { random: () => 0 }))[0].failed).toBe(1);
    expect((await runIntegrationOutboxWorker(box.client, { finance }))[0].claimed).toBe(0); // not due yet
    box.advance(15);
    await runIntegrationOutboxWorker(box.client, { finance }, { random: () => 0 });
    box.advance(30);
    const [last] = await runIntegrationOutboxWorker(box.client, { finance });
    expect(last.dead).toBe(1);
    expect(box.attempts.map(a => [a.attempt, a.status, a.code])).toEqual([
      [1, "failed", "PARTNER_UNAVAILABLE"], [2, "failed", "PARTNER_UNAVAILABLE"], [3, "dead", "PARTNER_UNAVAILABLE"],
    ]);
    box.advance(86400);
    expect((await runIntegrationOutboxWorker(box.client, { finance }))[0].claimed).toBe(0);
    expect(finance.received.map(e => e.eventId)).toEqual(Array(3).fill(finance.received[0].eventId));
  });

  it("parks a permanent refusal immediately and treats a thrown transport as an uncertain retry", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    await enqueueIntegrationEvent(box.client, event({ source: { table: "finance_handoffs", id: "h-2" } }));
    const finance = createMockTransport("finance", [{ outcome: "rejected", code: "SCHEMA_REJECTED" }]);
    finance.deliver = vi.fn(finance.deliver).mockImplementationOnce(async () => ({ outcome: "rejected", code: "SCHEMA_REJECTED" }))
      .mockImplementationOnce(async () => { throw new Error("socket hang up"); });
    const [summary] = await runIntegrationOutboxWorker(box.client, { finance });
    expect(summary).toMatchObject({ dead: 1, failed: 1 });
    expect(box.attempts.map(a => a.code)).toEqual(["SCHEMA_REJECTED", "DELIVERY_UNCERTAIN"]);
  });

  it("releases messages that share an ordering key one at a time, in source version order", async () => {
    const box = fakeOutbox();
    const trip = (version: number) => event({ partner: "fleet", eventType: "transport.status_changed",
      source: { table: "transportation_requests", id: "t-1", version }, orderingKey: "transport:t-1" });
    await enqueueIntegrationEvent(box.client, trip(2));
    await enqueueIntegrationEvent(box.client, trip(1));
    await enqueueIntegrationEvent(box.client, event({ partner: "fleet", eventType: "transport.status_changed", source: { table: "transportation_requests", id: "t-2" }, orderingKey: "transport:t-2" }));
    const fleet = createMockTransport("fleet");
    await runIntegrationOutboxWorker(box.client, { fleet });
    await runIntegrationOutboxWorker(box.client, { fleet });
    expect(fleet.received.map(e => `${e.source.id}@${e.source.version}`)).toEqual(["t-1@1", "t-2@1", "t-1@2"]);
  });

  it("ignores a finish from a worker whose lease was taken over", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    const slow = createMockTransport("finance");
    slow.deliver = async envelope => {
      // Another worker reclaims the message while this one is still delivering.
      box.rows[0].leaseId = "other-worker";
      return { outcome: "delivered", reference: `late-${envelope.eventId}` };
    };
    const [summary] = await runIntegrationOutboxWorker(box.client, { finance: slow });
    expect(summary).toMatchObject({ claimed: 1, delivered: 0, stale: 1 });
    expect(box.rows[0].status).toBe("delivering");
    expect(box.attempts).toEqual([]);
  });

  it("claims only for partners with a transport and passes a fresh lease per pass", async () => {
    const box = fakeOutbox();
    await enqueueIntegrationEvent(box.client, event());
    expect(await runIntegrationOutboxWorker(box.client, {})).toEqual([]);
    expect(box.rpc).not.toHaveBeenCalledWith("integration_outbox_claim", expect.anything());
    await runIntegrationOutboxWorker(box.client, mockTransports());
    await runIntegrationOutboxWorker(box.client, mockTransports());
    const leases = box.rpc.mock.calls.filter(([name]) => name === "integration_outbox_claim").map(([, args]) => args.p_lease);
    expect(new Set(leases).size).toBe(2);
    expect(leases.every(lease => /^[0-9a-f-]{36}$/.test(String(lease)))).toBe(true);
  });

  it("stops with a coded error when the database refuses the claim", async () => {
    const client = { rpc: vi.fn(async () => ({ data: null, error: { message: "boom" } })) } as never;
    await expect(runIntegrationOutboxWorker(client, mockTransports())).rejects.toMatchObject({ code: "INTEGRATION_OUTBOX_CLAIM_FAILED" });
  });
});

describe("rules", () => {
  it("backs off exponentially with jitter, capped, and honours a longer Retry-After", () => {
    expect([1, 2, 3, 8, 20].map(n => retryDelaySeconds(n, null, () => 0))).toEqual([15, 30, 60, 1800, 1800]);
    expect([1, 2, 3, 8].map(n => retryDelaySeconds(n, null, () => 1))).toEqual([30, 60, 120, 3600]);
    expect(retryDelaySeconds(1, 600, () => 0)).toBe(600);
    expect(retryDelaySeconds(1, 10 ** 9, () => 0)).toBe(86400);
    expect(retryDelaySeconds(1, Number.NaN, () => 0)).toBe(15);
  });

  it("matches the database's state transitions", () => {
    expect(statusAfter("delivered", 8, 8)).toBe("delivered");
    expect(statusAfter("retry", 7, 8)).toBe("failed");
    expect(statusAfter("retry", 8, 8)).toBe("dead");
    expect(statusAfter("rejected", 1, 8)).toBe("dead");
  });

  it("keeps only bounded error codes", () => {
    expect(errorCode("Partner unavailable (503)")).toBe("PARTNER_UNAVAILABLE_503");
    expect(errorCode("guest@example.com said no")).toBe("DELIVERY_FAILED");
    expect(errorCode("call 0917 000 0000")).toBe("DELIVERY_FAILED");
    expect(errorCode("")).toBe("DELIVERY_FAILED");
    expect(errorCode("x".repeat(90))).toBe("DELIVERY_FAILED");
  });

  it("redacts personal data and credentials from the delivery log", () => {
    const detail = logDetail({
      status: 422, guestName: "Juan Dela Cruz", contactPhone: "+63 917 000 0000", authorization: "Bearer abc",
      message: "Rejected juan@example.com, call +63 917 000 0000, Bearer sk_live_123",
      nested: { email: "a@b.co", items: [{ address: "Makati" }, "ok"] },
    });
    expect(detail).toEqual({
      status: 422, guestName: "[redacted]", contactPhone: "[redacted]", authorization: "[redacted]",
      message: "Rejected [redacted], call [redacted], [redacted]",
      nested: { email: "[redacted]", items: [{ address: "[redacted]" }, "ok"] },
    });
    expect(JSON.stringify(logDetail({ huge: Array(20).fill("y".repeat(200)) }))).toBe('{"truncated":true}');
    expect(redactForLog({ a: { b: { c: { d: { e: 1 } } } } })).toEqual({ a: { b: { c: { d: "[truncated]" } } } });
  });

  it("keeps the worker off unless explicitly switched to mock outside production", () => {
    expect(outboxWorkerMode({})).toBe("off");
    expect(outboxWorkerMode({ INTEGRATION_OUTBOX_WORKER: "http", NODE_ENV: "development" })).toBe("off");
    expect(outboxWorkerMode({ INTEGRATION_OUTBOX_WORKER: "mock", NODE_ENV: "production" })).toBe("off");
    expect(outboxWorkerMode({ INTEGRATION_OUTBOX_WORKER: "mock", NODE_ENV: "development" })).toBe("mock");
  });
});

describe("migration 20261221030000", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/20261221030000_integration_outbox.sql"), "utf8");
  const functions = [...sql.matchAll(/create function public\.(\w+)/g)].map(m => m[1]);

  it("is additive, transactional and changes no existing function", () => {
    expect(sql.trimStart().startsWith("--")).toBe(true);
    expect(sql).toMatch(/^begin;$/m);
    expect(sql.trimEnd().endsWith("commit;")).toBe(true);
    expect(sql).not.toMatch(/create or replace|drop (table|function|trigger)|alter function|truncate|delete from/i);
    expect(sql).not.toMatch(/\b(net\.|http_|pg_net|dblink)/i);
  });

  it("closes both tables and every function to browser roles", () => {
    for (const table of ["integration_outbox", "integration_delivery_attempts"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
    }
    expect(sql).toContain("revoke all on public.integration_outbox, public.integration_delivery_attempts from public, anon, authenticated;");
    expect(sql).not.toMatch(/grant [^;]*to (anon|authenticated|public)/i);
    const revoke = sql.slice(sql.lastIndexOf("revoke all on function"));
    for (const name of functions) {
      expect(revoke).toContain(`public.${name}(`);
      const body = sql.slice(sql.indexOf(`create function public.${name}`));
      expect(body.slice(0, body.indexOf("$$")), name).toMatch(/set search_path = public as/);
    }
  });

  it("claims with skip locked, a lease and ordering, and logs every attempt", () => {
    expect(sql).toMatch(/for update of o skip locked/);
    expect(sql).toMatch(/earlier\.status <> 'delivered'/);
    expect(sql).toContain("o.lease_id is distinct from p_lease");
    expect(sql).toContain("'DELIVERY_UNCONFIRMED'");
    expect(sql).toMatch(/insert into integration_delivery_attempts/);
  });

  it("connects Finance handoffs by an additional insert trigger only", () => {
    expect(sql).toContain("create trigger integration_outbox_finance_handoff after insert on public.finance_handoffs");
    expect(sql).not.toMatch(/alter table public\.finance_handoffs|update finance_handoffs/);
  });
});
