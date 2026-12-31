import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const db = vi.hoisted(() => ({ session: vi.fn(), from: vi.fn(), policy: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: db.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: { from: db.from } }));

const policy = { day_close_primary_id: "primary", day_close_backup_id: "backup" };
const stay = { id: "stay-1", status: "checked_in" };
const read = () => GET(new Request("https://haven.test/api/staff/reservations/stay-1"), { params: Promise.resolve({ id: stay.id }) });

beforeEach(() => {
  vi.resetAllMocks();
  db.session.mockResolvedValue({ user: { id: "primary", role: "manager" } });
  db.policy.mockResolvedValue({ data: policy, error: null });
  db.from.mockImplementation((table: string) => {
    const query = {
      select: () => query, eq: () => query, order: () => query, limit: () => query, data: [],
      single: db.policy,
      maybeSingle: async () => ({ data: table === "reservations" ? stay : { id: "folio-1", balance: 400 } }),
    };
    return query;
  });
});

it.each([
  ["manager", "primary", true], ["manager", "backup", true], ["manager", "unassigned", false],
  ["front_desk", "primary", false], ["owner", "owner", true],
] as const)("returns only the correction flag to %s (%s)", async (role, id, canAdjust) => {
  db.session.mockResolvedValue({ user: { role, id } });
  const response = await read();
  expect(response.status).toBe(200);
  const { data } = await response.json();
  expect(data).toMatchObject({ reservation: stay, invoice: { balance: 400 }, canAdjust });
  expect(JSON.stringify(data)).not.toContain("day_close_");
  expect(db.policy).toHaveBeenCalledTimes(role === "manager" ? 1 : 0);
});

it("keeps the stay readable and hides Manager corrections when the assignment cannot be verified", async () => {
  db.policy.mockResolvedValueOnce({ data: policy, error: new Error("policy unavailable") })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ data: null, error: null });
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data } = await (await read()).json();
    expect(data).toMatchObject({ reservation: stay, canAdjust: false });
  }
});

it.each(["housekeeping", "guest", "accounting", "admin", "maintenance"])("rejects %s before accessing records", async role => {
  db.session.mockResolvedValue({ user: { role, id: "primary" } });
  expect((await read()).status).toBe(403);
  expect(db.from).not.toHaveBeenCalled();
});

const correctionRead = () => GET(new Request("https://haven.test/api/staff/reservations/stay-1?view=correction"), { params: Promise.resolve({ id: stay.id }) });

it.each(["front_desk", "guest", "admin", "housekeeping", "maintenance", "accounting"])("keeps the correction snapshot out of %s", async role => {
  db.session.mockResolvedValue({ user: { role, id: "primary" } });
  expect((await correctionRead()).status).toBe(403);
  expect(db.from).not.toHaveBeenCalled();
});

it.each([
  ["manager", "backup", true, 3700.5], ["manager", "other", false, 3700.5], ["owner", "owner", true, null],
] as const)("reads just one folio and its actual limit for %s (%s)", async (role, id, canAdjust, limit) => {
  db.session.mockResolvedValue({ user: { role, id } });
  const filters = new Map<string, string>();
  db.from.mockImplementation((table: string) => {
    const query = {
      select: () => query,
      eq: (field: string, value: string) => { filters.set(table, field + "=" + value); return query; },
      single: async () => ({ data: { ...policy, manager_correction_limit: "3700.50" } }),
      order: () => query, returns: () => query,
      range: async (start: number) => ({ data: !start && table === "invoices" ?
        [{ id: "F", reservation_id: stay.id, amount: 2500, balance: 2200, paid: 300 }] : [] }),
    };
    return query;
  });
  const result = await correctionRead();
  expect(result.status).toBe(200);
  const { data } = await result.json();
  expect(data).toMatchObject({ canAdjust, limit, folio: { id: "F", due: 2200, paid: 300 } });
  expect(JSON.stringify(data)).not.toContain("day_close_");
  expect(filters.get("reservations")).toBe("id=stay-1");
  for (const name of ["invoices", "folio_charges", "financial_adjustments", "room_charge_postings"]) {
    expect(filters.get(name)).toBe("reservation_id=stay-1");
  }
});
