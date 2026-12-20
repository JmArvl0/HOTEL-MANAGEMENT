import { publicJson } from "@/lib/server-errors";
import { calendarQuerySchema, getNightCalendar } from "@/lib/booking-calendar";

export const dynamic = "force-dynamic";

/** Public, read-only: free rooms and the lowest nightly rate per date for the stay picker. */
export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = calendarQuerySchema.safeParse(params);
  if (!parsed.success) return publicJson({ error: "Choose a valid start date and guest count." }, { status: 400 });
  try {
    const nights = await getNightCalendar(parsed.data);
    return publicJson({ nights }, { headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } });
  } catch {
    return publicJson({ error: "Prices and availability are unavailable right now." }, { status: 503 });
  }
}
