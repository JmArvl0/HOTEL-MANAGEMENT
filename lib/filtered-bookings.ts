import type { SupabaseClient } from "@supabase/supabase-js";
import type { BookingFilters } from "./booking-filters";
import type { BookingPageQuery, BookingPageRow } from "./front-office-booking-fallback";
import { hotelToday } from "./booking";
import type { Readiness } from "./hotel-operations";

const pageSize = 10;
type Options = BookingPageQuery & BookingFilters & { todayOnly?: "1" };
type Candidate = BookingPageRow & { booking_group_id: string | null } & { invoices: { id: string; balance: number | null }[] };

// Read the same first invoice as hotel_front_office_booking_page. A missing
// invoice must never be treated as a settled folio.
function withBalance({ invoices, ...row }: Candidate) {
  return { ...row, folio_balance: invoices[0]?.balance ?? null };
}

/** Adds the "Room 1 of 3" label the normal list gets from its RPC. */
async function withGroups(client: SupabaseClient, rows: ReturnType<typeof withBalance>[]) {
  const ids = [...new Set(rows.flatMap(row => row.booking_group_id ?? []))];
  if (!ids.length) return rows;
  const [groups, members] = await Promise.all([
    client.from("booking_groups").select("id,reference").in("id", ids),
    client.from("reservations").select("id,booking_group_id,group_position").in("booking_group_id", ids),
  ]);
  if (groups.error || members.error) throw groups.error ?? members.error;
  return rows.map(row => {
    const group = groups.data.find(item => item.id === row.booking_group_id);
    return group ? { ...row, booking_group: {
      ...group, position: members.data.find(item => item.id === row.id)?.group_position,
      size: members.data.filter(item => item.booking_group_id === group.id).length,
    } } : row;
  });
}

function matchesBalance(value: number | null, filter: Options["balance"]) {
  if (!filter) return true;
  if (value == null) return filter === "unknown";
  return filter === "due" ? value > 0 : filter === "credit" ? value < 0 : filter === "clear" && Number(value) === 0;
}

async function assess(client: SupabaseClient, actor: string, rows: BookingPageRow[], signal?: AbortSignal) {
  const entries: Record<string, Readiness> = {};
  for (let i = 0; i < rows.length; i += 20) {
    signal?.throwIfAborted();
    const { data, error } = await client.rpc("hotel_staff_arrival_readiness", {
      p_actor: actor, p_reservation_ids: rows.slice(i, i + 20).map(row => row.id),
    });
    if (error) throw error;
    Object.assign(entries, data);
  }
  return entries;
}

/** Advanced filters are evaluated before pagination. The normal list still
 * uses the existing RPC. Only matching candidates for composite filters
 * need scanning, in bounded batches on the server. */
export async function filteredBookings(client: SupabaseClient, actor: string, options: Options, signal?: AbortSignal): Promise<{
  rows: ReturnType<typeof withBalance>[]; page: number; total: number; assessments?: Record<string, Readiness>;
}> {
  const today = hotelToday();
  const needle = options.search.trim().toLowerCase();
  const requiresScan = Boolean(needle || options.readiness || options.balance);
  function query() {
    let q = client.from("reservations")
      .select("id,confirmation_number,guest_name,room_type,room_id,room_number,check_in,check_out,expected_arrival,payment_status,identity_status,status,created_at,booking_group_id,invoices(id,balance)",
        requiresScan ? {} : { count: "exact" })
      .order("created_at", { ascending: false }).order("id")
      .order("id", { referencedTable: "invoices" }).limit(1, { referencedTable: "invoices" });
    if (options.scope === "window") q = q.lte("check_in", options.through!).gt("check_out", options.from!);
    // The Desk counts a departure once, as part of the in-house population.
    // Restrict the combined hotel day before any advanced filters or pagination.
    if (options.todayOnly) q = q.or(`status.eq.checked_in,and(status.in.(pending,confirmed),check_in.eq.${today})`);
    switch (options.queue) {
      case "arrivals": q = q.in("status", ["pending", "confirmed"]).eq("check_in", today); break;
      case "upcoming": q = q.in("status", ["pending", "confirmed"]).gt("check_in", today); break;
      case "in_house": q = q.eq("status", "checked_in"); break;
      case "departures": q = q.eq("status", "checked_in").eq("check_out", today); break;
      case "closed": q = options.closed === "all" ? q.in("status", ["cancelled", "no_show", "checked_out"]) : q.eq("status", options.closed); break;
    }
    if (options.roomType) q = q.eq("room_type", options.roomType);
    if (options.source) q = q.ilike("source", options.source);
    if (options.payment) q = q.eq("payment_status", options.payment);
    if (options.assignment) q = options.assignment === "assigned" ? q.not("room_id", "is", null) : q.is("room_id", null);
    if (options.readiness) q = q.eq("status", "confirmed").lte("check_in", today);
    return signal ? q.abortSignal(signal) : q;
  }

  if (!requiresScan) {
    const start = (options.page - 1) * pageSize;
    const { data, count, error } = await query().range(start, start + pageSize - 1);
    if (error && error.code !== "PGRST103") throw error;
    if (options.page > 1 && !data?.length) return filteredBookings(client, actor, { ...options, page: 1 }, signal);
    return { rows: await withGroups(client, (data ?? []).map(withBalance)), total: count ?? 0, page: options.page };
  }

  // Count all matches, but retain only one page. If the requested page
  // no longer exists, the last non-empty page is still available.
  let total = 0;
  let rows: ReturnType<typeof withBalance>[] = [];
  let assessments: Record<string, Readiness> = {};
  for (let offset = 0; ; offset += 250) {
    signal?.throwIfAborted();
    const { data, error } = await query().range(offset, offset + 249);
    if (error) throw error;
    const candidates = data.map(withBalance).filter(row =>
      matchesBalance(row.folio_balance, options.balance) &&
      (!needle || [row.guest_name, row.confirmation_number, row.room_number, row.id].join(" ").toLowerCase().includes(needle)));
    const batch = options.readiness ? await assess(client, actor, candidates, signal) : undefined;
    for (const row of candidates) {
      const entry = batch?.[row.id];
      if (options.readiness) {
        if (!Array.isArray(entry?.checkIn)) throw new Error("Missing arrival assessment");
        if ((entry.checkIn.length === 0) !== (options.readiness === "ready")) continue;
      }
      total++;
      if (total > options.page * pageSize) continue;
      if (rows.length === pageSize) {
        rows = [];
        assessments = {};
      }
      rows.push(row);
      if (entry) assessments[row.id] = entry;
    }
    if (data.length < 250) break;
  }
  const page = Math.min(options.page, Math.max(1, Math.ceil(total / pageSize)));
  return { rows: await withGroups(client, rows), total, page, assessments: options.readiness ? assessments : undefined };
}
