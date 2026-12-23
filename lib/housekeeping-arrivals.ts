import { hotelToday } from "@/lib/booking";
import { readAllRows } from "@/lib/read-all-rows";
import { timeOf } from "@/lib/shift-time";
import type { supabase as supabaseClient } from "@/lib/supabase";

/** Rooms with a guest arriving today. Room and time only: Housekeeping never receives guest details. */
export type RoomArrival = { room: string; time: string | null };
export type ArrivalsToday = { arrivals: RoomArrival[]; withoutRoom: number };
type Row = { id: string; room_number: string | null; expected_arrival: string | null };

export function buildArrivals(rows: Omit<Row, "id">[]): ArrivalsToday {
  const byRoom = new Map<string, string | null>();
  for (const row of rows) {
    if (!row.room_number) continue;
    const time = timeOf(row.expected_arrival), known = byRoom.get(row.room_number);
    byRoom.set(row.room_number, known && time ? (known < time ? known : time) : known ?? time);
  }
  return {
    arrivals: [...byRoom].map(([room, time]) => ({ room, time }))
      .sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99") || a.room.localeCompare(b.room, undefined, { numeric: true })),
    withoutRoom: rows.filter(row => !row.room_number).length,
  };
}

export async function loadArrivalsToday(db: NonNullable<typeof supabaseClient>): Promise<ArrivalsToday> {
  const policy = await db.from("hotel_operational_policies").select("hotel_timezone").eq("key", "default").maybeSingle();
  const zone = typeof policy.data?.hotel_timezone === "string" ? policy.data.hotel_timezone : "Asia/Manila";
  return buildArrivals(await readAllRows<Row>(() => db.from("reservations").select("id,room_number,expected_arrival")
    .in("status", ["pending", "confirmed"]).eq("check_in", hotelToday(zone))));
}
