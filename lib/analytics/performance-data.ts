import { hotelToday } from "@/lib/booking";
import { readAllRows } from "@/lib/read-all-rows";
import type { supabase as supabaseClient } from "@/lib/supabase";
import type { Role } from "@/lib/types";
import { businessPerformance, type BusinessPerformance, type PerformanceStay } from "./performance";
import { shiftDate } from "./types";

type Client = NonNullable<typeof supabaseClient>;

export const canReadBusinessPerformance = (role: Role) => role === "owner";

/** Reads what the Owner's business view needs: a year and a quarter back (for last-year
 * comparisons) and 30 nights ahead, plus every booking made in the last 180 days. */
export async function loadBusinessPerformance(db: Client): Promise<BusinessPerformance> {
  const policy = await db.from("hotel_operational_policies").select("hotel_timezone").eq("key", "default").maybeSingle();
  const today = hotelToday(typeof policy.data?.hotel_timezone === "string" ? policy.data.hotel_timezone : "Asia/Manila");
  const back = shiftDate(today, -400), ahead = shiftDate(today, 30), made = shiftDate(today, -180);
  const [stays, rooms, first] = await Promise.all([
    readAllRows<PerformanceStay>(() => db.from("reservations")
      .select("id,status,source,created_at,room_type,check_in,check_out,nightly_rates,discount_amount,promo_snapshot,total")
      .in("status", ["pending", "confirmed", "checked_in", "checked_out", "cancelled", "no_show"])
      .or(`and(check_out.gte.${back},check_in.lte.${ahead}),created_at.gte.${made}T00:00:00+08:00`)),
    readAllRows<{ id: string; administratively_active: boolean | null }>(() => db.from("rooms").select("id,administratively_active")),
    db.from("reservations").select("check_in").in("status", ["confirmed", "checked_in", "checked_out", "cancelled", "no_show"])
      .order("check_in", { ascending: true }).limit(1).maybeSingle(),
  ]);
  if (first.error) throw first.error;
  return businessPerformance({
    stays, today, rooms: rooms.filter(room => room.administratively_active !== false).length,
    earliest: typeof first.data?.check_in === "string" ? first.data.check_in.slice(0, 10) : null,
  });
}
