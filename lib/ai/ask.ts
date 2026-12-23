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

/** What each lookup reads, in words the hotel uses. `figure` is the matching figure on the HAVEN AI page, when there is one. */
export const ASK_RECORDS: Record<string, { name: string; figure?: string }> = {
  getOperationalSummary: { name: "Rooms and today's stays", figure: "ready" },
  getOccupancyForecast: { name: "Room forecast", figure: "expected" },
  getArrivalsSummary: { name: "Arrivals", figure: "arrivals" },
  getDeparturesSummary: { name: "Departures", figure: "departures" },
  getHousekeepingForecast: { name: "Cleaning forecast", figure: "cleans" },
  getInventoryRiskSummary: { name: "Supplies forecast", figure: "supplies" },
  getMaintenanceRiskSummary: { name: "Repeat repairs" },
  getGuestRequestSummary: { name: "Guest requests", figure: "requests" },
  getTransportationSummary: { name: "Rides to confirm" },
};
