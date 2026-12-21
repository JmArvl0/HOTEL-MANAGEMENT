import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/data/route";
import { readFileSync } from "node:fs";

const state = vi.hoisted(() => ({ denied: false, fail: false, rpc: vi.fn() }));
vi.mock("@/lib/admin-route", () => ({
  adminGuardFailed: (value: unknown) => value instanceof Response,
  guardAdmin: async () => state.denied ? new Response(null, {status:403}) : { client: {
    rpc: state.rpc,
    storage: { from: () => ({ list: async () => ({error:null}) }) },
    from: (table: string) => {
      const query = {
        select() { return this; }, eq() { return this; }, order() { return this; }, limit() { return this; },
        gte() { return this; }, maybeSingle() { return this; },
        then(done: (result: unknown) => void) {
          const result = table === "hotel_operational_policies" ? { data: { hotel_timezone: "Asia/Manila", deposit_method:"off" } }
            : state.fail ? { error: { message: "offline" } } : { count:0, data: table === "audit_logs" ? [] : null };
          done(result);
        },
      };
      return query;
    },
  } },
}));
vi.mock("@/lib/security-delivery", () => ({recentMailChecks: async () => []}));
vi.mock("@/lib/email", () => ({emailConfigured: () => true}));
vi.mock("@/lib/xendit", () => ({xenditConfigured: () => false}));
vi.mock("@/lib/supabase", () => ({supabase:null}));
const request = () => GET(new Request("http://localhost/api/admin/data?section=system"));

describe("Pulse snapshot", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.stubEnv("VERCEL_TOKEN", "");
    state.denied = false;
    state.fail = false;
    state.rpc.mockReset().mockResolvedValue({ data:[], error:null });
  });
  it("keeps the admin guard before any system checks", async () => {
    state.denied = true;
    expect((await request()).status).toBe(403);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("preserves unknown results when queries fail independently", async () => {
    state.fail = true;
    state.rpc.mockRejectedValue(new Error("offline"));
    const response = await request();
    expect(response.headers.get("cache-control")).toContain("no-store");
    const { data } = await response.json();
    expect(data.db.live).toBe(true);
    expect(data.activity).toMatchObject({ auditEvents24h:null, pendingApprovals:null });
    expect(data.migrations).toMatchObject({ status:"unknown", appliedCount:null, pending:[] });
    expect(data.automations[0].unavailable).toBe(true);
    expect(data.recentProbes).toBeNull();
  });
  it("shows real zero counts, hotel time and a verified empty ledger", async () => {
    const { data } = await (await request()).json();
    expect(data.activity).toMatchObject({auditEvents24h:0,pendingApprovals:0});
    expect(data.migrations).toMatchObject({appliedCount:0,status:"remote_behind"});
    expect(data.automations[0].localSchedule).toMatch(/9:05.*Asia\/Manila/);
    expect(data.automations[0].unavailable).toBe(false);
    expect(data.email.connection).toBeNull();
  });
  it("uses a restricted update-only claim, with the existing attempt and age limits", () => {
    const sql = readFileSync("docs/plans/haven-pulse-reminders.sql","utf8").split("create or replace function public.pulse_retry_failed_reminder")[1];
    expect(sql).toContain("d.state = 'failed'");
    expect(sql).toContain("d.attempts < 3");
    expect(sql).toContain("interval '23 hours'");
    expect(sql).not.toMatch(/insert into/i);
    expect(sql).toContain("from public, anon, authenticated");
    expect(sql).toContain("to service_role");
  });
});
