import { hotelToday } from "@/lib/booking";
import { readAllRows } from "@/lib/read-all-rows";
import { supabase } from "@/lib/supabase";
import { MAX_LEAD } from "./long-range";
import { BACKTEST_HISTORY_DAYS, BACKTEST_NIGHTS, BACKTEST_VERSION, bookingRecords, runBacktest, type BacktestScore, type BookingRecord } from "./backtest";
import type { RatePlan } from "@/lib/rate-plans";
import { readApprovedRates } from "./rate-history";
import type { RevenueBooking } from "./revenue";
import type { RevenueScore } from "./revenue-backtest";
import { readHotelEvents } from "./events-data";
import { hotelMidnight, shiftDate, type ReservationLike, type RoomLike } from "./types";

export type SavedBacktest = {
  from: string; through: string; generatedAt: string; modelVersion: string; activeRooms: number; nightsChecked: number; scores: BacktestScore[];
  /** Empty until enough past periods can be compared. */
  revenue: RevenueScore[];
};

export async function loadBookingRecords(from: string): Promise<{ reservations: ReservationLike[]; records: BookingRecord[] }> {
  const db = supabase!;
  // Deposits and cancellations happen before or during the stay, sometimes months ahead.
  const eventsFrom = hotelMidnight(shiftDate(from, -365));
  const [reservations, deposits, endings] = await Promise.all([
    readAllRows<ReservationLike>(() => db.from("reservations").select("id,status,room_type,check_in,check_out,created_at,checked_in_at,checked_out_at")
      .neq("status", "pending").gt("check_out", from).returns<ReservationLike[]>()),
    readAllRows<{ reservation_id: string; verified_at: string }>(() => db.from("payments").select("id,reservation_id,verified_at")
      .eq("purpose", "reservation_deposit").not("reservation_id", "is", null).gte("verified_at", eventsFrom)),
    readAllRows<{ entity_id: string; created_at: string; was: string | null }>(() => db.from("audit_logs").select("id,entity_id,created_at,was:before_data->>status")
      .eq("entity_type", "reservation").in("action", ["cancel_reservation", "reservation_no_show"]).gte("created_at", eventsFrom)
      .returns<{ entity_id: string; created_at: string; was: string | null }[]>())
  ]);
  return { reservations, records: bookingRecords(
    reservations,
    deposits.map(row => ({ reservationId: row.reservation_id, at: row.verified_at })),
    endings.map(row => ({ reservationId: row.entity_id, at: row.created_at, wasConfirmed: row.was === "confirmed" }))
  ) };
}

/** What the revenue check needs: agreed prices, room types and the rates that were live. */
async function loadRevenueHistory(from: string, rooms: readonly { type: string }[]) {
  const db = supabase!;
  const [bookings, types, plans] = await Promise.all([
    readAllRows<RevenueBooking & { id: string }>(() => db.from("reservations").select("id,room_type,check_in,check_out,nightly_rates,discount_amount,promo_snapshot,total")
      .neq("status", "pending").gt("check_out", from).returns<(RevenueBooking & { id: string })[]>()),
    readAllRows<{ id: string; name: string; base_rate: number | string }>(() => db.from("room_types").select("id,name,base_rate").eq("active", true)),
    readAllRows<RatePlan>(() => db.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,decided_at").in("status", ["active", "retired"]))
  ]);
  return {
    bookings: new Map(bookings.map(booking => [booking.id, booking])),
    roomTypes: types.map(type => ({ ...type, rooms: rooms.filter(room => room.type === type.name).length })),
    rates: await readApprovedRates(db, plans)
  };
}

/** Runs after the daily forecast is saved, so a failure here never costs the hotel its forecast. */
export async function saveBacktest(today = hotelToday()): Promise<void> {
  const db = supabase;
  if (!db) return;
  const [{ records }, rooms, { events }] = await Promise.all([
    loadBookingRecords(shiftDate(today, -BACKTEST_HISTORY_DAYS)),
    readAllRows<Pick<RoomLike, "id" | "administratively_active"> & { type: string }>(() => db.from("rooms").select("id,type,administratively_active")),
    readHotelEvents()
  ]);
  const active = rooms.filter(room => room.administratively_active !== false);
  // The oldest check also needs the period before it to compare with.
  const revenueHistory = await loadRevenueHistory(shiftDate(today, -BACKTEST_NIGHTS - 2 * MAX_LEAD), active);
  const result = runBacktest({ records, today, events, activeRooms: active.length, revenueHistory });
  // The check above keeps the server busy for seconds, so the database may have closed the idle connection.
  // This lets the server notice first. Otherwise the save goes out on a dead connection and fails.
  await new Promise(resolve => setTimeout(resolve, 50));
  const { error } = await db.rpc("save_analytics_backtest", {
    p_model_version: BACKTEST_VERSION, p_from: result.from, p_through: result.through,
    p_active_rooms: result.activeRooms, p_nights: result.nightsChecked, p_scores: [...result.scores, ...result.revenue]
  });
  if (error) throw error;
}

export async function readLatestBacktest(): Promise<SavedBacktest | null> {
  const db = supabase;
  if (!db) return null;
  const { data, error } = await db.from("analytics_backtests")
    .select("model_version,from_date,through_date,active_rooms,nights_checked,scores,generated_at")
    .eq("model_version", BACKTEST_VERSION).order("through_date", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const saved = data.scores as (BacktestScore | RevenueScore)[];
  const isRevenue = (score: BacktestScore | RevenueScore): score is RevenueScore => score.key.startsWith("revenue-");
  return {
    from: data.from_date, through: data.through_date, generatedAt: data.generated_at, modelVersion: data.model_version,
    activeRooms: data.active_rooms, nightsChecked: data.nights_checked, 
    scores: saved.filter((score): score is BacktestScore => !isRevenue(score)), revenue: saved.filter(isRevenue)
  };
}
