/**
 * Rules and shapes for a booking of several rooms, shared by the guest and staff screens.
 *
 * Client-safe: no Supabase import. Every room is its own hold and reservation; the database
 * holds, prices, charges and confirms them together. Amounts here are estimates or totals of
 * what the database already froze.
 */
import { z } from "zod";
import { integerInput } from "@/lib/input-validation";
import { publicDepositEstimate } from "@/lib/public-booking-information";
import type { DepositPolicy } from "@/lib/booking";
import type { AppliedPromo } from "@/lib/promo-codes";

/** Mirrors `booking_group_max_rooms()`. */
export const MAX_GROUP_ROOMS = 4;
export const SEVERAL_ROOMS_PATH = "/booking/several-rooms";

const groupRoomSchema = z.object({
  roomType: z.string().min(1).max(100),
  roomId: z.string().min(1).max(100),
  guests: integerInput(1, 8),
  breakfastOfferId: z.string().uuid().optional(),
});
export type GroupRoom = z.infer<typeof groupRoomSchema>;

export const groupRoomsSchema = z.array(groupRoomSchema)
  .min(2, "Choose at least 2 rooms.").max(MAX_GROUP_ROOMS, `Choose up to ${MAX_GROUP_ROOMS} rooms.`)
  .refine(rooms => new Set(rooms.map(room => room.roomId)).size === rooms.length, "Choose a different room number for each room.");

/** Rooms of a booking picked for one action, by reservation id. */
export const chosenRooms = z.array(z.string().min(1).max(60)).min(1).max(MAX_GROUP_ROOMS);

/** Rooms in the address: one `room` value each, as guests|breakfast offer|room id|room type. */
export const encodeGroupRoom = (room: GroupRoom) => [room.guests, room.breakfastOfferId ?? "", room.roomId, room.roomType].join("|");

/** Reads the rooms from the address. Anything unreadable is left out; the page checks the rest. */
export function readGroupRooms(value: string | string[] | undefined): GroupRoom[] {
  const rooms: GroupRoom[] = [];
  for (const text of value === undefined ? [] : [value].flat()) {
    const [guests, offer, roomId, ...type] = text.split("|");
    const room = groupRoomSchema.safeParse({ guests: Number(guests), breakfastOfferId: offer || undefined, roomId, roomType: type.join("|") });
    if (room.success && rooms.length < MAX_GROUP_ROOMS && !rooms.some(other => other.roomId === room.data.roomId)) rooms.push(room.data);
  }
  return rooms;
}

export function groupQuery(stay: { checkIn: string; checkOut: string }, rooms: readonly GroupRoom[], hold?: string) {
  const query = new URLSearchParams({ checkIn: stay.checkIn, checkOut: stay.checkOut });
  rooms.forEach(room => query.append("room", encodeGroupRoom(room)));
  if (hold) query.set("hold", hold);
  return query;
}

export const roomCount = (count: number) => `${count} ${count === 1 ? "room" : "rooms"}`;
export const guestCount = (count: number) => `${count} ${count === 1 ? "guest" : "guests"}`;
export const nightCount = (count: number) => `${count} ${count === 1 ? "night" : "nights"}`;
/** "Room 2 of 3", the wording used wherever one room of a booking stands alone. */
export const roomOfGroup = (position: number, size: number) => `Room ${position} of ${size}`;

export const sumPesos = (amounts: readonly (number | string | null | undefined)[]) =>
  amounts.reduce<number>((sum, amount) => sum + Math.round(Number(amount ?? 0) * 100), 0) / 100;

/** Expected amounts before the rooms are held. Each room is rounded alone, as the hold does,
 *  and the promo saving comes off the one room it is on. */
export function groupEstimate(roomTotals: readonly number[], policy: DepositPolicy, promo?: AppliedPromo | null) {
  const totals = roomTotals.map((total, index) => promo?.position === index + 1 ? sumPesos([total, -promo.discount]) : total);
  const deposits = totals.map(total => publicDepositEstimate(total, policy) ?? 0);
  const total = sumPesos(totals), deposit = sumPesos(deposits);
  return { total, deposit, balance: sumPesos([total, -deposit]), deposits };
}

/** "2 x Deluxe King and Garden Twin", for sentences and email. */
export function groupListText(roomTypes: readonly string[]) {
  const counts = new Map<string, number>();
  for (const type of roomTypes) counts.set(type, (counts.get(type) ?? 0) + 1);
  const parts = [...counts].map(([type, count]) => count > 1 ? `${count} x ${type}` : type);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts.join("");
}

/** Held rooms of one booking share one entry, led by its first room. Single rooms stay as they are. */
export function groupHeldRooms<T extends { token: string; booking_group_id?: string | null; group_position?: number | null }>(holds: readonly T[]) {
  const entries = new Map<string, T[]>();
  for (const hold of holds) {
    const key = hold.booking_group_id ?? hold.token;
    entries.set(key, [...(entries.get(key) ?? []), hold]);
  }
  return [...entries.values()].map(rooms => rooms.sort((a, b) => (a.group_position ?? 0) - (b.group_position ?? 0)));
}

/** Rooms that have not arrived yet, so they can still be cancelled. */
export const cancellableRooms = <T extends { status: string }>(rooms: readonly T[]) => rooms.filter(room => ["pending", "confirmed"].includes(room.status));

type PricedType = { subtotal: number; breakfast: { id: string; pricePerGuest: number } | null };
/** Breakfast for one chosen room, for every guest and morning. */
export const roomBreakfast = (type: PricedType, room: GroupRoom) =>
  type.breakfast && room.breakfastOfferId === type.breakfast.id ? sumPesos([type.breakfast.pricePerGuest * room.guests]) : 0;
export const roomEstimate = (type: PricedType, room: GroupRoom) => sumPesos([type.subtotal, roomBreakfast(type, room)]);
