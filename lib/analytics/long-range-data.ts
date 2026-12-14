import { hotelToday } from "@/lib/booking";
import { readAllRows } from "@/lib/read-all-rows";
import { supabase } from "@/lib/supabase";
import { summarizeArrivals, type ArrivalSummary } from "./arrivals";
import { bookingHistory } from "./backtest";
import { loadBookingRecords } from "./backtest-data";
import { getAnalyticsInputs } from "./data";
import { EVENT_HISTORY_DAYS, learnEvents } from "./events";
import { readHotelEvents } from "./events-data";
import { forecastLongRange, indexPickups, MAX_LEAD, type OutlookDay, type OutlookHorizon } from "./long-range";
import { LEAD_SPREAD } from "./nights";
import { shiftDate, type ReservationLike, type RoomLike } from "./types";

export type LongRangeOutlook = {
  today: string; days: OutlookDay[]; usesLastYear: boolean;
  arrivals: ArrivalSummary | null;
};

export async function loadLongRange(horizon: OutlookHorizon, today = hotelToday()): Promise<LongRangeOutlook> {
  const db = supabase;
  if (!db) {
    // Demo data has no past stays to learn from, so it shows bookings only.
    const input = await getAnalyticsInputs();
    const totalRooms = input.rooms.filter(room => room.administratively_active !== false).length;
    return { today, arrivals: null, ...forecastLongRange({ reservations: input.reservations, pickups: new Map(), actual: new Map(), totalRooms, today, horizon: horizon + 1 }) };
  }
  const from = shiftDate(today, -EVENT_HISTORY_DAYS);
  const [{ reservations, records }, rooms, { events }] = await Promise.all([
    loadBookingRecords(from),
    readAllRows<Pick<RoomLike, "id" | "administratively_active">>(() => db.from("rooms").select("id,administratively_active")),
    readHotelEvents()
  ]);
  const totalRooms = rooms.filter(room => room.administratively_active !== false).length;
  const history = bookingHistory(records, totalRooms, from, today, MAX_LEAD + LEAD_SPREAD);
  const pickups = indexPickups(history.pickups);
  const open: ReservationLike[] = reservations.filter(row => row.check_out > today);
  const outlook = forecastLongRange({
    reservations: open, pickups, actual: history.actual, totalRooms, today, horizon: horizon + 1, events: learnEvents(events, pickups)
  });
  return { today, ...outlook, arrivals: summarizeArrivals(pickups, records, today) };
}
