import { NextResponse } from "next/server";
import { z } from "zod";
import { hotelGuard, hotelRpc } from "@/lib/hotel-operations-route";
import { loadBookingPageFallback } from "@/lib/front-office-booking-fallback";
import { publicJson } from "@/lib/server-errors";

const query = z.object({
  scope: z.enum(["window", "history", "board"]),
  from: z.iso.date().optional(),
  through: z.iso.date().optional(),
  queue: z.enum(["all", "arrivals", "upcoming", "in_house", "departures", "closed"]).default("all"),
  closed: z.enum(["all", "checked_out", "cancelled", "no_show"]).default("all"),
  search: z.string().trim().max(120).default(""),
  page: z.coerce.number().int().min(1).max(1000000).default(1),
}).refine(({ scope, from, through }) => scope !== "window" || Boolean(from && through &&
  Date.parse(through) >= Date.parse(from) && Date.parse(through) - Date.parse(from) <= 13 * 86400000));

export async function GET(request: Request) {
  const ctx = await hotelGuard(["front_desk", "manager", "owner", "accounting"]);
  if (ctx instanceof NextResponse) return ctx;
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return publicJson({ error: "Choose a valid booking queue and date range." }, { status: 400 });
  const { scope, from, through, queue, closed, search, page } = parsed.data;
  if (ctx.role === "accounting") {
    try {
      const bookingPage = await loadBookingPageFallback(ctx.client, parsed.data);
      const accountingRow = ({ room_id: _roomId, room_number: _roomNumber, identity_status: _identityStatus, ...row }: (typeof bookingPage.rows)[number]) => row;
      return publicJson({ data: {
        ...bookingPage,
        rows: bookingPage.rows.map(accountingRow),
        daily: bookingPage.daily.map(accountingRow),
      } });
    } catch {
      return publicJson({ error: "Reservation history unavailable. Retry to load complete results." }, { status: 503 });
    }
  }
  return hotelRpc(ctx, "hotel_front_office_booking_page", {
    p_scope: scope, p_from: from ?? null, p_through: through ?? null,
    p_queue: queue, p_closed: closed, p_search: search, p_page: page,
  }, () => loadBookingPageFallback(ctx.client, parsed.data));
}
