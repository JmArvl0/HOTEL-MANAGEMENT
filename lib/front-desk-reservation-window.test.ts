import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => [] as { table: string; method: string; args: unknown[] }[]);

vi.mock("@/lib/supabase", () => ({ supabase: { from: (table: string) => {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "order", "eq", "in", "or", "range"]) {
    query[method] = (...args: unknown[]) => { calls.push({ table, method, args }); return query; };
  }
  query.maybeSingle = async () => ({ data: { hotel_timezone: "Asia/Manila" }, error: null });
  query.then = (resolve: (value: unknown) => unknown) => {
    const offset = calls.filter(call => call.table === table && call.method === "range").at(-1)?.args[0];
    const data = offset === 0 && table === "reservations"
      ? [{ id: "RSV-1", guest_id: "GST-1" }, { id: "RSV-2", guest_id: null }]
      : offset === 0 && table === "invoices" ? [{ reservation_id: "RSV-1", balance: 120 }]
      : offset === 0 && table === "guests" ? [{ id: "GST-1", phone: "0917" }] : [];
    return Promise.resolve({ data, error: null }).then(resolve);
  };
  return query;
} } }));

const { FRONT_DESK_HISTORY_DAYS, listForRole } = await import("@/lib/staff-data");

describe("Front Desk reservation list", () => {
  it("reads active and upcoming stays plus a recent window, and only their folios and guests", async () => {
    const rows = await listForRole("reservations", "front_desk");
    expect(rows.map(row => [row.id, row.folio_balance, row.guest_phone])).toEqual([["RSV-1", 120, "0917"], ["RSV-2", null, null]]);
    expect(FRONT_DESK_HISTORY_DAYS).toBe(90);
    const window = calls.find(call => call.table === "reservations" && call.method === "or");
    expect(String(window?.args[0])).toMatch(/^status\.in\.\(pending,confirmed,checked_in\),check_out\.gte\.\d{4}-\d{2}-\d{2}$/);
    expect(calls).toContainEqual({ table: "invoices", method: "in", args: ["reservation_id", ["RSV-1", "RSV-2"]] });
    expect(calls).toContainEqual({ table: "guests", method: "in", args: ["id", ["GST-1"]] });
  });
});
