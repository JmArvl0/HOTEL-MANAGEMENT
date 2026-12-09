import type { SupabaseClient } from "@supabase/supabase-js";
import { hotelToday } from "@/lib/booking";
import { readAllRows } from "@/lib/read-all-rows";
import { inReservationQueue, reservationOverlapsWindow, reservationQueues, type ReservationQueue } from "@/lib/reservation-workspace";

export type BookingPageRow = {
  id: string;
  confirmation_number: string | null;
  guest_name: string | null;
  room_type: string;
  room_id: string | null;
  room_number: string | null;
  check_in: string;
  check_out: string;
  payment_status: string | null;
  identity_status: string | null;
  status: string;
  created_at: string;
};

export type BookingPageQuery = {
  scope: "window" | "history" | "board";
  from?: string;
  through?: string;
  queue: ReservationQueue;
  closed: "all" | "checked_out" | "cancelled" | "no_show";
  search: string;
  page: number;
};

type InvoiceBalance = { id: string; reservation_id: string; balance: number | null };

export function buildBookingPage(rows: BookingPageRow[], invoices: InvoiceBalance[], query: BookingPageQuery, today: string) {
  const ordered = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
  const base = query.scope === "history" ? ordered : query.scope === "window" && query.from && query.through
    ? ordered.filter(row => reservationOverlapsWindow(row, query.from!, query.through!)) : [];
  const counts = Object.fromEntries(reservationQueues.map(({ value }) =>
    [value, base.filter(row => inReservationQueue(row, value, today)).length]
  )) as Record<ReservationQueue, number>;
  const needle = query.search.trim().toLowerCase();
  const filtered = base.filter(row => inReservationQueue(row, query.queue, today)
    && (query.queue !== "closed" || query.closed === "all" || row.status === query.closed)
    && (!needle || [row.guest_name, row.confirmation_number, row.room_number, row.id]
      .filter(Boolean).join(" ").toLowerCase().includes(needle)));
  const page = Math.min(query.page, Math.max(1, Math.ceil(filtered.length / 10)));
  const balanceByReservation = new Map<string, number | null>();
  for (const invoice of [...invoices].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!balanceByReservation.has(invoice.reservation_id)) balanceByReservation.set(invoice.reservation_id, invoice.balance);
  }
  const withBalance = (row: BookingPageRow) => ({ ...row, folio_balance: balanceByReservation.get(row.id) ?? null });
  return {
    page, total: filtered.length, counts,
    rows: filtered.slice((page - 1) * 10, page * 10).map(withBalance),
    daily: ordered.filter(row => row.status === "checked_in"
      || (["pending", "confirmed"].includes(row.status) && row.check_in <= today)).map(withBalance),
  };
}

type BookingPage = ReturnType<typeof buildBookingPage>;
type BookingPageEntry = BookingPage["rows"][number];

/** Accounting reads reservations for money only: drop room assignment and identity fields. */
export function accountingBookingPage(page: BookingPage) {
  const strip = (entry: BookingPageEntry) => {
    const row: Partial<BookingPageEntry> = { ...entry };
    delete row.room_id; delete row.room_number; delete row.identity_status;
    return row as Omit<BookingPageEntry, "room_id" | "room_number" | "identity_status">;
  };
  return { ...page, rows: page.rows.map(strip), daily: page.daily.map(strip) };
}

export async function loadBookingPageFallback(client: SupabaseClient, query: BookingPageQuery) {
  const [rows, invoices] = await Promise.all([
    readAllRows(() => client.from("reservations")
      .select("id,confirmation_number,guest_name,room_type,room_id,room_number,check_in,check_out,payment_status,identity_status,status,created_at")
      .order("created_at", { ascending: false })),
    readAllRows(() => client.from("invoices").select("id,reservation_id,balance")),
  ]);
  return buildBookingPage(rows, invoices, query, hotelToday());
}
