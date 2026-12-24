import { beforeEach, describe, expect, it, vi } from "vitest";
import { userMessage } from "@/lib/errors";
import type { Role } from "@/lib/types";

const boundary = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: boundary.rpc } }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));

const { getServerSession } = await import("next-auth");
const { POST } = await import("@/app/api/housekeeping/tasks/[id]/hand-over/route");
const actor = "11111111-1111-4111-8111-111111111111", worker = "22222222-2222-4222-8222-222222222222";
const session = (role: Role) => vi.mocked(getServerSession).mockResolvedValue({ user: { id: actor, role, disabled: false } } as never);
const body = { assignedUserId: worker as string | null, reason: "Shift ended", expectedVersion: 3 };
const send = (value: unknown = body) => POST(new Request("http://haven.test/api/housekeeping/tasks/task-1/hand-over", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
}), { params: Promise.resolve({ id: "task-1" }) });

beforeEach(() => { vi.resetAllMocks(); boundary.rpc.mockResolvedValue({ data: { taskId: "task-1" }, error: null }); });

describe("Housekeeping hand over route", () => {
  it.each<Role>(["housekeeping", "manager", "owner"])("lets %s move a task, stamped with the signed-in person", async role => {
    session(role);
    expect((await send({ ...body, staffUserId: worker })).status).toBe(200);
    expect(boundary.rpc).toHaveBeenCalledWith("housekeeping_hand_over_task", { p_task_id: "task-1", p_assigned_user_id: worker, p_reason: "Shift ended", p_expected_version: 3, p_staff_user_id: actor });
  });

  it.each<Role>(["admin", "front_desk", "maintenance", "accounting", "guest"])("refuses %s", async role => {
    session(role);
    expect((await send()).status).toBe(403);
    expect(boundary.rpc).not.toHaveBeenCalled();
  });

  it("can leave the task for anyone, but always needs a reason and a version", async () => {
    session("housekeeping");
    expect((await send({ ...body, assignedUserId: null })).status).toBe(200);
    for (const bad of [{ ...body, reason: " " }, { ...body, expectedVersion: undefined }, { ...body, assignedUserId: undefined }, null]) expect((await send(bad)).status).toBe(400);
    expect(boundary.rpc).toHaveBeenCalledTimes(1);
  });

  it.each(["STALE_VERSION", "TASK_NOT_HANDED_OVER", "TASK_ASSIGNED_TO_ANOTHER_WORKER", "SAME_HOUSEKEEPING_ASSIGNEE", "INVALID_HOUSEKEEPING_ASSIGNEE"])("explains %s in words the app can show", async code => {
    session("manager");
    boundary.rpc.mockResolvedValue({ data: null, error: { message: code } });
    const response = await send(), { error, outcome } = await response.json();
    expect([response.status, outcome]).toEqual([409, "rejected"]);
    expect(userMessage(error, "fallback")).toBe(error);
  });
});
