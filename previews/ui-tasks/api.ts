/** Answers the app's own API calls from the sample hotel, using the app's own forecast code. */
import { buildNightCalendar } from "@/lib/booking-calendar";
import { forecastOccupancy } from "@/lib/analytics/occupancy";
import { forecastHousekeeping } from "@/lib/analytics/housekeeping";
import { forecastInventory } from "@/lib/analytics/inventory";
import { assessMaintenanceRisk } from "@/lib/analytics/maintenance";
import { calculateDynamicRateRecommendations, DYNAMIC_PRICING_MODEL_VERSION } from "@/lib/analytics/dynamic-pricing";
import { forecastRoomTypes } from "@/lib/analytics/room-type-occupancy";
import { combineOutlook, forecastLongRange, indexPickups } from "@/lib/analytics/long-range";
import { summarizeArrivals } from "@/lib/analytics/arrivals";
import { forecastRevenue } from "@/lib/analytics/revenue";
import { calculateSeasonalOccupancy, matchingHotelDate, seasonalRange, type SeasonalMatch, type SeasonalView } from "@/lib/analytics/seasonal-occupancy";
import type { EvaluationRow } from "@/lib/analytics/evaluation";
import { forecastViewsFor } from "@/lib/analytics/access";
import { buildManagerOutlook } from "@/lib/manager-outlook";
import { nightlyRates } from "@/lib/rate-plans";
import { shiftDate } from "@/lib/analytics/types";
import { activeStayRules, answerRules } from "./rules-api";
import * as hotel from "./sample";

const { today, now, reservations, rooms, roomTypes, history, ratePlans } = hotel;
const open = reservations.filter(stay => stay.check_out > today);
const pickups = indexPickups(history.pickups);

const occupancy = forecastOccupancy({ reservations, rooms, today, pickupHistory: history.pickups.filter(pickup => pickup.lead <= 7) });
const housekeeping = forecastHousekeeping({ reservations, tasks: hotel.tasks, today });
const inventory = forecastInventory({ items: hotel.inventoryItems, movements: hotel.movements, reservations, today });
const longRange = (horizon: number) => ({ today, arrivals: summarizeArrivals(pickups, hotel.bookings, today),
  ...forecastLongRange({ reservations: open, pickups, actual: history.actual, totalRooms: rooms.length, today, horizon: horizon + 1 }) });

const insights = () => ({
  generatedAt: now, lastSnapshotAt: now, snapshotCount: 30, snapshotUnavailable: false, views: forecastViewsFor("manager"), databaseMode: "demo",
  occupancy: { ...occupancy, historyUnavailable: false, history: Array.from({ length: 14 }, (_, index) => {
    const date = shiftDate(today, index - 14);
    return { date, percent: history.actual.get(date) ?? null };
  }) },
  housekeeping, inventory, maintenance: assessMaintenanceRisk({ orders: hotel.orders, today }),
});

function pricing() {
  const roomTypeNights = forecastRoomTypes({ forecast: occupancy, reservations, rooms });
  const recommendations = calculateDynamicRateRecommendations({
    forecast: occupancy, reservations, roomTypeNights, events: [], now,
    roomTypes: roomTypes.map(type => ({ id: type.id, name: type.name, baseRate: type.base_rate, floorRate: null, ceilingRate: null,
      sellingRates: Object.fromEntries(nightlyRates(type.base_rate, ratePlans.filter(plan => plan.room_type_id === type.id), today, shiftDate(today, 9)).map(night => [night.date, night.rate])) })),
  }).map((entry, index) => ({ ...entry, reviewKey: `sample-${index}` }));
  return { generatedAt: now, modelRunId: null, modelVersion: DYNAMIC_PRICING_MODEL_VERSION, recommendations, outcomes: [], roomTypeNights,
    confidence: { level: "medium", basis: "Sample data." } };
}

const revenue = () => ({ generatedAt: now, ...forecastRevenue({ days: combineOutlook(occupancy.days, longRange(90).days), bookings: open, plans: ratePlans, today, serviceableRooms: rooms.length,
  roomTypes: roomTypes.map(({ id, name, base_rate, rooms: count }) => ({ id, name, base_rate, rooms: count })) }) });

function seasonal(query: URLSearchParams) {
  const range = seasonalRange({ view: query.get("view") as SeasonalView, target: query.get("target") ?? "", referenceYear: Number(query.get("referenceYear")), match: query.get("match") as SeasonalMatch }, today);
  if (!range) return null;
  const actuals = new Map<string, { percent: number; recordedAt: string }>();
  for (let date = range.from; date <= range.through; date = shiftDate(date, 1)) {
    const past = matchingHotelDate(date, range.referenceYear, range.match);
    const day = Number(date.slice(-2));
    if (past && past < today) actuals.set(past, { percent: Math.round(62 + 16 * Math.sin(day / 7 * 2 * Math.PI) + day % 5), recordedAt: now });
  }
  return { ...calculateSeasonalOccupancy(range, today, rooms.length, reservations, actuals), databaseMode: "demo" };
}

function evaluation(query: URLSearchParams) {
  const metric = query.get("metric") ?? "occupancy", days = Math.min(84, Number(query.get("days") ?? 30));
  const lead = metric === "inventory" ? 3 : 1, unit = metric === "occupancy" ? "%" : metric === "housekeeping" ? "hours" : "bottles";
  const rows: EvaluationRow[] = Array.from({ length: days }, (_, index) => {
    const targetDate = shiftDate(today, index - days);
    const scale = metric === "occupancy" ? 1 : metric === "housekeeping" ? 0.3 : 2.4;
    const actual = Math.round((history.actual.get(targetDate) ?? 60) * scale * 10) / 10;
    const issuedOn = shiftDate(targetDate, -lead);
    return { id: `${metric}-${index}`, runId: `run-${index}`, issuedOn, generatedAt: `${issuedOn}T00:35:00.000Z`, windowStart: metric === "inventory" ? shiftDate(targetDate, -2) : targetDate, targetDate, leadDays: lead,
      actualSnapshotAt: now, modelVersion: "sample", itemId: metric === "inventory" ? "inv-0" : null, itemName: metric === "inventory" ? "Shampoo 40ml" : null, unit, actual,
      predicted: Math.round(actual * (1 + Math.sin(index * 1.7) * 0.06) * 10) / 10, baseline: Math.round(actual * (1 + Math.cos(index * 1.1) * 0.15) * 10) / 10,
      historicalObservations: 24, dataQuality: "medium", exclusion: null };
  });
  return { from: shiftDate(today, -days), through: shiftDate(today, -1), databaseMode: "demo", rows };
}

const outlook = () => buildManagerOutlook({ today, occupancy, housekeeping, roster: hotel.roster,
  reviews: hotel.reviews.map(review => ({ ...review, guest_name: review.guestName, room_type: review.roomType })), recentRatings: hotel.reviews.map(review => review.rating) });

function commandCenter() {
  const arriving = reservations.filter(stay => stay.check_in === today && stay.status === "confirmed");
  const leaving = reservations.filter(stay => stay.check_out === today && stay.status === "checked_in");
  const row = (stay: typeof reservations[number], index: number, readiness: string) => ({ id: stay.id, reference: `HVN-${2800 + index}`, time: `${14 + index % 5}:30`, room: rooms.find(room => stay.id.startsWith(`${room.id}-20`))?.number ?? null, readiness, status: stay.status });
  const occupied = occupancy.days[0].knownOccupied - arriving.length + leaving.length;
  const source = <T,>(data: T) => ({ data, at: now });
  return { today, zone: "Asia/Manila",
    board: source({ occupied, serviceable: rooms.length, ready: rooms.length - occupied - 5, dirty: 4, blocked: 1, arrivalTotal: arriving.length, arrivalRemaining: arriving.length, departureTotal: leaving.length, departureRemaining: leaving.length,
      arrivals: arriving.slice(0, 5).map((stay, index) => row(stay, index, index % 3 ? "Ready" : "Room care needed")), departures: leaving.slice(0, 5).map((stay, index) => row(stay, index + 40, "Occupied")) }),
    work: source({ housekeeping: 9, maintenance: 2, requests: 3, trips: 2, overdueHousekeeping: 1, overdueRequests: 0, criticalMaintenance: 0, freshness: { housekeeping: now, maintenance: now, requests: now, transport: now } }),
    approvals: source(2), money: source({ date: today, received: 84500, outstanding: 21300 }),
    stock: source({ low: inventory.items.filter(item => item.belowReorderPoint).length, lowStock: [], forecast: inventory.items.filter(item => (item.projectedShortage ?? 0) > 0), through: shiftDate(today, 3) }), alerts: source([]) };
}

const arrivalNames = ["Maria Santos", "James Lim", "Anna Cruz", "Ken Tan", "Liza Ramos", "Marco Diaz"];
/** Today's arrivals as the Manager sees them: no amounts. */
const frontDeskToday = () => {
  const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Manila" }).format(new Date());
  const arrivals = reservations.filter(stay => stay.check_in === today && stay.status === "confirmed").slice(0, 6).map((stay, index) => ({
    id: stay.id, reference: `HVN-${2800 + index}`, guestName: arrivalNames[index], roomType: stay.room_type, roomNumber: index % 3 ? rooms.find(room => stay.id.startsWith(`${room.id}-20`))?.number ?? null : null,
    hasRoom: index % 3 > 0, expectedArrival: `${14 + index}:30`, minutesLate: 0, balance: null, depositDue: false, flags: [], notes: index === 1 ? "High floor if possible" : null, requests: [] }));
  const count = (type: string) => arrivals.filter(arrival => arrival.roomType === type).length;
  return { today, now: clock, money: false, arrivals, departures: [], transfers: [],
    roomTypes: roomTypes.filter(type => count(type.name)).map(type => ({ type: type.name, arrivals: count(type.name), ready: count(type.name) + 1, preparing: 1 })) };
};

const dashboard = () => ({
  metrics: { occupancy: 62, arrivals: 5, departures: 3, revenue: 0, openTasks: 4, availableRooms: 12, onlineBookings: 2, inHouse: 24, unassignedArrivals: 2, dirtyRooms: 4, outOfServiceRooms: 1, openRequests: 3, balancesAttention: 1,
    roomsCleaning: 1, roomsAwaitingInspection: 2, overdueHousekeeping: 1, openMaintenance: 2, criticalMaintenance: 0, overdueRequests: 0, escalatedIssues: 0, pendingApprovals: 2, collectionsToday: 0, depositsReceived: 0, refundSummary: 0, outstandingBalances: 0 },
  occupancyTrend: [], roomMix: [], recentReservations: [], notifications: [],
});

const calendar = (query: URLSearchParams) => {
  const start = (query.get("start") ?? today) < today ? today : query.get("start")!;
  return buildNightCalendar({ start, days: Number(query.get("days") ?? 42), guests: Number(query.get("guests") ?? 2), now, types: [...roomTypes], plans: ratePlans, rules: activeStayRules(), rows: { rooms, reservations: calendarStays, holds: [] } });
};
/** Two sold-out nights next week, so the "Full" label can be seen. */
export const calendarStays = [...reservations, ...rooms.map(room => ({ ...reservations[0], id: `full-${room.id}`, room_type: room.type, status: "confirmed", check_in: shiftDate(today, 9), check_out: shiftDate(today, 11) }))];

const routes: Record<string, (query: URLSearchParams) => unknown> = {
  "/api/manager_dashboard": dashboard, "/api/manager/outlook": outlook, "/api/front-desk/today": frontDeskToday, "/api/staff/operational-date": () => ({ active: true, lagging: false, businessDate: today, calendarDate: today, timezone: "Asia/Manila" }), "/api/staff/command-center": commandCenter,
  "/api/analytics/insights": insights, "/api/analytics/pricing-recommendations": pricing, "/api/analytics/revenue": revenue, "/api/analytics/events": () => hotel.events,
  "/api/analytics/long-range": query => longRange(Number(query.get("days"))), "/api/analytics/seasonal-occupancy": seasonal, "/api/analytics/evaluation": evaluation, "/api/analytics/backtest": () => ({ backtest: null }),
};
const reply = (body: unknown, status = 200) => Response.json(body, { status });

export function installSampleApi() {
  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), "https://preview.invalid");
    const writing = (init?.method ?? "GET").toUpperCase() !== "GET";
    const ruled = answerRules(url.pathname, writing ? JSON.parse(String(init?.body ?? "{}")) : null);
    if (ruled) return reply(ruled.body, ruled.status);
    if (writing) return reply({ error: "This is a preview, so nothing is saved.", outcome: "rejected" }, 400);
    if (url.pathname === "/api/booking/calendar") return reply({ nights: calendar(url.searchParams) });
    const route = routes[url.pathname];
    if (!route) return reply({ error: "This part is not in the preview." }, 404);
    return reply({ data: route(url.searchParams), mode: "supabase" });
  };
}
