import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/users/[id]/action/route";
import { accessResponse } from "@/lib/access-data";

const { rpc, lookup, actor } = vi.hoisted(() => ({
  rpc: vi.fn(), lookup: vi.fn(), actor: { role: "admin", actorId: "operator" },
}));
vi.mock("@/lib/admin-route", () => ({
  guardAdmin: async () => ({ ...actor, client: { rpc, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: lookup }) }) }) } }),
  adminGuardFailed: () => false,
}));
const submit = (fields: Record<string, unknown>) => POST(new Request("http://localhost/api/admin/users/sample/action",
  { method: "POST", body: JSON.stringify({ action: "recovery", reason: "Verified recipient", version: 2, ...fields }) }),
  { params: Promise.resolve({ id: "sample" }) });

describe("Access boundaries", () => {
  beforeEach(() => { vi.clearAllMocks(); });
  it("rejects suspended and stale recovery without issuing a token", async () => {
    lookup.mockResolvedValueOnce({ data: { auth_version: 2, account_status: "suspended" } })
      .mockResolvedValueOnce({ data: { auth_version: 3, account_status: "active" } });
    expect((await submit({})).status).toBe(409);
    expect((await submit({})).status).toBe(409);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("keeps the link out of caches and sends only its hash to the existing RPC", async () => {
    lookup.mockResolvedValueOnce({ data: { auth_version: 2, account_status: "inactive" } });
    rpc.mockResolvedValueOnce({ error: null });
    const response = await submit({});
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const { data } = await response.json();
    expect(rpc).toHaveBeenCalledWith("admin_initiate_account_recovery", expect.objectContaining({
      p_actor_user_id: "operator", p_target_user_id: "sample", p_token_hash: expect.any(String),
    }));
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(data.recoveryUrl.split("/").at(-1));
  });
  it("rejects history-carrying conversion by an Admin before invoking the RPC", async () => {
    expect((await submit({ action: "convert", withHistory: true, role: "manager", expectedEmail: "sample@example.test" })).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("scopes the Owner history lookup before reading audit events", async () => {
    const query = { select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: async () => ({ data: null }) };
    const from = vi.fn(() => query);
    const result = await accessResponse(new Request("http://localhost/?account=953d8713-a9c3-41b9-b6cb-d8ca512c6f14"),
      { from } as unknown as Parameters<typeof accessResponse>[1], "owner");
    expect(result.status).toBe(404);
    expect(query.in).toHaveBeenCalledWith("role", ["owner", "admin"]);
    expect(from).toHaveBeenCalledTimes(1);
  });
  it("sorts the scoped directory before paging, with deterministic name and id tie breaks", async () => {
    const rows = {
      select: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(), range: vi.fn().mockResolvedValue({ data: [], count: 8 }),
    };
    const from = vi.fn(() => rows);
    const result = await accessResponse(new Request("http://localhost/?sort=role&dir=desc&summary=0&page=2"),
      { from } as unknown as Parameters<typeof accessResponse>[1], "owner");
    expect(result.status).toBe(200);
    expect(rows.in).toHaveBeenCalledWith("role", ["owner", "admin"]);
    expect(rows.order.mock.calls).toEqual([["role", { ascending:false, nullsFirst:false }], ["name"], ["id"]]);
    expect(rows.order.mock.invocationCallOrder.at(-1)).toBeLessThan(rows.range.mock.invocationCallOrder[0]);
    expect(rows.range).toHaveBeenCalledWith(5, 9);
  });
  it.each(["sort=auth_version", "dir=sideways"])("rejects unsupported sorting options before reading accounts (%s)", async param => {
    const from = vi.fn();
    const result = await accessResponse(new Request("http://localhost/?" + param),
      { from } as unknown as Parameters<typeof accessResponse>[1], "admin");
    expect(result.status).toBe(400);
    expect(from).not.toHaveBeenCalled();
  });
});
