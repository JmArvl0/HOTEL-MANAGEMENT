import { beforeEach, expect, it, vi } from "vitest";

const { rpc, session } = vi.hoisted(() => ({ rpc: vi.fn(), session: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));
import { PATCH } from "@/app/api/front-desk/reservations/[id]/guest/route";

const send = (body: unknown) => PATCH(new Request("https://hotel.example.invalid", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ id: "r1" }) });
beforeEach(() => {
  rpc.mockReset().mockResolvedValue({ error: null });
  session.mockResolvedValue({ user: { id: "u1", role: "front_desk" } });
});

it("passes a cleared field as empty and leaves the others unchanged", async () => {
  expect((await send({ notes: "" })).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("front_desk_update_guest", { p_reservation_id: "r1", p_phone: null, p_expected_arrival: null, p_operational_notes: "", p_staff_user_id: "u1" });
});
it("rejects an update with no fields", async () => {
  expect((await send({})).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
