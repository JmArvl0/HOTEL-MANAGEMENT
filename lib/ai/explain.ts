import { canViewForecast, type ForecastView } from "@/lib/analytics/access";
import { readLatestBacktest, type SavedBacktest } from "@/lib/analytics/backtest-data";
import { getAnalyticsInputs } from "@/lib/analytics/data";
import { scoreForecasts, type EvaluationMetric } from "@/lib/analytics/evaluation";
import { evaluationRange, loadForecastEvaluation } from "@/lib/analytics/evaluation-data";
import { coversNight } from "@/lib/analytics/events";
import { readHotelEvents } from "@/lib/analytics/events-data";
import { getPricingRecommendations } from "@/lib/analytics/pricing-service";
import { loadRevenue } from "@/lib/analytics/revenue-data";
import { loadSeasonalOccupancy } from "@/lib/analytics/seasonal-data";
import { nextHotelMonth, seasonalRange, type SeasonalMatch, type SeasonalView } from "@/lib/analytics/seasonal-occupancy";
import { supabase } from "@/lib/supabase";
import type { Role } from "@/lib/types";
import { forecastHousekeeping } from "@/lib/analytics/housekeeping";
import { forecastInventory } from "@/lib/analytics/inventory";
import { assessMaintenanceRisk, maintenanceRiskKey } from "@/lib/analytics/maintenance";
import { forecastOccupancy } from "@/lib/analytics/occupancy";

/**
 * "Explain with AI" context builder. The server rebuilds the forecast itself —
 * the client only names WHICH prediction to explain, never supplies numbers —
 * so Gemini receives HAVEN's own output and can only narrate it.
 */

/** The plan is already written in plain words. */
export type ExplainType = Exclude<ForecastView, "plan">;

export const isExplainType = (value: unknown): value is ExplainType =>
  typeof value === "string" && Object.hasOwn(EXPLAIN_LABELS, value);

export const canExplainForecast = (role: Role, type: ExplainType) => canViewForecast(role, type);

export const EXPLAIN_LABELS: Record<ExplainType, string> = {
  occupancy: "7-day occupancy forecast",
  housekeeping: "housekeeping workload forecast",
  inventory: "inventory shortage forecast",
  maintenance: "recurring maintenance risk report",
  rates: "suggested room rates for the coming week",
  revenue: "room revenue forecast",
  seasonal: "seasonal occupancy outlook",
  evaluation: "forecast accuracy check"
};

const OCCUPANCY_CHECK = "The forecast made again for past nights and compared with the rooms really occupied. Errors are in occupancy points.";
const REVENUE_CHECK = "The forecast made again for past days and compared with the revenue that followed. Errors are a percent of real revenue.";

/** Past accuracy helps an explanation but is never required for it. */
const accuracyOf = async (read: (saved: SavedBacktest) => unknown) => {
  const saved = await readLatestBacktest().catch(() => null);
  return saved ? read(saved) : "Not measured yet.";
};
const occupancyAccuracy = () => accuracyOf(({ scores, nightsChecked }) => ({ check: OCCUPANCY_CHECK, nightsChecked, next7Nights: scores.find(score => score.key === "week") ?? "Not enough past nights yet." }));

async function savedAccuracy(metric: EvaluationMetric, today: string, unit: string) {
  const { from, through } = evaluationRange(today, 30);
  try {
    const { modelObservations, modelMeanError } = scoreForecasts((await loadForecastEvaluation(metric, from, through)).rows);
    return modelMeanError === null ? "Not enough finished days to measure yet." : { finishedForecasts: modelObservations, averageError: Math.round(modelMeanError * 10) / 10, unit };
  } catch { return "Not available right now."; }
}

/** "month|2027-01|2026|calendar", the filters on the Seasonal page. */
function seasonalFocus(focus: string | undefined, today: string) {
  if (focus && !/^(month|date)\|[\d-]+\|\d{4}\|(calendar|weekday)$/.test(focus)) return null;
  const [view, target, year, match] = focus?.split("|") ?? [];
  const month = nextHotelMonth(today);
  return seasonalRange(focus
    ? { view: view as SeasonalView, target, referenceYear: Number(year), match: match as SeasonalMatch }
    : { view: "month", target: month, referenceYear: Number(month.slice(0, 4)) - 1 }, today);
}

/** `context` is null when the chosen record no longer exists. */
export async function buildExplainContext(type: ExplainType, focus?: string): Promise<{ label: string; method: string; context: unknown }> {
  const label = EXPLAIN_LABELS[type];
  if (type === "rates") {
    if (!supabase) return { label, method: "Rate suggestions need the hotel database.", context: null };
    const { recommendations, learning, confidence } = await getPricingRecommendations(supabase);
    const chosen = recommendations.filter(row => !focus || `${row.roomTypeId}:${row.targetDate}` === focus);
    return {
      label, method: "Rules based on expected occupancy, bookings in the last 48 hours and the day of the week, within the limits set for each room type. Only the Owner can approve a rate.",
      context: chosen.length ? {
        confidence, suggestions: chosen.map(row => ({ roomType: row.roomTypeName, date: row.targetDate, rateNow: row.sellingRate, suggestedRate: row.recommendedRate, changePercent: row.percentageChange, lowestAllowed: row.floorRate, highestAllowed: row.ceilingRate, reason: row.reasoning })),
        pastPriceChanges: learning.length ? { note: "Rooms sold after an approved change compared with similar nights at the usual rate. This is a comparison, not proof.", results: learning } : "Not enough approved changes to compare yet."
      } : null
    };
  }
  if (type === "revenue") {
    const outlook = await loadRevenue();
    const periods = outlook?.periods.filter(period => !focus || String(period.days) === focus) ?? [];
    return {
      label, method: "Booked nights use the price agreed with the guest. Rooms still expected to sell use today's rates. Room charges only, VAT and service charge included.",
      context: periods.length ? {
        amounts: "Philippine pesos", periods,
        pastAccuracy: await accuracyOf(({ revenue }) => {
          const scores = revenue.filter(score => periods.some(period => period.days === score.days));
          return scores.length ? { check: REVENUE_CHECK, scores } : "Not enough past periods yet.";
        })
      } : null
    };
  }
  if (type === "evaluation") {
    return { label, method: `${OCCUPANCY_CHECK} ${REVENUE_CHECK} The baseline is what a simple recent average would have missed by.`, context: await readLatestBacktest() };
  }
  const inputs = await getAnalyticsInputs();
  const { today } = inputs;
  switch (type) {
    case "seasonal": {
      const range = seasonalFocus(focus, today);
      if (!range) return { label, method: "", context: null };
      const outlook = await loadSeasonalOccupancy(range, today);
      const round = (value: number | null | undefined) => value == null ? null : Math.round(value * 10) / 10;
      return {
        label, method: `Each date is compared with the ${range.match === "weekday" ? "matching weekday" : "same calendar date"} in ${range.referenceYear}. Expected occupancy is the higher of what is booked now and what was recorded then.`,
        context: {
          from: range.from, through: range.through, activeRooms: outlook.activeRooms,
          summary: { ...outlook.summary, baselinePercent: round(outlook.summary.baselinePercent), periodOccupancy: round(outlook.summary.periodOccupancy) },
          days: outlook.days.map(day => ({ date: day.date, lastTimePercent: round(day.reference?.percent), bookedPercent: round(day.bookedPercent), expectedPercent: round(day.projectedPercent) }))
        }
      };
    }
    case "occupancy": {
      const forecast = forecastOccupancy({ reservations: inputs.reservations, rooms: inputs.rooms, pickupHistory: inputs.pickupHistory, eventPickup: inputs.eventPickup, today });
      const [{ events }, pastAccuracy] = await Promise.all([readHotelEvents(), occupancyAccuracy()]);
      const chosen = forecast.days.filter(day => !focus || day.date === focus);
      return {
        label, method: forecast.method,
        context: chosen.length ? { pastAccuracy, nights: chosen.map((day) => ({
          date: day.date, totalRooms: day.totalRooms, roomsAvailableToSell: day.roomsAvailableToSell, overbookedRooms: day.overbookedRooms, knownOccupied: day.knownOccupied, knownOccupancyPct: day.knownOccupancyPct,
          predictedOccupancyPct: day.predictedOccupancyPct ?? null, dataQuality: day.dataQuality, basisObservations: day.basisObservations,
          learnedFrom: day.basisNights === "weekend" ? "past Friday and Saturday nights" : day.basisNights === "weekday" ? "past Sunday to Thursday nights" : "all past nights together",
          holidaysAndEvents: events.filter(event => coversNight(event, day.date)).map(event => ({ name: event.name, confirmed: event.confirmed })),
          roomsAddedForTheEvent: day.eventRooms ?? "None. There are not enough similar past nights, or there is no confirmed event."
        })) } : null
      };
    }
    case "housekeeping": {
      const forecast = forecastHousekeeping({ reservations: inputs.reservations, tasks: inputs.tasks, today });
      const chosen = forecast.days.filter(day => !focus || day.date === focus);
      return {
        label, method: forecast.method,
        context: chosen.length ? { pastAccuracy: await savedAccuracy("housekeeping", today, "labor hours"), days: chosen.map((day) => ({
          date: day.date, checkoutCleans: day.checkoutCleans, stayoverServices: day.stayoverServices, guestRequestTasks: day.guestRequestTasks,
          inspections: day.inspections, openTasks: day.openTasks, expectedNewTasks: day.expectedNewTasks, totalTasks: day.totalTasks, workload: day.workload,
          estimatedLaborHours: day.estimatedLaborHours ?? null, dataQuality: day.dataQuality, basisNote: day.basisNote
        })) } : null
      };
    }
    case "inventory": {
      const forecast = forecastInventory({ items: inputs.inventoryItems, movements: inputs.movements, today, reservations: inputs.reservations });
      const chosen = forecast.items.filter(item => !focus || item.itemId === focus);
      return {
        label, method: forecast.method,
        context: chosen.length ? { items: chosen.map((item) => ({
          item: item.name, unit: item.unit, currentStock: item.currentStock, reorderPoint: item.reorderPoint,
          predictedConsumption: item.predictedConsumption, projectedShortage: item.projectedShortage,
          recommendedReorder: item.recommendedReorder, risk: item.risk, riskBasis: item.riskBasis,
          dataQuality: item.dataQuality, movementDays: item.movementDays
        })) } : null
      };
    }
    case "maintenance": {
      const report = assessMaintenanceRisk({ orders: inputs.orders, assets: inputs.assets, today });
      const chosen = report.risks.filter(risk => !focus || maintenanceRiskKey(risk) === focus);
      return {
        label, method: report.method,
        context: chosen.length || !focus ? { risks: chosen.map((risk) => ({
          room: risk.roomNumber, asset: risk.assetName ?? null, category: risk.category, incidents90Days: risk.incidents90Days,
          openIncidents: risk.openIncidents, daysSinceLast: risk.daysSinceLast, trend: risk.trend,
          risk: risk.risk, reason: risk.reason, suggestedAction: risk.suggestedAction
        })) } : null
      };
    }
  }
}
