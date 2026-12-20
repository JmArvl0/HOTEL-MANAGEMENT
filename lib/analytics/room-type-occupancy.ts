import { countNights, type OccupancyForecast } from "./occupancy";
import type { ReservationLike, RoomLike } from "./types";

/**
 * OCCUPANCY BY ROOM TYPE — splits the hotel forecast into one line per room type.
 *
 * Booked rooms are counted per type from the reservations themselves (a fact).
 * The hotel's expected extra bookings (pickup) are shared out by each type's share
 * of the hotel's rooms, because the pickup history is only kept for the whole hotel.
 * That keeps a sold-out Deluxe from being priced like an empty Twin, without
 * pretending to know more than the history can say.
 */

export type RoomTypeBasis = "fact" | "prediction";

export interface RoomTypeNight {
  date: string;
  roomType: string;
  rooms: number;
  booked: number;
  bookedPct: number;
  /** Present only when the hotel forecast has a prediction for this night. */
  expected?: number;
  expectedPct?: number;
  basis: RoomTypeBasis;
}

const pct = (part: number, whole: number) => whole > 0 ? Math.round(part / whole * 100) : 0;

export function forecastRoomTypes(input: { forecast: OccupancyForecast; reservations: ReservationLike[]; rooms: RoomLike[] }): RoomTypeNight[] {
  const active = input.rooms.filter(room => room.administratively_active !== false && room.type);
  const totalRooms = input.rooms.filter(room => room.administratively_active !== false).length;
  const types = [...new Set(active.map(room => String(room.type)))].sort((a, b) => a.localeCompare(b));
  const nights: RoomTypeNight[] = [];
  for (const roomType of types) {
    const rooms = active.filter(room => room.type === roomType).length;
    const stays = input.reservations.filter(stay => stay.room_type === roomType);
    for (const day of input.forecast.days) {
      const booked = countNights(stays, day.date, false);
      const night: RoomTypeNight = { date: day.date, roomType, rooms, booked, bookedPct: pct(booked, rooms), basis: "fact" };
      if (day.pickupRooms !== undefined && totalRooms > 0) {
        const share = rooms / totalRooms;
        const expected = Math.max(0, Math.min(rooms, booked + day.pickupRooms * share));
        night.expected = Math.round(expected * 10) / 10;
        night.expectedPct = pct(expected, rooms);
        night.basis = "prediction";
      }
      nights.push(night);
    }
  }
  return nights;
}

/** The occupancy the rate engine should use for one room type and night. */
export function roomTypeOccupancy(nights: readonly RoomTypeNight[], roomType: string, date: string) {
  const night = nights.find(entry => entry.roomType === roomType && entry.date === date);
  if (!night || night.rooms === 0) return null;
  return { occupancy: night.expectedPct ?? night.bookedPct, basis: night.basis, rooms: night.rooms, booked: night.booked };
}
