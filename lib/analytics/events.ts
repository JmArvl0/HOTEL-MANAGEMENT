import { isWeekendNight, LEAD_SPREAD, nearby } from "./nights";
import { PICKUP_HISTORY_DAYS, type ClosedPickup } from "./occupancy";
import { shiftDate } from "./types";

/**
 * Holidays and events. A confirmed event changes the forecast only after enough
 * past nights of the same kind show what it usually does. Until then the screen
 * just says demand may be higher.
 */

export const EVENT_TYPES = ["national_holiday", "long_weekend", "local_event"] as const;
export type EventType = (typeof EVENT_TYPES)[number];
export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  national_holiday: "National holiday", long_weekend: "Long weekend", local_event: "Local event"
};
export type HotelEvent = {
  id: string; name: string; type: EventType; startDate: string; endDate: string; confirmed: boolean; note: string | null;
};

export const MIN_EVENT_NIGHTS = 8;
const MIN_EVENTS = 3;
const COMPARISON_DAYS = 56;

/** Guests usually arrive the night before, so that night counts too. */
export const coversNight = (event: HotelEvent, night: string) => shiftDate(event.startDate, -1) <= night && event.endDate >= night;
/** Public holidays and long weekends bring the same kind of guest. A local event is its own kind. */
const groupOf = (event: HotelEvent) => event.type === "local_event" ? "local" : "holiday";

type Change = { net: number; fresh: number | null };
type PastEventNight = { night: string; group: "local" | "holiday"; event: string; extra: (Change | undefined)[] };
export type EventLifts = { isEventNight: ReadonlySet<string>; past: PastEventNight[]; byNight: ReadonlyMap<string, HotelEvent> };
export const NO_EVENTS: EventLifts = { isEventNight: new Set(), past: [], byNight: new Map() };

const average = (values: readonly number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

/** How many more rooms each past event night gained than ordinary nights in the eight weeks before it. */
export function learnEvents(all: readonly HotelEvent[], pickups: ReadonlyMap<string, readonly (ClosedPickup | undefined)[]>): EventLifts {
  const events = all.filter(event => event.confirmed);
  const nights = new Map<string, HotelEvent>();
  for (const event of events) {
    for (let night = shiftDate(event.startDate, -1); night <= event.endDate; night = shiftDate(night, 1)) {
      if (!nights.has(night)) nights.set(night, event);
    }
  }
  const past: PastEventNight[] = [];
  for (const [night, event] of nights) {
    const leads = pickups.get(night);
    if (!leads) continue;
    const ordinary: (readonly (ClosedPickup | undefined)[])[] = [];
    for (let back = 1; back <= COMPARISON_DAYS; back++) {
      const other = shiftDate(night, -back);
      const found = pickups.get(other);
      if (found && !nights.has(other) && isWeekendNight(other) === isWeekendNight(night)) ordinary.push(found);
    }
    const extra = leads.map((pickup, lead): Change | undefined => {
      const same = ordinary.flatMap(entry => entry[lead] ?? []);
      const net = average(same.map(entry => entry.occupied - entry.booked));
      if (!pickup || net === null || same.length < 4) return undefined;
      const fresh = average(same.flatMap(entry => entry.kept === undefined ? [] : entry.occupied - entry.kept));
      return {
        net: pickup.occupied - pickup.booked - net,
        fresh: pickup.kept === undefined || fresh === null ? null : pickup.occupied - pickup.kept - fresh
      };
    });
    past.push({ night, group: groupOf(event), event: `${event.name}:${event.startDate}`, extra });
  }
  return { isEventNight: new Set(nights.keys()), past, byNight: nights };
}

/**
 * Extra rooms to expect on an event night, or null when there is nothing to add.
 * "net" already includes cancellations; "fresh" is new bookings only.
 */
export function eventExtra(lifts: EventLifts, night: string, today: string, lead: number, basis: keyof Change): number | null {
  const event = lifts.byNight.get(night);
  if (!event) return null;
  const found: number[] = [], seen = new Set<string>(), names = new Set<string>();
  for (const entry of lifts.past) {
    if (entry.night >= today || entry.group !== groupOf(event)) continue;
    for (const change of nearby(entry.extra, lead, LEAD_SPREAD)) {
      const value = change[basis];
      if (value === null) continue;
      found.push(value); seen.add(entry.night); names.add(entry.event);
    }
  }
  return seen.size < MIN_EVENT_NIGHTS || names.size < MIN_EVENTS ? null : average(found);
}

/** Extra rooms for the first seven nights, where the standard forecast works from net change. */
export function eventPickups(lifts: EventLifts, today: string, nights: number): Record<string, number> {
  return Object.fromEntries(Array.from({ length: nights }, (_, lead) => {
    const night = shiftDate(today, lead);
    return [night, eventExtra(lifts, night, today, lead, "net")] as const;
  }).filter((entry): entry is readonly [string, number] => entry[1] !== null));
}

/** Nights of booking history the learning above needs. */
export const EVENT_HISTORY_DAYS = 364 + PICKUP_HISTORY_DAYS;
