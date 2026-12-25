import { supabase } from "@/lib/supabase";
import type { Role } from "@/lib/types";
import { canManageHotelEvents, canViewForecast, type ForecastView } from "./access";
import type { AnalyticsInputs } from "./data";
import { readHotelEvents } from "./events-data";
import { generateInsights } from "./runner";
import { hotelMidnight, shiftDate, toNumber } from "./types";
import { buildWeekPlan, type PreviousForecast, type WeekPlan } from "./week-plan";

/** Front Desk works with the next seven nights only. */
const DESK_NIGHTS = 7;

/**
 * The four forecasts as one role may see them. A forecast the role may not read is computed from EMPTY inputs,
 * so nothing in it comes from records that role is not allowed to read.
 */
export async function insightsForRole(role: Role, input: AnalyticsInputs) {
  const [full, blank] = await Promise.all([
    generateInsights(input),
    generateInsights({ ...input, reservations: [], rooms: [], tasks: [], orders: [], assets: [], pickupHistory: [], inventoryItems: [], movements: [] }),
  ]);
  const pick = <K extends "occupancy" | "housekeeping" | "inventory" | "maintenance">(key: K & ForecastView) => canViewForecast(role, key) ? full[key] : blank[key];
  const occupancy = pick("occupancy"), { today } = full.occupancy;
  return {
    generatedAt: full.generatedAt, today,
    occupancy: role === "front_desk" ? { ...occupancy, days: occupancy.days.filter(day => day.date >= today && day.date <= shiftDate(today, DESK_NIGHTS - 1)) } : occupancy,
    housekeeping: pick("housekeeping"), inventory: pick("inventory"), maintenance: pick("maintenance"),
  };
}
export type RoleInsights = Awaited<ReturnType<typeof insightsForRole>>;

/** The newest forecast saved before today. The daily job runs at night, so this is usually yesterday's. */
async function readPreviousForecast(today: string): Promise<PreviousForecast | null> {
  if (!supabase) return null;
  const { data: run, error } = await supabase.from("analytics_model_runs").select("id,generated_at")
    .eq("status", "completed").eq("model_type", "occupancy").lt("generated_at", hotelMidnight(today)).order("generated_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!run) return null;
  const { data, error: failed } = await supabase.from("analytics_predictions").select("target_date,predicted_value,metadata")
    .eq("model_run_id", run.id).eq("prediction_type", "occupancy").gte("target_date", today);
  if (failed) throw failed;
  return {
    issuedAt: run.generated_at,
    nights: Object.fromEntries((data ?? []).flatMap(({ target_date, predicted_value, metadata }) => typeof metadata?.knownOccupied !== "number" ? []
      : [[target_date, { booked: metadata.knownOccupied, expected: metadata.knownOnly ? null : toNumber(predicted_value) }]])),
  };
}

/** The plan works without holidays or a saved forecast, so a failed read only leaves that part out. */
export async function weekPlanForRole(role: Role, input: AnalyticsInputs, insights: RoleInsights): Promise<WeekPlan> {
  const leads = canManageHotelEvents(role);
  const [events, previous] = await Promise.all([
    leads ? readHotelEvents().then(list => list.events).catch(() => []) : [],
    canViewForecast(role, "occupancy") ? readPreviousForecast(insights.today).catch(() => null) : null,
  ]);
  return buildWeekPlan({ ...insights, events, previous, leads, reservations: input.reservations });
}
