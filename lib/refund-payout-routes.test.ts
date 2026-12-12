import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/types";

const state = vi.hoisted(() => ({ role: "owner" as Role, rpc: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: async () => ({ user: { id: "actor", role: state.role } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: state.rpc } }));
import { POST } from "@/app/api/accounting/refunds/[id]/process/route";
import { POST as fail } from "@/app/api/accounting/refunds/[id]/fail/route";

const drawer = "11111111-1111-4111-8111-111111111111";
const params = { params: Promise.resolve({ id: "refund" }) };
const request = (body: unknown) => new Request("http://localhost/api/accounting/refunds/refund/process", { method: "POST", body: JSON.stringify(body) });
beforeEach(() => { state.role = "owner"; state.rpc.mockReset().mockResolvedValue({ data: [{ refund_status: "processed", refund_amount: 250 }], error: null }); });

// The Accounting role is retired and refund payouts stay with the Finance
// subsystem (finance_handoffs). The Owner records Finance's outcome through
// /api/owner/finance-handoffs, so the hotel payout routes execute for nobody.
describe("hotel refund payout routes after Accounting retirement", () => {
  it.each<Role>(["accounting", "owner", "manager", "front_desk", "admin", "guest"])("refuses %s payout before any database call", async role => {
    state.role = role;
    const response = await POST(request({ method: "cash", cashShiftId: drawer, reference: "voucher" }), params);
    expect(response.status).toBe(403);
    expect((await response.json()).error).toContain("Finance");
    expect((await fail(request({ reason: "Bank rejected the transfer" }), params)).status).toBe(403);
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
