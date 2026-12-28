import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as report } from "@/app/api/front-desk/reservations/[id]/requests/route";
import { POST as coordinate } from "@/app/api/manager/housekeeping/[id]/prioritize/route";
import { POST as escalate } from "@/app/api/manager/approvals/route";
import { listForRole } from "./staff-data";

const state = vi.hoisted(() => ({
  role: "front_desk", stay: "checked_in", reads: [] as URL[], writes: [] as { table: string; body: Record<string, unknown> }[],
}));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "staff", role: state.role } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));

// Exercise the real API handlers, permission checks and Supabase serialization
// against an isolated HTTP fixture. Never send a request over the network.
vi.mock("@/lib/supabase", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return { supabase: createClient("http://127.0.0.1:54321", "fictional-test-key", {
    auth: { persistSession: false }, global: { fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input)), table = url.pathname.split("/").at(-1)!;
      if (init?.method === "POST") {
        state.writes.push({ table, body: JSON.parse(String(init.body)) });
        return Response.json({ id: "request-test", status: "open" });
      }
      state.reads.push(url);
      if (url.searchParams.has("offset") && Number(url.searchParams.get("offset")) > 0) return Response.json([]);
      if (table === "reservations") return Response.json([{ id: "stay", guest_id: "guest", status: state.stay }]);
      if (table === "housekeeping_tasks") return Response.json([{
        id: "task", task: "Turnover", status: "assigned", priority: "normal", service_due_at: "2020-02-10T12:00:00Z",
      }]);
      if (table === "guest_requests") return Response.json(["active", "expired"].map(guest_id => ({
        id: guest_id, guest_id, request: "Broken glass", priority: "normal", department: "housekeeping",
        status: "open", approval_status: "approved", created_at: "2026-01-01T00:00:00Z",
      })));
      if (table === "guest_operational_flags") return Response.json([
        { id: "1", guest_id: "active", expires_at: null }, { id: "2", guest_id: "expired", expires_at: "2020-01-01T00:00:00Z" },
      ]);
      return Response.json([]);
    } },
  }) };
});

const post = (body: object) => new Request("http://local.test", { method: "POST", body: JSON.stringify(body) });
const context = { params: Promise.resolve({ id: "stay" }) };
beforeEach(() => {
  state.role = "front_desk"; state.stay = "checked_in"; state.reads = []; state.writes = [];
});

describe("Automatic priority at staff issuance", () => {
  it.each([
    ["VIP extra towels", "urgent", "normal"],
    ["Guest stuck inside the elevator", "normal", "urgent"],
    ["Fire alarm sounding", "low", "urgent"],
    ["Water leak above the bed", "normal", "high"],
  ])("computes and audits the impact of %s despite forged priority", async (description, priority, expected) => {
    const response = await report(post({ department: "housekeeping", description, priority }), context);
    expect(response.status).toBe(201);
    expect(state.writes).toMatchObject([
      { table: "guest_requests", body: { priority: expected, request: description, approved_by: "staff" } },
      { table: "audit_logs", body: { after_data: { priority: expected, priorityReason: expect.any(String) } } },
    ]);
  });

  it("requires both Front Desk permission and a valid stay", async () => {
    const body = { department: "housekeeping", description: "Fire alarm sounding" };
    state.stay = "checked_out";
    expect((await report(post(body), context)).status).toBe(409);
    state.role = "owner";
    expect((await report(post(body), context)).status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it.each([["Staff need more time", "high"], ["Glass shards in the hall", "urgent"]])("recognizes overdue work and hazards from %s", async (reason, expected) => {
    expect((await coordinate(post({ reason }), context)).status).toBe(403);
    state.role = "manager";
    expect((await coordinate(post({ reason, priority: "normal" }), context)).status).toBe(200);
    expect(state.writes).toMatchObject([{ table: "manager_prioritize_housekeeping", body: { p_priority: expected, p_manager_user_id: "staff" } }]);
  });

  it.each([["VIP with special request", "critical", "high"], ["Guest cannot breathe", "normal", "critical"]])("routes the actual escalation impact for %s", async (reason, severity, expected) => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect((await escalate(post({ type: "guest_escalation", relatedEntityType: "guest_request", relatedEntityId: id, guestRequestId: id,
      department: "front_desk", severity, reason }))).status).toBe(201);
    expect(state.writes).toMatchObject([{ table: "request_manager_approval", body: { p_severity: expected, p_staff_user_id: "staff" } }]);
  });

  it("reads only current VIP markers and projects urgent impact without writing", async () => {
    const result = await listForRole("guest_requests", "manager");
    expect(result[0]).toMatchObject({ service_vip: true, priority: "urgent", priority_reason: expect.any(String) });
    expect(result[1].service_vip).toBeUndefined();
    const flags = state.reads.find(url => url.pathname.endsWith("guest_operational_flags"))!.searchParams;
    expect(flags.get("select")).toBe("id,guest_id,expires_at");
    expect(flags.get("revoked_at")).toBe("is.null");
    expect(flags.get("flag_type")).toBe("eq.vip");
    expect(state.writes).toEqual([]);
  });

  it("never loads VIP flags for a department queue", async () => {
    const result = await listForRole("guest_requests", "housekeeping");
    expect(result).toHaveLength(2);
    expect(result.every(row => !row.service_vip && !row.guest_id)).toBe(true);
    expect(state.reads.some(url => url.pathname.endsWith("guest_operational_flags"))).toBe(false);
  });
});
