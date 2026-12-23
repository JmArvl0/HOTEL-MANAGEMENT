import { fromCentavos, toCentavos } from "@/lib/booking";
import { netFrozenRates, nightlyRates, type FrozenStay, type RatePlan } from "@/lib/rate-plans";
import type { OutlookDay } from "./long-range";
import { shiftDate } from "./types";

/**
 * Room revenue for coming nights. Nights already booked use the price agreed with the
 * guest. Rooms still expected to sell use today's rates. Both already include VAT and
 * the service charge, so nothing is added or taken out here.
 */

export const REVENUE_MODEL_VERSION = "room-revenue-v1";
export const REVENUE_PERIODS = [7, 30, 60, 90] as const;

export type RevenueBooking = { room_type: string; check_in: string; check_out: string; total: number | string | null } & FrozenStay;
export type RevenueRoomType = { id: string; name: string; base_rate: number | string; rooms: number };
type Estimate = { revenue: number; low: number; high: number; rooms: number };
export type RevenueNight = { date: string; bookedRooms: number; bookedRevenue: number; estimate: Estimate | null };
export type RevenuePeriod = {
  days: number; from: string; through: string;
  booked: { revenue: number; rooms: number; adr: number | null; revpar: number | null };
  /** Null until every night in the period has an occupancy estimate. */
  expected: (Estimate & { adr: number | null; revpar: number | null }) | null;
};
export type RevenueForecast = { today: string; periods: RevenuePeriod[]; nights: RevenueNight[]; withoutNightlyPrice: number };

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

type AgreedPrice = { at: (date: string) => number | undefined; perNight: number | null };
/** The accuracy check prices the same bookings for each past day it repeats. */
const agreedPrices = new WeakMap<RevenueBooking, AgreedPrice>();

/** A stay's price per night in centavos: the agreed nightly price after any promo discount, else the stay total spread evenly. */
export function agreedNightPrice(booking: RevenueBooking) {
  const known = agreedPrices.get(booking);
  if (known) return known;
  const agreed = new Map(netFrozenRates(booking).map(night => [night.date, toCentavos(night.rate)]));
  const nights = daysBetween(booking.check_in, booking.check_out);
  const perNight = booking.total !== null && Number(booking.total) > 0 && nights > 0 ? toCentavos(Number(booking.total)) / nights : null;
  const price: AgreedPrice = { at: date => agreed.get(date), perNight };
  agreedPrices.set(booking, price);
  return price;
}
const peso = (centavos: number) => fromCentavos(Math.round(centavos));
const per = (centavos: number, count: number) => count > 0 ? peso(centavos / count) : null;

export function forecastRevenue({ days, bookings, roomTypes, plans, serviceableRooms, today }: {
  days: readonly OutlookDay[]; bookings: readonly RevenueBooking[]; roomTypes: readonly RevenueRoomType[];
  plans: readonly RatePlan[]; serviceableRooms: number; today: string;
}): RevenueForecast {
  const outlook = days.filter(day => day.date >= today).slice(0, REVENUE_PERIODS.at(-1));
  const end = shiftDate(today, outlook.length);
  const rates = new Map(roomTypes.map(type => [type.name, new Map(
    nightlyRates(type.base_rate, plans.filter(plan => plan.room_type_id === type.id), today, end).map(night => [night.date, toCentavos(night.rate)])
  )]));
  const pricedRooms = roomTypes.reduce((sum, type) => sum + type.rooms, 0);
  const averageRate = (date: string) => pricedRooms
    ? roomTypes.reduce((sum, type) => sum + (rates.get(type.name)?.get(date) ?? 0) * type.rooms, 0) / pricedRooms : null;

  const held = new Map<string, { rooms: number; revenue: number }>();
  let withoutNightlyPrice = 0;
  for (const booking of bookings) {
    const { at, perNight } = agreedNightPrice(booking);
    let estimated = false;
    for (let date = booking.check_in > today ? booking.check_in : today; date < booking.check_out && date < end; date = shiftDate(date, 1)) {
      const price = at(date);
      if (price === undefined) estimated = true;
      const entry = held.get(date) ?? { rooms: 0, revenue: 0 };
      entry.rooms++;
      entry.revenue += price ?? perNight ?? rates.get(booking.room_type)?.get(date) ?? averageRate(date) ?? 0;
      held.set(date, entry);
    }
    if (estimated) withoutNightlyPrice++;
  }

  const nights = outlook.map(day => {
    const booked = held.get(day.date) ?? { rooms: 0, revenue: 0 };
    const rate = averageRate(day.date);
    const capacity = Math.max(serviceableRooms, booked.rooms);
    const within = (count: number) => Math.max(0, Math.min(capacity, count));
    const share = (percent: number | undefined, otherwise: number) => percent === undefined ? otherwise : within(percent / 100 * day.totalRooms);
    let estimate: Estimate | null = null;
    if (day.predictedOccupied !== undefined && rate !== null) {
      const rooms = within(day.predictedOccupied);
      // Bookings expected to stay earn their agreed price. Every other room earns today's rate.
      const kept = Math.min(day.arrivals?.expected ?? booked.rooms, booked.rooms);
      const agreedPrice = booked.rooms ? booked.revenue / booked.rooms : 0;
      const mixed = (count: number) => Math.min(count, kept) * agreedPrice + Math.max(0, count - kept) * rate;
      estimate = {
        rooms, revenue: mixed(rooms),
        low: Math.min(mixed(rooms), mixed(share(day.lowPct, rooms))), high: Math.max(mixed(rooms), mixed(share(day.highPct, rooms)))
      };
    }
    return { date: day.date, bookedRooms: booked.rooms, bookedRevenue: booked.revenue, estimate };
  });

  const periods = REVENUE_PERIODS.filter(length => length <= nights.length).map((length): RevenuePeriod => {
    const list = nights.slice(0, length), capacity = serviceableRooms * length;
    const sum = (read: (night: typeof nights[number]) => number) => list.reduce((total, night) => total + read(night), 0);
    const bookedRevenue = sum(night => night.bookedRevenue), bookedRooms = sum(night => night.bookedRooms);
    const complete = list.every(night => night.estimate);
    const revenue = sum(night => night.estimate?.revenue ?? 0), rooms = sum(night => night.estimate?.rooms ?? 0);
    return {
      days: length, from: list[0].date, through: list[length - 1].date,
      booked: { revenue: peso(bookedRevenue), rooms: bookedRooms, adr: per(bookedRevenue, bookedRooms), revpar: per(bookedRevenue, capacity) },
      expected: complete ? {
        revenue: peso(revenue), low: peso(sum(night => night.estimate!.low)), high: peso(sum(night => night.estimate!.high)),
        rooms: Math.round(rooms), adr: per(revenue, rooms), revpar: per(revenue, capacity)
      } : null
    };
  });

  return {
    today, periods, withoutNightlyPrice,
    nights: nights.map(night => ({
      ...night, bookedRevenue: peso(night.bookedRevenue),
      estimate: night.estimate && { rooms: night.estimate.rooms, revenue: peso(night.estimate.revenue), low: peso(night.estimate.low), high: peso(night.estimate.high) }
    }))
  };
}
