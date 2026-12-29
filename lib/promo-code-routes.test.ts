import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as check } from "@/app/api/booking/promo-code/route";
import { GET, POST as propose } from "@/app/api/catalog/promo-codes/route";
import { POST as review } from "@/app/api/catalog/promo-codes/[id]/review/route";
import { POST as retire } from "@/app/api/catalog/promo-codes/[id]/retire/route";

const state = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), budget: vi.fn(), role: "manager", codes: [] as object[] }));
vi.mock("next-auth", () => ({ getServerSession: state.auth }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/auth-request-budget", () => ({ authRequestBudget: state.budget, requestAddress: () => "203.0.113.7" }));
vi.mock("@/lib/booking", async original => ({ ...await original<typeof import("@/lib/booking")>(), getBookingTimezone: async () => "Asia/Manila", hotelToday: () => "2026-12-20" }));
vi.mock("@/lib/supabase", () => ({ supabase: {
  rpc: state.rpc,
  from: (table: string) => {
    const query = {
      select: () => query, eq: () => query, is: () => query,
      order: () => table === "room_types" ? Promise.resolve({ data: [{ id: "r1", name: "King", active: true, base_rate: 4800, photo_urls: ["cover", "second"] }], error: null }) : query,
      range: async (from: number) => ({ data: from ? [] : state.codes, error: null }),
      maybeSingle: async () => ({ data: { id: "staff-1", role: state.role, active: true, recovery_required: false } }),
    };
    return query;
  },
} }));

const signIn = (role: string | null, extra = {}) => { state.role = role ?? ""; state.auth.mockResolvedValue(role && { user: { id: `${role}-1`, role, ...extra } }); };
const post = (body: unknown) => new Request("https://hotel.example.invalid/api", { method: "POST", body: JSON.stringify(body) });
const params = { params: Promise.resolve({ id: "promo-1" }) };
const stay = { code: "save20", roomType: "King", checkIn: "2026-12-24", checkOut: "2026-12-26" };
const proposal = { code: "SAVE20", discountType: "percent", discountValue: 20, bookFrom: "2026-12-20", bookTo: "2026-12-31", stayFrom: "2026-12-20", stayTo: "2027-01-31",
  roomTypeIds: [], minNights: null, minRoomAmount: null, maxUses: null, maxUsesPerGuest: 1, reason: "Low season" };

beforeEach(() => {
  signIn(null);
  state.codes = [];
  state.budget.mockReset().mockResolvedValue("allowed");
  state.rpc.mockReset().mockResolvedValue({ data: { code: "SAVE20", discountType: "percent", discountValue: 20, discount: "1000.00", roomCharge: "5000.00" }, error: null });
});

describe("guest promo code check", () => {
  it("shows a visitor the saving and limits checks by address", async () => {
    const response = await check(post(stay));
    expect(await response.json()).toEqual({ data: { code: "SAVE20", offer: "20% off", discount: 1000 } });
    expect(state.budget).toHaveBeenCalledWith("promo_code", "visitor:203.0.113.7", expect.anything());
    expect(state.rpc).toHaveBeenCalledWith("preview_promo_code", { p_code: "SAVE20", p_user: null, p_room_type: "King", p_check_in: stay.checkIn, p_check_out: stay.checkOut, p_hold: null });
  });
  it("checks a signed-in guest against their own uses, never an ID from the request", async () => {
    signIn("guest");
    await check(post({ ...stay, userId: "someone-else" }));
    expect(state.budget).toHaveBeenCalledWith("promo_code", "guest-1", expect.anything());
    expect(state.rpc).toHaveBeenCalledWith("preview_promo_code", expect.objectContaining({ p_user: "guest-1" }));
  });
  it("says why a code does not work", async () => {
    state.rpc.mockResolvedValue({ data: { reason: "PROMO_MIN_NIGHTS", detail: 3 }, error: null });
    const response = await check(post(stay));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "PROMO_MIN_NIGHTS", detail: 3 });
  });
  it.each([["limited", 429], ["unavailable", 503]])("stops before the database when the limit is %s", async (budget, status) => {
    state.budget.mockResolvedValue(budget);
    expect((await check(post(stay))).status).toBe(status);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("treats a malformed code as unknown and refuses staff", async () => {
    expect(await (await check(post({ ...stay, code: "!!" }))).json()).toMatchObject({ code: "PROMO_UNKNOWN" });
    signIn("manager");
    expect((await check(post(stay))).status).toBe(403);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("hides database errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.rpc.mockResolvedValue({ data: null, error: { message: "relation secret_table" } });
    const response = await check(post(stay));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("secret_table");
  });
});

describe("staff promo code routes", () => {
  it.each(["guest", "front_desk", "housekeeping", "maintenance"])("refuses %s everywhere", async role => {
    signIn(role);
    for (const response of [await GET(), await propose(post(proposal)), await review(post({ decision: "approve", reason: "Looks good" }), params), await retire(post({ reason: "Offer over" }), params)]) {
      expect(response.status).toBe(403);
    }
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("only a Manager proposes", async () => {
    state.rpc.mockResolvedValue({ data: "promo-1", error: null });
    signIn("manager");
    expect((await propose(post(proposal))).status).toBe(201);
    expect(state.rpc).toHaveBeenCalledWith("manager_propose_promo_code", expect.objectContaining({ p_code: "SAVE20", p_room_type_ids: null, p_actor_user_id: "staff-1" }));
    for (const role of ["owner", "admin"]) { signIn(role); expect((await propose(post(proposal))).status).toBe(403); }
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });
  it("only Owner or Admin reviews", async () => {
    signIn("manager");
    expect((await review(post({ decision: "approve", reason: "Looks good" }), params)).status).toBe(403);
    for (const role of ["owner", "admin"]) { signIn(role); expect((await review(post({ decision: "approve", reason: "Looks good" }), params)).status).toBe(200); }
    expect(state.rpc).toHaveBeenCalledTimes(2);
  });
  it.each(["manager", "owner", "admin"])("%s can stop a code", async role => {
    signIn(role);
    expect((await retire(post({ reason: "Offer over" }), params)).status).toBe(200);
    expect(state.rpc).toHaveBeenCalledWith("manager_retire_promo_code", { p_promo_id: "promo-1", p_reason: "Offer over", p_actor_user_id: "staff-1" });
  });
  it("explains a code that is already in use and rejects bad terms before the database", async () => {
    signIn("manager");
    state.rpc.mockResolvedValue({ data: null, error: { message: "PROMO_CODE_IN_USE" } });
    expect(await (await propose(post(proposal))).json()).toMatchObject({ code: "PROMO_CODE_IN_USE", error: "A waiting or active promo code already uses this name." });
    state.rpc.mockClear();
    expect((await propose(post({ ...proposal, discountValue: 120 }))).status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("lists codes with their live use count", async () => {
    signIn("owner");
    state.codes = [{ id: "a", code: "SAVE20" }, { id: "b", code: "NEW10" }];
    state.rpc.mockResolvedValue({ data: [{ promo_code_id: "a", uses: 3, discount_given: "1500.50" }], error: null });
    const body = await (await GET()).json();
    expect(body.today).toBe("2026-12-20");
    expect(body.roomTypes).toEqual([{ id: "r1", name: "King", active: true, base_rate: 4800, cover: "cover" }]);
    expect(body.data).toMatchObject([{ uses: 3, discount_given: 1500.5 }, { uses: 0, discount_given: 0 }]);
  });
});
