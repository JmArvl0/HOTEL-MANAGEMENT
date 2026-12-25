import type { Section } from "@/config/role-navigation";
import type { CashReview } from "@/lib/cash-review";
import type { CommandCenterData } from "@/lib/command-center";
import type { RatePlan } from "@/lib/rate-plans";
import { nightlyRates } from "@/lib/rate-plans";
import { shiftDate } from "@/lib/analytics/types";
import type { Role } from "@/lib/types";
import type { HavenAction } from "./actions";

/**
 * What needs this person today. Fixed rules over HAVEN's own records, with no AI.
 * An item is on the list only while its record still needs work, so nobody can clear it by hand:
 * it goes away when the drawer is reviewed, the rate is decided or the room is ready.
 * A record that could not be read is named in `missed`, never treated as clear.
 */
export const ATTENTION_ROLES = ["owner", "manager", "front_desk", "housekeeping", "maintenance", "admin"] as const satisfies readonly Role[];
export type AttentionRole = (typeof ATTENTION_ROLES)[number];
export type LeaderRole = "owner" | "manager";
export const hasAttention = (role: Role): role is AttentionRole => (ATTENTION_ROLES as readonly Role[]).includes(role);
export type AttentionTone = "bad" | "warn" | "watch";
export type AttentionVerb = "Review" | "Approve" | "Check" | "Watch" | "Assign" | "Check out" | "Collect" | "Do" | "Open" | "Close" | "Read" | "Clean" | "Take" | "Later" | "Repair" | "Claim";
export type OwnerPlace = "financial" | "room_types" | "promo_codes" | "exceptions" | "operations" | "departments" | "integration_status";
export type AdminPlace = "users" | "security" | "system" | "integration_status";
export type Place = Section | OwnerPlace | AdminPlace;
export interface AttentionItem {
  id: string;
  /** Changes when the facts change, so an item that was already seen shows as new again. */
  mark: string;
  tone: AttentionTone;
  verb: AttentionVerb;
  /** The key fact, then a few words of context. */
  fact: string;
  context: string;
  /** Exact figures shown when the item is opened. */
  lines: [string, string][];
  /** What the person can do about it. */
  next: string;
  source: string;
  place: Place;
  at: string;
  /** What the person can confirm here, without opening the page. */
  actions?: HavenAction[];
}
export interface Attention { items: AttentionItem[]; missed: string[]; at: string }

export interface PendingRate { id: string; roomType: string; rate: number; now: number | null; from: string | null; to: string | null; reason: string; /** False while guests cannot book this room type. */ published: boolean }
export interface Decisions { rates: PendingRate[]; promos: number; rules: number }
export type Read<T> = { data: T | null; at: string | null };
export interface AttentionSources { overview: Read<CommandCenterData>; cash: Read<CashReview>; decisions: Read<Decisions> | null; /** The Manager only: rooms to pass or send back now. */ inspections?: Read<Inspection[]> | null }
export interface Inspection { id: string; room: string }

export const count = (n: number) => n.toLocaleString("en-US");
export const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
export const peso = (amount: number) => `₱${amount.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;
const dayName = (date: string) => new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
export const clock = (time: string) => { const [hour, minute] = time.split(":").map(Number); return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`; };
const span = ({ from, to }: PendingRate) => !from ? "Standard rate" : from === to || !to ? dayName(from) : `${dayName(from)} to ${dayName(to)}`;

/** The rate guests pay now for the first night a proposal would change. */
export function currentRate(baseRate: number | string, active: RatePlan[], from: string): number | null {
  return nightlyRates(baseRate, active, from, shiftDate(from, 1))[0]?.rate ?? null;
}

/** Approve or decline one rate. A dated rate and a standard rate are different records. */
/** A rate of zero, or one for a room type that is not published yet, is unfinished. It is opened and checked, never approved from here. */
const isUnfinished = (rate: PendingRate) => !rate.published || !(rate.rate > 0);

function rateActions(rate: PendingRate): HavenAction[] {
  if (isUnfinished(rate)) return [];
  const kind = rate.from ? "nightly" : "rate", name = `${peso(rate.rate)} for ${rate.roomType}, ${span(rate)}`;
  return [
    { kind: `${kind}-approve`, id: rate.id, label: `Approve ${name}`, effect: `New bookings will pay ${peso(rate.rate)} a night${rate.now === null ? "" : ` instead of ${peso(rate.now)}`}. Bookings already made keep their rate.` },
    { kind: `${kind}-decline`, id: rate.id, label: `Decline ${name}`, effect: "The rate stays as it is now." },
  ];
}

const CLOSED = { today: "Today's cash shift", yesterday: "Yesterday's cash shift", earlier: "Cash shift from an earlier day" } as const;

function cashItems(cash: CashReview, role: LeaderRole, at: string): AttentionItem[] {
  const place: Place = role === "owner" ? "financial" : "reconciliation", items: AttentionItem[] = [];
  const open = cash.drawers.filter(drawer => !drawer.reviewed && drawer.difference !== 0), [first] = open;
  const words = (difference: number | null) => difference === null ? "No cash count" : `${peso(Math.abs(difference))} ${difference < 0 ? "short" : "over"}`;
  if (first) items.push({
    id: "cash", mark: open.map(drawer => `${drawer.id}:${drawer.difference}`).join(), tone: "bad", verb: "Review", place, at, source: "Closed cash shifts",
    fact: open.length === 1 ? words(first.difference) : `${count(open.length)} cash shifts do not match`,
    context: open.length === 1 ? CLOSED[first.day] : `Largest: ${words(first.difference).toLowerCase()}`,
    lines: open.length === 1 && first.difference !== null
      ? [["Expected cash", first.expected === null ? "Not saved" : peso(first.expected)], ["Counted cash", first.counted === null ? "Not saved" : peso(first.counted)], ["Difference", words(first.difference)], ["Closed", first.day === "today" ? "Today" : first.day === "yesterday" ? "Yesterday" : "Earlier"]]
      : open.slice(0, 5).map((drawer): [string, string] => [`${drawer.who}, ${drawer.day}`, words(drawer.difference)]),
    next: "Compare the count with the payments, then save the reason in the review.",
  });
  const back = cash.refunds.filter(refund => refund.stage === "back");
  if (back.length) items.push({
    id: "refunds", mark: back.map(refund => refund.id).join(), tone: "warn", verb: "Review", place, at, source: "Refund requests",
    fact: plural(back.length, "refund was returned", "refunds were returned"), context: "Finance sent it back",
    lines: back.slice(0, 5).map(refund => [refund.booking, peso(refund.amount)]), next: "Read why Finance returned it before you answer the guest.",
  });
  return items;
}

function decisionItems({ rates, promos, rules }: Decisions, at: string): AttentionItem[] {
  const items: AttentionItem[] = [], [first] = rates, ready = rates.some(rate => !isUnfinished(rate));
  if (first) items.push({
    id: "rates", mark: rates.map(rate => `${rate.id}:${rate.rate}`).join(), tone: "warn", verb: ready ? "Approve" : "Review", place: "room_types", at, source: "Room rate proposals",
    fact: rates.length === 1 ? `${peso(first.rate)} ${first.roomType} rate` : `${count(rates.length)} room rates to decide`,
    context: rates.length === 1 ? `${span(first)}${first.now === null ? "" : `, from ${peso(first.now)}`}` : `First: ${first.roomType}, ${peso(first.rate)}`,
    lines: rates.length === 1
      ? [["Room type", first.roomType], ["Nights", span(first)], ["Rate now", first.now === null ? "Not found" : peso(first.now)], ["Proposed rate", peso(first.rate)], ...(first.published ? [] : [["Published", "No"] as [string, string]]), ...(first.reason ? [["Reason given", first.reason] as [string, string]] : [])]
      : rates.slice(0, 5).map((rate): [string, string] => [`${rate.roomType}, ${span(rate)}`, peso(rate.rate)]),
    next: ready ? "Guests keep paying the old rate until you decide."
      : `${rates.every(rate => !rate.published) ? `Guests cannot book ${rates.length === 1 ? "this room type" : "these room types"} yet.` : "The proposed rate is not complete."} Check the room type and its rate before you decide.`, actions: rates.slice(0, 5).flatMap(rateActions),
  });
  const other = promos + rules;
  if (other) items.push({
    id: "offers", mark: `${promos}:${rules}`, tone: "warn", verb: "Approve", place: "promo_codes", at, source: "Promos and stay rules",
    fact: plural(other, "promo or stay rule to decide", "promos or stay rules to decide"), context: "Not active until you approve",
    lines: [["Promo codes", count(promos)], ["Stay rules", count(rules)]], next: "Check the dates and limits before you approve.",
  });
  return items;
}

function overviewItems({ board, work, approvals, stock }: CommandCenterData, role: LeaderRole, inspections: Inspection[]): { items: AttentionItem[]; missed: string[] } {
  const items: AttentionItem[] = [], missed: string[] = [], owner = role === "owner";
  const verb: AttentionVerb = owner ? "Watch" : "Check", tone = (own: AttentionTone): AttentionTone => owner ? "watch" : own;
  if (approvals.data === null || !approvals.at) missed.push("Approvals");
  else if (approvals.data) items.push({
    id: "approvals", mark: String(approvals.data), tone: "warn", verb: "Approve", place: owner ? "exceptions" : "approvals", at: approvals.at, source: "Approval requests",
    fact: plural(approvals.data, "request needs your decision", "requests need your decision"), context: "Your team is waiting",
    lines: [["Waiting for you", count(approvals.data)]], next: "Read the reason and the effect on the bill before you decide.",
  });
  const day = board.data;
  if (!day || !board.at) missed.push("Rooms and arrivals");
  else if (day.arrivalsNotReady) items.push({
    id: "rooms", mark: String(day.arrivalsNotReady), tone: tone("bad"), verb, place: owner ? "operations" : "housekeeping_tasks", at: board.at, source: "Room board and today's arrivals",
    fact: plural(day.arrivalsNotReady, "room not ready", "rooms not ready"), context: day.firstNotReady ? `First guest at ${clock(day.firstNotReady)}` : "For guests arriving today",
    lines: [["Arrivals left today", count(day.arrivalRemaining)], ["Assigned room not ready", count(day.arrivalsNotReady)], ["No room assigned yet", count(day.arrivalsNoRoom)], ["Rooms ready now", count(day.ready)]],
    next: owner ? "The Manager and Housekeeping handle this. Step in if it does not go down." : "Ask Housekeeping to clean the arrival rooms first.",
  });
  // Only the Manager inspects a room that comes back from a serious repair.
  if (!owner && day?.toInspect && board.at) items.push({
    id: "inspect", mark: String(day.toInspect), tone: "warn", verb: "Check", place: "housekeeping_tasks", at: board.at, source: "Room board",
    fact: plural(day.toInspect, "room to inspect", "rooms to inspect"), context: "Not ready until you inspect",
    lines: [["Waiting for you", count(day.toInspect)], ["Rooms ready now", count(day.ready)]], next: "Check the repair and the room, then pass it or send it back.",
    actions: inspections.slice(0, 5).flatMap(({ id, room }): HavenAction[] => [
      { kind: "inspect-pass", id, label: `Pass the inspection of room ${room}`, effect: "Confirm only if you checked the room. It can be given to a guest after this." },
      { kind: "inspect-fail", id, label: `Send room ${room} back to clean`, effect: "Housekeeping gets your reason and cleans it again." }]),
  });
  const now = work.data;
  if (!now) missed.push("Requests, repairs and cleaning");
  else {
    const late = (id: string, label: string, place: Place, at: string | null, urgent: number | null, open: number | null, fact: (n: number) => string, word: string, next: string) => {
      if (urgent === null || open === null || !at) { missed.push(label); return; }
      if (urgent) items.push({ id, mark: String(urgent), tone: tone("bad"), verb, place, at, source: label, fact: fact(urgent), context: `${count(open)} open in total`, lines: [["Open", count(open)], [word, count(urgent)]], next });
    };
    late("requests", "Guest requests", owner ? "departments" : "guest_requests", now.freshness.requests, now.overdueRequests, now.requests, n => plural(n, "guest request is late", "guest requests are late"), "Past due", "Start with the one that has waited longest.");
    late("repairs", "Repairs", owner ? "departments" : "maintenance_orders", now.freshness.maintenance, now.criticalMaintenance, now.maintenance, n => plural(n, "urgent repair is open", "urgent repairs are open"), "Urgent", "Check that someone is assigned and that the room is blocked if it is unsafe.");
    late("cleaning", "Cleaning tasks", owner ? "departments" : "housekeeping_tasks", now.freshness.housekeeping, now.overdueHousekeeping, now.housekeeping, n => plural(n, "cleaning task is late", "cleaning tasks are late"), "Late", "Move a free housekeeper to the late rooms.");
  }
  if (!stock.data || !stock.at) missed.push("Supplies");
  else if (stock.data.low) {
    const [first] = stock.data.lowStock;
    items.push({
      id: "supplies", mark: stock.data.lowStock.map(item => item.id).join() + stock.data.low, tone: tone("warn"), verb, place: owner ? "departments" : "inventory", at: stock.at, source: "Hotel Supplies",
      fact: stock.data.low === 1 ? `Low stock: ${first.name}` : `${count(stock.data.low)} supplies are running low`, context: stock.data.low === 1 ? `${count(Number(first.quantity))} ${first.unit} left` : `${first.name} and ${count(stock.data.low - 1)} more`,
      lines: stock.data.lowStock.slice(0, 5).map(item => [item.name, `${count(Number(item.quantity))} ${item.unit}, reorder at ${count(item.reorderPoint)}`]), next: "Reorder before the next busy night.",
    });
  }
  return { items, missed };
}

/** Money first, then decisions, then the day's work. The order is fixed, never an AI choice. */
const ORDER = ["cash", "rates", "approvals", "rooms", "inspect", "requests", "repairs", "cleaning", "refunds", "offers", "supplies"];

export function buildAttention(role: LeaderRole, { overview, cash, decisions, inspections }: AttentionSources, at = new Date().toISOString()): Attention {
  const items: AttentionItem[] = [], missed: string[] = [];
  if (overview.data) { const found = overviewItems(overview.data, role, inspections?.data ?? []); items.push(...found.items); missed.push(...found.missed); }
  else missed.push("Hotel overview");
  if (cash.data && cash.at) items.push(...cashItems(cash.data, role, cash.at)); else missed.push("Cash shifts and refunds");
  // Only the Owner decides rates, promos and stay rules.
  if (decisions) { if (decisions.data && decisions.at) items.push(...decisionItems(decisions.data, decisions.at)); else missed.push("Rate and promo proposals"); }
  return { items: items.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)), missed, at };
}
