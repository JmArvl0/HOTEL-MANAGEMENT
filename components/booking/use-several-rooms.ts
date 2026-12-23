"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { DepositPolicy } from "@/lib/booking";
import { groupEstimate, groupQuery, MAX_GROUP_ROOMS, roomEstimate, SEVERAL_ROOMS_PATH, type GroupRoom } from "@/lib/group-booking";
import type { GroupRoomType } from "@/lib/group-offer";

export type SeveralRoomsOptions = {
  stay: { checkIn: string; checkOut: string }; types: GroupRoomType[]; initialRooms: GroupRoom[]; holdToken?: string; depositPolicy: DepositPolicy;
};

/**
 * The rooms being chosen for one booking, and everything a screen needs to show them.
 * The choice lives in the address, so the back button and a reload keep it. Nothing is
 * held here: the next step holds every room at once.
 */
export function useSeveralRooms({ stay, types, initialRooms, holdToken, depositPolicy }: SeveralRoomsOptions) {
  const router = useRouter();
  const [rooms, setRooms] = useState(initialRooms);
  const [opening, setOpening] = useState(false);
  const query = groupQuery(stay, rooms, holdToken);
  const missing = Math.max(0, 2 - rooms.length);

  useEffect(() => { window.history.replaceState(null, "", `${SEVERAL_ROOMS_PATH}?${query}`); }, [query]);

  const change = (index: number, edit: Partial<GroupRoom>) => setRooms(current => current.map((room, at) => at === index ? { ...room, ...edit } : room));
  return {
    rooms, missing, opening,
    /** Each type with what is left of it after the chosen rooms. */
    offers: types.map(type => {
      const left = type.units - rooms.filter(room => room.roomType === type.name).length;
      return { type, left, soldOut: left <= 0, canAdd: !type.closed && left > 0 && rooms.length < MAX_GROUP_ROOMS };
    }),
    /** Each chosen room with its type, its estimate and the room numbers it can still take. */
    chosen: rooms.map(room => {
      const type = types.find(item => item.name === room.roomType)!;
      return { room, type, estimate: roomEstimate(type, room),
        numbers: type.rooms.filter(item => item.id === room.roomId || !rooms.some(other => other.roomId === item.id)) };
    }),
    price: groupEstimate(rooms.map(room => roomEstimate(types.find(type => type.name === room.roomType)!, room)), depositPolicy),
    add(type: GroupRoomType) {
      const free = type.rooms.find(room => !rooms.some(chosen => chosen.roomId === room.id));
      if (!free || rooms.length >= MAX_GROUP_ROOMS) return;
      setRooms([...rooms, { roomType: type.name, roomId: free.id, guests: Math.min(2, type.maxGuests),
        ...(type.breakfast?.mode === "included" ? { breakfastOfferId: type.breakfast.id } : {}) }]);
    },
    remove: (index: number) => setRooms(current => current.filter((_, at) => at !== index)),
    setGuests: (index: number, guests: number) => change(index, { guests }),
    setRoomNumber: (index: number, roomId: string) => change(index, { roomId }),
    setBreakfast: (index: number, breakfastOfferId?: string) => change(index, { breakfastOfferId }),
    next() {
      if (missing) return;
      setOpening(true);
      router.push(`${SEVERAL_ROOMS_PATH}/details?${query}`);
    },
  };
}
