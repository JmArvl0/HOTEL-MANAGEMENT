import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/staff/reservations/[id]/cancellation-preview/route";

const state = vi.hoisted(() => ({ auth: vi.fn(), from: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: state.auth }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { from: state.from } }));

const checkIn = "2027-02-01";
const groupId = "11111111-1111-4111-8111-111111111111";
const reservation = (id: string) => ({ id, check_in: checkIn, booking_group_id: groupId, status: "confirmed",
  operational_policy_snapshot: { noShowCutoffTime: "22:00:00", hotelTimezone: "Asia/Manila" } });
const tables: Record<string, Record<string, string | number | object>[]> = {
  reservations: [reservation("a"), reservation("b"), { ...reservation("c"), status: "checked_in" }],
  payments: [
    { reservation_id: "a", amount: 500, status: "paid", purpose: "reservation_deposit" },
    { reservation_id: "a", amount: 1000, status: "paid", purpose: "advance" },
    { reservation_id: "b", amount: 3000, status: "pending_verification", purpose: "reservation_deposit" },
    { reservation_id: "b", amount: 2000, status: "paid", purpose: "reservation_deposit" },
    { reservation_id: "b", amount: 200, status: "paid", purpose: "refund" },
  ],
  invoices: [{ reservation_id: "a", amount: 5000 }, { reservation_id: "b", amount: 6000 }],
  folio_charges: [{ reservation_id: "a", id: "ride", amount: 180, category: "transportation", status: "posted" }],
  financial_adjustments: [{ reservation_id: "a", source_charge_id: "ride", amount: 30, transaction_type: "reversal" }],
};
function setup(role: string) {
  state.auth.mockResolvedValue({ user: { id: "operator", role } });
  state.from.mockImplementation((table: string) => {
    let data = tables[table];
    const query = {
      select: () => query,
      eq: (key: string, value: string) => { data = data.filter(row => row[key] === value); return query; },
      in: (key: string, values: string[]) => { data = data.filter(row => values.includes(String(row[key]))); return query; },
      get data() { return data; },
    };
    return query;
  });
}
const get = (id: string, group = false) => GET(new Request("https://hotel.example.invalid/preview" + (group ? "?groupId=" + groupId : "")), { params: Promise.resolve({ id }) });
afterEach(() => { vi.resetAllMocks(); vi.useRealTimers(); });

it("reads one batch per table for the group and isolates paid receipts, refunds and retained charges", async () => {
  setup("front_desk");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-22T06:00Z"));
  const result = await get("a", true);
  expect(result.status).toBe(200);
  expect((await result.json()).data).toMatchObject([
    { id: "a", depositPaid: 500, netPaid: 1500, feeAmount: 250, retainedCharges: 150, eligibleAmount: 1100 },
    { id: "b", depositPaid: 2000, netPaid: 1800, feeAmount: 1000, retainedCharges: 0, eligibleAmount: 800 },
  ]);
  expect(state.from).toHaveBeenCalledTimes(5);
});

it("follows the frozen cutoff in hotel time and only allows the booked group", async () => {
  setup("manager");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-02-01T13:59:59Z"));
  expect((await (await get("a")).json()).data[0].cutoffReached).toBe(false);
  vi.setSystemTime(new Date("2027-02-01T14:00:00Z"));
  expect((await (await get("a")).json()).data[0].cutoffReached).toBe(true);
  setup("owner");
  expect((await get("unrelated", true)).status).toBe(404);
  expect((await get("c")).status).toBe(409);
});

it("keeps guest and other roles out of staff financial previews", async () => {
  for (const role of ["guest", "accounting", "admin", "housekeeping", "maintenance"]) {
    setup(role);
    expect((await get("a")).status).toBe(403);
  }
  expect(state.from).not.toHaveBeenCalled();
});
