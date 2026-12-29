import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.hoisted(() => vi.fn());
const scheduled = vi.hoisted(() => [] as (() => Promise<void>)[]);
vi.mock("next/server", async original => ({ ...await original<object>(), after: (task: () => Promise<void>) => { scheduled.push(task); } }));
vi.mock("@/lib/transport-pickup-route", () => ({ guardPickupRequest: guard, pickupJson: (body: unknown, status = 200) => Response.json(body, { status }) }));
vi.mock("@/lib/fleet-delivery", () => ({ deliverFleetRequest: vi.fn() }));

import { GET as fleetGet } from "@/app/api/transportation/[id]/fleet/route";
import { POST } from "@/app/api/account/transportation/[id]/rating/route";
import { deliverRideRating, rideRatingInput } from "@/lib/fleet-rating";

const id = "afce4596-944c-4a64-ad1e-29ae74e2cff7", ref = "haven:afce:outbound";
const claimed = { externalRequestId: ref, stars: 5, tags: ["On time"], comment: null };
const context = { params: Promise.resolve({ id }) };
const fetchMock = vi.fn();
beforeEach(() => {
  scheduled.length = 0; guard.mockReset(); fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock);
  for (const [key, value] of Object.entries({ HAVEN_FLEET_MODE: "staging", HAVEN_FLEET_CONTRACT: "fleet-haven-2026-11-06", HAVEN_FLEET_CREATE_URL: "https://fleet.invalid/api/integration/transport-requests",
    HAVEN_FLEET_CALLBACK_KEY: "c".repeat(40), HAVEN_FLEET_PHOTO_KEY: "p".repeat(40), HAVEN_FLEET_OUTBOUND_KEY: "o".repeat(40) })) vi.stubEnv(key, value);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function database(claim: unknown = claimed) {
  const rpc = vi.fn(async (name: string, _args: Record<string, unknown>) => ({ data: name.startsWith("claim") ? claim : "link-1", error: null as null | { message: string } }));
  return { rpc, client: { rpc } as never };
}
const outcome = (rpc: ReturnType<typeof database>["rpc"]) => rpc.mock.calls.find(([name]) => name.startsWith("finish"))?.[1];

describe("sending a ride rating", () => {
  it("posts only the agreed fields to the leg's rating address", async () => {
    fetchMock.mockResolvedValue(Response.json({ success: true, outcome: "received", data: { external_request_id: ref, stars: 5, received_at: "t" } }));
    const { rpc, client } = database();
    expect(await deliverRideRating(client, "link-1")).toEqual({ state: "SENT" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`https://fleet.invalid/api/integration/transport-requests/source/${encodeURIComponent(ref)}/rating`);
    expect(JSON.parse(init.body)).toEqual({ stars: 5, tags: ["On time"] });
    expect(init.headers.Authorization).toBe(`Bearer ${"o".repeat(40)}`);
    expect(outcome(rpc)).toMatchObject({ p_state: "SENT" });
  });
  it.each([
    [409, "RIDE_NOT_COMPLETED", "FAILED"], [429, "RATE_LIMITED", "FAILED"], [503, "DOWN", "FAILED"],
    [409, "RATING_ALREADY_RECEIVED", "NEEDS_REVIEW"], [400, "INVALID_RATING", "NEEDS_REVIEW"], [401, "UNAUTHORIZED", "NEEDS_REVIEW"], [404, "HAVEN_REQUEST_NOT_FOUND", "NEEDS_REVIEW"],
  ])("answers %i %s with %s", async (status, code, state) => {
    fetchMock.mockResolvedValue(Response.json({ success: false, code }, { status, headers: { "retry-after": "900" } }));
    const { rpc, client } = database(); await deliverRideRating(client, "link-1");
    expect(outcome(rpc)).toMatchObject({ p_state: state, p_retry_after: expect.any(String) });
  });
  it("retries a lost answer and does not trust a wrong receipt", async () => {
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    const lost = database(); await deliverRideRating(lost.client, "link-1"); expect(outcome(lost.rpc)).toMatchObject({ p_state: "FAILED" });
    fetchMock.mockResolvedValueOnce(Response.json({ success: true, outcome: "received", data: { external_request_id: "other", stars: 5 } }));
    const wrong = database(); await deliverRideRating(wrong.client, "link-1"); expect(outcome(wrong.rpc)).toMatchObject({ p_state: "NEEDS_REVIEW" });
  });
  it("sends nothing when the connection is off or another worker has it", async () => {
    expect(await deliverRideRating(database(null).client, "link-1")).toEqual({ state: "NOT_DUE" });
    vi.stubEnv("HAVEN_FLEET_MODE", ""); expect(await deliverRideRating(database().client, "link-1")).toEqual({ state: "DISABLED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("rating a ride as a guest", () => {
  const post = (body: unknown) => POST(new Request("https://haven.invalid", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), context);
  it("saves first, then sends in the background", async () => {
    const { rpc, client } = database(); guard.mockResolvedValue({ client, actor: "guest-1", role: "guest" });
    const response = await post({ leg: "OUTBOUND", stars: 4, tags: ["Friendly"], comment: "  Nice  " });
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("save_fleet_ride_rating", { p_actor: "guest-1", p_request: id, p_leg: "OUTBOUND", p_stars: 4, p_tags: ["Friendly"], p_comment: "Nice" });
    expect(fetchMock).not.toHaveBeenCalled(); expect(scheduled).toHaveLength(1);
  });
  it("refuses staff, bad input and a second different rating", async () => {
    const { rpc, client } = database();
    guard.mockResolvedValue({ client, actor: "desk", role: "front_desk" }); expect((await post({ leg: "OUTBOUND", stars: 5 })).status).toBe(403);
    guard.mockResolvedValue({ client, actor: "guest-1", role: "guest" }); expect((await post({ leg: "OUTBOUND", stars: 6 })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null as never, error: { message: "RIDE_RATING_EXISTS" } }); expect((await post({ leg: "OUTBOUND", stars: 5 })).status).toBe(409);
    expect(scheduled).toHaveLength(0);
  });
  it.each([{ stars: 0 }, { stars: 2.5 }, { tags: ["Call me"] }, { tags: ["Late", "Late"] }, { comment: "x".repeat(501) }, { phone: "1" }])("rejects %j", change => {
    expect(rideRatingInput.safeParse({ leg: "OUTBOUND", stars: 5, ...change }).success).toBe(false);
  });
});

describe("driver's number", () => {
  const link = { id: "link-1", partner_version: 3, assignment_active: true, needs_review: false, guest_safety: { driver: { name: "Ramon Cruz" } } };
  const load = async (role: string, over = {}) => {
    const tables: string[] = [];
    const from = (table: string) => {
      tables.push(table);
      const result = { error: null, data: table === "fleet_transport_links" ? [{ ...link, ...over }] : [{ link_id: "link-1", version: 2, phone: "old" }, { link_id: "link-1", version: 3, phone: "+639171234567" }] };
      const query: Record<string, unknown> = { then: (done: (value: unknown) => unknown) => Promise.resolve(result).then(done) };
      for (const name of ["select", "eq", "in", "order"]) query[name] = () => query;
      return query;
    };
    guard.mockResolvedValue({ client: { from, rpc: async () => ({ data: null, error: null }) }, actor: "a", role });
    const response = await fleetGet(new Request("https://haven.invalid"), context);
    return { text: await response.text(), status: response.status, tables };
  };
  it("reaches Front Desk with the current driver only", async () => {
    expect(JSON.parse((await load("front_desk")).text).links[0].driverPhone).toBe("+639171234567");
    expect(JSON.parse((await load("front_desk", { assignment_active: false })).text).links[0].driverPhone).toBeNull();
  });
  it.each(["manager", "owner", "guest"])("never reaches %s", async role => {
    const { text, status, tables } = await load(role);
    expect(text).not.toContain("+639171234567"); expect(tables).not.toContain("fleet_transport_inbox");
    expect(status).toBe(role === "guest" ? 403 : 200);
  });
});
