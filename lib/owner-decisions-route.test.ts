import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/owner/data/route";
import { POST } from "@/app/api/owner/exceptions/[id]/review/route";
import { fakeSupabase } from "./fake-supabase";
import { decisionIndex } from "./owner-decisions";

const state = vi.hoisted(() => ({ role: "owner", db: null as unknown }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { role: state.role, id: "owner" } }) }));
vi.mock("./auth", () => ({ authOptions: {} }));
vi.mock("./supabase", () => ({ get supabase() { return state.db; } }));

const get = () => GET(new Request("http://localhost/api/owner/data?section=exceptions"));
const post = () => POST(new Request("http://localhost/api/owner/exceptions/a/review", {
  method: "POST", body: JSON.stringify({ version: 3, decision: "approve", reason: "Reviewed" }),
}), { params: Promise.resolve({ id: "a" }) });

describe("Owner decision route", () => {
  beforeEach(() => { state.role = "owner"; state.db = null; });
  it.each(["manager", "admin", "front_desk", "guest"])("refuses %s before reading or deciding", async role => {
    state.role = role;
    expect((await get()).status).toBe(403);
    expect((await post()).status).toBe(403);
  });

  it("refuses a disabled Owner on recheck", async () => {
    state.db = fakeSupabase({ user_accounts: [{ id: "owner", role: "owner", active: false }] });
    expect((await get()).status).toBe(401);
    expect((await post()).status).toBe(401);
  });

  it("finds a pending case after 500 historical cases, resolving names and excluding manager work", async () => {
    const base = { authority_level: "owner", status: "pending", request_type: "late_checkout", version: 2, requested_by: "desk" };
    state.db = fakeSupabase({
      user_accounts: [{ id: "owner", role: "owner", active: true }],
      hotel_operational_policies: [{ key: "default", hotel_timezone: "Asia/Manila" }],
      manager_approval_requests: [
        ...Array.from({ length: 510 }, (_, i) => ({ ...base, id: "a" + i, status: "approved" })),
        { ...base, id: "z", requester: { name: "Desk" }, escalator: { name: "Manager" },
          stay: { confirmation_number: "HV-32", guest_name: "Sample", room_type: "Twin" } },
        { ...base, id: "other", authority_level: "manager" },
        { ...base, id: "credit", authority_level: "manager", request_type: "guest_compensation", status: "approved", execution_status: "awaiting_execution" },
        { ...base, id: "upgrade", authority_level: "manager", request_type: "room_upgrade", status: "approved", execution_status: "awaiting_execution" },
      ],
    });
    const response = await get();
    expect(response.status).toBe(200);
    const index = decisionIndex((await response.json()).data, "owner");
    expect(index.pending).toHaveLength(1);
    expect(index.pending[0].item).toMatchObject({ id: "z", reservation_reference: "HV-32", requester_name: "Desk", escalator_name: "Manager" });
    expect(index.history).toHaveLength(511);
    expect(index.execution.map(row => [row.id, row.canApplyCredit])).toEqual([["credit", true]]);
  });
});
