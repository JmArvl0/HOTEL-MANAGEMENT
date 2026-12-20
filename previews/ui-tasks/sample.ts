/** Sample hotel: 40 rooms, about 7 months of made-up stays. Dates always follow today. */
import { analyticsDay, shiftDate, type InventoryMovementLike, type MaintenanceOrderLike, type ReservationLike, type RoomLike, type TaskLike } from "@/lib/analytics/types";
import { bookingHistory, bookingRecords } from "@/lib/analytics/backtest";
import { guestsOnNight } from "@/lib/analytics/inventory";
import type { HotelEvent } from "@/lib/analytics/events";
import type { PromoCode } from "@/lib/promo-codes";
import type { RatePlan } from "@/lib/rate-plans";
import type { StayRule } from "@/lib/stay-rules";
import type { RosterShift } from "@/lib/manager-outlook";

let seed = 20261220;
const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
const at = (date: string, hour: number, minute = 0) => new Date(Date.parse(`${date}T00:00:00+08:00`) + (hour * 60 + minute) * 60_000).toISOString();

export const today = analyticsDay(new Date());
export const now = new Date().toISOString();

export const roomTypes = [
  { id: "rt-twin", name: "Garden Twin", max_guests: 3, base_rate: 5800, rooms: 14, beds: "2 twin beds", size_sqm: 28, description: "A calm twin room with garden light and a work desk.", amenities: ["Wi-Fi", "Air conditioning", "Work desk", "Rain shower"],
    photos: ["photo-1737517302831-e7b8a8eaa97c", "photo-1680210851458-b7dc5685e06e", "photo-1673687778498-5ddd20749408"] },
  { id: "rt-king", name: "Deluxe King", max_guests: 2, base_rate: 6400, rooms: 14, beds: "1 king bed", size_sqm: 32, description: "A king room with a lounge chair and a deep bath.", amenities: ["Wi-Fi", "Air conditioning", "Bathtub", "Minibar"],
    photos: ["deluxe-king-room", "deluxe-king-room-angle", "deluxe-king-bathroom"] },
  { id: "rt-ocean", name: "Ocean Suite", max_guests: 4, base_rate: 8900, rooms: 8, beds: "1 king bed and 1 sofa bed", size_sqm: 48, description: "A suite with a separate lounge and a wide water view.", amenities: ["Wi-Fi", "Separate lounge", "Minibar", "Bathtub"],
    photos: ["photo-1590381105924-c72589b9ef3f", "photo-1515362778563-6a8d0e44bc0b", "photo-1702830499141-a0634d87d6af"] },
  { id: "rt-exec", name: "Executive Suite", max_guests: 4, base_rate: 11600, rooms: 4, beds: "1 king bed and 1 sofa bed", size_sqm: 60, description: "Our largest suite, with a dining table and a work area.", amenities: ["Wi-Fi", "Dining table", "Work area", "Espresso machine"],
    photos: ["photo-1631049307264-da0ec9d70304", "photo-1721355694821-05b1b98c199a"] },
] as const;

export const photoUrl = (name: string) => `./room-samples/${name}.webp`;

export const rooms: (RoomLike & { type: string; housekeeping: string })[] = roomTypes.flatMap((type, index) =>
  Array.from({ length: type.rooms }, (_, number) => ({
    id: `${type.id}-${number}`, number: `${index + 2}${String(number + 1).padStart(2, "0")}`, type: type.name,
    status: "available", housekeeping: "clean", administratively_active: true,
  })));

const weekend = (date: string) => [5, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

type Stay = ReservationLike & { room_type: string; guests: number; total: number; nightly_rates: null };
/** One room at a time, so a room is never sold twice. Only bookings already made by today are kept. */
export const reservations: Stay[] = rooms.flatMap(room => {
  const type = roomTypes.find(entry => entry.name === room.type)!;
  const stays: Stay[] = [];
  for (let date = shiftDate(today, -190); date < shiftDate(today, 90);) {
    if (random() > (weekend(date) ? 0.62 : 0.36)) { date = shiftDate(date, 1); continue; }
    const nights = pick([1, 2, 2, 3, 3, 4]);
    const checkOut = shiftDate(date, nights);
    const made = shiftDate(date, -Math.floor(-Math.log(1 - random()) * 16));
    const ended = random();
    // Half of today's departures have already left.
    const past = checkOut < today || (checkOut === today && random() < 0.5), inHouse = date < today && !past;
    const status = ended < 0.06 ? "cancelled" : past ? "checked_out" : inHouse ? "checked_in" : "confirmed";
    if (made <= today && !(status === "cancelled" && date >= today)) stays.push({
      id: `${room.id}-${date}`, status, check_in: date, check_out: checkOut, created_at: at(made, 9), source: "website", room_type: type.name,
      checked_in_at: past || inHouse ? status === "cancelled" ? null : at(date, 15) : null, checked_out_at: status === "checked_out" ? at(checkOut, 11) : null,
      guests: 1 + Math.floor(random() * type.max_guests), total: type.base_rate * nights, nightly_rates: null,
    });
    date = checkOut;
  }
  return stays;
});

const records = bookingRecords(reservations, [], reservations.filter(stay => stay.status === "cancelled")
  .map(stay => ({ reservationId: stay.id, at: at(shiftDate(stay.check_in, -1), 12), wasConfirmed: true })));
export const bookings = records;
export const history = bookingHistory(records, rooms.length, shiftDate(today, -84), today, 93);

/** Every timed cleaning of the last 30 days, plus a few open tasks today. */
export const tasks: TaskLike[] = reservations.filter(stay => ["checked_out", "checked_in"].includes(stay.status)).flatMap(stay => {
  const list: TaskLike[] = [];
  const add = (kind: string, date: string, minutes: number) => {
    if (date < shiftDate(today, -30) || date >= today) return;
    list.push({ id: `${kind}-${stay.id}-${date}`, reservation_id: stay.id, task_type: kind, status: "completed", inspection_status: "passed",
      created_at: at(date, 10), started_at: at(date, 11), completed_at: at(date, 11, minutes) });
  };
  for (let date = shiftDate(stay.check_in, 1); date < stay.check_out; date = shiftDate(date, 1)) add("stayover_cleaning", date, 18 + Math.floor(random() * 10));
  if (stay.status === "checked_out") add("checkout_cleaning", stay.check_out, 35 + Math.floor(random() * 18));
  if (random() < 0.4) add("guest_request", stay.check_in, 8 + Math.floor(random() * 8));
  return list;
});

const stock = [
  ["Shampoo 40ml", "Amenities", 1.1, 60, 120, "bottles"], ["Bath towels", "Linen", 0.35, 260, 120, "pcs"], ["Drinking water 500ml", "Amenities", 2.1, 300, 150, "bottles"],
  ["Coffee sachets", "Minibar", 1.6, 620, 150, "pcs"], ["Toilet paper", "Amenities", 0.6, 160, 60, "rolls"], ["Slippers", "Amenities", 0.5, 400, 80, "pairs"],
] as const;
export const inventoryItems = stock.map(([name, category, , quantity, reorder_point, unit], index) => ({ id: `inv-${index}`, name, category, quantity, reorder_point, unit, created_at: at(shiftDate(today, -120), 8) }));
export const movements: InventoryMovementLike[] = stock.flatMap(([, , perGuest], item) => Array.from({ length: 28 }, (_, index) => {
  const date = shiftDate(today, -28 + index);
  return { id: `mv-${item}-${index}`, item_id: `inv-${item}`, direction: "consumption", created_at: at(date, 18), quantity: Math.round(guestsOnNight(reservations, date, true) * perGuest * (0.85 + random() * 0.3)) };
}));

const order = (id: number, room: RoomLike, category: string, ago: number, status: string): MaintenanceOrderLike =>
  ({ id: `mo-${id}`, room_id: room.id, room_number: room.number, category, status, priority: "normal", serviceability_impact: "none", created_at: at(shiftDate(today, -ago), 9) });
export const orders: MaintenanceOrderLike[] = [
  order(1, rooms[4], "HVAC", 4, "open"), order(2, rooms[4], "HVAC", 15, "completed"), order(3, rooms[4], "HVAC", 24, "completed"), order(4, rooms[4], "HVAC", 47, "completed"),
  order(5, rooms[19], "Plumbing", 9, "in_progress"), order(6, rooms[19], "Plumbing", 27, "completed"), order(7, rooms[19], "Plumbing", 62, "completed"),
  order(8, rooms[30], "Electrical", 34, "completed"), order(9, rooms[30], "Electrical", 70, "completed"),
];

/** Friday and Saturday cost a little more, so the calendar prices differ by night. */
export const ratePlans: RatePlan[] = roomTypes.map(type => ({ id: `plan-${type.id}`, room_type_id: type.id, name: "Weekend rate", start_date: shiftDate(today, -30), end_date: shiftDate(today, 540),
  days_of_week: 0b0110000, nightly_rate: Math.round(type.base_rate * 1.12 / 100) * 100, status: "active" }));

export const events: HotelEvent[] = [
  { id: "ev-1", name: "Sample food festival", type: "local_event", startDate: shiftDate(today, 5), endDate: shiftDate(today, 6), confirmed: true, note: "Sample event" },
  { id: "ev-2", name: "Sample long weekend", type: "long_weekend", startDate: shiftDate(today, 18), endDate: shiftDate(today, 20), confirmed: true, note: null },
];

const pastDate = shiftDate(today, -40), yearEnd = shiftDate(today, 120);
const decided = (reason: string) => ({ reason, decision_reason: "Approved for the sample hotel", created_at: at(shiftDate(today, -12), 9) });
/** A two-night minimum on the sample long weekend, and one day with no check-in. */
export const stayRules: StayRule[] = [
  { id: "sr-1", kind: "min_stay", start_date: shiftDate(today, 18), end_date: shiftDate(today, 20), days_of_week: 127, room_type_ids: null, min_nights: 2, status: "active", ...decided("Long weekend demand") },
  { id: "sr-2", kind: "closed_to_arrival", start_date: shiftDate(today, 6), end_date: shiftDate(today, 6), days_of_week: 127, room_type_ids: null, min_nights: null, status: "active", ...decided("Food festival, lobby is full") },
  { id: "sr-3", kind: "min_stay", start_date: shiftDate(today, 3), end_date: shiftDate(today, 4), days_of_week: 127, room_type_ids: ["rt-exec"], min_nights: 3, status: "active", ...decided("Keep the largest suite for longer stays") },
  { id: "sr-4", kind: "min_stay", start_date: shiftDate(today, 40), end_date: shiftDate(today, 44), days_of_week: 127, room_type_ids: ["rt-ocean", "rt-exec"], min_nights: 3, status: "pending", ...decided("Expected local festival"), decision_reason: null },
];

const everyone = { book_from: pastDate, stay_from: pastDate, book_to: yearEnd, stay_to: yearEnd, room_type_ids: null, min_room_amount: null };
export const promoCodes: PromoCode[] = [
  { id: "pc-1", code: "WELCOME10", discount_type: "percent", discount_value: 10, ...everyone, min_nights: null, max_uses: 100, max_uses_per_guest: 1, status: "active", uses: 23, discount_given: 31860, ...decided("First online booking offer") },
  { id: "pc-2", code: "STAY3", discount_type: "fixed", discount_value: 1500, ...everyone, min_nights: 3, max_uses: 50, max_uses_per_guest: null, status: "active", uses: 8, discount_given: 12000, ...decided("Reward longer stays") },
  { id: "pc-3", code: "RAINY20", discount_type: "percent", discount_value: 20, ...everyone, room_type_ids: ["rt-twin"], min_nights: 2, max_uses: 30, max_uses_per_guest: 1, status: "pending", uses: 0, discount_given: 0, ...decided("Fill quiet weekdays"), decision_reason: null },
];

/** Two to four housekeepers a day, with one short day so each badge can be seen. */
export const roster: RosterShift[] = Array.from({ length: 7 }, (_, day) => Array.from({ length: [3, 2, 3, 0, 2, 1, 3][day] }, (_, person) => ({
  staff_user_id: `hk-${person}`, starts_at: at(shiftDate(today, day), 7), ends_at: at(shiftDate(today, day), 15) }))).flat();

export const reviews = ([
  [5, "Garden Twin", "Maria Santos", "Very clean room and the front desk helped us find a late dinner."],
  [4, "Deluxe King", "James Lim", "Comfortable bed and quiet at night. Breakfast line was a bit long."],
  [2, "Ocean Suite", "Paolo Reyes", "Nice view, but the aircon was loud and took a while to fix."],
  [5, "Executive Suite", "Anna Cruz", "Plenty of space for the family. The kids loved it."],
  [5, "Deluxe King", "Ken Tan", "Easy check-in and a great shower. We will come back."],
  [4, "Garden Twin", "Liza Ramos", "Good value and near everything we wanted to see."],
  [5, "Ocean Suite", "Marco Diaz", "Woke up to a beautiful view. Staff were kind."],
] as const).map(([rating, roomType, guestName, comment], index) => ({ id: `rv-${index}`, rating, roomType, guestName, comment,
  created_at: at(shiftDate(today, -1 - index * 2), 10), checkOut: shiftDate(today, -2 - index * 2) }));
