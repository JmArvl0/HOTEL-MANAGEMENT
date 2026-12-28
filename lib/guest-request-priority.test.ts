import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), role: "front_desk",
}));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "u", role: db.role } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/notifications", () => ({ notifyWithOptionalEmail: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: db }));
vi.mock("@/lib/request-catalog", () => ({ portalCatalogOptions: async () => [{ value: "extra_towels" }] }));

import { POST as review } from "@/app/api/front-desk/guest-requests/review/route";
import { POST as submit } from "@/app/api/account/requests/route";

const batchId = "0ad0be00-4d04-4722-bdb0-3c6259036206";
const request = (body: unknown) => new Request("http://haven.test", { method: "POST", body: JSON.stringify(body) });
const approve = () => review(request({ batchId, decision: "approve" }));
const row = {
  id: "r", priority: "normal", approval_status: "pending", department: "maintenance", request: "Maintenance concern",
  requested_action: { repair: { equipment: "lock", flags: ["trapped"], issue: "Door will not open", priority: "normal" } },
  reservations: { room_id: "RM-101" },
};
function pending(rows: unknown[], conflict = false) {
  const entries = {
    select: vi.fn().mockReturnThis(), in: vi.fn().mockResolvedValue({ data: rows }),
    eq: vi.fn(),
  };
  entries.eq.mockReturnValueOnce(entries).mockReturnValueOnce({ data: rows, in: entries.in });
  const write = {
    update: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: conflict ? null : { id: "r" } }),
  };
  db.from.mockReturnValueOnce(entries).mockReturnValueOnce(write);
  return write;
}
beforeEach(() => {
  vi.resetAllMocks();
  db.role = "front_desk";
  db.rpc.mockResolvedValue({ data: 1 });
});

describe("Automatic priority before Front Desk review", () => {
  it("does not run any read or write for unprivileged reviewers", async () => {
    db.role = "maintenance";
    expect((await approve()).status).toBe(403);
    expect(db.from).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("reassesses the impact flags before approving, ignoring the submitted priority", async () => {
    const write = pending([row]);
    expect((await approve()).status).toBe(200);
    expect(write.update).toHaveBeenCalledWith({ priority: "urgent" });
    expect(write.eq).toHaveBeenCalledWith("approval_status", "pending");
    expect(write.eq).toHaveBeenCalledWith("priority", "normal");
    expect(write.update.mock.invocationCallOrder[0]).toBeLessThan(db.rpc.mock.invocationCallOrder[0]);
    expect(db.rpc).toHaveBeenCalledWith("front_desk_review_guest_request_batch", expect.objectContaining({ p_batch_id: batchId }));
  });
  it("leaves an entire mixed batch pending when the repair has no room", async () => {
    const write = pending([{ ...row, department: "housekeeping" }, { ...row, reservations: null }]);
    const result = await approve();
    expect(result.status).toBe(409);
    expect((await result.json()).error).toContain("Assign a room");
    expect(write.update).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("never downgrades an existing higher priority", async () => {
    const write = pending([{ ...row, priority: "critical" }]);
    expect((await approve()).status).toBe(200);
    expect(write.update).not.toHaveBeenCalled();
  });
  it("refuses to approve when the priority changed concurrently", async () => {
    pending([row], true);
    expect((await approve()).status).toBe(409);
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("does not require a room for rejection", async () => {
    expect((await review(request({ batchId, decision: "reject", note: "Duplicate" }))).status).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("front_desk_review_guest_request_batch", expect.objectContaining({ p_decision: "reject" }));
  });
  it.each([
    ["Extra towels", "normal"],
    ["VIP, extra towels please", "normal"],
    ["Guest is waiting in the lobby", "urgent"],
    ["No clean towels", "high"],
    ["Broken glass in the hallway", "urgent"],
  ])("sets non-maintenance priority for %s", async (description, priority) => {
    db.role = "guest";
    db.rpc.mockResolvedValueOnce({ data: [{ id: "r" }] });
    const write = pending([{ ...row, request: description, department: "housekeeping" }]);
    const result = await submit(request({ reservationId: "RSV-1", idempotencyKey: batchId, description, requestTypes: ["extra_towels"] }));
    expect(result.status).toBe(201);
    expect((await result.json()).warning).toBeUndefined();
    if (priority === "normal") expect(write.update).not.toHaveBeenCalled();
    else expect(write.update).toHaveBeenCalledWith({ priority });
  });
});
