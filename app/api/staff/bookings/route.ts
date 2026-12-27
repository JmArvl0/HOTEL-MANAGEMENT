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
  search: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
}).refine(({ scope, from, through }) => scope !== "window" || Boolean(from && through &&
  Date.parse(through) >= Date.parse(from) && Date.parse(through) - Date.parse(from) <= 13 * 86400000));

export async function GET(request: Request) {
  const ctx = await hotelGuard(["front_desk", "manager", "owner"]);
  if (ctx instanceof NextResponse) return ctx;
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return publicJson({ error: "Choose a valid booking queue and date range." }, { status: 400 });
  const { scope, from, through, queue, closed, search, page, todayOnly, ...filters } = parsed.data;
  if (filters.readiness && ctx.role !== "front_desk") {
    return publicJson({ error: "Arrival checks require Front Desk access." }, { status: 403 });
  }
  // Keep today's operational totals independent of list filters. The same
  // guarded RPC authorizes the staff actor before any advanced reads.
  const advanced = scope !== "board" && (todayOnly === "1" || Object.keys(filters).length > 0);
  const summary = await hotelRpc(ctx, "hotel_front_office_booking_page", {
    p_scope: advanced ? "board" : scope, p_from: from ?? null, p_through: through ?? null,
    p_queue: queue, p_closed: closed, p_search: search, p_page: page,
  }, () => loadBookingPageFallback(ctx.client, { ...parsed.data, scope: advanced ? "board" : scope }));
  if (!advanced || !summary.ok) return summary;
  try {
    const { data } = await summary.json();
    const result = await filteredBookings(ctx.client, ctx.actor, parsed.data, request.signal);
    return publicJson({ data: { ...data, ...result, counts: { [queue]: result.total } } });
  } catch {
    return publicJson({ error: "Filtered bookings could not be loaded. Try again." }, { status: 503 });
  }
}
