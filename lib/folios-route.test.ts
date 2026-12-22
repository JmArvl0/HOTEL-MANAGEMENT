import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ role: "manager", fail: false }));
vi.mock("@/lib/financial-route", () => ({
  guardFinancial: async (allow: (role: string) => boolean, denial: string) => allow(state.role) ? { actorId: "u-1", role: state.role, client: {
    from: (table: string) => {
      const rows: Record<string, unknown[]> = { invoices: [{ id: "I-1", reservation_id: "R-1", guest_name: "Ana", amount: 900, paid: 400, balance: 500, credit_balance: 0, status: "partial" }], reservations: [{ id: "R-1", status: "checked_out", check_in: "2026-12-01", check_out: "2026-12-02", room_number: "101" }] };
      const query = { select: () => query, eq: () => query, returns: () => query, order: () => query, range: async (from: number) => state.fail ? { data: null, error: new Error("down") } : { data: from ? [] : rows[table] ?? [], error: null },
        single: async () => ({ data: { hotel_timezone: "Asia/Manila", day_close_primary_id: "u-0", day_close_backup_id: "u-1", manager_correction_limit: "5000.00" }, error: null }) };
      return query;
    } } } : Response.json({ error: denial }, { status: 403 }),
  guardFailed: (value: unknown) => value instanceof Response,
}));
import { GET } from "@/app/api/manager/folios/route";

beforeEach(() => { state.role = "manager"; state.fail = false; });
it("gives the Manager the folios and their own correction rights", async () => {
  const { data } = await (await GET()).json();
  expect(data).toMatchObject({ assigned: true, limit: 5000, folios: [{ guest: "Ana", when: "left", due: 500 }] });
});
it("refuses other roles", async () => {
  for (const role of ["front_desk", "admin", "housekeeping", "owner"]) { state.role = role; expect((await GET()).status, role).toBe(403); }
});
it("returns an error instead of partial amounts", async () => { state.fail = true; expect((await GET()).status).toBe(503); });
