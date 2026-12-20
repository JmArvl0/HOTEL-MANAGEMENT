import { hotelToday } from "@/lib/booking";
import type { RatePlan } from "@/lib/rate-plans";
import { readAllRows } from "@/lib/read-all-rows";
import { supabase } from "@/lib/supabase";
import { getAnalyticsInputs } from "./data";
import { combineOutlook } from "./long-range";
import { loadLongRange } from "./long-range-data";
import { forecastOccupancy } from "./occupancy";
import { forecastRevenue, type RevenueBooking, type RevenueForecast } from "./revenue";

export type RevenueOutlook = RevenueForecast & { generatedAt: string };

/** Null in demo mode, where bookings carry no agreed prices. */
export async function loadRevenue(today = hotelToday()): Promise<RevenueOutlook | null> {
  const db = supabase;
  if (!db) return null;
  const [inputs, outlook, bookings, types, rooms, plans] = await Promise.all([
    getAnalyticsInputs(),
    loadLongRange(90, today),
    readAllRows<RevenueBooking>(() => db.from("reservations").select("id,room_type,check_in,check_out,nightly_rates,discount_amount,promo_snapshot,total")
      .in("status", ["confirmed", "checked_in"]).gt("check_out", today).returns<RevenueBooking[]>()),
    readAllRows<{ id: string; name: string; base_rate: number | string }>(() => db.from("room_types").select("id,name,base_rate").eq("active", true)),
    readAllRows<{ id: string; type: string; administratively_active: boolean | null }>(() => db.from("rooms").select("id,type,administratively_active")),
    readAllRows<RatePlan>(() => db.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,decided_at").eq("status", "active"))
  ]);
  const standard = forecastOccupancy({ reservations: inputs.reservations, rooms: inputs.rooms, today, pickupHistory: inputs.pickupHistory, eventPickup: inputs.eventPickup });
  const active = rooms.filter(room => room.administratively_active !== false);
  return {
    generatedAt: new Date().toISOString(),
    ...forecastRevenue({
      days: combineOutlook(standard.days, outlook.days), bookings, plans, today,
      serviceableRooms: standard.days[0]?.serviceableRooms ?? active.length,
      roomTypes: types.map(type => ({ ...type, rooms: active.filter(room => room.type === type.name).length }))
    })
  };
}
