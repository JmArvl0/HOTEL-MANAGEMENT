import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as roomOptions } from "@/app/api/account/reservations/[id]/room-options/route";
import { POST as changeRequest } from "@/app/api/account/reservations/[id]/change-request/route";
import { GET, POST as propose } from "@/app/api/catalog/stay-rules/route";
import { POST as review } from "@/app/api/catalog/stay-rules/[id]/review/route";
import { POST as retire } from "@/app/api/catalog/stay-rules/[id]/retire/route";
import { getActiveStayRules } from "@/lib/stay-rules-server";

const state = vi.hoisted(() => ({ auth: vi.fn(), rpc: vi.fn(), role: "manager", rules: { data: [] as object[] | null, error: null as object | null } }));
vi.mock("next-auth", () => ({ getServerSession: state.auth }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/booking", async original => ({
  ...await original<typeof import("@/lib/booking")>(), getBookingTimezone: async () => "Asia/Manila", hotelToday: () => "2026-12-20",
  getAvailability: async () => [{ id: "k", name: "King", availableUnits: 2 }, { id: "s", name: "Suite", availableUnits: 1 }],
}));
vi.mock("@/lib/supabase", () => ({ supabase: {
  rpc: state.rpc,
  from: (table: string) => {
    const query = {
      select: () => query, eq: () => query, is: () => query, lte: () => query, gte: async () => state.rules,
      order: () => table === "room_types" ? Promise.resolve({ data: [{ id: "k", name: "King", active: true, base_rate: 4800, photo_urls: ["cover", "second"] }], error: null }) : query,
      range: async (from: number) => state.rules.error ? { data: null, error: state.rules.error } : { data: from ? [] : state.rules.data, error: null },
      maybeSingle: async () => ({ data: table === "reservations"
        ? { id: "res-1", guests: 2, check_in: "2026-12-28", check_out: "2026-12-30", room_type: "King" }
        : { id: "staff-1", role: state.role, active: true, recovery_required: false } }),
    };
    return query;
  },
} }));

const signIn = (role: string) => { state.role = role; state.auth.mockResolvedValue({ user: { id: `${role}-1`, role } }); };
const post = (body: unknown) => new Request("https://hotel.example.invalid/api", { method: "POST", body: JSON.stringify(body) });
const params = { params: Promise.resolve({ id: "rule-1" }) };
const proposal = { kind: "min_stay", startDate: "2026-12-24", endDate: "2027-01-02", daysOfWeek: 127, roomTypeIds: [], minNights: "2", reason: "Holidays" };
const minimum = { kind: "min_stay", start_date: "2026-12-24", end_date: "2026-12-26", days_of_week: 127, room_type_ids: ["k"], min_nights: 3 };

beforeEach(() => {
  state.rules = { data: [], error: null };
  state.rpc.mockReset().mockResolvedValue({ data: "rule-1", error: null });
});
afterEach(() => vi.restoreAllMocks());

describe("staff stay rule routes", () => {
  it("supplies the rate and a single cover for a staff stay preview", async () => {
    signIn("admin");
    const response = await GET();
    expect((await response.json()).roomTypes).toEqual([{ id: "k", name: "King", active: true, base_rate: 4800, cover: "cover" }]);
  });
  it.each(["guest", "front_desk", "housekeeping", "maintenance"])("refuses %s everywhere", async role => {
    signIn(role);
    for (const response of [await GET(), await propose(post(proposal)), await review(post({ decision: "approve", reason: "Agreed" }), params), await retire(post({ reason: "Not needed" }), params)]) {
      expect(response.status).toBe(403);
    }
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("only a Manager proposes", async () => {
    signIn("manager");
    expect((await propose(post(proposal))).status).toBe(201);
    expect(state.rpc).toHaveBeenCalledWith("manager_propose_stay_rule", { p_kind: "min_stay", p_start_date: "2026-12-24", p_end_date: "2027-01-02",
      p_days_of_week: 127, p_room_type_ids: null, p_min_nights: 2, p_reason: "Holidays", p_actor_user_id: "staff-1" });
    await propose(post({ ...proposal, kind: "closed_to_arrival", minNights: null, roomTypeIds: ["05fd8571-ff9b-4368-a3a7-1419c953842e"] }));
    expect(state.rpc).toHaveBeenLastCalledWith("manager_propose_stay_rule", expect.objectContaining({ p_min_nights: null, p_room_type_ids: ["05fd8571-ff9b-4368-a3a7-1419c953842e"] }));
    for (const role of ["owner", "admin"]) { signIn(role); expect((await propose(post(proposal))).status).toBe(403); }
    expect(state.rpc).toHaveBeenCalledTimes(2);
  });
  it("only Owner or Admin reviews, and any of the three can stop a rule", async () => {
    signIn("manager");
    expect((await review(post({ decision: "approve", reason: "Agreed" }), params)).status).toBe(403);
    for (const role of ["owner", "admin"]) { signIn(role); expect((await review(post({ decision: "approve", reason: "Agreed" }), params)).status).toBe(200); }
    expect(state.rpc).toHaveBeenLastCalledWith("admin_review_stay_rule", { p_rule_id: "rule-1", p_decision: "approve", p_reason: "Agreed", p_actor_user_id: "staff-1" });
    for (const role of ["manager", "owner", "admin"]) { signIn(role); expect((await retire(post({ reason: "Not needed" }), params)).status).toBe(200); }
    expect(state.rpc).toHaveBeenLastCalledWith("manager_retire_stay_rule", { p_rule_id: "rule-1", p_reason: "Not needed", p_actor_user_id: "staff-1" });
  });
  it("rejects bad terms before the database and explains a decided rule", async () => {
    signIn("manager");
    expect((await propose(post({ ...proposal, minNights: 1 }))).status).toBe(400);
    expect(state.rpc).not.toHaveBeenCalled();
    signIn("owner");
    state.rpc.mockResolvedValue({ data: null, error: { message: "STAY_RULE_ALREADY_REVIEWED" } });
    const response = await review(post({ decision: "approve", reason: "Agreed" }), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "STAY_RULE_ALREADY_REVIEWED" });
  });
  it("says the list is unavailable before the migration is applied", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signIn("manager");
    state.rules = { data: null, error: { code: "PGRST205", message: "private" } };
    const response = await GET();
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: "Unable to load stay rules." });
  });
});

describe("stay rules lookup", () => {
  it.each(["PGRST205", "42P01"])("treats a missing table (%s) as no rules, without noise", async code => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.rules = { data: null, error: { code } };
    expect(await getActiveStayRules("2026-12-24", "2026-12-24")).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });
  it("logs any other failure and still returns no rules", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.rules = { data: null, error: { code: "57014" } };
    expect(await getActiveStayRules("2026-12-24", "2026-12-24")).toEqual([]);
    expect(log).toHaveBeenCalledOnce();
  });
});

describe("guest date changes", () => {
  const options = (checkIn: string, checkOut: string) => roomOptions(new Request(`https://hotel.example.invalid/api?checkIn=${checkIn}&checkOut=${checkOut}`), params);
  it("leaves out a room type that cannot take the new dates and says why", async () => {
    signIn("guest");
    state.rules = { data: [minimum], error: null };
    expect(await (await options("2026-12-24", "2026-12-26")).json()).toEqual({ notice: "Needs at least 3 nights for these dates.", data: [{ name: "Suite", availableUnits: 1 }] });
    expect(await (await options("2026-12-24", "2026-12-27")).json()).toEqual({ data: [{ name: "King", availableUnits: 2 }, { name: "Suite", availableUnits: 1 }] });
  });
  it("turns the database refusal into a message", async () => {
    signIn("guest");
    state.rpc.mockResolvedValue({ data: null, error: { message: "STAY_CLOSED_TO_ARRIVAL:2026-12-24" } });
    const response = await changeRequest(post({ checkIn: "2026-12-24", checkOut: "2026-12-26", reason: "Plans changed", idempotencyKey: "05fd8571-ff9b-4368-a3a7-1419c953842e", expectedTotal: 100, expectedReview: false }), params);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "STAY_CLOSED_TO_ARRIVAL", error: "No check-in on Dec 24." });
  });
});
