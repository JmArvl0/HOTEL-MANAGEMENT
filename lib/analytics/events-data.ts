import { readAllRows } from "@/lib/read-all-rows";
import { supabase } from "@/lib/supabase";
import { bookingHistory } from "./backtest";
import { loadBookingRecords } from "./backtest-data";
import { coversNight, EVENT_HISTORY_DAYS, eventPickups, learnEvents, type EventType, type HotelEvent } from "./events";
import { indexPickups } from "./long-range";
import { LEAD_SPREAD } from "./nights";
import { DAILY_FORECAST_DAYS } from "./occupancy";
import { shiftDate, type RoomLike } from "./types";

type EventRow = { id: string; name: string; event_type: EventType; start_date: string; end_date: string; confirmed: boolean; note: string | null };

export async function listHotelEvents(): Promise<HotelEvent[]> {
  const db = supabase;
  if (!db) return [];
  const rows = await readAllRows<EventRow>(() => db.from("hotel_events").select("id,name,event_type,start_date,end_date,confirmed,note").returns<EventRow[]>());
  return rows.map(row => ({
    id: row.id, name: row.name, type: row.event_type, startDate: row.start_date, endDate: row.end_date, confirmed: row.confirmed, note: row.note
  })).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name));
}

/** A forecast still works without the list, so a failed read only leaves the events out. */
export async function readHotelEvents(): Promise<{ events: HotelEvent[]; unavailable: boolean }> {
  try { return { events: await listHotelEvents(), unavailable: false }; } catch { return { events: [], unavailable: true }; }
}

/** Reads a year of bookings only when a confirmed event falls in the coming week. */
export async function loadEventPickup(today: string): Promise<Record<string, number>> {
  const db = supabase;
  if (!db) return {};
  const { events } = await readHotelEvents();
  const week = Array.from({ length: DAILY_FORECAST_DAYS }, (_, index) => shiftDate(today, index));
  if (!events.some(event => event.confirmed && week.some(night => coversNight(event, night)))) return {};
  try {
    const from = shiftDate(today, -EVENT_HISTORY_DAYS);
    const [{ records }, rooms] = await Promise.all([
      loadBookingRecords(from),
      readAllRows<Pick<RoomLike, "id" | "administratively_active">>(() => db.from("rooms").select("id,administratively_active"))
    ]);
    const activeRooms = rooms.filter(room => room.administratively_active !== false).length;
    const { pickups } = bookingHistory(records, activeRooms, from, today, DAILY_FORECAST_DAYS + LEAD_SPREAD);
    return eventPickups(learnEvents(events, indexPickups(pickups)), today, DAILY_FORECAST_DAYS);
  } catch { return {}; }
}
