import { hotelToday } from "@/lib/booking";
import { readAllRows } from "@/lib/read-all-rows";
import { supabase } from "@/lib/supabase";
import { BACKTEST_HISTORY_DAYS, BACKTEST_VERSION, bookingRecords, runBacktest, type BacktestScore, type BookingRecord } from "./backtest";
import { readHotelEvents } from "./events-data";
import { hotelMidnight, shiftDate, type ReservationLike, type RoomLike } from "./types";

export type SavedBacktest = {
  from: string; through: string; generatedAt: string; modelVersion: string; activeRooms: number; nightsChecked: number; scores: BacktestScore[];
};

export async function loadBookingRecords(from: string): Promise<{ reservations: ReservationLike[]; records: BookingRecord[] }> {
  const db = supabase!;
  // Deposits and cancellations happen before or during the stay, sometimes months ahead.
  const eventsFrom = hotelMidnight(shiftDate(from, -365));
  const [reservations, deposits, endings] = await Promise.all([
    readAllRows<ReservationLike>(() => db.from("reservations").select("id,status,check_in,check_out,created_at,checked_in_at,checked_out_at")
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

/** Runs after the daily forecast is saved, so a failure here never costs the hotel its forecast. */
export async function saveBacktest(today = hotelToday()): Promise<void> {
  const db = supabase;
  if (!db) return;
  const [{ records }, rooms, { events }] = await Promise.all([
    loadBookingRecords(shiftDate(today, -BACKTEST_HISTORY_DAYS)),
    readAllRows<Pick<RoomLike, "id" | "administratively_active">>(() => db.from("rooms").select("id,administratively_active")),
    readHotelEvents()
  ]);
  const result = runBacktest({ records, today, events, activeRooms: rooms.filter(room => room.administratively_active !== false).length });
  // The check above keeps the server busy for seconds, so the database may have closed the idle connection.
  // This lets the server notice first. Otherwise the save goes out on a dead connection and fails.
  await new Promise(resolve => setTimeout(resolve, 50));
  const { error } = await db.rpc("save_analytics_backtest", {
    p_model_version: BACKTEST_VERSION, p_from: result.from, p_through: result.through,
    p_active_rooms: result.activeRooms, p_nights: result.nightsChecked, p_scores: result.scores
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
  return data && {
    from: data.from_date, through: data.through_date, generatedAt: data.generated_at, modelVersion: data.model_version,
    activeRooms: data.active_rooms, nightsChecked: data.nights_checked, scores: data.scores as BacktestScore[]
  };
}
