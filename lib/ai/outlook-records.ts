import { hotelToday } from "@/lib/booking";
import { canViewForecast } from "@/lib/analytics/access";
import { getAnalyticsInputs } from "@/lib/analytics/data";
import { coversNight } from "@/lib/analytics/events";
import { readHotelEvents } from "@/lib/analytics/events-data";
import { MAX_LEAD } from "@/lib/analytics/long-range";
import { loadLongRange } from "@/lib/analytics/long-range-data";
import { insightsForRole, weekPlanForRole } from "@/lib/analytics/role-insights";
import { loadSeasonalOccupancy } from "@/lib/analytics/seasonal-data";
import { nextHotelMonth, seasonalRange } from "@/lib/analytics/seasonal-occupancy";
import { shiftDate } from "@/lib/analytics/types";
import { planDay } from "@/lib/analytics/week-plan";
import { canAccess } from "@/lib/permissions";
import { readAllRows } from "@/lib/read-all-rows";
import { supabase } from "@/lib/supabase";
import type { Role } from "@/lib/types";
import { hasAttention } from "./attention";

/** Records about what is coming and what just happened. Each is shortened for the AI: words and totals, no guest names. */

const hotelTime = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export async function weekPlan(role: Role) {
  const input = await getAnalyticsInputs();
  const plan = await weekPlanForRole(role, input, await insightsForRole(role, input));
  return {
    from: planDay(plan.from), through: planDay(plan.through),
    steps: plan.steps.map(({ tone, date, title, detail }) => ({ urgent: tone === "bad", day: planDay(date), title, detail })),
    ...(canViewForecast(role, "occupancy") && { changesSinceLastSavedForecast: plan.comparedWith ? { savedAt: hotelTime.format(new Date(plan.comparedWith)), changes: plan.changes.map(({ date, title, detail }) => ({ day: planDay(date), title, detail })) } : "No earlier forecast to compare with." }),
    note: "HAVEN made this plan from its own forecasts with fixed rules. An empty list means that nothing stands out. Percentages are of all active rooms.",
  };
}

const WEEK = 7;
const CONFIDENCE = { standard: "normal", less_certain: "less certain, say so", rough: "only a rough guide, say so" };

export async function longOutlook() {
  const [outlook, { events, unavailable }] = await Promise.all([loadLongRange(MAX_LEAD), readHotelEvents()]);
  const { today, days, arrivals } = outlook, last = days.at(-1)?.date ?? today;
  const rows = days.map(day => ({
    night: planDay(day.date), date: day.date, booked: day.knownOccupancyPct, expected: day.predictedOccupancyPct ?? null, low: day.lowPct ?? null, high: day.highPct ?? null, confidence: day.confidence,
  }));
  const weeks = Array.from({ length: Math.ceil(rows.length / WEEK) }, (_, index) => rows.slice(index * WEEK, (index + 1) * WEEK)).map(nights => {
    const average = (values: number[]) => Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
    const estimated = nights.flatMap(night => night.expected === null ? [] : [night.expected]);
    const busiest = nights.reduce((best, night) => (night.expected ?? night.booked) > (best.expected ?? best.booked) ? night : best);
    return {
      from: nights[0].night, through: nights.at(-1)!.night, averageBookedPercent: average(nights.map(night => night.booked)),
      averageExpectedPercent: estimated.length === nights.length ? average(estimated) : null, busiestNight: busiest.night, reliability: CONFIDENCE[nights.at(-1)!.confidence],
    };
  });
  return {
    today: planDay(today), weeks,
    busiestNights: [...rows].sort((a, b) => (b.expected ?? b.booked) - (a.expected ?? a.booked)).slice(0, 8)
      .map(({ night, booked, expected, low, high, confidence }) => ({ night, bookedPercent: booked, expectedPercent: expected, likelyRangePercent: low === null || high === null ? null : [low, high], reliability: CONFIDENCE[confidence] })),
    holidaysAndEvents: unavailable ? "The holiday list could not be read." : events.filter(event => event.endDate >= today && event.startDate <= last).map(event => {
      const nights = rows.filter(row => coversNight(event, row.date));
      return { name: event.name, from: planDay(event.startDate), through: planDay(event.endDate), dateIsOfficial: event.confirmed, nights: nights.map(({ night, booked, expected }) => ({ night, bookedPercent: booked, expectedPercent: expected })) };
    }),
    pastArrivals: arrivals ? { note: "Confirmed bookings due in the past 12 weeks and how many did not stay.", ...arrivals } : "Not enough history.",
    note: "Percent of active rooms. Booked is a fact. Expected is a prediction. When expected is null, there is too little history: give only what is booked.",
  };
}

const MONTHS_AHEAD = 3;
const monthName = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/** This month and the next two, each beside the same dates last year. */
export async function lastYearComparison() {
  const today = hotelToday(), months = [today.slice(0, 7)];
  while (months.length < MONTHS_AHEAD) months.push(nextHotelMonth(`${months.at(-1)}-01`));
  const rounded = (value: number | null | undefined) => value == null ? null : Math.round(value);
  return {
    months: await Promise.all(months.map(async month => {
      const lastYear = Number(month.slice(0, 4)) - 1;
      const { summary, days } = await loadSeasonalOccupancy(seasonalRange({ view: "month", target: month, referenceYear: lastYear, match: "weekday" }, today)!, today);
      const recorded = days.flatMap(day => day.reference ? [{ night: planDay(day.date), percent: rounded(day.reference.percent)! }] : []);
      return {
        month: monthName.format(new Date(`${month}-01T00:00:00Z`)), comparedWithYear: lastYear, nightsWithLastYearRecords: summary.comparisonDays, nightsInMonth: summary.targetDays,
        lastYearAveragePercent: rounded(summary.baselinePercent), thisYearAveragePercent: rounded(summary.periodOccupancy),
        busiestNightsLastYear: recorded.sort((a, b) => b.percent - a.percent).slice(0, 3),
      };
    })),
    note: "Matching weekdays. thisYearAveragePercent uses what happened on past nights, and for coming nights the higher of what is booked now and what was recorded last year. An average is null when a night has no record: say that HAVEN has no full record for that month.",
  };
}

/** One shift and the handover before it. */
const RECENT_HOURS = 12;
const ROOMS_NAMED = 12;

export const canReadRecentActivity = (role: Role) => hasAttention(role) && (["reservations", "housekeeping_tasks", "guest_requests", "maintenance_orders"] as const).some(records => canAccess(role, records));

/** What happened in the last hours, for the person who just started. Each role reads only its own kind of work. */
export async function recentActivity(role: Role) {
  const db = supabase;
  if (!db) throw new Error("Recent activity needs the hotel database.");
  const leads = role === "manager" || role === "owner", since = new Date(Date.now() - RECENT_HOURS * 3_600_000).toISOString();
  const after = <T extends Record<string, unknown>>(table: string, columns: string, field: string) => readAllRows<T & { id: string }>(() => db.from(table).select(`id,${columns}`).gte(field, since).returns<(T & { id: string })[]>());
  const rooms = (rows: { room_number: string | null }[]) => { const numbers = [...new Set(rows.flatMap(row => row.room_number ?? []))].sort(); return { count: rows.length, rooms: numbers.slice(0, ROOMS_NAMED) }; };
  type Room = { room_number: string | null };
  const stays = async () => {
    const [arrived, left, booked] = await Promise.all([after<Room>("reservations", "room_number", "checked_in_at"), after<Room>("reservations", "room_number", "checked_out_at"), after("reservations", "status", "created_at")]);
    return { checkedIn: rooms(arrived), checkedOut: rooms(left), newBookings: booked.filter(row => (row as { status?: string }).status !== "cancelled").length };
  };
  const cleaning = async () => ({ finished: rooms(await after<Room>("housekeeping_tasks", "room_number", "completed_at")) });
  const requests = async () => {
    type Request = { department: string };
    const own = (rows: Request[]) => leads || role === "front_desk" ? rows.length : rows.filter(row => row.department === role).length;
    const [created, done] = await Promise.all([after<Request>("guest_requests", "department", "created_at"), after<Request>("guest_requests", "department", "completed_at")]);
    return { newRequests: own(created), finishedRequests: own(done) };
  };
  const repairs = async () => {
    type Repair = Room & { category: string | null; priority: string | null; status: string };
    const [reported, fixed] = await Promise.all([after<Repair>("maintenance_orders", "room_number,category,priority,status", "created_at"), after<Room>("maintenance_orders", "room_number", "resolved_at")]);
    return { reported: reported.slice(0, ROOMS_NAMED).map(row => ({ room: row.room_number ?? "no room", problem: (row.category ?? "general").replaceAll("_", " "), priority: row.priority, status: row.status })), reportedCount: reported.length, fixed: rooms(fixed) };
  };
  const wanted = {
    stays: canAccess(role, "reservations") ? stays : null, cleaning: canAccess(role, "housekeeping_tasks") ? cleaning : null,
    guestRequests: canAccess(role, "guest_requests") ? requests : null, repairs: canAccess(role, "maintenance_orders") ? repairs : null,
  };
  const read = await Promise.all(Object.entries(wanted).flatMap(([name, load]) => load ? [load().then(value => [name, value] as const, () => [name, "could not be read"] as const)] : []));
  return { from: hotelTime.format(new Date(since)), until: hotelTime.format(new Date()), ...Object.fromEntries(read), note: `Only the last ${RECENT_HOURS} hours, in hotel time.` };
}
