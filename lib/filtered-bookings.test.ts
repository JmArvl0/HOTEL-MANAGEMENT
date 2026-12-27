import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { filteredBookings } from "./filtered-bookings";
import { hotelToday } from "./booking";
import { bookingFilters } from "./booking-filters";

const base = { scope: "history", queue: "all", closed: "all", page: 1, search: "" } as const;

// Exercise Supabase's real request serialization and pagination against an
// in-memory PostgREST transport. No credentials or hotel data are used.
function fixture(balances: (number | null | undefined)[], missing = false) {
  const queries: URLSearchParams[] = [];
  const batches: string[][] = [];
  const rows = balances.map((balance, i) => ({
    id: "RSV-" + i, guest_name: "Test guest", room_number: "101", confirmation_number: "HV-" + i,
    invoices: balance === undefined ? [] : [{ id: "INV-" + i, balance }],
  }));
  const client = createClient("https://example.invalid", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/rpc/hotel_staff_arrival_readiness")) {
        const { p_actor, p_reservation_ids: ids } = JSON.parse(String(init?.body)) as { p_actor: string; p_reservation_ids: string[] };
        expect(p_actor).toBe("staff");
        batches.push(ids);
        return Response.json(missing ? {} : Object.fromEntries(ids.map(id => [id, {
          checkIn: id === "RSV-2" ? ["ROOM_NOT_READY"] : [],
        }])));
      }
      const params = url.searchParams;
      queries.push(params);
      const start = Number(params.get("offset"));
      const page = rows.slice(start, start + Number(params.get("limit")));
      return Response.json(page, { headers: { "content-range": start + "-" + (start + page.length - 1) + "/" + rows.length } });
    } },
  });
  return { client, queries, batches };
}

describe("Advanced booking filters", () => {
  it("restricts advanced Today results to arrivals and current stays before pagination", async () => {
    const { client, queries } = fixture(Array(15).fill(0));
    await filteredBookings(client, "staff", { ...base, todayOnly: "1", page: 2, assignment: "assigned" });
    expect(Object.fromEntries(queries[0])).toMatchObject({
      or: "(status.eq.checked_in,and(status.in.(pending,confirmed),check_in.eq." + hotelToday() + "))",
      room_id: "not.is.null", offset: "10", limit: "10",
    });
  });

  it("applies the full scope and exact room type before requesting the selected page", async () => {
    const { client, queries } = fixture(Array(15).fill(125));
    const result = await filteredBookings(client, "staff", { ...base, page: 2, scope: "window",
      from: "2026-12-19", through: "2026-12-21", queue: "closed", closed: "cancelled",
      payment: "partial", assignment: "unassigned", roomType: "Suite & Spa", source: "Front Desk" });
    expect(Object.fromEntries(queries[0])).toMatchObject({ check_in: "lte.2026-12-21", check_out: "gt.2026-12-19",
      status: "eq.cancelled", room_id: "is.null", room_type: "eq.Suite & Spa", source: "ilike.Front Desk",
      payment_status: "eq.partial", offset: "10", limit: "10", "invoices.limit": "1" });
    expect(result).toMatchObject({ page: 2, total: 15 });
    expect(result.rows).toHaveLength(5);
    expect(result.rows[0]).toMatchObject({ id: "RSV-10", folio_balance: 125 });
    expect(result.rows[0]).not.toHaveProperty("invoices");
  });

  it("combines text and balance beyond the first batch and distinguishes missing, zero and credit", async () => {
    const { client, queries } = fixture([...Array(250).fill(0), -25, undefined, null, 90]);
    const due = await filteredBookings(client, "staff", { ...base, search: "hV-253", balance: "due" });
    expect(queries.map(q => q.get("offset"))).toEqual(["0", "250"]);
    expect(due.rows.map(r => r.id)).toEqual(["RSV-253"]);
    for (const [balance, total] of [["unknown", 2], ["credit", 1], ["clear", 250]] as const) {
      const page = await filteredBookings(client, "staff", { ...base, balance, page: 99 });
      expect(page.total).toBe(total);
      expect(page.page).toBe(Math.ceil(total / 10));
    }
  });

  it("checks only eligible arrivals, in groups of 20, before paginating", async () => {
    const { client, queries, batches } = fixture(Array(22).fill(0));
    const result = await filteredBookings(client, "staff", { ...base, readiness: "ready", page: 3 });
    expect(queries[0].get("status")).toBe("eq.confirmed");
    expect(queries[0].get("check_in")).toBe("lte." + hotelToday());
    expect(batches.map(ids => ids.length)).toEqual([20, 2]);
    expect(result.total).toBe(21);
    expect(Object.keys(result.assessments!)).toEqual(["RSV-21"]);
    const blocked = await filteredBookings(client, "staff", { ...base, readiness: "blocked" });
    expect(blocked.rows.map(r => r.id)).toEqual(["RSV-2"]);
  });

  it("never infers readiness from missing data and rejects unsupported filters", async () => {
    const { client } = fixture([0], true);
    await expect(filteredBookings(client, "staff", { ...base, readiness: "ready" })).rejects.toThrow("Missing arrival");
    expect(bookingFilters.safeParse({ balance: "paid" }).success).toBe(false);
    expect(bookingFilters.safeParse({ source: "%" }).success).toBe(false);
  });
});
