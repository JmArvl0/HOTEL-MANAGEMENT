import { useState } from "react";
import type { AvailableRoomType } from "@/lib/booking";
import { MAX_GROUP_ROOMS } from "@/lib/group-booking";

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

/** Several rooms of any type, with the guests in each. `onChange` clears a stale message. */
export function useSeveralDeskRooms(types: readonly AvailableRoomType[], onChange: () => void) {
  const [picks, setPicks] = useState<Pick[]>([]);
  const rooms = plannedRooms(types, picks);
  const current = rooms.map(({ type, guests }) => ({ typeId: type.id, guests }));
  const change = (next: Pick[]) => { setPicks(next); onChange(); };
  return {
    rooms,
    offers: types.map(type => {
      const count = rooms.filter(room => room.type.id === type.id).length;
      return { type, count, canAdd: count < type.availableUnits && rooms.length < MAX_GROUP_ROOMS };
    }),
    start: (from: readonly PlannedRoom[]) => change(from.map(({ type, guests }) => ({ typeId: type.id, guests }))),
    add: (typeId: string) => change([...current, { typeId, guests: 1 }]),
    remove: (typeId: string) => change(current.filter((_, index) => index !== current.map(pick => pick.typeId).lastIndexOf(typeId))),
    setGuests: (index: number, guests: number) => change(current.map((pick, at) => at === index ? { ...pick, guests } : pick)),
  };
}
