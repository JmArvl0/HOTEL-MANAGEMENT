import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ fail: false, lookups: [] as string[], rpc: [] as Record<string, unknown>[] }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "ana", role: "front_desk" } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  from: () => ({ select: () => ({ eq: (_field: string, value: string) => ({ maybeSingle: async () => {
    state.lookups.push(value);
    if (state.fail) return { data: null, error: { message: "down" } };
    return { data: value === "HVN-2026-AAA" ? { id: "RSV-1" } : null, error: null };
  } }) }) }),
  rpc: async (_name: string, args: Record<string, unknown>) => {
    state.rpc.push(args);
    return String(args.p_source_id).startsWith("RSV-") ? { data: args.p_id, error: null } : { data: null, error: { message: "INVALID_HANDOVER_SOURCE" } };
  },
} }));
import { POST as handovers } from "@/app/api/staff/handovers/route";
import { POST as operations } from "@/app/api/staff/operations/route";

const id = "11111111-1111-4111-8111-111111111111";
const body = (sourceId: string, sourceType = "reservation") => new Request("http://localhost/api", { method: "POST",
  body: JSON.stringify({ action: "handover", id, summary: "Late arrival", sourceType, sourceId, followUpId: id }) });
beforeEach(() => { state.fail = false; state.lookups = []; state.rpc = []; });

describe.each([["handovers", handovers], ["operations", operations]])("%s source reference", (_name, post) => {
  it("turns an exact confirmation number into the reservation id", async () => {
    expect((await post(body(" hvn-2026-aaa "))).status).toBe(200);
    expect(state.rpc[0].p_source_id).toBe("RSV-1");
  });
  it("leaves internal ids and other source types alone", async () => {
    await post(body("RSV-9"));
    await post(body("HVN-2026-AAA", "maintenance"));
    expect(state.lookups).toEqual([]);
    expect(state.rpc.map(args => args.p_source_id)).toEqual(["RSV-9", "HVN-2026-AAA"]);
  });
  it("still refuses a number that matches no booking", async () => {
    expect((await post(body("HVN-2026-ZZZ"))).status).toBe(409);
  });
  it("does not save when the number cannot be checked", async () => {
    state.fail = true;
    expect((await post(body("HVN-2026-AAA"))).status).toBe(503);
    expect(state.rpc).toEqual([]);
  });
});
