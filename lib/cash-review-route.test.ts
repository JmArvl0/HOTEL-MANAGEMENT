import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ role: "manager", fail: "", writes: 0 }));
vi.mock("@/lib/financial-route", () => ({
  guardFinancial: async (allow: (role: string) => boolean, denial: string) => allow(state.role) ? { actorId: "u-1", role: state.role, client: {
    from: (table: string) => {
      const shift = { staff_user_id: "u-9", opening_amount: 5000, opened_at: "2026-12-22T00:00:00Z", closed_at: "2026-12-22T06:00:00Z", expected_cash: 6000, actual_cash: 5900, variance: -100, close_notes: null, reconciled_by: null, reconciliation_notes: null };
      const rows: Record<string, unknown[]> = { cash_shifts: [{ ...shift, id: "S-1", status: "closed" }, { ...shift, id: "S-2", status: "reconciled" }], user_accounts: [{ id: "u-9", name: "Carla" }],
        payments: [{ id: "P-1", cash_shift_id: "S-1", purpose: "deposit", amount: 1000 }, { id: "P-2", reservation_id: "R-1", cash_shift_id: null, purpose: "deposit", amount: 800, reference: "X", created_at: "2026-10-09T01:00:00Z", cash_exception_reviews: null }],
        refund_requests: [{ id: "F-1", reservation_id: "R-1", reason: "", eligible_amount: 100, exception_approval_id: null, status: "pending", processed_at: null, reference: null, created_at: "2026-12-20T01:00:00Z" }],
        finance_handoffs: [{ source_id: "F-1", status: "accepted", finance_reference: null, decision_note: null, decided_at: null, created_at: "2026-12-20T01:00:00Z" }], reservations: [{ id: "R-1", confirmation_number: "HV-1", guest_name: "Ana" }] };
      let tests: ((row: Record<string, unknown>) => boolean)[] = [];
      const query = { select: () => query, gte: () => query, returns: () => query, order: () => query, is: (key: string, value: unknown) => { tests = [...tests, row => row[key] === value]; return query; },
        eq: (key: string, value: unknown) => { tests = [...tests, row => !(key in row) || row[key] === value]; return query; }, in: (key: string, values: unknown[]) => { tests = [...tests, row => values.includes(row[key])]; return query; },
        range: async (from: number) => state.fail === table ? { data: null, error: new Error("down") } : { data: from ? [] : (rows[table] ?? []).filter(row => tests.every(test => test(row as Record<string, unknown>))), error: null },
        single: async () => ({ data: { hotel_timezone: "Asia/Manila", day_close_primary_id: "u-0", day_close_backup_id: "u-1" }, error: null }) };
      return query;
    } } } : Response.json({ error: denial }, { status: 403 }),
  guardFailed: (value: unknown) => value instanceof Response,
}));
import { GET } from "@/app/api/manager/cash-review/route";

beforeEach(() => { state.role = "manager"; state.fail = ""; });
it("gives the Manager drawers, loose cash and refund steps in one read", async () => {
  const { data } = await (await GET()).json();
  expect(data).toMatchObject({ assigned: true, drawers: [{ id: "S-1", who: "Carla", received: 1000, other: 0, reviewed: false }, { id: "S-2", reviewed: true }], loose: [{ id: "P-2", guest: "Ana" }], refunds: [{ id: "F-1", stage: "accepted", booking: "HV-1" }] });
});
it("refuses other roles", async () => {
  for (const role of ["front_desk", "admin", "housekeeping", "owner"]) { state.role = role; expect((await GET()).status, role).toBe(403); }
});
it("returns an error instead of partial amounts", async () => {
  for (const table of ["cash_shifts", "payments", "refund_requests", "finance_handoffs", "reservations"]) { state.fail = table; expect((await GET()).status, table).toBe(503); }
});
