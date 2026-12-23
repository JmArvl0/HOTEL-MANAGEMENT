import { nightlyRates, type RatePlan } from "@/lib/rate-plans";
import { heldOn, stayed, type BookingRecord } from "./backtest";
import { nightKind } from "./nights";
import type { ApprovedRate } from "./rate-history";
import { analyticsDay, shiftDate } from "./types";

/**
 * Did an approved HAVEN rate bring bookings? Each changed night is compared with past nights
 * of the same room type and the same kind (Friday and Saturday, or the other days) that had
 * about as many rooms booked at the same distance, and kept their usual rate.
 *
 * This is a comparison, not proof: other things may also differ between those nights.
 */

export const PRICE_CHANGE_DAYS = 180;
/** The same minimum the forecasts use for similar nights. */
export const MIN_SIMILAR_RATE_NIGHTS = 8;
/** Changes measured before the results may affect a new suggestion. */
export const MIN_MEASURED_CHANGES = 8;
/** Earning at least this share of a usual night counts as working. */
const WORKING_SHARE = 0.95;

export type RateDirection = "raise" | "cut";
export type RateRoomType = { id: string; name: string; base_rate: number | string };
export type PriceChangeResult = {
  id: string; night: string; direction: RateDirection;
  /** Rooms sold from the approval day until the night. */
  roomsAfter: number; earned: number;
  /** Null until there are enough similar nights. */
  usual: { rooms: number; earned: number; nights: number } | null;
};
export type PriceLearning = {
  direction: RateDirection; measured: number; roomsAfter: number; usualRooms: number; earned: number; usualEarned: number;
  /** HAVEN makes this kind of suggestion half as large. It never makes one larger. */
  softened: boolean;
};

const DAY = 86_400_000;
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number, places: number) => Math.round(value * 10 ** places) / 10 ** places;

export function measurePriceChanges({ rates, otherPlans, roomTypes, rooms, records, eventNights, today }: {
  /** Approved HAVEN suggestions, one night each. */
  rates: readonly ApprovedRate[];
  /** Every other active rate, used for the usual price of a night. */
  otherPlans: readonly RatePlan[];
  roomTypes: readonly RateRoomType[];
  /** Active rooms per room type name. */
  rooms: ReadonlyMap<string, number>;
  records: readonly (BookingRecord & { room_type?: string })[];
  eventNights: (night: string) => boolean;
  today: string;
}): PriceChangeResult[] {
  const firstNight = records.flatMap(record => record.checked_in_at ? [analyticsDay(record.checked_in_at)] : []).sort()[0];
  if (!firstNight) return [];
  const from = shiftDate(today, -PRICE_CHANGE_DAYS);

  return roomTypes.flatMap(type => {
    const changes = rates.filter(rate => rate.room_type_id === type.id && rate.start_date === rate.end_date
      && rate.start_date >= from && rate.start_date < today
      && analyticsDay(rate.approvedAt) <= rate.start_date && (!rate.retiredAt || analyticsDay(rate.retiredAt) > rate.start_date));
    if (!changes.length) return [];
    const changed = new Set(rates.filter(rate => rate.room_type_id === type.id).map(rate => rate.start_date));
    const plans = otherPlans.filter(plan => plan.room_type_id === type.id);
    const byNight = new Map<string, BookingRecord[]>();
    for (const record of records) {
      if (record.room_type !== type.name) continue;
      for (let night = record.check_in > from ? record.check_in : from; night < record.check_out && night < today; night = shiftDate(night, 1)) {
        byNight.set(night, [...byNight.get(night) ?? [], record]);
      }
    }
    const booked = (night: string, lead: number) => {
      const day = shiftDate(night, -lead), stays = byNight.get(night) ?? [];
      return { before: stays.filter(record => heldOn(record, day)).length, after: stays.filter(record => record.knownOn >= day && stayed(record, night)).length };
    };
    const near = Math.max(1, Math.round((rooms.get(type.name) ?? 0) * 0.2));

    return changes.flatMap((change): PriceChangeResult[] => {
      const night = change.start_date;
      const usualRate = nightlyRates(type.base_rate, plans, night, shiftDate(night, 1))[0]?.rate ?? 0;
      const rate = Number(change.nightly_rate);
      if (!usualRate || Math.abs(rate / usualRate - 1) < 0.01) return [];
      const lead = Math.round((Date.parse(night) - Date.parse(analyticsDay(change.approvedAt))) / DAY);
      const { before, after } = booked(night, lead);
      const similar: number[] = [];
      for (let other = from; other < today; other = shiftDate(other, 1)) {
        if (changed.has(other) || eventNights(other) || nightKind(other) !== nightKind(night) || shiftDate(other, -lead) < firstNight) continue;
        const past = booked(other, lead);
        if (Math.abs(past.before - before) <= near) similar.push(past.after);
      }
      return [{
        id: change.id, night, direction: rate > usualRate ? "raise" : "cut", roomsAfter: after, earned: round(after * rate, 2),
        usual: similar.length >= MIN_SIMILAR_RATE_NIGHTS
          ? { rooms: round(mean(similar), 1), earned: round(mean(similar) * usualRate, 2), nights: similar.length } : null
      }];
    });
  });
}

export function learnFromPriceChanges(results: readonly PriceChangeResult[]): PriceLearning[] {
  return (["raise", "cut"] as const).flatMap(direction => {
    const measured = results.flatMap(result => result.direction === direction && result.usual ? [{ ...result, usual: result.usual }] : []);
    if (!measured.length) return [];
    const earned = mean(measured.map(result => result.earned)), usualEarned = mean(measured.map(result => result.usual.earned));
    return [{
      direction, measured: measured.length,
      roomsAfter: round(mean(measured.map(result => result.roomsAfter)), 1), usualRooms: round(mean(measured.map(result => result.usual.rooms)), 1),
      earned: round(earned, 2), usualEarned: round(usualEarned, 2),
      softened: measured.length >= MIN_MEASURED_CHANGES && earned < usualEarned * WORKING_SHARE
    }];
  });
}
