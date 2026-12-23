import { getAvailability, getOwnedHold, rangesOverlap } from "@/lib/booking";
import { getHeldGroup } from "@/lib/booking-groups";
import { getBreakfastChoice } from "@/lib/breakfast-server";
import { getExactRooms } from "@/lib/exact-rooms";
import type { GroupRoom } from "@/lib/group-booking";
import { byNumber } from "@/lib/room-fit";
import { stayBlockMessage } from "@/lib/stay-rules";

export type GroupRoomType = {
  name: string; beds: string; maxGuests: number; nights: number; nightlyRate: number; rateVaries: boolean; subtotal: number;
  photos: string[];
  /** Why no room of this type can be added for these dates. */
  closed: string | null;
  units: number;
  /** Every numbered room of the type. A room that is not free is shown but cannot be chosen. */
  rooms: { id: string; number: string; floor: number; free: boolean }[];
  /** `pricePerGuest` covers every morning of the stay. */
  breakfast: { id: string; mode: "optional" | "included"; pricePerGuest: number; venue: string } | null;
};

/** The several-room booking a guest is changing, while its rooms are still held. */
export async function getEditableGroup(token: string | undefined, userId: string | undefined) {
  if (!token || !userId) return null;
  const hold = await getOwnedHold(token, userId);
  return hold?.status === "active" && Date.parse(hold.expires_at) > Date.now() ? getHeldGroup(hold) : null;
}

/**
 * Every room type with its numbered rooms, and which of them are free for these dates. The guest's own held rooms count as
 * free, because holding the new choice releases them. The hold itself decides again.
 */
export async function loadGroupOffer(stay: { checkIn: string; checkOut: string }, held: Awaited<ReturnType<typeof getEditableGroup>>, userId?: string): Promise<GroupRoomType[]> {
  const types = await getAvailability({ ...stay, guests: 1 });
  return Promise.all(types.map(async type => {
    const own = (held ?? []).filter(hold => hold.room_type === type.name);
    const overlapping = own.filter(hold => rangesOverlap(hold.check_in, hold.check_out, stay.checkIn, stay.checkOut));
    const sameStay = own.some(hold => hold.check_in === stay.checkIn && hold.check_out === stay.checkOut);
    const ownRooms = new Set(overlapping.map(hold => hold.selected_room_id));
    const [exact, breakfast] = await Promise.all([
      getExactRooms(type.name, { ...stay, guests: 1 }, undefined, userId),
      getBreakfastChoice(type.id, stay.checkIn, stay.checkOut, 1, type.subtotal, own.find(hold => hold.breakfast_snapshot)?.breakfast_snapshot),
    ]);
    const rooms = exact.map(room => ({ id: room.id, number: room.number, floor: Number(room.floor), free: room.available || ownRooms.has(room.id) })).sort(byNumber);
    const units = Math.min(rooms.filter(room => room.free).length, type.availableUnits + overlapping.length);
    return {
      name: type.name, beds: type.beds, maxGuests: Math.min(8, type.maxGuests), nights: type.nights, nightlyRate: type.nightlyRate,
      rateVaries: Boolean(type.rateVaries), subtotal: type.subtotal, photos: type.photos, units, rooms,
      closed: type.stayBlock && !sameStay ? stayBlockMessage(type.stayBlock) : units ? null : "Not available for these dates.",
      breakfast: breakfast && { id: breakfast.id, mode: breakfast.mode, pricePerGuest: breakfast.price, venue: breakfast.venue },
    };
  }));
}

/** Keeps the chosen rooms that can still be booked, and the breakfast each one can have. */
export function keepBookableRooms(types: readonly GroupRoomType[], chosen: readonly GroupRoom[]) {
  const used = new Map<string, number>();
  return chosen.flatMap(room => {
    const type = types.find(item => item.name === room.roomType);
    const count = (used.get(room.roomType) ?? 0) + 1;
    if (!type || type.closed || count > type.units || room.guests > type.maxGuests || !type.rooms.some(item => item.free && item.id === room.roomId)) return [];
    used.set(room.roomType, count);
    const breakfast = type.breakfast?.mode === "included" || (type.breakfast && room.breakfastOfferId === type.breakfast.id) ? type.breakfast?.id : undefined;
    return [{ ...room, breakfastOfferId: breakfast }];
  });
}
