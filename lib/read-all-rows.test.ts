import { describe, expect, it } from "vitest";
import { fakeSupabase } from "./fake-supabase";
import { readAllRows } from "./read-all-rows";

describe("complete operational reads", () => {
  it.each(["code", "pair_key"])("reads tables keyed by %s without assuming an id column", async (key) => {
    const rows = Array.from({ length: 503 }, (_, i) => ({ [key]: String(502 - i).padStart(5, "0"), name: "Same label" }));
    const db = fakeSupabase({ keyed_records: rows });
    const result = await readAllRows(() => db.from("keyed_records").select("*").order("name"), key);
    expect(result.map(row => row[key])).toEqual(rows.map(row => row[key]).sort());
    expect(result).toHaveLength(503);
  });
  it("includes old rows beyond the first response without losing ordering", async () => {
    const rows = Array.from({ length: 1037 }, (_, i) => ({ id: String(i).padStart(5, "0"), balance: i === 0 ? 100 : 0 }));
    const db = fakeSupabase({ invoices: rows });
    const result = await readAllRows(() => db.from("invoices").select("id,balance").order("id"));
    expect(result).toHaveLength(1037);
    expect(result.reduce((n, row) => n + Number(row.balance), 0)).toBe(100);
    expect(new Set(result.map((row) => row.id)).size).toBe(1037);
  });

  it("continues when the server caps a page below the requested size", async () => {
    const rows = Array.from({ length: 23 }, (_, id) => ({ id }));
    const result = await readAllRows<{ id: number }>(() => ({
      order() { return this; },
      range: async (from: number, to: number) => ({ data: rows.slice(from, Math.min(to + 1, from + 7)), error: null }),
    }));
    expect(result).toEqual(rows);
  });

  it("propagates a failed later page instead of returning partial totals", async () => {
    await expect(readAllRows<{ id: number }>(() => ({
      order() { return this; },
      range: async (from: number) => from ? { data: null, error: new Error("offline read failure") }
        : { data: [{ id: 1 }], error: null },
    }))).rejects.toThrow("offline read failure");
  });

  // A real query can be asked for the matching count; these stand-ins answer like one.
  const counted = (total: number, cap = 500) => {
    const rows = Array.from({ length: total }, (_, id) => ({ id })), calls: number[] = [];
    let open = 0, together = 0;
    const read = () => readAllRows<{ id: number }>(() => ({
      order() { return this; },
      range(from: number, to: number) {
        calls.push(from);
        let count: number | null = null;
        return { setHeader: () => { count = total; }, then: (done: (page: unknown) => unknown) => {
          together = Math.max(together, ++open);
          return new Promise(resolve => setTimeout(resolve, 1)).then(() => { open--; return done({ data: rows.slice(from, Math.min(to + 1, from + cap)), error: null, count }); });
        } } as never;
      },
    }));
    return { read, rows, calls, together: () => together };
  };
  it("takes one trip when everything fits in the first page", async () => {
    for (const total of [0, 3, 500]) {
      const db = counted(total);
      expect(await db.read()).toEqual(db.rows);
      expect(db.calls).toEqual([0]);
    }
  });
  it("fetches the other pages together and keeps their order", async () => {
    const db = counted(1700);
    expect(await db.read()).toEqual(db.rows);
    expect(db.calls).toEqual([0, 500, 1000, 1500]);
    expect(db.together()).toBe(3);
  });
  it("still reads everything when the server sends smaller pages than asked", async () => {
    const db = counted(23, 7);
    expect(await db.read()).toEqual(db.rows);
  });
});
