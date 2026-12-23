import { calculateNights } from "@/lib/booking";

/** One room charge posted by the night audit. It is part of the stay total, never on top of it. */
export type RoomNight = { date: string; amount: number };
export type RoomNightRow = { business_date: string; amount: number | string };

export const ROOM_NIGHT_FIELDS = "reservation_id,business_date,amount";
export const toRoomNights = (rows: readonly RoomNightRow[]): RoomNight[] => rows
  .map(row => ({ date: row.business_date, amount: Number(row.amount) }))
  .sort((a, b) => a.date.localeCompare(b.date));

/** "2 of 4 nights posted". Nights before daily closing started are booked but never posted. */
export function nightsPosted(posted: number, checkIn: string, checkOut: string) {
  const booked = Math.max(calculateNights(checkIn, checkOut), posted);
  return `${posted} of ${booked} ${booked === 1 ? "night" : "nights"} posted`;
}
