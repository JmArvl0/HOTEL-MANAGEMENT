import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({ admin: true as boolean, role: "admin", rpc: vi.fn(), insert: vi.fn() }));

vi.mock("@/lib/admin-route", async () => {
  const { NextResponse } = await import("next/server");
  return {
    guardAdmin: async () => boundary.admin
      ? { actorId: "admin-1", role: boundary.role, client: { rpc: boundary.rpc, from: () => ({ insert: boundary.insert }) } }
      : NextResponse.json({ error: "No" }, { status: 403 }),
    adminGuardFailed: (value: unknown) => value instanceof NextResponse,
  };
});

const route = await import("@/app/api/admin/integration-outbox/route");
const post = (body: unknown) => new Request("http://haven.test/api/admin/integration-outbox", {
  method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
});
const fetchSpy = vi.fn();

beforeEach(() => {
  boundary.admin = true;
  boundary.role = "admin";
  boundary.rpc.mockReset();
  boundary.insert.mockReset().mockResolvedValue({ error: null });
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("/api/admin/integration-outbox", () => {
  it("is Admin/Owner only", async () => {
    boundary.admin = false;
    expect((await route.GET()).status).toBe(403);
    expect((await route.POST(post({ action: "run" }))).status).toBe(403);
  });

  it("reads real and test messages separately and never adds them together", async () => {
    const overview = (n: number) => ({ partners: [{ partner: "finance", counts: { pending: n }, last: null }], parked: [] });
    boundary.rpc.mockImplementation(async (_name: string, args: { p_mode: string }) => ({ data: overview(args.p_mode === "live" ? 3 : 40), error: null }));
    const response = await route.GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await response.json()).data).toEqual({ canSkip: false, worker: "off", live: overview(3), mock: overview(40) });
    expect(boundary.rpc.mock.calls).toEqual([["integration_outbox_overview", { p_mode: "live" }], ["integration_outbox_overview", { p_mode: "mock" }]]);
    boundary.role = "owner";
    expect((await (await route.GET()).json()).data.canSkip).toBe(true);
  });

  it("reports a failed read of either list instead of showing half of it", async () => {
    boundary.rpc.mockImplementation(async (_name: string, args: { p_mode: string }) => args.p_mode === "live"
      ? { data: { partners: [], parked: [] }, error: null } : { data: null, error: { message: "relation secret_table" } });
    const response = await route.GET();
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).toContain("The integration status could not be loaded.");
    expect(text).not.toContain("secret_table");
  });

  it("refuses to run the worker until it is switched to mock", async () => {
    expect((await route.POST(post({ action: "run" }))).status).toBe(503);
    vi.stubEnv("INTEGRATION_OUTBOX_WORKER", "http");
    expect((await route.POST(post({ action: "run" }))).status).toBe(503);
    expect(boundary.rpc).not.toHaveBeenCalled();
  });

  it("runs one mock pass, audits before and after, and never calls the network", async () => {
    vi.stubEnv("INTEGRATION_OUTBOX_WORKER", "mock");
    let claimed = false;
    boundary.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
      if (name === "integration_outbox_claim") {
        expect(args.p_mode).toBe("mock");
        if (claimed) return { data: null, error: null };
        claimed = true;
        return { data: { id: "m1", eventId: "e1e1e1e1-0000-4000-8000-000000000001", partner: "finance", eventType: "finance_handoff.cash_shift",
          schemaVersion: 1, occurredAt: "2026-12-21T00:00:00Z", source: { table: "finance_handoffs", id: "h1", version: 1 }, orderingKey: null,
          attempt: 1, maxAttempts: 8, leaseUntil: "2026-12-21T00:01:00Z", payload: {} }, error: null };
      }
      return { data: { id: "m1", saved: true, status: "delivered" }, error: null };
    });
    const response = await route.POST(post({ action: "run" }));
    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ transport: "mock", partners: [
      { partner: "finance", claimed: 1, delivered: 1, failed: 0, dead: 0, stopped: null }] });
    expect(boundary.rpc).toHaveBeenCalledWith("integration_outbox_finish", expect.objectContaining({
      p_transport: "mock-finance", p_outcome: "delivered", p_partner_reference: "mock-e1e1e1e1000040008000000000000001" }));
    expect(boundary.insert.mock.calls.map(([row]) => row.action)).toEqual(["integration_outbox_mock_run_started", "integration_outbox_mock_run_finished"]);
    expect(boundary.insert.mock.calls.every(([row]) => row.user_id === "admin-1")).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("M3: does not run when the start cannot be audited", async () => {
    vi.stubEnv("INTEGRATION_OUTBOX_WORKER", "mock");
    boundary.insert.mockResolvedValueOnce({ error: { message: "insert failed" } });
    expect((await route.POST(post({ action: "run" }))).status).toBe(503);
    expect(boundary.rpc).not.toHaveBeenCalled();
  });

  it("M3: reports an unaudited finish instead of claiming success", async () => {
    vi.stubEnv("INTEGRATION_OUTBOX_WORKER", "mock");
    boundary.rpc.mockResolvedValue({ data: null, error: null });
    boundary.insert.mockResolvedValueOnce({ error: null }).mockRejectedValueOnce(new Error("network"));
    const response = await route.POST(post({ action: "run" }));
    expect(response.status).toBe(500);
    expect((await response.json()).code).toBe("AUDIT_NOT_SAVED");
  });

  it("audits a failed pass", async () => {
    vi.stubEnv("INTEGRATION_OUTBOX_WORKER", "mock");
    boundary.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    expect((await route.POST(post({ action: "run" }))).status).toBe(503);
    expect(boundary.insert.mock.calls.map(([row]) => row.action)).toEqual(["integration_outbox_mock_run_started", "integration_outbox_mock_run_failed"]);
  });

  it("rejects unknown actions", async () => {
    vi.stubEnv("INTEGRATION_OUTBOX_WORKER", "mock");
    expect((await route.POST(post({ action: "send-real" }))).status).toBe(400);
  });
});
