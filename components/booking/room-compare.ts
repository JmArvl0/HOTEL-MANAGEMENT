import type { AvailableRoomType, RoomTypeSummary } from "@/lib/booking";
import { formatPeso } from "@/lib/format";

/** Catalog rooms have a nightly rate. Searched rooms also have a stay total and a count. */
export type Room = RoomTypeSummary | AvailableRoomType;
export const priced = (room: Room): room is AvailableRoomType => "availableUnits" in room;
export const price = (room: Room) => priced(room) ? room.subtotal : room.nightlyRate;

/** Bed family from the catalog's bed text ("1 king bed", "2 twin beds"), for the bed filter. */
export function bedKind(beds: string | undefined): string {
  const text = (beds ?? "").toLowerCase();
  if (/king/.test(text)) return "King";
  if (/queen/.test(text)) return "Queen";
  if (/twin|single/.test(text)) return "Twin";
  if (/double/.test(text)) return "Double";
  return "Other";
}

const isView = (text: string) => /\bview$/i.test(text);
export const viewOf = (room: Room) => room.amenities.find(isView);
export const extras = (room: Room) => room.amenities.filter(item => !isView(item));
export const lower = (text: string) => /^(Wi-Fi|[A-Z]{2})/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);

/** What the extra money buys over the next cheaper room. Uses only catalog facts. */
export function whatMoreBuys(room: Room, below: Room | undefined) {
  if (!below) return null;
  const gains: string[] = [], size = room.sizeSqm && below.sizeSqm ? room.sizeSqm - below.sizeSqm : 0, people = room.maxGuests - below.maxGuests;
  if (size > 0) gains.push(`${size} m² bigger`);
  if (bedKind(room.beds) !== bedKind(below.beds)) gains.push(room.beds.replace(/\b1 /g, "a "));
  else if (/sofa/i.test(room.beds) && !/sofa/i.test(below.beds)) gains.push("a sofa bed too");
  if (people > 0) gains.push(`fits ${people} more`);
  // The bed is already named above, so an amenity such as "King bed" does not say it again.
  gains.push(...extras(room).filter(item => !below.amenities.includes(item) && !room.beds.toLowerCase().includes(item.toLowerCase())).map(lower));
  const more = price(room) - price(below);
  return more > 0 && gains.length ? { more: formatPeso(more), name: below.name, gains: gains.slice(0, 4).join(", ").replace(/, ([^,]*)$/, " and $1") } : null;
}

/** Facts that differ, side by side, and one list of what is the same. */
export function compareRooms(a: Room, b: Room) {
  const both = (read: (room: Room) => string): [string, string] => [read(a), read(b)];
  const only = (room: Room, other: Room) => extras(room).filter(item => !other.amenities.includes(item)).join(", ") || "Nothing extra";
  const facts = [
    { label: "Size", values: both(room => room.sizeSqm ? `${room.sizeSqm} m²` : "Not listed") }, { label: "Beds", values: both(room => room.beds) },
    { label: "Guests", values: both(room => `Up to ${room.maxGuests}`) }, { label: "View", values: both(room => viewOf(room) ?? "Not listed") },
  ];
  const extra: [string, string] = [only(a, b), only(b, a)];
  return {
    differ: [...facts.filter(fact => fact.values[0] !== fact.values[1]), ...(extra.some(text => text !== "Nothing extra") ? [{ label: "Only in this room", values: extra }] : [])],
    same: [...facts.filter(fact => fact.values[0] === fact.values[1] && fact.values[0] !== "Not listed").map(fact => fact.values[0]), ...extras(a).filter(item => b.amenities.includes(item))],
  };
}
