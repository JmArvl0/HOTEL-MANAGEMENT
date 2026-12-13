import { hotelToday } from "@/lib/booking";
import { readAllRows } from "@/lib/read-all-rows";
import { supabase } from "@/lib/supabase";
import { bookingHistory } from "./backtest";
import { loadBookingRecords } from "./backtest-data";
import { getAnalyticsInputs } from "./data";
import { forecastLongRange, indexPickups, LAST_YEAR_OFFSET, LEAD_SPREAD, MAX_LEAD, type LongRangeHorizon, type OutlookDay } from "./long-range";
import { PICKUP_HISTORY_DAYS } from "./occupancy";
import { shiftDate, type ReservationLike, type RoomLike } from "./types";

export type LongRangeOutlook = { today: string; days: OutlookDay[]; usesLastYear: boolean };

export async function loadLongRange(horizon: LongRangeHorizon, today = hotelToday()): Promise<LongRangeOutlook> {
  const db = supabase;
  if (!db) {
    // Demo data has no past stays to learn from, so it shows bookings only.
    const input = await getAnalyticsInputs();
    const totalRooms = input.rooms.filter(room => room.administratively_active !== false).length;
    return { today, ...forecastLongRange({ reservations: input.reservations, pickups: new Map(), actual: new Map(), totalRooms, today, horizon: horizon + 1 }) };
  }
  const from = shiftDate(today, -LAST_YEAR_OFFSET - PICKUP_HISTORY_DAYS);
  const [{ reservations, records }, rooms] = await Promise.all([
    loadBookingRecords(from),
    readAllRows<Pick<RoomLike, "id" | "administratively_active">>(() => db.from("rooms").select("id,administratively_active"))
  ]);
  const totalRooms = rooms.filter(room => room.administratively_active !== false).length;
  const { actual, pickups } = bookingHistory(records, totalRooms, from, today, MAX_LEAD + LEAD_SPREAD);
  const open: ReservationLike[] = reservations.filter(row => row.check_out > today);
  return { today, ...forecastLongRange({ reservations: open, pickups: indexPickups(pickups), actual, totalRooms, today, horizon: horizon + 1 }) };
}
