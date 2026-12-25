import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  session: null as null | { user: { id: string; role: string; disabled?: boolean } },
  account: null as null | Record<string, unknown>,
  rpc: vi.fn(),
  parked: null as null | Record<string, unknown>,
  waiting: [] as Record<string, unknown>[],
  or: vi.fn(),
}));
vi.mock("next-auth", () => ({ getServerSession: async () => state.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({
  supabase: { rpc: state.rpc, from: (table: string) => {
    const query = {
      select: () => query, eq: () => query, not: () => query, order: () => query,
      or: (rule: string) => { state.or(rule); return query; },
      maybeSingle: async () => ({ data: table === "integration_outbox" ? state.parked : state.account, error: null }),
      limit: async (count: number) => ({ data: state.waiting.slice(0, count), error: null }),
    };
    return query;
  } },
}));

const { GET, POST } = await import("@/app/api/admin/integration-outbox/[id]/route");
const ID = "e1e1e1e1-0000-4000-8000-000000000001", KEY = "e2e2e2e2-0000-4000-8000-000000000002", ACTOR = "e3e3e3e3-0000-4000-8000-000000000003";
const signIn = (role: string, account: Record<string, unknown> = {}) => {
  state.session = { user: { id: ACTOR, role } };
  state.account = { id: ACTOR, role, active: true, recovery_required: false, ...account };
};
const send = (body: unknown = {}, id = ID) => POST(new Request("http://haven.test/api", {
  method: "POST", body: JSON.stringify({ action: "retry", reason: "Mapping fixed", expectedAttempts: 8, idempotencyKey: KEY, ...(body as object) }),
}), { params: Promise.resolve({ id }) });

beforeEach(() => {
  signIn("owner");
  state.rpc.mockReset().mockResolvedValue({ data: { id: ID, status: "pending", heldBack: 0 }, error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/admin/integration-outbox/[id]", () => {
  const read = (id = ID) => GET(new Request("http://haven.test/api"), { params: Promise.resolve({ id }) });
  beforeEach(() => {
    state.or.mockReset();
    state.parked = { partner: "fleet", delivery_mode: "live", ordering_key: "ride-1", source_version: 3, queue_no: 7 };
    state.waiting = [1, 2, 3].map(n => ({ id: `m${n}`, event_type: "ride.updated", source_id: `s${n}` }));
  });

  it("names the next two messages behind the parked one", async () => {
    const response = await read();
    expect((await response.json()).data).toEqual([
      { id: "m1", eventType: "ride.updated", sourceId: "s1" }, { id: "m2", eventType: "ride.updated", sourceId: "s2" }]);
    expect(state.or).toHaveBeenCalledWith("source_version.gt.3,and(source_version.eq.3,queue_no.gt.7)");
  });

  it("returns nothing for a message without an order", async () => {
    state.parked = { ...state.parked, ordering_key: null };
    expect((await (await read()).json()).data).toEqual([]);
    expect(state.or).not.toHaveBeenCalled();
  });

  it("refuses other roles and an id that is not a message", async () => {
    expect((await read("nope")).status).toBe(404);
    signIn("manager");
    expect((await read()).status).toBe(403);
  });
});

describe("POST /api/admin/integration-outbox/[id]", () => {
  it("lets an Admin or Owner retry, with the actor taken from the session", async () => {
    for (const role of ["admin", "owner"]) {
      signIn(role);
      const response = await send({ reason: "  Mapping fixed " });
      expect(response.status).toBe(200);
      expect((await response.json()).data.status).toBe("pending");
      expect(state.rpc).toHaveBeenLastCalledWith("integration_outbox_review", {
        p_key: KEY, p_id: ID, p_actor: ACTOR, p_action: "retry", p_expected_attempts: 8, p_reason: "Mapping fixed" });
    }
  });

  it("lets only the Owner skip", async () => {
    expect((await send({ action: "skip" })).status).toBe(200);
    state.rpc.mockClear();
    signIn("admin");
    const refused = await send({ action: "skip" });
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toBe("Only the Owner can skip a message.");
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it.each(["manager", "front_desk", "housekeeping", "maintenance", "accounting", "guest"])("refuses %s for both actions", async role => {
    signIn(role);
    for (const action of ["retry", "skip"]) expect((await send({ action })).status).toBe(403);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("refuses a signed-out person and an account that is no longer active", async () => {
    signIn("owner", { active: false });
    expect((await send()).status).toBe(401);
    signIn("owner", { role: "manager" });
    expect((await send()).status).toBe(401);
    state.session = null;
    expect((await send()).status).toBe(401);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("refuses a missing reason, count or request key, an unknown action, and an actor in the body", async () => {
    for (const bad of [{ reason: " " }, { expectedAttempts: null }, { idempotencyKey: undefined }, { action: "run" }, { actorId: KEY }]) {
      expect((await send(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await send({}, "not-an-id")).status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["INTEGRATION_OUTBOX_STALE", 409, "This message changed since you opened it. Review it again."],
    ["INTEGRATION_OUTBOX_NOT_PARKED", 409, "This message was already handled. The list shows its latest state."],
    ["INTEGRATION_OUTBOX_FINANCE_SKIP_BLOCKED", 409, "Finance messages can't be skipped."],
    ["INTEGRATION_OUTBOX_ATTEMPT_LIMIT", 409, "This message reached 100 tries and can't be tried again."],
    ["INTEGRATION_OUTBOX_NOT_FOUND", 404, "This message is no longer in the list. Refresh and try again."],
    ["INTEGRATION_REVIEW_REASON_REQUIRED", 409, "Enter a reason of 3 to 500 characters."],
    ["IDEMPOTENCY_CONFLICT", 409, "This request was already used with different details. Close this window and start again."],
    ["HOTEL_FORBIDDEN", 403, "Only an active Admin or Owner can review integration messages."],
  ])("explains %s", async (message, status, copy) => {
    state.rpc.mockResolvedValue({ data: null, error: { message } });
    const response = await send();
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error: copy, outcome: "rejected" });
  });

  it("reports an unsaved audit or any other failure as unconfirmed, without internal text", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: 'new row for relation "audit_logs" violates check constraint', details: "payload {secret}" } });
    const response = await send();
    const text = await response.text();
    expect(response.ok).toBe(false);
    expect(JSON.parse(text)).toMatchObject({ outcome: "unknown", error: "We couldn't confirm this change. Try again with the same reason. It won't be done twice." });
    expect(text).not.toMatch(/audit_logs|secret/);
  });
});
