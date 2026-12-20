import { getAnalyticsInputs } from "@/lib/analytics/data";
import { forecastHousekeeping, type HousekeepingForecast } from "@/lib/analytics/housekeeping";
import { forecastOccupancy, type OccupancyForecast } from "@/lib/analytics/occupancy";
import { hotelMidnight, shiftDate } from "@/lib/analytics/types";
import { readAllRows } from "@/lib/read-all-rows";
import { maskGuestName } from "@/lib/stay-reviews";
import type { supabase as supabaseClient } from "@/lib/supabase";
import type { Role } from "@/lib/types";

/**
 * MANAGER OUTLOOK — the week ahead on the Manager home.
 *
 * Three answers, all from records the hotel already keeps:
 *  1. How full are the next 7 nights? Booked rooms are facts; the pickup forecast
 *     is shown beside them only when the occupancy model has enough history.
 *  2. Is housekeeping staffed for the cleaning? Expected cleaning hours come from
 *     the housekeeping workload forecast (measured task durations); staff hours come
 *     from the Schedule & Handover roster. Neither is invented: when either is
 *     missing the day says so instead of guessing.
 *  3. What are guests saying? The latest completed-stay reviews, names masked.
 */

type Client = NonNullable<typeof supabaseClient>;

export const OUTLOOK_DAYS = 7;
export const OUTLOOK_REVIEW_LIMIT = 5;
const REVIEW_AVERAGE_DAYS = 30;
/** Expected cleaning at or above this share of rostered hours is "tight". */
export const TIGHT_SHARE = 0.85;

export const canReadManagerOutlook = (role: Role) => role === "manager";

export type OutlookNight = {
  date: string;
  rooms: number;
  booked: number;
  bookedPct: number;
  /** Null until the occupancy model has enough history for this lead time. */
  predictedPct: number | null;
};

export type CleaningCover = "covered" | "tight" | "short" | "no_staff" | "unknown" | "quiet";

export type CleaningDay = {
  date: string;
  tasks: number;
  /** Null when the hotel has too few timed cleanings to estimate hours. */
  hours: number | null;
  staffHours: number;
  staff: number;
  cover: CleaningCover;
};

export type OutlookReview = { id: string; rating: number; comment: string; guestName: string; roomType: string; createdAt: string };

export type ManagerOutlook = {
  today: string;
  nights: OutlookNight[];
  forecastReady: boolean;
  cleaning: CleaningDay[];
  cleaningNote: string;
  reviews: { items: OutlookReview[]; average: number | null; count: number; days: number };
};

export type RosterShift = { staff_user_id: string; starts_at: string; ends_at: string };
export type ReviewRow = { id: string; rating: number; comment: string; created_at: string; guest_name?: string | null; room_type?: string | null };

/** Hours of a shift that fall inside one hotel day (Asia/Manila, fixed UTC+8). */
export function shiftHoursOn(shift: RosterShift, date: string): number {
  const dayStart = Date.parse(hotelMidnight(date)), dayEnd = Date.parse(hotelMidnight(shiftDate(date, 1)));
  const start = Math.max(dayStart, Date.parse(shift.starts_at)), end = Math.min(dayEnd, Date.parse(shift.ends_at));
  return end > start ? (end - start) / 3_600_000 : 0;
}

export function cleaningCover(tasks: number, hours: number | null, staffHours: number): CleaningCover {
  if (tasks === 0) return "quiet";
  if (staffHours === 0) return "no_staff";
  if (hours === null) return "unknown";
  const share = hours / staffHours;
  return share > 1 ? "short" : share >= TIGHT_SHARE ? "tight" : "covered";
}

const round1 = (value: number) => Math.round(value * 10) / 10;

export function buildManagerOutlook(input: {
  today: string;
  occupancy: OccupancyForecast;
  housekeeping: HousekeepingForecast;
  roster: RosterShift[];
  reviews: ReviewRow[];
  recentRatings: number[];
}): ManagerOutlook {
  const nights = input.occupancy.days.slice(0, OUTLOOK_DAYS).map(day => ({
    date: day.date, rooms: day.totalRooms, booked: day.knownOccupied, bookedPct: day.knownOccupancyPct,
    predictedPct: day.predictedOccupancyPct ?? null,
  }));
  const cleaning = input.housekeeping.days.slice(0, OUTLOOK_DAYS).map(day => {
    const shifts = input.roster.map(shift => ({ shift, hours: shiftHoursOn(shift, day.date) })).filter(entry => entry.hours > 0);
    const staffHours = round1(shifts.reduce((sum, entry) => sum + entry.hours, 0));
    const hours = day.estimatedLaborHours ?? null;
    const tasks = Math.round(day.checkoutCleans + day.stayoverServices + day.guestRequestTasks);
    return { date: day.date, tasks, hours, staffHours, staff: new Set(shifts.map(entry => entry.shift.staff_user_id)).size, cover: cleaningCover(tasks, hours, staffHours) };
  });
  const missingHours = cleaning.some(day => day.tasks > 0 && day.hours === null);
  const noRoster = cleaning.every(day => day.staffHours === 0);
  const cleaningNote = noRoster
    ? "No housekeeping shifts are scheduled this week. Add them in Schedule & Handover to compare."
    : missingHours
      ? "Some days show tasks only: cleaning hours need at least 5 timed cleanings of each kind in the last 30 days."
      : "Cleaning hours use how long each kind of cleaning really took here in the last 30 days.";
  const ratings = input.recentRatings.filter(value => Number.isFinite(value));
  return {
    today: input.today,
    nights,
    forecastReady: nights.some(night => night.predictedPct !== null),
    cleaning,
    cleaningNote,
    reviews: {
      items: input.reviews.slice(0, OUTLOOK_REVIEW_LIMIT).map(row => ({
        id: String(row.id), rating: Number(row.rating), comment: String(row.comment), createdAt: row.created_at,
        guestName: maskGuestName(String(row.guest_name ?? "Guest")), roomType: String(row.room_type ?? "Haven stay"),
      })),
      average: ratings.length ? round1(ratings.reduce((sum, value) => sum + value, 0) / ratings.length) : null,
      count: ratings.length,
      days: REVIEW_AVERAGE_DAYS,
    },
  };
}

export async function loadManagerOutlook(db: Client): Promise<ManagerOutlook> {
  const inputs = await getAnalyticsInputs();
  const today = inputs.today;
  const from = hotelMidnight(today), to = hotelMidnight(shiftDate(today, OUTLOOK_DAYS));
  const [roster, latest, recent] = await Promise.all([
    readAllRows<RosterShift>(() => db.from("staff_roster").select("staff_user_id,starts_at,ends_at")
      .eq("department", "housekeeping").eq("status", "scheduled").lt("starts_at", to).gt("ends_at", from)),
    db.from("stay_reviews").select("id,rating,comment,reservation_id,created_at").order("created_at", { ascending: false }).limit(OUTLOOK_REVIEW_LIMIT),
    readAllRows<{ rating: number }>(() => db.from("stay_reviews").select("rating").gte("created_at", hotelMidnight(shiftDate(today, -REVIEW_AVERAGE_DAYS)))),
  ]);
  if (latest.error) throw latest.error;
  const ids = (latest.data ?? []).map(row => String(row.reservation_id));
  const stays = ids.length ? await db.from("reservations").select("id,guest_name,room_type").in("id", ids) : { data: [], error: null };
  if (stays.error) throw stays.error;
  const byId = new Map((stays.data ?? []).map(stay => [String(stay.id), stay]));
  return buildManagerOutlook({
    today,
    occupancy: forecastOccupancy({ reservations: inputs.reservations, rooms: inputs.rooms, today, horizon: OUTLOOK_DAYS, pickupHistory: inputs.pickupHistory, eventPickup: inputs.eventPickup }),
    housekeeping: forecastHousekeeping({ reservations: inputs.reservations, tasks: inputs.tasks, today, horizon: OUTLOOK_DAYS, inspectionRequired: inputs.inspectionRequired }),
    roster,
    reviews: (latest.data ?? []).map(row => ({ ...row, guest_name: byId.get(String(row.reservation_id))?.guest_name, room_type: byId.get(String(row.reservation_id))?.room_type })),
    recentRatings: recent.map(row => Number(row.rating)),
  });
}
