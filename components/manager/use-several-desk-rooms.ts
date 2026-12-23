import { useState } from "react";
import type { AvailableRoomType } from "@/lib/booking";
import { MAX_GROUP_ROOMS } from "@/lib/group-booking";
import { canAddGuest, moveGuest, placingProblem, spreadGuests } from "@/lib/room-fit";

type Pick = { typeId: string; guests: number };
/** One room of the booking Front Desk is making. */
export type PlannedRoom = { type: AvailableRoomType; guests: number };

/** The chosen rooms that are still offered. A type never counts more rooms than are free. */
export function plannedRooms(types: readonly AvailableRoomType[], picks: readonly Pick[]): PlannedRoom[] {
  return picks.flatMap((pick, index) => {
    const type = types.find(item => item.id === pick.typeId);
    const taken = picks.slice(0, index).filter(item => item.typeId === pick.typeId).length;
    return type && taken < type.availableUnits ? [{ type, guests: pick.guests }] : [];
  });
}

/** How many rooms of each type, with the party spread over them. `onChange` clears a stale message. */
export function useSeveralDeskRooms(types: readonly AvailableRoomType[], party: number, onChange: () => void) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const rooms = plannedRooms(types, picks);
  const guests = rooms.map(room => room.guests), capacities = rooms.map(room => room.type.maxGuests);
  const change = (next: readonly AvailableRoomType[], count: readonly number[]) => {
    setPicks(next.map((type, index) => ({ typeId: type.id, guests: count[index] })));
    onChange();
  };
  /** Rooms stay in the order the types are listed, and everyone gets a place again. */
  const place = (next: readonly AvailableRoomType[], size = party) => {
    const ordered = types.flatMap(type => next.filter(item => item.id === type.id));
    change(ordered, spreadGuests(ordered.map(type => type.maxGuests), size));
  };
  const chosen = rooms.map(room => room.type);
  return {
    rooms: rooms.map((room, index) => ({ ...room, canRemoveGuest: room.guests > 1, canAddGuest: canAddGuest(guests, capacities, party, index) })),
    problem: placingProblem(rooms.length, guests.reduce((sum, count) => sum + count, 0), party),
    offers: types.map(type => {
      const count = chosen.filter(item => item.id === type.id).length;
      return { type, count, most: Math.min(type.availableUnits, count + Math.min(MAX_GROUP_ROOMS, party) - rooms.length) };
    }),
    place,
    setCount: (type: AvailableRoomType, count: number) => place([...chosen.filter(item => item.id !== type.id), ...Array<AvailableRoomType>(count).fill(type)]),
    seat: (index: number, step: 1 | -1) => change(chosen, moveGuest(guests, capacities, party, index, step)),
    resize: (size: number) => place(chosen, size),
  };
}
