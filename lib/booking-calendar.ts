import { z } from "zod";
import { supabase } from "@/lib/supabase";
import { BLOCKING_RESERVATION_STATUSES, countAvailableUnits, getBookingTimezone, hotelToday,
  type ActiveHoldRow, type BlockingReservationRow, type InventoryRoomRow, type LateCheckoutRow } from "@/lib/booking";
import { nightlyRates, type RatePlan } from "@/lib/rate-plans";
import { arrivalTerms, type StayRuleTerms } from "@/lib/stay-rules";
import { getActiveStayRules } from "@/lib/stay-rules-server";

/**
 * One night on the date picker: free rooms that fit the party, and the lowest rate among them.
 * `closed` means none of those free room types takes a check-in that day. `minNights` is the
 * lowest minimum stay among the types that do, left out when it is 1.
 */
export type CalendarNight = { date: string; available: number; from: number | null; closed?: true; minNights?: number };

export const CALENDAR_MAX_DAYS = 42;
export const CALENDAR_MAX_AHEAD_DAYS = 548;

const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

type CalendarType = { id: string; name: string; max_guests: number; base_rate: number | string };

/** Pure: per-night availability and "from" price for room types that fit `guests`. */
export function buildNightCalendar({ start, days, guests, now, types, plans, rules = [], rows }: {
  start: string; days: number; guests: number; now: string;
  types: CalendarType[]; plans: RatePlan[]; rules?: readonly StayRuleTerms[];
  rows: { rooms: InventoryRoomRow[]; reservations: BlockingReservationRow[]; holds: ActiveHoldRow[]; lateCheckouts?: LateCheckoutRow[]; blockedRoomIds?: ReadonlySet<string> };
}): CalendarNight[] {
  const fitting = types.filter((type) => Number(type.max_guests) >= guests);
  const end = addDays(start, days);
  const rates = new Map(fitting.map((type) => [type.id, new Map(nightlyRates(type.base_rate, plans.filter((plan) => plan.room_type_id === type.id), start, end).map((night) => [night.date, night.rate]))]));
  return Array.from({ length: days }, (_, index) => {
    const date = addDays(start, index);
    const window = { checkIn: date, checkOut: addDays(date, 1), now, today: start };
    let available = 0;
    let from: number | null = null;
    let minNights = Infinity;
    for (const type of fitting) {
      const units = countAvailableUnits(type.name, window, rows);
      if (!units) continue;
      available += units;
      const rate = rates.get(type.id)?.get(date) ?? Number(type.base_rate);
      from = from === null ? rate : Math.min(from, rate);
      const arrival = arrivalTerms(rules, type.id, date);
      if (!arrival.closed) minNights = Math.min(minNights, arrival.minNights);
    }
    return { date, available, from,
      ...(available > 0 && minNights === Infinity ? { closed: true as const } : minNights > 1 && minNights < Infinity ? { minNights } : {}) };
  });
}

export const calendarQuerySchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.coerce.number().int().min(1).max(CALENDAR_MAX_DAYS).default(CALENDAR_MAX_DAYS),
  guests: z.coerce.number().int().min(1).max(99).default(2),
}).strict();

/** Live nights for the public date picker. Estimates only: the hold RPC stays the authority. */
export async function getNightCalendar(input: { start: string; days: number; guests: number }): Promise<CalendarNight[]> {
  if (!supabase) return [];
  const today = hotelToday(await getBookingTimezone());
  const start = input.start < today ? today : input.start;
  const last = addDays(today, CALENDAR_MAX_AHEAD_DAYS);
  if (start > last) return [];
  const end = addDays(start, input.days) > last ? last : addDays(start, input.days);
  const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
  if (days <= 0) return [];
  const now = new Date().toISOString();
  const [types, rooms, reservations, holds, maintenance, plans, lateCheckouts, rules] = await Promise.all([
    supabase.from("room_types").select("id,name,max_guests,base_rate").eq("active", true),
    supabase.from("rooms").select("id,type,status,housekeeping,administratively_active"),
    supabase.from("reservations").select("room_type,check_in,check_out,status,source,payment_due_at").in("status", [...BLOCKING_RESERVATION_STATUSES]).lt("check_in", end).gt("check_out", start),
    supabase.from("booking_holds").select("room_type,check_in,check_out,status,expires_at,reservation_id").in("status", ["active", "payment_submitted"]).gt("expires_at", now).lt("check_in", end).gt("check_out", start),
    supabase.from("maintenance_orders").select("room_id").in("status", ["open", "assigned", "in_progress", "waiting_parts", "deferred"]).in("serviceability_impact", ["blocked", "out_of_service"]),
    supabase.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,decided_at").eq("status", "active").lte("start_date", end).gte("end_date", start),
    supabase.rpc("stay_time_room_claims"),
    getActiveStayRules(start, end),
  ]);
  const failed = types.error || rooms.error || reservations.error || holds.error || maintenance.error || plans.error || lateCheckouts.error;
  if (failed) throw new Error(`Calendar query failed${failed.code ? ` (${failed.code})` : ""}`);
  return buildNightCalendar({
    start, days, guests: input.guests, now,
    types: (types.data ?? []) as CalendarType[], plans: (plans.data ?? []) as RatePlan[], rules,
    rows: { rooms: rooms.data ?? [], reservations: reservations.data ?? [], holds: holds.data ?? [], lateCheckouts: lateCheckouts.data ?? [],
      blockedRoomIds: new Set((maintenance.data ?? []).map((row) => String(row.room_id))) },
  });
}
