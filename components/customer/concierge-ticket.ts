import type { ConciergeService } from "@/lib/concierge-guide";

/** How each known request type is asked. Types the hotel adds later use the plain form. */
type Ask = { name?: string; one?: string; many?: string; when?: string; note: string; needsNote?: boolean };
const ASKS: Record<string, Ask> = {
  extra_towels: { one: "extra towel", many: "extra towels", when: "When?", note: "Bath or hand towels?" },
  extra_pillows: { one: "extra pillow", many: "extra pillows", when: "When?", note: "Soft or firm?" },
  toiletries: { one: "toiletry set", many: "toiletry sets", when: "When?", note: "What would you like?" },
  housekeeping: { name: "Room cleaning", when: "When should we come?", note: "Anything to leave as it is?" },
  maintenance: { name: "Something to fix", when: "When can we come in?", note: "What needs fixing?", needsNote: true },
  late_check_out: { name: "Late check-out", when: "Leave by", note: "Anything we should know?" },
  stay_extension: { name: "Extend my stay", note: "Reason for extending" },
  room_change: { note: "Room preference or instructions", needsNote: true },
  general: { name: "Note to Front Desk", note: "Write your message", needsNote: true },
};
const PLAIN: Ask = { note: "Tell us what you need", needsNote: true };
export const askFor = (type: string) => ASKS[type] ?? PLAIN;


export type When = { kind: "soon" } | { kind: "hour" } | { kind: "arrival" } | { kind: "at"; time: string };
export type Ticket = { id: string; reservationId?: string; requestedCheckOut?: string; type: string; quantity: number; when: When; note: string; status: "draft" | "sending" | "sent"; error?: string;
  /** Fixed at the first send, so trying again cannot file the same request twice. */
  sending?: { key: string; description: string }; preference?: string };

export const MOST = 6;
export const serviceName = (type: string, services: ConciergeService[]) => askFor(type).name ?? services.find(item => item.value === type)?.label ?? type.replaceAll("_", " ");
export const summary = (ticket: Pick<Ticket, "type" | "quantity">, services: ConciergeService[]) => { const { one, many } = askFor(ticket.type); return one && many ? `${ticket.quantity} ${ticket.quantity === 1 ? one : many}` : serviceName(ticket.type, services); };

export const clock = (time: string) => { const [h, m] = time.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const hotelTime = (at: Date, timeZone: string) => new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
/** The next three whole hours after the usual check-out time. */
export const laterThan = (time: string) => [1, 2, 3].map(more => Number(time.slice(0, 2)) + more).filter(hour => hour < 24).map(hour => `${String(hour).padStart(2, "0")}:${time.slice(3, 5)}`);
export const whenText = (when: When) => when.kind === "soon" ? "As soon as possible" : when.kind === "hour" ? "In 1 hour" : when.kind === "arrival" ? "On arrival" : clock(when.time);

/** What the team reads. "In 1 hour" becomes a clock time, as the note may be read later. */
export function describe(ticket: Ticket, now = new Date(), timeZone = "Asia/Manila") {
  const { one, many, when } = askFor(ticket.type), note = ticket.note.trim();
  const time = !when ? "" : ticket.type === "late_check_out" ? `Leave by ${whenText(ticket.when)}` : ticket.when.kind === "hour" ? `Around ${clock(hotelTime(new Date(now.getTime() + 3_600_000), timeZone))}` : whenText(ticket.when);
  const preference = ticket.type === "room_change" && ticket.preference !== "Other" && ticket.preference;
  return [one && many ? `${ticket.quantity} ${ticket.quantity === 1 ? one : many}` : "", time, preference, note].filter(Boolean).join(". ").slice(0, 500);
}

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, isa: 1, isang: 1, two: 2, dalawa: 2, dalawang: 2, three: 3, tatlo: 3, tatlong: 3, four: 4, apat: 4, five: 5, lima: 5, limang: 5, six: 6, anim: 6 };
const ITEMS: Record<string, string> = { extra_towels: "towel|tuwalya", extra_pillows: "pillow|unan", toiletries: "toiletr|shampoo|soap|sabon|toothbrush" };
/** "2 bath towels" is 2. The guest can still change it before sending. */
export function quantityIn(text: string, type: string) {
  const item = ITEMS[type], hit = item && text.toLowerCase().match(new RegExp(`\\b(\\d+|${Object.keys(WORDS).join("|")})\\s+(?:na\\s+)?(?:\\w+\\s+){0,2}?(?:${item})`));
  return hit ? Math.min(MOST, Math.max(1, Number(hit[1]) || WORDS[hit[1]] || 1)) : 1;
}
