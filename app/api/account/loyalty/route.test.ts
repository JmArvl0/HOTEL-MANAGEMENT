import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const { session, from } = vi.hoisted(() => ({ session: vi.fn(), from: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { from } }));

const request = () => new Request("http://localhost/api/account/loyalty?view=redemption&user_id=other");
const profile = { id: "profile", loyalty_points: 85, lifetime_spend: 5200, loyalty_tier: "silver" };
function query(data: unknown, error: unknown = null) {
  return {
    data, error, select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(), neq: vi.fn().mockReturnThis(), gte: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockReturnThis(),
  };
}

beforeEach(() => {
  from.mockReset();
  session.mockReset().mockResolvedValue({ user: { role: "guest", id: "account" } });
});

describe("Guest loyalty bills", () => {
  it.each([[null, 401], [{ role: "owner" }, 403], [{ role: "guest", disabled: true }, 401]] as const)(
    "protects eligible invoices for %j", async (user, code) => {
      session.mockResolvedValueOnce(user && { user });
      expect((await GET(request())).status).toBe(code);
      expect(from).not.toHaveBeenCalled();
    });

  it("restricts the offer to the signed-in guest, eligible stays and outstanding bills", async () => {
    const guest = query(profile);
    const bills = query([
      { id: "r1", confirmation_number: "HVN1", check_in: "2026-02-01", check_out: "2026-02-05", room_type: "King",
        status: "checked_in", invoices: [{ balance: "23.50" }], guest_id: "private" },
      { id: "r2", invoices: [] },
      { id: "r3", invoices: [{ balance: 0.95 }] },
    ]);
    from.mockReturnValueOnce(guest).mockReturnValueOnce(bills);
    const body = await (await GET(request())).json();
    expect(from.mock.calls).toEqual([["guests"], ["reservations"]]);
    expect(guest.eq).toHaveBeenCalledWith("user_account_id", "account");
    expect(bills.eq.mock.calls).toEqual([["user_id", "account"], ["guest_id", "profile"]]);
    expect(bills.in).toHaveBeenCalledWith("status", ["confirmed", "checked_in"]);
    expect(bills.neq).toHaveBeenCalledWith("invoices.status", "cancelled");
    expect(bills.gte).toHaveBeenCalledWith("invoices.balance", 1);
    expect(body.data).toEqual({ points: 85, stays: [
      { id: "r1", reference: "HVN1", checkIn: "2026-02-01", checkOut: "2026-02-05", room: "King", current: true, balance: 23.5 },
    ] });
  });

  it("skips invoices without a points balance and on ordinary dashboard reads", async () => {
    from.mockReturnValueOnce(query({ ...profile, loyalty_points: 0 }));
    expect((await (await GET(request())).json()).data).toEqual({ points: 0, stays: [] });
    from.mockReturnValueOnce(query(profile)).mockReturnValueOnce(query([]));
    await GET(new Request("http://localhost/api/account/loyalty"));
    expect(from.mock.calls).toEqual([["guests"], ["guests"], ["guest_loyalty_ledger"]]);
  });

  it("reports lookup failures instead of showing an empty ledger or no eligible bills", async () => {
    for (const url of [request(), new Request("http://localhost/api/account/loyalty")]) {
      from.mockReturnValueOnce(query(profile)).mockReturnValueOnce(query(null, { message: "internal" }));
      const response = await GET(url);
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain("internal");
    }
  });
});
