import type { Place } from "./attention";

/** Limits and record names shared by the Ask route and its screen. Keep this file free of server imports. */
export const ASK_QUESTION_MAX = 600;
export const ASK_ANSWER_MAX = 2400;
export const ASK_HISTORY_TURNS = 8;
/** Room for the last two full answers with their questions. */
export const ASK_HISTORY_CHARS = 2 * (ASK_QUESTION_MAX + ASK_ANSWER_MAX);

export type AskTurn = { role: "user" | "assistant"; text: string };

/** Keep the newest turns that fit. Drop the oldest first, and never start with an answer that lost its question. */
export function recentTurns(history: readonly AskTurn[]): AskTurn[] {
  let room = ASK_HISTORY_CHARS, start = history.length;
  while (start > 0 && history[start - 1].text.length <= room) room -= history[--start].text.length;
  while (start < history.length && history[start].role === "assistant") start++;
  return history.slice(start);
}

/**
 * What each lookup reads, in words the hotel uses. `owner` and `manager` name the page where that person
 * sees the same records. `figure` is the matching figure on the HAVEN AI page, when there is one.
 */
export const ASK_RECORDS: Record<string, { name: string; figure?: string; owner?: Place; manager?: Place }> = {
  getOperationalSummary: { name: "Rooms and today's stays", figure: "ready", owner: "operations", manager: "room_rack" },
  getOccupancyForecast: { name: "Room forecast", figure: "expected", owner: "insights", manager: "insights" },
  getArrivalsSummary: { name: "Arrivals", figure: "arrivals", owner: "operations", manager: "reservations" },
  getDeparturesSummary: { name: "Departures", figure: "departures", owner: "operations", manager: "reservations" },
  getHousekeepingForecast: { name: "Cleaning forecast", figure: "cleans", owner: "insights", manager: "insights" },
  getInventoryRiskSummary: { name: "Supplies forecast", figure: "supplies", owner: "departments", manager: "inventory" },
  getMaintenanceRiskSummary: { name: "Repeat repairs", owner: "insights", manager: "insights" },
  getGuestRequestSummary: { name: "Guest requests", figure: "requests", owner: "departments", manager: "guest_requests" },
  getTransportationSummary: { name: "Rides to confirm", owner: "transportation", manager: "transportation" },
  getNeedsYouToday: { name: "Your list for today" },
  getCashReview: { name: "Cash shifts and refunds", owner: "financial", manager: "reconciliation" },
  getBusinessPerformance: { name: "Business results", owner: "overview" },
  getRevenueForecast: { name: "Revenue forecast", owner: "insights", manager: "insights" },
  getRateSuggestions: { name: "Rate suggestions", owner: "insights", manager: "insights" },
  getForecastAccuracy: { name: "Forecast accuracy", owner: "insights", manager: "insights" },
  getStaffWorkload: { name: "Staff workload", manager: "staff_duty" },
  getSystemConnections: { name: "Connections and security", owner: "integration_status" },
};
