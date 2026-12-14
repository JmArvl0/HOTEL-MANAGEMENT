import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), list: vi.fn(), rpc: vi.fn(), revenue: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: mocks.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/lib/analytics/events-data", () => ({ listHotelEvents: mocks.list }));
vi.mock("@/lib/analytics/revenue-data", () => ({ loadRevenue: mocks.revenue }));

import { GET, POST } from "@/app/api/analytics/events/route";
import { DELETE, PATCH } from "@/app/api/analytics/events/[id]/route";
import { GET as getRevenue } from "@/app/api/analytics/revenue/route";

const ID = "3f2b1c9e-4a5d-4c6b-8e7f-0123456789ab";
const event = { name: "City fiesta", type: "local_event", startDate: "2027-01-20", endDate: "2027-01-21", confirmed: true, note: "" };
const send = (body: unknown, method = "POST") => new Request("http://localhost/api/analytics/events", { method, body: JSON.stringify(body) });
const params = (id = ID) => ({ params: Promise.resolve({ id }) });
const roles = [["manager", 200], ["owner", 200], ["admin", 403], ["front_desk", 403], ["housekeeping", 403], ["maintenance", 403], ["guest", 403]] as const;
beforeEach(() => { vi.resetAllMocks(); mocks.rpc.mockResolvedValue({ data: ID, error: null }); mocks.list.mockResolvedValue([]); mocks.revenue.mockResolvedValue({ periods: [] }); });

describe("holidays and events", () => {
  it.each(roles)("answers %s with %i on every action", async (role, status) => {
    mocks.session.mockResolvedValue({ user: { id: "user-1", role } });
    expect((await GET()).status).toBe(status);
    expect((await POST(send(event))).status).toBe(status === 200 ? 201 : 403);
    expect((await PATCH(send(event, "PATCH"), params())).status).toBe(status);
    expect((await DELETE(send(null, "DELETE"), params())).status).toBe(status);
    expect(mocks.rpc).toHaveBeenCalledTimes(status === 200 ? 3 : 0);
  });

  it("refuses signed-out requests", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect((await POST(send(event))).status).toBe(401);
  });

  it("sends the signed-in person as the actor, never one from the request", async () => {
    mocks.session.mockResolvedValue({ user: { id: "user-1", role: "manager" } });
    await POST(send({ ...event, actorId: "someone-else" }));
    expect(mocks.rpc).toHaveBeenCalledWith("save_hotel_event", expect.objectContaining({ p_id: null, p_name: "City fiesta", p_start: "2027-01-20", p_actor_user_id: "user-1" }));
  });

  it("checks names and dates first", async () => {
    mocks.session.mockResolvedValue({ user: { id: "user-1", role: "owner" } });
    for (const bad of [{ name: "" }, { type: "party" }, { startDate: "2027-02-30" }, { endDate: "2027-01-01" }, { endDate: "2027-03-30" }, { confirmed: "yes" }])
      expect((await POST(send({ ...event, ...bad }))).status).toBe(400);
    expect((await PATCH(send(event, "PATCH"), params("nope"))).status).toBe(404);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("explains a duplicate in plain words", async () => {
    mocks.session.mockResolvedValue({ user: { id: "user-1", role: "owner" } });
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "EVENT_EXISTS" } });
    const response = await POST(send(event));
    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe("The list already has this name on that date.");
  });
});

describe("revenue forecast", () => {
  it.each(roles)("answers %s with %i", async (role, status) => {
    mocks.session.mockResolvedValue({ user: { role } });
    expect((await getRevenue()).status).toBe(status);
    expect(mocks.revenue).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
  });

  it("refuses signed-out and unfinished sign-ins, and hides failures", async () => {
    for (const session of [null, { user: { role: "owner", otpPending: true } }]) { mocks.session.mockResolvedValue(session); expect((await getRevenue()).status).toBe(401); }
    mocks.session.mockResolvedValue({ user: { role: "owner" } });
    mocks.revenue.mockRejectedValue(new Error("relation does not exist"));
    const response = await getRevenue();
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("relation");
  });
});
