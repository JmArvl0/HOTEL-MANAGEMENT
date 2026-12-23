"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { DepositPolicy } from "@/lib/booking";
import { groupEstimate, groupQuery, MAX_GROUP_ROOMS, roomEstimate, SEVERAL_ROOMS_PATH, type GroupRoom } from "@/lib/group-booking";
import type { GroupRoomType } from "@/lib/group-offer";
import { byNumber, canAddGuest, largestParty, moveGuest, placingProblem, readyChoices, spreadGuests } from "@/lib/room-fit";

export type SeveralRoomsOptions = {
  stay: { checkIn: string; checkOut: string }; types: GroupRoomType[]; initialRooms: GroupRoom[]; initialParty: number; holdToken?: string; depositPolicy: DepositPolicy;
};
export type HouseRoom = { type: GroupRoomType; id: string; number: string; floor: number; state: "free" | "taken" | "closed"; guests: number | null; canPick: boolean };

/** Breakfast that comes with the room is always added; optional breakfast stays the guest's choice. */
const breakfastFor = (type: GroupRoomType, chosen?: string) => type.breakfast?.mode === "included" ? type.breakfast.id : chosen;

/**
 * The party and the rooms being chosen for one booking, and everything a screen needs to show
 * them. The choice lives in the address, so the back button and a reload keep it. Nothing is
 * held here: the next step holds every room at once.
 */
export function useSeveralRooms({ stay, types, initialRooms, initialParty, holdToken, depositPolicy }: SeveralRoomsOptions) {
  const router = useRouter();
  const [rooms, setRooms] = useState(initialRooms);
  const [opening, setOpening] = useState(false);
  const [saved] = useState(initialRooms);

  const { house, open, maxParty } = useMemo(() => {
    const house = types.flatMap(type => type.rooms.map(room => ({ ...room, type }))).sort(byNumber);
    const open = types.filter(type => !type.closed && type.units > 0).map(type => ({
      capacity: type.maxGuests, units: type.units, rooms: house.filter(room => room.type === type && room.free),
      price: (guests: number) => roomEstimate(type, { roomType: type.name, roomId: "", guests, breakfastOfferId: breakfastFor(type) }),
    }));
    return { house, open, maxParty: largestParty(open) };
  }, [types]);
  const [party, setPartySize] = useState(() => Math.min(initialParty, Math.max(2, maxParty, initialRooms.reduce((sum, room) => sum + room.guests, 0))));
  const choices = useMemo(() => readyChoices(open, party), [open, party]);

  const typeOf = (room: GroupRoom) => types.find(type => type.name === room.roomType)!;
  const numberOf = (room: GroupRoom) => house.find(item => item.id === room.roomId)!;
  const capacities = rooms.map(room => typeOf(room).maxGuests);
  const guests = rooms.map(room => room.guests);
  const placed = guests.reduce((sum, count) => sum + count, 0);
  const problem = placingProblem(rooms.length, placed, party);
  const estimates = rooms.map(room => roomEstimate(typeOf(room), room));
  const chosen = rooms.map((room, index) => ({ room, type: typeOf(room), number: numberOf(room).number, floor: numberOf(room).floor,
    estimate: estimates[index], canRemoveGuest: room.guests > 1, canAddGuest: canAddGuest(guests, capacities, party, index) }));

  const query = groupQuery(stay, rooms, holdToken);
  const address = `${query}&party=${party}`;
  useEffect(() => { window.history.replaceState(null, "", `${SEVERAL_ROOMS_PATH}?${address}`); }, [address]);

  /** Keeps the rooms in number order and gives everyone a place again. */
  function place(next: GroupRoom[], size = party) {
    const ordered = [...next].sort((a, b) => byNumber(numberOf(a), numberOf(b)));
    const spread = spreadGuests(ordered.map(room => typeOf(room).maxGuests), size);
    setRooms(ordered.map((room, index) => ({ ...room, guests: spread[index] })));
  }
  const asRoom = (type: GroupRoomType, roomId: string): GroupRoom => {
    const breakfastOfferId = breakfastFor(type, [...rooms, ...saved].find(room => room.roomId === roomId)?.breakfastOfferId);
    return { roomType: type.name, roomId, guests: 1, ...(breakfastOfferId ? { breakfastOfferId } : {}) };
  };

  return {
    party, maxParty, minParty: Math.max(2, rooms.length), rooms, chosen, choices, placed, problem, opening,
    price: groupEstimate(estimates, depositPolicy),
    setParty(size: number) { setPartySize(size); place(rooms, size); },
    /** Every numbered room, by floor from the top down. */
    floors: [...new Set(house.map(room => room.floor))].sort((a, b) => b - a).map(floor => ({
      floor, rooms: house.filter(room => room.floor === floor).map(({ type, id, number, free }): HouseRoom => {
        const mine = rooms.find(room => room.roomId === id);
        const left = type.units - rooms.filter(room => room.roomType === type.name).length;
        return { type, id, number, floor, guests: mine?.guests ?? null, state: type.closed && type.rooms.some(room => room.free) ? "closed" : free ? "free" : "taken",
          canPick: Boolean(mine) || (free && !type.closed && left > 0 && rooms.length < Math.min(MAX_GROUP_ROOMS, party)) };
      }),
    })),
    toggle(type: GroupRoomType, roomId: string) {
      const rest = rooms.filter(room => room.roomId !== roomId);
      place(rest.length < rooms.length ? rest : [...rooms, asRoom(type, roomId)]);
    },
    choose: (choice: (typeof choices)[number]) => place(choice.rooms.map(room => asRoom(room.type, room.id))),
    seat(index: number, step: 1 | -1) {
      const next = moveGuest(guests, capacities, party, index, step);
      setRooms(rooms.map((room, at) => ({ ...room, guests: next[at] })));
    },
    setBreakfast: (index: number, breakfastOfferId?: string) => setRooms(rooms.map((room, at) => at === index ? { ...room, breakfastOfferId } : room)),
    next() {
      if (problem) return;
      setOpening(true);
      router.push(`${SEVERAL_ROOMS_PATH}/details?${query}`);
    },
  };
}
