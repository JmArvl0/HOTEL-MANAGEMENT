import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ role: "owner", fail: "", cap: [] as string[] }));
vi.mock("next-auth", () => ({ getServerSession: async () => state.role ? { user: { id: "u-1", role: state.role } } : null }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => {
  const shift = { staff_user_id: "u-9", opening_amount: 5000, opened_at: "2026-10-01T00:00:00Z", closed_at: "2026-10-01T06:00:00Z", expected_cash: 6000, actual_cash: 5900, variance: -100, close_notes: null, reconciled_by: null, reconciliation_notes: null };
  const rows: Record<string, Record<string, unknown>[]> = {
    user_accounts: [{ id: "u-1", role: "owner", active: true, recovery_required: false }, { id: "u-9", name: "Carla" }],
    cash_shifts: [{ ...shift, id: "S-1", status: "closed" }, { ...shift, id: "S-2", status: "reconciled" }, { ...shift, id: "S-3", status: "open", closed_at: null }],
    payments: [{ id: "P-1", reservation_id: "R-1", cash_shift_id: "S-3", purpose: "deposit", method: "cash", amount: 1000, status: "paid", created_at: "2026-10-01T01:00:00Z" }],
    invoices: [{ id: "I-1", reservation_id: "R-1", guest_name: "Ana", amount: 3000, paid: 1000, balance: 2000, credit_balance: 0, status: "partial" }],
    reservations: [{ id: "R-1", confirmation_number: "HV-1", guest_name: "Ana", status: "checked_out", check_in: "2026-10-01", check_out: "2026-10-02", room_number: "305" }],
    refund_requests: [{ id: "F-1", reservation_id: "R-1", eligible_amount: 100, status: "pending", created_at: "2026-10-01T01:00:00Z" }],
    finance_handoffs: [{ id: "H-1", kind: "refund_request", source_id: "F-1", business_date: "2026-10-01", amount_centavos: 10000, payload: { reservationId: "R-1" }, status: "accepted", created_at: "2026-10-01T01:00:00Z" }],
    hotel_night_audits: [{ business_date: "2026-10-01", snapshot: { received: 1000, refunds: 0, roomAccrual: null } }], xendit_payment_reviews: [], folio_charges: [], room_charge_postings: [], financial_adjustments: [],
    payment_reconciliations: [], financial_documents: [], hotel_fee_catalog: [{ code: "LATE", name: "Late checkout", unit_amount: "800.00", active: true, version: 2 }],
    hotel_operational_policies: [{ key: "default", hotel_timezone: "Asia/Manila", day_close_primary_id: null, day_close_backup_id: null, manager_correction_limit: "5000.00", manager_correction_limit_version: 4 }],
  };
  return { supabase: { from: (table: string) => {
    let tests: ((row: Record<string, unknown>) => boolean)[] = [];
    const found = () => rows[table].filter(row => tests.every(test => test(row))), broken = () => state.fail === table;
    const query = { select: () => query, returns: () => query, order: () => query, gte: (key: string, value: string) => { tests = [...tests, row => String(row[key]) >= value]; return query; }, is: (key: string, value: unknown) => { tests = [...tests, row => row[key] === value]; return query; },
      eq: (key: string, value: unknown) => { tests = [...tests, row => row[key] === value]; return query; }, in: (key: string, values: unknown[]) => { tests = [...tests, row => values.includes(row[key])]; return query; },
      range: async (from: number) => broken() ? { data: null, error: new Error("down") } : { data: from ? [] : found(), error: null },
      single: async () => broken() ? { data: null, error: new Error("down") } : { data: found()[0], error: null }, maybeSingle: async () => ({ data: found()[0] ?? null, error: null }) };
    return query;
  } } };
});
import { GET } from "@/app/api/owner/money/route";

beforeEach(() => { state.role = "owner"; state.fail = ""; });
it("gives the Owner every part in one read, with drawers of any age", async () => {
  const response = await GET(), { data } = await response.json();
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(data).toMatchObject({ folios: [{ id: "I-1", due: 2000, when: "left" }], openDrawers: [{ id: "S-3", received: 1000 }], records: [{ id: "H-1", who: "Ana", amount: 100, state: "accepted" }], days: [{ date: "2026-10-01", received: 1000, refunded: 0, rooms: null }],
    totals: { received: 1000, refunded: 0, net: 1000 }, fees: [{ code: "LATE", unit_amount: 800, version: 2 }], limit: { amount: 5000, version: 4 } });
  expect(data.drawers.map((drawer: { id: string }) => drawer.id)).toEqual(["S-1", "S-2"]);
});
it("refuses everyone else", async () => {
  for (const role of ["manager", "admin", "front_desk", "housekeeping", "maintenance", "accounting", "guest"]) { state.role = role; expect((await GET()).status, role).toBe(403); }
  state.role = ""; expect((await GET()).status).toBe(401);
});
it("returns an error instead of partial amounts when any part fails", async () => {
  for (const table of ["hotel_operational_policies", "invoices", "reservations", "cash_shifts", "payments", "finance_handoffs", "refund_requests", "hotel_night_audits", "xendit_payment_reviews", "payment_reconciliations", "financial_documents", "hotel_fee_catalog"]) {
    state.fail = table; const response = await GET(); expect(response.status, table).toBe(503); expect((await response.json()).data, table).toBeUndefined();
  }
});
