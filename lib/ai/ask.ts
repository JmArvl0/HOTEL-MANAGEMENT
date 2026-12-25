import type { AttentionRole, Place } from "./attention";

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
 * What each lookup reads, in words the hotel uses. Each role names the page where that person
 * sees the same records. `figure` is the matching figure on the HAVEN AI page, when there is one.
 */
export const ASK_RECORDS: Record<string, { name: string; figure?: string } & Partial<Record<AttentionRole, Place>>> = {
  getOperationalSummary: { name: "Rooms and today's stays", figure: "ready", owner: "operations", manager: "room_rack", front_desk: "room_rack" },
  getRoomStatus: { name: "Room status", owner: "operations", manager: "room_rack", front_desk: "room_rack" },
  getOccupancyForecast: { name: "Room forecast", figure: "expected", owner: "insights", manager: "insights", front_desk: "insights" },
  getWeekPlan: { name: "This week's plan", owner: "insights", manager: "insights", front_desk: "insights", housekeeping: "insights", maintenance: "insights" },
  getLongOutlook: { name: "90-day outlook", owner: "insights", manager: "insights" },
  getLastYearComparison: { name: "Same dates last year", owner: "insights", manager: "insights" },
  getRecentActivity: { name: "Last 12 hours" },
  getArrivalsSummary: { name: "Arrivals", figure: "arrivals", owner: "operations", manager: "reservations", front_desk: "reservations" },
  getDeparturesSummary: { name: "Departures", figure: "departures", owner: "operations", manager: "reservations", front_desk: "reservations" },
  getHousekeepingForecast: { name: "Cleaning forecast", figure: "cleans", owner: "insights", manager: "insights", housekeeping: "insights" },
  getInventoryRiskSummary: { name: "Supplies forecast", figure: "supplies", owner: "departments", manager: "inventory", front_desk: "insights", housekeeping: "inventory", maintenance: "inventory" },
  getMaintenanceRiskSummary: { name: "Repeat repairs", owner: "insights", manager: "insights", maintenance: "insights" },
  getGuestRequestSummary: { name: "Guest requests", figure: "requests", owner: "departments", manager: "guest_requests", front_desk: "guest_requests", housekeeping: "guest_requests" },
  getTransportationSummary: { name: "Rides to confirm", owner: "transportation", manager: "transportation", front_desk: "transportation" },
  getNeedsYouToday: { name: "Your list for today" },
  getCashReview: { name: "Cash shifts and refunds", owner: "financial", manager: "reconciliation" },
  getBusinessPerformance: { name: "Business results", owner: "overview" },
  getRevenueForecast: { name: "Revenue forecast", owner: "insights", manager: "insights" },
  getRateSuggestions: { name: "Rate suggestions", owner: "insights", manager: "insights" },
  getForecastAccuracy: { name: "Forecast accuracy", owner: "insights", manager: "insights" },
  getStaffWorkload: { name: "Staff workload", manager: "staff_duty" },
  getSystemConnections: { name: "Connections and security", owner: "integration_status", admin: "integration_status" },
  getAccountSummary: { name: "Accounts and sign-ins", admin: "users" },
  getForecastUpdate: { name: "Forecast updates", admin: "system" },
  getRoomTypes: { name: "Room types and rates", owner: "room_types", manager: "room_types" },
  getFrontDeskDay: { name: "Front Desk today", front_desk: "reservations" },
  getMyCleaningWork: { name: "Your cleaning tasks", housekeeping: "housekeeping_tasks" },
  getHotelRules: { name: "Hotel rules" },
  getRoomPrices: { name: "Room prices" },
  getMyRepairs: { name: "Your repairs", maintenance: "maintenance_orders" },
};

/** Any page can open HAVEN AI with a question. The header bar listens for this. */
export const ASK_EVENT = "haven:ask";
export const askHavenAi = (question: string) => { window.dispatchEvent(new CustomEvent<string>(ASK_EVENT, { detail: question })); };

/** A good next question after an answer that read certain records. `reads` is what answers it, so a role never sees a question it cannot ask. */
export const FOLLOW_UPS: { after: string[]; ask: string; reads: string; roles: AttentionRole[] }[] = [
  { after: ["getNeedsYouToday", "getFrontDeskDay", "getMyCleaningWork", "getMyRepairs", "getOperationalSummary"], ask: "What happened in the last 12 hours?", reads: "getRecentActivity", roles: ["owner", "manager", "front_desk", "housekeeping", "maintenance"] },
  { after: ["getOccupancyForecast", "getHousekeepingForecast", "getInventoryRiskSummary", "getMaintenanceRiskSummary", "getRecentActivity"], ask: "What is the plan for this week?", reads: "getWeekPlan", roles: ["owner", "manager", "front_desk", "housekeeping", "maintenance"] },
  { after: ["getWeekPlan"], ask: "What changed in the forecast, and why?", reads: "getWeekPlan", roles: ["owner", "manager", "front_desk"] },
  { after: ["getWeekPlan", "getOccupancyForecast"], ask: "Which holidays are coming, and how full are we?", reads: "getLongOutlook", roles: ["owner", "manager"] },
  { after: ["getLongOutlook", "getRevenueForecast", "getBusinessPerformance"], ask: "How does this compare with last year?", reads: "getLastYearComparison", roles: ["owner", "manager"] },
  { after: ["getLongOutlook", "getLastYearComparison"], ask: "Which nights need a different rate?", reads: "getRateSuggestions", roles: ["owner", "manager"] },
  { after: ["getRateSuggestions"], ask: "How accurate are the forecasts?", reads: "getForecastAccuracy", roles: ["owner", "manager"] },
  { after: ["getHousekeepingForecast", "getWeekPlan"], ask: "Who has the most work today?", reads: "getStaffWorkload", roles: ["manager"] },
  { after: ["getWeekPlan", "getMyCleaningWork"], ask: "Which supplies will run short?", reads: "getInventoryRiskSummary", roles: ["front_desk", "housekeeping", "maintenance"] },
  { after: ["getArrivalsSummary", "getRoomStatus"], ask: "Which arrivals still need a room?", reads: "getFrontDeskDay", roles: ["front_desk"] },
  { after: ["getSystemConnections"], ask: "How many accounts need attention?", reads: "getAccountSummary", roles: ["admin"] },
  { after: ["getAccountSummary"], ask: "Are all connections working?", reads: "getSystemConnections", roles: ["admin"] },
];
export const followUps = (role: AttentionRole, read: readonly string[]) => FOLLOW_UPS.filter(({ after, roles }) => roles.includes(role) && after.some(name => read.includes(name))).map(({ ask }) => ask);
