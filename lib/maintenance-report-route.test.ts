import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ role: "front_desk", rpc: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "staff-1", role: state.role } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: state.rpc } }));
import { POST } from "@/app/api/maintenance/orders/route";

const send = (body: Record<string, unknown>) => POST(new Request("http://hotel.test/api/maintenance/orders", { method: "POST", body: JSON.stringify({ description: "Water on the floor", priority: "urgent", ...body }) }));
const lobby = { targetType: "facility", targetLabel: "Lobby" };
beforeEach(() => { state.role = "front_desk"; state.rpc.mockReset().mockResolvedValue({ data: "MO-1", error: null }); });

it("saves the name of the place and sends no room", async () => {
  expect((await send(lobby)).status).toBe(201);
  expect(state.rpc.mock.calls[0][1]).toMatchObject({ p_room_id: null, p_target_type: "facility", p_target_label: "Lobby", p_priority: "urgent" });
});

it.each([
  ["a room report without a room", { targetType: "room" }],
  ["a place without a name", { targetType: "facility" }],
  ["a place that is a room", { targetType: "facility", targetLabel: "Room 305" }],
  ["a place with a room attached", { ...lobby, roomId: "305" }],
])("refuses %s", async (_name, body) => {
  expect((await send(body)).status).toBe(400);
  expect(state.rpc).not.toHaveBeenCalled();
});

it.each([["front_desk", 201], ["housekeeping", 201], ["maintenance", 201], ["manager", 403], ["accounting", 403], ["guest", 403]])("answers %s with %i", async (role, status) => {
  state.role = role;
  expect((await send(lobby)).status).toBe(status);
});

it.each([
  ["front_desk", "TV no signal", "critical", "normal"],
  ["maintenance", "Sparks from an outlet", "low", "critical"],
  ["front_desk", "Guest is trapped in elevator", "normal", "urgent"],
  ["housekeeping", "Baha sa banyo", "low", "urgent"],
  ["maintenance", "VIP requests remote control", "urgent", "normal"],
])("recomputes %s reports for %s, ignoring a client-supplied %s", async (role, description, priority, expected) => {
  state.role = role;
  expect((await send({ ...lobby, description, priority })).status).toBe(201);
  expect(state.rpc.mock.calls[0][1].p_priority).toBe(expected);
});

it("honors impact without requiring the reporter to choose urgency", async () => {
  const res = await send({ roomId: "315", description: "Door knob", flags: ["access"], priority: undefined });
  expect(res.status).toBe(201);
  expect(state.rpc.mock.calls[0][1].p_priority).toBe("urgent");
});
