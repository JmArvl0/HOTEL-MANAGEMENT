import { isWeekendNight, LEAD_SPREAD } from "./nights";
import { PICKUP_HISTORY_DAYS, type ClosedPickup } from "./occupancy";
import { shiftDate } from "./types";

/**
 * How many held bookings usually stay. This is a hotel-wide rate by distance and by
 * weekday or weekend. It never looks at who booked and never rates a guest.
 */

const MIN_NIGHTS = 8;
/** Average number of held room-nights behind one rate. */
const MIN_ROOM_NIGHTS = 20;
const EIGHT_IN_TEN = 1.2816;

export type ArrivalEstimate = { booked: number; expected: number; low: number; high: number };
export type LossRate = { rate: number; nights: number };
/** One past night, indexed by how many days ahead the bookings were counted. */
type PastNight = readonly (ClosedPickup | undefined)[];

function rateFrom(past: readonly PastNight[], fromLead: number, throughLead: number): LossRate | null {
  let booked = 0, kept = 0, nights = 0;
  for (const leads of past) {
    const before = booked;
    for (let lead = fromLead; lead <= throughLead; lead++) {
      const pickup = leads[lead];
      if (pickup?.kept === undefined) continue;
      booked += pickup.booked; kept += pickup.kept;
    }
    if (booked > before) nights++;
  }
  const distances = throughLead - fromLead + 1;
  return nights < MIN_NIGHTS || booked / distances < MIN_ROOM_NIGHTS ? null : { rate: 1 - kept / booked, nights };
}

/** Share of held bookings that usually do not stay, from this distance on similar nights. Null means not enough history. */
export const lossRate = (similar: readonly PastNight[], lead: number) => rateFrom(similar, Math.max(0, lead - LEAD_SPREAD), lead + LEAD_SPREAD);

export function expectedArrivals(booked: number, { rate }: LossRate): ArrivalEstimate {
  const middle = booked * (1 - rate), spread = EIGHT_IN_TEN * Math.sqrt(booked * rate * (1 - rate));
  return {
    booked, expected: Math.round(middle),
    low: Math.max(0, Math.round(middle - spread)), high: Math.min(booked, Math.round(middle + spread))
  };
}

export const ARRIVAL_RANGES = [
  { label: "Up to 7 days ahead", fromLead: 0, throughLead: 7 },
  { label: "8 to 30 days ahead", fromLead: 8, throughLead: 30 },
  { label: "31 to 60 days ahead", fromLead: 31, throughLead: 60 },
  { label: "61 to 90 days ahead", fromLead: 61, throughLead: 90 }
] as const;

export type ArrivalSummary = {
  /** Confirmed bookings due to arrive in the past 12 weeks, and how they ended. */
  bookings: number; cancelled: number; noShow: number;
  ranges: { label: string; weekday: number | null; weekend: number | null }[];
};

export function summarizeArrivals(pickups: ReadonlyMap<string, PastNight>, records: readonly { status: string; check_in: string }[], today: string): ArrivalSummary {
  const due = records.filter(record => record.check_in < today && record.check_in >= shiftDate(today, -PICKUP_HISTORY_DAYS));
  const past = { weekend: [] as PastNight[], weekday: [] as PastNight[] };
  for (let back = 1; back <= PICKUP_HISTORY_DAYS; back++) {
    const night = shiftDate(today, -back), leads = pickups.get(night);
    if (leads) past[isWeekendNight(night) ? "weekend" : "weekday"].push(leads);
  }
  const percent = (found: LossRate | null) => found && Math.round(found.rate * 100);
  return {
    bookings: due.length,
    cancelled: due.filter(record => record.status === "cancelled").length,
    noShow: due.filter(record => record.status === "no_show").length,
    ranges: ARRIVAL_RANGES.map(({ label, fromLead, throughLead }) => ({
      label,
      weekday: percent(rateFrom(past.weekday, fromLead, throughLead)),
      weekend: percent(rateFrom(past.weekend, fromLead, throughLead))
    }))
  };
}
