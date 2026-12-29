import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/types";

const state = vi.hoisted(() => ({ role: "front_desk" as Role, read: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { role: state.role } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", async () => {
  // Exercise the installed PostgREST query builder without connecting to a database.
  const { createClient } = await import("@supabase/supabase-js");
  return { supabase: createClient("http://localhost:54321", "test-placeholder", {
    auth: { persistSession: false }, global: { fetch: async (url, init) => state.read(new URL(String(url)), init) },
  }) };
});
import { GET } from "@/app/api/front-desk/reports/route";

const get = (query: string) => GET(new Request("http://localhost/api/front-desk/reports?" + query));
beforeEach(() => { state.role = "front_desk"; state.read.mockReset(); });

describe("Report history read paths", () => {
  it("reads lightweight batches past the server row limit and keeps the correct staff names", async () => {
    const metadata = (id: string) => ({
      id, status: "returned", submitter: { name: "Ana" }, reviewer: { name: "Ben" },
      ...(id === "a" ? { collections_total: "1900.25", arrivals: "0", departures: "4" }
        : id === "b" ? { collections_total: "", arrivals: "-1", departures: "1.5" } : {}),
    });
    state.read.mockResolvedValueOnce(Response.json([metadata("a"), metadata("b")], { headers: { "Content-Range": "0-1/3" } }))
      .mockResolvedValueOnce(Response.json([metadata("c")]));
    const reply = await get("view=index");
    expect(reply.status).toBe(200);
    const { data } = await reply.json();
    expect(data.rows).toHaveLength(3);
    expect(data.rows[0].trend).toEqual({ collections: 1900.25, arrivals: 0, departures: 4 });
    expect(data.rows[0]).not.toHaveProperty("collections_total");
    expect(data.rows[1].trend).toEqual({ collections: null, arrivals: null, departures: null });
    expect(data.rows[2]).toEqual({ id: "c", status: "returned", submitted_by_name: "Ana", reviewed_by_name: "Ben",
      trend: { collections: null, arrivals: null, departures: null } });
    const [first, second] = state.read.mock.calls;
    expect(first[0].searchParams.get("select").split(",").filter((field: string) => field.includes("snapshot"))).toEqual([
      "collections_total:snapshot->collections->>total", "arrivals:snapshot->reservations->>arrivals", "departures:snapshot->reservations->>departures",
    ]);
    expect(first[0].searchParams.get("order")).toBe("submitted_at.desc,id.desc");
    expect(second[0].searchParams.get("offset")).toBe("2");
  });

  it("rejects a partial history instead of exposing incorrect totals", async () => {
    state.read.mockResolvedValueOnce(Response.json([{ id: "a" }], { headers: { "Content-Range": "0-0/2" } }))
      .mockResolvedValueOnce(Response.json([]));
    expect((await get("view=index")).status).toBe(503);
  });

  it.each<Role>(["guest", "maintenance", "housekeeping", "admin"])("denies %s before reading", async role => {
    state.role = role;
    expect((await get("view=index")).status).toBe(403);
    expect((await get("record=54d4fb54-3fbf-4c72-8cf8-725cfbde9950")).status).toBe(403);
    expect(state.read).not.toHaveBeenCalled();
  });

  it.each<Role>(["owner", "manager"])("authorizes %s to read a saved record, without granting preview permission", async role => {
    state.role = role;
    const id = "54d4fb54-3fbf-4c72-8cf8-725cfbde9950";
    state.read.mockResolvedValueOnce(Response.json([{ id, version: 2, snapshot: {} }]));
    expect((await get("record=" + id)).status).toBe(200);
    expect(state.read.mock.calls[0][0].searchParams.get("id")).toBe("eq." + id);
    expect((await get("record=invalid")).status).toBe(400);
    expect((await get("date=2026-04-19")).status).toBe(403);
    expect(state.read).toHaveBeenCalledTimes(1);
  });
});
