import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/account/reservations/[id]/change-request/route";

const state = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn(), notify: vi.fn(), owned: null as Record<string, unknown> | null, filters: [] as unknown[] }));
vi.mock("next-auth", () => ({ getServerSession: state.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/notifications", () => ({ notifyWithOptionalEmail: state.notify }));
vi.mock("@/lib/supabase", () => {
  const chain = { select: () => chain, eq: (...args: unknown[]) => { state.filters.push(args); return chain; }, maybeSingle: async () => ({ data: state.owned, error: null }) };
  return { supabase: { rpc: state.rpc, from: () => chain } };
});

const params = { params: Promise.resolve({ id: "R1" }) };
const preview = (query = "checkIn=2027-02-10&checkOut=2027-02-13&roomType=Deluxe%20King") => GET(new Request(`https://hotel.example.invalid/api?${query}`), params);
const change = { checkIn: "2027-02-10", checkOut: "2027-02-13", roomType: "Deluxe King", reason: "One more night", idempotencyKey: "11111111-1111-4111-8111-111111111111" };
const confirm = (extra: object) => POST(new Request("https://hotel.example.invalid/api", { method: "POST", body: JSON.stringify({ ...change, ...extra }) }), params);

beforeEach(() => {
  state.session.mockReset().mockResolvedValue({ user: { id: "guest-1", role: "guest" } });
  state.rpc.mockReset(); state.notify.mockReset(); state.filters.length = 0;
  state.owned = { id: "R1", confirmation_number: "HVN-1", check_in: "2027-02-10", check_out: "2027-02-12", room_type: "Deluxe King", guests: 2 };
});

it("previews the old and new total for the guest's own booking without telling anyone", async () => {
  state.rpc.mockResolvedValue({ data: { calculatedTotal: 14700, paymentDifference: 4900, requiresReview: false }, error: null });
  expect(await (await preview()).json()).toEqual({ data: { currentTotal: 9800, total: 14700, difference: 4900, requiresReview: false } });
  expect(state.rpc.mock.calls.map(([name]) => name)).toEqual(["customer_preview_reservation_change"]);
  expect(state.filters).toContainEqual(["user_id", "guest-1"]);
  expect(state.notify).not.toHaveBeenCalled();
});

it("refuses visitors, staff, other guests' bookings and bad dates", async () => {
  state.session.mockResolvedValueOnce(null);
  expect((await preview()).status).toBe(401);
  state.session.mockResolvedValueOnce({ user: { id: "s", role: "front_desk" } });
  expect((await preview()).status).toBe(403);
  expect((await preview("checkIn=soon")).status).toBe(400);
  state.owned = null;
  expect((await preview()).status).toBe(404);
  expect(state.rpc).not.toHaveBeenCalled();
});

it("never changes a booking without the price the guest saw", async () => {
  expect((await confirm({})).status).toBe(400);
  expect(state.rpc).not.toHaveBeenCalled();
  state.rpc.mockResolvedValue({ data: null, error: { message: "CHANGE_PREVIEW_MOVED" } });
  const moved = await confirm({ expectedTotal: 14700, expectedReview: false });
  expect([moved.status, (await moved.json()).code]).toEqual([409, "CHANGE_PREVIEW_MOVED"]);
  expect(state.rpc).toHaveBeenCalledWith("customer_confirm_reservation_change", expect.objectContaining({ p_expected_total: 14700, p_expected_review: false }));
  expect(state.notify).not.toHaveBeenCalled();
});
