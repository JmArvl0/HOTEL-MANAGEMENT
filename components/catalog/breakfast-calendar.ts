import { shiftDate } from "@/lib/analytics/types";
import { formatPeso } from "@/lib/format";

export type Mode = "optional" | "included" | "off";
/** Same shape the app returns from /api/catalog/breakfast. */
export type Offer = { id: string; room_type_id: string; mode: Mode; price_minor: number; first_day: string; last_day: string; service_start: string; service_end: string; venue: string; status: "published" | "pending" };
export type RoomType = { id: string; name: string; max_guests: number; base_rate: number; photo_urls: string[] };
export type Stay = { checkIn: number; nights: number; guests: number };
export const DAYS = 28;

const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
export const dayIndex = (date: string, start: string) => between(start, date);
const format = (options: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }); return (date: string) => f.format(new Date(`${date}T00:00:00Z`)); };
export const shortDay = format({ month: "short", day: "numeric" });
export const weekDay = format({ weekday: "short", month: "short", day: "numeric" });
export const clock = (time: string) => { const [h, m] = time.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
export const hours = (o: Offer) => { const a = clock(o.service_start), b = clock(o.service_end); return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`; };
export const peso = (amount: number) => `₱${amount.toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export const headline = (o?: Offer) => !o || o.mode === "off" ? "No breakfast" : o.mode === "included" ? "Included in the rate" : `${peso(o.price_minor / 100)} a guest`;

/** The booking page only offers breakfast when one offer covers every morning of the stay. */
export function guestSees(o: Offer | undefined, checkInDate: string, stay: Stay) {
  const first = shiftDate(checkInDate, 1), last = shiftDate(checkInDate, stay.nights);
  if (!o || o.mode === "off") return { offered: false as const, why: "No breakfast offer" };
  if (o.first_day > first) return { offered: false as const, why: `Starts ${shortDay(o.first_day)}` };
  if (o.last_day < last) return { offered: false as const, why: `Ends ${shortDay(o.last_day)}` };
  return { offered: true as const, total: o.price_minor / 100 * stay.guests * stay.nights };
}

/** Publishing replaces the live offer at once, so mornings it covered can be left empty. */
export function lostMornings(live: Offer | undefined, after: Offer, today: string) {
  if (!live || live.mode === "off") return null;
  const tomorrow = shiftDate(today, 1), from = live.first_day > tomorrow ? live.first_day : tomorrow;
  if (from > live.last_day) return null;
  if (after.mode === "off") return { count: between(from, live.last_day) + 1, from, to: live.last_day, kind: "off" as const };
  if (after.first_day > from) { const before = shiftDate(after.first_day, -1), to = before < live.last_day ? before : live.last_day; return { count: between(from, to) + 1, from, to, kind: "gap" as const }; }
  if (after.last_day < live.last_day) { const start = shiftDate(after.last_day, 1); return { count: between(start, live.last_day) + 1, from: start, to: live.last_day, kind: "shorter" as const }; }
  return null;
}
