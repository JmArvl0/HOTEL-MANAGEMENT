import { NextResponse } from "next/server";
import { z } from "zod";
import { hotelGuard, hotelRpc } from "@/lib/hotel-operations-route";
import { loadBookingPageFallback } from "@/lib/front-office-booking-fallback";
import { publicJson } from "@/lib/server-errors";
import { bookingFilters } from "@/lib/booking-filters";
import { filteredBookings } from "@/lib/filtered-bookings";

const query = bookingFilters.extend({
  scope: z.enum(["window", "history", "board"]),
  from: z.iso.date().optional(),
  through: z.iso.date().optional(),
  queue: z.enum(["all", "arrivals", "upcoming", "in_house", "departures", "closed"]).default("all"),
  closed: z.enum(["all", "checked_out", "cancelled", "no_show"]).default("all"),
  todayOnly: z.literal("1").optional(),
  billing: z.literal("1").optional(),
  search: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
}).refine(({ scope, from, through }) => scope !== "window" || Boolean(from && through &&
  Date.parse(through) >= Date.parse(from) && Date.parse(through) - Date.parse(from) <= 13 * 86400000));

function invoiceAmount(value: unknown) {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value))) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

export async function GET(request: Request) {
  const ctx = await hotelGuard(["front_desk", "manager", "owner"]);
  if (ctx instanceof NextResponse) return ctx;
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return publicJson({ error: "Choose a valid booking queue and date range." }, { status: 400 });
  const { scope, from, through, queue, closed, search, page, todayOnly, billing, ...filters } = parsed.data;
  if (billing && (ctx.role !== "front_desk" || scope !== "board")) {
    return publicJson({ error: "The daily billing queue requires Front Desk access." }, { status: 403 });
  }
  if (filters.readiness && ctx.role !== "front_desk") {
    return publicJson({ error: "Arrival checks require Front Desk access." }, { status: 403 });
  }
  // Keep today's operational totals independent of list filters. The same
  // guarded RPC authorizes the staff actor before any advanced reads.
  const advanced = scope !== "board" && (todayOnly === "1" || Object.keys(filters).length > 0);
  const summary = await hotelRpc(ctx, "hotel_front_office_booking_page", {
    p_scope: advanced ? "board" : scope, p_from: from ?? null, p_through: through ?? null,
    p_queue: queue, p_closed: closed, p_search: search, p_page: page,
  }, billing ? undefined : () => loadBookingPageFallback(ctx.client, { ...parsed.data, scope: advanced ? "board" : scope }));
  if ((!advanced && !billing) || !summary.ok) return summary;
  try {
    const { data } = await summary.json();
    if (billing) {
      // Only enrich the stay IDs returned by the guarded hotel-day feed. A
      // zero balance alone cannot distinguish a settled stay from a credit.
      const daily: { id: string }[] = data.daily;
      const amounts = new Map<string, { balance: number; credit: number } | null>();
      for (let i = 0; i < daily.length; i += 100) {
        const result = await ctx.client.from("invoices").select("reservation_id,balance,credit_balance")
          .in("reservation_id", daily.slice(i, i + 100).map(row => row.id)).abortSignal(request.signal);
        if (result.error) throw result.error;
        for (const invoice of result.data) {
          const id = invoice.reservation_id;
          const balance = invoiceAmount(invoice.balance), credit = invoiceAmount(invoice.credit_balance);
          amounts.set(id, amounts.has(id) || balance === null || credit === null ? null : { balance, credit });
        }
      }
      return publicJson({ data: { ...data, daily: daily.map(row => ({
        ...row, folio_balance: amounts.get(row.id)?.balance ?? null, folio_credit: amounts.get(row.id)?.credit ?? null,
      })) } });
    }
    const result = await filteredBookings(ctx.client, ctx.actor, parsed.data, request.signal);
    return publicJson({ data: { ...data, ...result, counts: { [queue]: result.total } } });
  } catch {
    return publicJson({ error: "Filtered bookings could not be loaded. Try again." }, { status: 503 });
  }
}
