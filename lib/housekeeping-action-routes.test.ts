import { beforeEach, describe, expect, it, vi } from "vitest";

const boundary = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: boundary.rpc } }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
const { getServerSession } = await import("next-auth");
const actions = [
  ["start", (await import("@/app/api/housekeeping/tasks/[id]/start/route")).POST, {}],
  ["complete", (await import("@/app/api/housekeeping/tasks/[id]/complete/route")).POST, { checklist: {} }],
  ["defer", (await import("@/app/api/housekeeping/tasks/[id]/defer/route")).POST, { reason: "Guest requested DND" }],
  ["maintenance", (await import("@/app/api/housekeeping/tasks/[id]/maintenance/route")).POST, { category: "Plumbing", description: "Leaking tap", priority: "normal", idempotencyKey: "11111111-1111-4111-8111-111111111111" }],
] as const;
const inspect = (await import("@/app/api/housekeeping/tasks/[id]/inspect/route")).POST;
const sendBack = (await import("@/app/api/manager/rooms/[id]/send-back/route")).POST;
const key = "11111111-1111-4111-8111-111111111111";
beforeEach(() => { vi.resetAllMocks(); boundary.rpc.mockResolvedValue({ data: {}, error: null }); });

describe.each(actions)("Housekeeping %s route uses the shared guard", (action, post, body) => {
  const request = () => post(new Request(`http://haven.test/api/housekeeping/tasks/task-1/${action}`, {
    method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
  }), { params: Promise.resolve({ id: "task-1" }) });
  it.each([null, { user: { id: "actor", role: "housekeeping", disabled: true } }])("rejects an unavailable session before RPC", async (session) => {
    vi.mocked(getServerSession).mockResolvedValue(session as never);
    expect((await request()).status).toBe(401);
    expect(boundary.rpc).not.toHaveBeenCalled();
  });
  it.each(["admin", "manager", "front_desk", "accounting", "guest", "maintenance"])("rejects routine work by %s", async (role) => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: "actor", role } } as never);
    expect((await request()).status).toBe(403);
    expect(boundary.rpc).not.toHaveBeenCalled();
  });
  it("passes the authenticated Housekeeping actor to the workflow", async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: "actor", role: "housekeeping" } } as never);
    expect((await request()).status).toBe(action === "maintenance" ? 201 : 200);
    expect(boundary.rpc).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ p_task_id: "task-1", p_staff_user_id: "actor" }));
  });
});

describe.each([
  ["inspection", inspect, { result: "passed", idempotencyKey: key }, 200],
  ["room check", sendBack, { reason: "Hair in the shower", idempotencyKey: key }, 201],
] as const)("Manager %s", (_, post, body, status) => {
  const send = (payload: object = body) => post(new Request("http://haven.test/api", { method: "POST", body: JSON.stringify(payload) }), { params: Promise.resolve({ id: "r1" }) });
  it.each(["housekeeping", "front_desk", "maintenance", "owner", "admin", "guest"])("is refused for %s", async role => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: "actor", role } } as never);
    expect((await send()).status).toBe(403);
    expect(boundary.rpc).not.toHaveBeenCalled();
  });
  it("records the Manager and needs a reason to refuse the room", async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: "boss", role: "manager" } } as never);
    expect((await send()).status).toBe(status);
    expect(JSON.stringify(boundary.rpc.mock.calls[0])).toContain("boss");
    expect((await send({ ...body, result: "failed", reason: " " })).status).toBe(400);
    expect(boundary.rpc).toHaveBeenCalledTimes(1);
  });
});

it("explains an unfinished checklist, unreported damage and a room that cannot be sent back", async () => {
  vi.mocked(getServerSession).mockResolvedValue({ user: { id: "actor", role: "housekeeping" } } as never);
  const complete = actions[1][1];
  for (const [code, text] of [["CHECKLIST_INCOMPLETE", "Finish every item"], ["DAMAGE_REPORT_REQUIRED", "Report the damage"]]) {
    boundary.rpc.mockResolvedValue({ data: null, error: { message: code } });
    const response = await complete(new Request("http://haven.test/api", { method: "POST", body: JSON.stringify({ checklist: {} }) }), { params: Promise.resolve({ id: "t1" }) });
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code, outcome: "rejected", error: expect.stringContaining(text) });
  }
  vi.mocked(getServerSession).mockResolvedValue({ user: { id: "boss", role: "manager" } } as never);
  boundary.rpc.mockResolvedValue({ data: null, error: { message: "ROOM_NOT_READY_TO_CHECK" } });
  const response = await sendBack(new Request("http://haven.test/api", { method: "POST", body: JSON.stringify({ reason: "Dust", idempotencyKey: key }) }), { params: Promise.resolve({ id: "r1" }) });
  expect(await response.json()).toMatchObject({ code: "ROOM_NOT_READY_TO_CHECK", error: expect.stringContaining("cannot be sent back") });
});
