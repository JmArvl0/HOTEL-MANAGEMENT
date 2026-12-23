/**
 * Placing a party into 2 to 4 rooms: who sleeps where, and which free rooms suit them.
 * Client-safe and pure. The hold still decides whether a room can be had.
 */
import { MAX_GROUP_ROOMS, sumPesos } from "@/lib/group-booking";

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** One guest in every room, then each next guest in the emptiest room. Guests who don't fit are left out. */
export function spreadGuests(capacities: readonly number[], party: number) {
  const guests = capacities.map(() => 1);
  for (let left = party - guests.length; left > 0; left--) {
    let next = -1;
    guests.forEach((count, index) => {
      if (count < capacities[index] && (next < 0 || count / capacities[index] < guests[next] / capacities[next])) next = index;
    });
    if (next < 0) break;
    guests[next]++;
  }
  return guests;
}

/** Moves one guest into (1) or out of (-1) a room. When everyone has a place, the guest comes from the fullest other room. */
export function moveGuest(guests: readonly number[], capacities: readonly number[], party: number, index: number, step: 1 | -1) {
  const next = [...guests];
  if (step < 0 ? next[index] <= 1 : next[index] >= capacities[index]) return next;
  if (step > 0 && sum(next) >= party) {
    const from = next.reduce((best, count, at) => at !== index && count > 1 && (best < 0 || count > next[best]) ? at : best, -1);
    if (from < 0) return next;
    next[from]--;
  }
  next[index] += step;
  return next;
}

/** Whether another guest can be put in this room, counting guests who could move over. */
export const canAddGuest = (guests: readonly number[], capacities: readonly number[], party: number, index: number) =>
  guests[index] < capacities[index] && (sum(guests) < party || guests.some((count, at) => at !== index && count > 1));

/** What still stops a group from continuing, in one short sentence. Null when everyone has a place. */
export function placingProblem(rooms: number, placed: number, party: number) {
  if (!rooms) return "No rooms yet";
  const waiting = party - placed;
  if (waiting > 0) return `${waiting} ${waiting === 1 ? "guest still needs" : "guests still need"} a place`;
  if (rooms > party) return "There are more rooms than guests";
  return rooms === 1 ? "Add at least one more room" : null;
}

export type FitType<Room> = { capacity: number; units: number; rooms: readonly Room[]; price: (guests: number) => number };
export type RoomChoice<Room> = { labels: string[]; rooms: Room[]; floors: number[]; total: number };
type Shelf<Room> = { type: number; floor: number; rooms: Room[] };

/**
 * Up to three ready-made choices from the rooms that are really free: all on one floor, the
 * lowest price and the fewest rooms. Choices that turn out the same are merged. Rooms of one
 * type on one floor are alike, so only the shelves are combined, never every single room.
 */
export function readyChoices<Room extends { number: string; floor: number }>(types: readonly FitType<Room>[], party: number): RoomChoice<Room>[] {
  const shelves: Shelf<Room>[] = types.flatMap((type, index) => [...new Set(type.rooms.map(room => room.floor))]
    .map(floor => ({ type: index, floor, rooms: type.rooms.filter(room => room.floor === floor) })));
  type Found = { picks: Shelf<Room>[]; total: number; floors: number };
  const best: Record<"floor" | "price" | "rooms", Found | null> = { floor: null, price: null, rooms: null };
  const keep = (key: keyof typeof best, found: Found, score: (found: Found) => number[]) => {
    const old = best[key];
    const gap = old && score(found).map((value, at) => value - score(old)[at]).find(Boolean);
    if (!old || (gap ?? 0) < 0) best[key] = found;
  };
  const consider = (picks: Shelf<Room>[]) => {
    const capacities = picks.map(shelf => types[shelf.type].capacity);
    if (sum(capacities) < party) return;
    const guests = spreadGuests(capacities, party);
    const found = { picks, total: sumPesos(picks.map((shelf, index) => types[shelf.type].price(guests[index]))), floors: new Set(picks.map(shelf => shelf.floor)).size };
    if (found.floors === 1) keep("floor", found, item => [item.total, item.picks.length]);
    keep("price", found, item => [item.total, item.floors, item.picks.length]);
    keep("rooms", found, item => [item.picks.length, item.total, item.floors]);
  };
  const combine = (from: number, picks: Shelf<Room>[]) => {
    if (picks.length > 1) consider(picks);
    if (picks.length >= Math.min(MAX_GROUP_ROOMS, party)) return;
    for (let at = from; at < shelves.length; at++) {
      const shelf = shelves[at];
      if (picks.filter(item => item === shelf).length < shelf.rooms.length && picks.filter(item => item.type === shelf.type).length < types[shelf.type].units)
        combine(at, [...picks, shelf]);
    }
  };
  combine(0, []);

  const choices: RoomChoice<Room>[] = [];
  for (const [label, found] of [["All on one floor", best.floor], ["Lowest price", best.price], ["Fewest rooms", best.rooms]] as const) {
    if (!found) continue;
    const rooms = found.picks.map((shelf, index) => shelf.rooms[found.picks.slice(0, index).filter(item => item === shelf).length]).sort(byNumber);
    const same = choices.find(choice => choice.rooms.every((room, index) => room === rooms[index]) && choice.rooms.length === rooms.length);
    if (same) same.labels.push(label);
    else choices.push({ labels: [label], rooms, floors: [...new Set(rooms.map(room => room.floor))], total: found.total });
  }
  return choices;
}

export const byNumber = (a: { number: string }, b: { number: string }) => a.number.localeCompare(b.number, undefined, { numeric: true });

/** The most guests four rooms can take here. */
export const largestParty = (types: readonly { capacity: number; units: number }[]) =>
  sum(types.flatMap(type => Array(Math.min(type.units, MAX_GROUP_ROOMS)).fill(type.capacity) as number[]).sort((a, b) => b - a).slice(0, MAX_GROUP_ROOMS));
