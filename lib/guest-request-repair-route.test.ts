import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as { user: { id: string; role: string } } | null, rpc: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => state.session) }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: state.rpc } }));

import { POST } from "@/app/api/guest-requests/[id]/progress/route";

const call = (body: unknown) => POST(new Request("http://test/api/guest-requests/r1/progress", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "r1" }) });

describe("POST /api/guest-requests/[id]/progress repair note", () => {
  beforeEach(() => { state.rpc.mockReset(); state.rpc.mockResolvedValue({ data: { id: "r1", status: "completed" }, error: null }); state.session = { user: { id: "tech", role: "maintenance" } }; });

  it("passes a trimmed repair note to the database", async () => {
    expect((await call({ action: "complete", repairNote: "  Replaced the valve  " })).status).toBe(200);
    expect(state.rpc).toHaveBeenCalledWith("staff_progress_guest_request", { p_request_id: "r1", p_action: "complete", p_staff_user_id: "tech", p_repair_note: "Replaced the valve" });
  });

  it("sends no note when none is given", async () => {
    await call({ action: "start" });
    expect(state.rpc.mock.calls[0][1].p_repair_note).toBeNull();
  });

  it("refuses notes over 1,000 characters before the database", async () => {
    expect((await call({ action: "complete", repairNote: "x".repeat(1001) })).status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["REPAIR_NOTE_REQUIRED", 409, "Describe the repair"],
    ["WORK_ORDER_BLOCKS_ROOM", 409, "blocking its room"],
    ["WORK_ORDER_ASSIGNED_TO_ANOTHER_TECHNICIAN", 409, "another technician"],
  ])("explains %s in plain words", async (code, status, text) => {
    state.rpc.mockResolvedValue({ data: null, error: { message: code } });
    const response = await call({ action: "complete", repairNote: "Done" });
    expect(response.status).toBe(status);
    expect((await response.json()).error).toContain(text);
  });
});
