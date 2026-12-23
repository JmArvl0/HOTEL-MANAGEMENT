import { Type, type FunctionDeclaration } from "@google/genai";
import { demoStore } from "@/lib/demo-store";
import { supabase } from "@/lib/supabase";
import { getAnalyticsInputs } from "@/lib/analytics/data";
import { forecastHousekeeping } from "@/lib/analytics/housekeeping";
import { forecastInventory } from "@/lib/analytics/inventory";
import { assessMaintenanceRisk } from "@/lib/analytics/maintenance";
import { forecastOccupancy } from "@/lib/analytics/occupancy";
import { shiftDate } from "@/lib/analytics/types";
import { maintenanceStatuses } from "@/lib/operating-workload";
import { canViewBacktest, canViewForecast, type ForecastView } from "@/lib/analytics/access";
import { readLatestBacktest } from "@/lib/analytics/backtest-data";
import { canReadBusinessPerformance, loadBusinessPerformance } from "@/lib/analytics/performance-data";
import { getPricingRecommendations } from "@/lib/analytics/pricing-service";
import { loadRevenue } from "@/lib/analytics/revenue-data";
import { loadCashReview } from "@/lib/cash-review-read";
import { addAmounts, STAGES } from "@/lib/cash-review";
import { canReadHotelOverview } from "@/lib/command-center";
import { canReconcileFinancials, canViewStaffDuty } from "@/lib/permissions";
import { getStaffDutySnapshot } from "@/lib/staff-duty";
import type { Role } from "@/lib/types";
import { hasAttention, loadAttention } from "./attention-data";

/**
 * EXPLICIT READ-ONLY tools for the Ask HAVEN assistant. Each tool is a plain
 * server function returning pre-aggregated, PII-free payloads (counts,
 * statuses, room numbers — never guest names, contacts or payment data).
 * There is deliberately NO generic SQL tool: Gemini can only ask for these
 * named summaries, and HAVEN executes them with its own authorization.
 */

export interface AiActor { userId: string; role: Role }
export interface AiTool {
  declaration: FunctionDeclaration;
  /** Who may use it. The same rules as the page that shows these records. */
  allow: (role: Role) => boolean;
  execute: (actor: AiActor) => Promise<unknown>;
}

const forecast = (view: ForecastView) => (role: Role) => canViewForecast(role, view);
const isGovernance = (role: Role) => role === "owner" || role === "admin";
function database() {
  if (!supabase) throw new Error("These records need the hotel database.");
  return supabase;
}

const noParams = { type: Type.OBJECT, properties: {} };

async function roomStatusCounts() {
  if (supabase) {
    const { data, error } = await supabase.from("rooms").select("status,administratively_active");
    if (error) throw error;
    return (data ?? []).filter((room) => room.administratively_active !== false).reduce<Record<string, number>>((counts, room) => {
      counts[room.status] = (counts[room.status] ?? 0) + 1;
      return counts;
    }, {});
  }
  return demoStore.rooms.reduce<Record<string, number>>((counts, room) => {
    counts[String(room.status)] = (counts[String(room.status)] ?? 0) + 1;
    return counts;
  }, {});
}

const occupancyForecast = async () => {
  const inputs = await getAnalyticsInputs();
  return forecastOccupancy({ reservations: inputs.reservations, rooms: inputs.rooms, pickupHistory: inputs.pickupHistory, eventPickup: inputs.eventPickup, today: inputs.today });
};

const housekeepingForecast = async () => {
  const inputs = await getAnalyticsInputs();
  return forecastHousekeeping({ reservations: inputs.reservations, tasks: inputs.tasks, today: inputs.today, inspectionRequired: inputs.inspectionRequired });
};

const inventoryRisk = async () => {
  const inputs = await getAnalyticsInputs();
  return forecastInventory({ items: inputs.inventoryItems, movements: inputs.movements, today: inputs.today, reservations: inputs.reservations });
};

const maintenanceRisk = async () => {
  const inputs = await getAnalyticsInputs();
  return assessMaintenanceRisk({ orders: inputs.orders, assets: inputs.assets, today: inputs.today });
};

async function arrivalsDepartures(kind: "arrivals" | "departures") {
  const inputs = await getAnalyticsInputs();
  const today = inputs.today;
  const tomorrow = shiftDate(today, 1);
  const dateField = kind === "arrivals" ? "check_in" : "check_out";
  const rows = inputs.reservations.filter((reservation) =>
    ["confirmed", "checked_in"].includes(reservation.status)
    && (reservation[dateField] === today || reservation[dateField] === tomorrow)
  );
  const byDate: Record<string, number> = {};
  const byRoomType: Record<string, number> = {};
  for (const row of rows) {
    byDate[row[dateField]] = (byDate[row[dateField]] ?? 0) + 1;
    const type = row.room_type ?? "unspecified";
    byRoomType[type] = (byRoomType[type] ?? 0) + 1;
  }
  return { today, tomorrow, totalTodayAndTomorrow: rows.length, byDate, byRoomType };
}

export async function guestRequestSummary() {
  if (supabase) {
    const { data, error } = await supabase.from("guest_requests").select("department,status,escalation_status").in("status", ["open", "in_progress", "pending_approval"]);
    if (error) throw error;
    const rows = data ?? [];
    return {
      open: rows.length,
      byDepartment: rows.reduce<Record<string, number>>((counts, row) => { counts[row.department] = (counts[row.department] ?? 0) + 1; return counts; }, {}),
      escalated: rows.filter((row) => row.escalation_status === "escalated").length
    };
  }
  return { open: 0, byDepartment: {}, escalated: 0 };
}

export async function transportationSummary() {
  if (supabase) {
    const { data, error } = await supabase.from("transportation_requests").select("service_type,status").eq("status", "REQUESTED");
    if (error) throw error;
    const rows = data ?? [];
    return {
      pending: rows.length,
      byServiceType: rows.reduce<Record<string, number>>((counts, row) => { counts[row.service_type] = (counts[row.service_type] ?? 0) + 1; return counts; }, {})
    };
  }
  return { pending: 0, byServiceType: {} };
}

/** Every repair still to finish. Same statuses as the hotel overview, with no age limit, so all three show one number. */
export async function openRepairCount(): Promise<number> {
  if (!supabase) return demoStore.maintenance_orders.filter((order) => maintenanceStatuses.includes(String(order.status))).length;
  const { count, error } = await supabase.from("maintenance_orders").select("id", { count: "exact", head: true }).in("status", maintenanceStatuses);
  if (error) throw error;
  if (count === null) throw new Error("Open repairs could not be counted.");
  return count;
}

async function operationalSummary() {
  const [inputs, roomCounts, openMaintenance] = await Promise.all([getAnalyticsInputs(), roomStatusCounts(), openRepairCount()]);
  const today = inputs.today;
  const arrivalsToday = inputs.reservations.filter((r) => r.check_in === today && ["confirmed", "checked_in"].includes(r.status)).length;
  const departuresToday = inputs.reservations.filter((r) => r.check_out === today && ["confirmed", "checked_in"].includes(r.status)).length;
  const occupiedNow = roomCounts.occupied ?? 0;
  return { today, roomCounts, occupiedNow, arrivalsToday, departuresToday, openMaintenance };
}

/** The same list the person sees when HAVEN AI opens. Names, bookings and written reasons stay out. */
async function needsYouToday({ userId, role }: AiActor) {
  if (!hasAttention(role)) throw new Error("No daily list for this role.");
  const { items, missed } = await loadAttention({ client: database(), actorId: userId, role });
  return { items: items.map(({ verb, fact, context, next }) => ({ action: verb, fact, context, next })), couldNotBeRead: missed };
}

/** Totals only: no cashier, guest or booking. */
async function cashReview({ userId }: AiActor) {
  const { drawers, loose, refunds } = await loadCashReview(database(), userId);
  const open = drawers.filter(drawer => !drawer.reviewed);
  return {
    waitingForReview: open.map(({ day, expected, counted, difference }) => ({ closed: day, expected, counted, difference })),
    reviewedInTheLast7Days: drawers.filter(drawer => drawer.reviewed && drawer.recent).length,
    cashPaymentsWithoutAShift: { count: loose.length, withoutANote: loose.filter(row => !row.note).length },
    refunds: STAGES.map(([stage, name]) => { const rows = refunds.filter(refund => refund.stage === stage && (stage !== "paid" || refund.recent)); return { step: name, count: rows.length, amount: addAmounts(rows) }; }),
    note: "Difference is counted cash minus expected cash. A negative difference means cash is short. Amounts are in Philippine pesos.",
  };
}

async function businessPerformance() {
  const { today, rooms, tonight, monthToDate, onTheBooks, periods } = await loadBusinessPerformance(database());
  return { today, rooms, tonight, monthToDate, next30Nights: onTheBooks,
    periods: periods.map(({ days, revenue, previousRevenue, sources, losses }) => ({ days, revenue, previousRevenue, sources, losses })), note: "Room revenue in Philippine pesos. ADR is the average rate per room sold. RevPAR is revenue per available room." };
}

async function revenueForecast() {
  const outlook = await loadRevenue();
  if (!outlook) throw new Error("The revenue forecast needs the hotel database.");
  return { today: outlook.today, periods: outlook.periods, note: "Booked is a fact. Expected is a prediction, and is null when there is not enough history. The forecast accuracy tool holds how close past revenue forecasts were." };
}

async function rateSuggestions() {
  const { recommendations, confidence, learning } = await getPricingRecommendations(database());
  return { confidence, pastPriceChanges: learning, note: "Suggestions from HAVEN's pricing rules. pastPriceChanges compares rooms sold after approved raises and cuts with similar nights at the usual rate. A kind that earned less is made half as large. Nothing changes until the Manager proposes a rate and the Owner approves it.",
    suggestions: recommendations.map(row => ({ roomType: row.roomTypeName, date: row.targetDate, rateNow: row.sellingRate, suggestedRate: row.recommendedRate, changePercent: row.percentageChange, occupancyPercent: row.projectedOccupancy, occupancyIs: row.occupancyBasis === "fact" ? "booked" : "predicted" })) };
}

async function forecastAccuracy() {
  const saved = await readLatestBacktest();
  if (!saved) return { available: false, note: "No accuracy check has been saved yet." };
  const { from, through, nightsChecked, scores, revenue } = saved;
  return { available: true, from, through, nightsChecked, occupancy: scores, revenue, note: "The forecasts repeated for past nights and compared with what really happened. Occupancy misses are in occupancy points. Revenue misses are a percent of the real revenue." };
}

/** Counts per department. Staff names stay in Staff & Duty. */
async function staffWorkload() {
  const { departments, unassigned, summary, basisNote } = await getStaffDutySnapshot(supabase);
  return { departments: departments.map(({ name, working, assigned, noActiveWork, total }) => ({ name, working, assigned, noActiveWork, total })), workWithNoStaffAssigned: unassigned.length, summary, note: basisNote };
}

async function systemConnections() {
  const db = database(), since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [outbox, security] = await Promise.all([
    db.rpc("integration_outbox_overview", { p_mode: "live" }),
    db.from("audit_logs").select("id", { count: "exact", head: true }).gte("created_at", since).or("action.ilike.security_%,action.ilike.auth_%,action.ilike.otp_%"),
  ]);
  if (outbox.error || security.error || security.count === null) throw new Error("System records could not be read.");
  const { partners = [], parked = [] } = (outbox.data ?? {}) as { partners?: { partner: string; counts: Record<string, number> }[]; parked?: unknown[] };
  return { connections: partners.map(({ partner, counts }) => ({ partner, messages: counts })), messagesThatNeedReview: parked.length, securityEventsInTheLast7Days: security.count };
}

export const AI_TOOLS: Record<string, AiTool> = {
  getOperationalSummary: {
    declaration: { name: "getOperationalSummary", description: "Current hotel operational snapshot: room status counts, arrivals and departures today, open maintenance orders.", parameters: noParams },
    allow: canReadHotelOverview,
    execute: operationalSummary
  },
  getOccupancyForecast: {
    declaration: { name: "getOccupancyForecast", description: "HAVEN's 7-day occupancy forecast: known booked occupancy per night and, where history supports it, predicted final occupancy with data quality.", parameters: noParams },
    allow: forecast("occupancy"),
    execute: occupancyForecast
  },
  getArrivalsSummary: {
    declaration: { name: "getArrivalsSummary", description: "Expected arrivals for today and tomorrow, aggregated by date and room type. No guest names.", parameters: noParams },
    allow: canReadHotelOverview,
    execute: () => arrivalsDepartures("arrivals")
  },
  getDeparturesSummary: {
    declaration: { name: "getDeparturesSummary", description: "Expected departures for today and tomorrow, aggregated by date and room type. No guest names.", parameters: noParams },
    allow: canReadHotelOverview,
    execute: () => arrivalsDepartures("departures")
  },
  getHousekeepingForecast: {
    declaration: { name: "getHousekeepingForecast", description: "HAVEN's housekeeping workload forecast: expected checkout cleans, stayover services, inspections and workload level per day.", parameters: noParams },
    allow: forecast("housekeeping"),
    execute: housekeepingForecast
  },
  getInventoryRiskSummary: {
    declaration: { name: "getInventoryRiskSummary", description: "Inventory shortage forecast per item: current stock, predicted 3-day consumption, projected shortage and risk. Items without consumption history are marked as such.", parameters: noParams },
    allow: forecast("inventory"),
    execute: inventoryRisk
  },
  getMaintenanceRiskSummary: {
    declaration: { name: "getMaintenanceRiskSummary", description: "Recurring maintenance risk insights: rooms with repeated work orders grouped by category, with incident counts and risk levels.", parameters: noParams },
    allow: forecast("maintenance"),
    execute: maintenanceRisk
  },
  getGuestRequestSummary: {
    declaration: { name: "getGuestRequestSummary", description: "Open guest requests aggregated by department and escalation status. No guest names.", parameters: noParams },
    allow: canReadHotelOverview,
    execute: guestRequestSummary
  },
  getTransportationSummary: {
    declaration: { name: "getTransportationSummary", description: "Pending transportation requests aggregated by service type.", parameters: noParams },
    allow: canReadHotelOverview,
    execute: transportationSummary
  },
  getNeedsYouToday: {
    declaration: { name: "getNeedsYouToday", description: "The list of what needs this person today: cash to review, decisions waiting, rooms not ready, late work, low supplies. Use it for questions such as what should I do first.", parameters: noParams },
    allow: hasAttention,
    execute: needsYouToday
  },
  getCashReview: {
    declaration: { name: "getCashReview", description: "Closed cash shifts waiting for review with expected cash, counted cash and the difference, cash payments without a shift, and refunds by step. Totals only.", parameters: noParams },
    allow: canReconcileFinancials,
    execute: cashReview
  },
  getBusinessPerformance: {
    declaration: { name: "getBusinessPerformance", description: "Recorded business results: occupancy, average rate, RevPAR and room revenue for tonight, this month, and the last 30 and 90 days compared with earlier periods, with booking sources and cancellations.", parameters: noParams },
    allow: canReadBusinessPerformance,
    execute: businessPerformance
  },
  getRevenueForecast: {
    declaration: { name: "getRevenueForecast", description: "Room revenue for the next 7, 30, 60 and 90 nights: already booked, and expected with a low and high range.", parameters: noParams },
    allow: forecast("revenue"),
    execute: revenueForecast
  },
  getRateSuggestions: {
    declaration: { name: "getRateSuggestions", description: "Room rate now and HAVEN's suggested rate per room type for the next nights.", parameters: noParams },
    allow: forecast("rates"),
    execute: rateSuggestions
  },
  getForecastAccuracy: {
    declaration: { name: "getForecastAccuracy", description: "How close past occupancy forecasts were to what really happened.", parameters: noParams },
    allow: canViewBacktest,
    execute: forecastAccuracy
  },
  getStaffWorkload: {
    declaration: { name: "getStaffWorkload", description: "Staff working, assigned or without active work per department, and work with nobody assigned. Counts only, no names.", parameters: noParams },
    allow: canViewStaffDuty,
    execute: staffWorkload
  },
  getSystemConnections: {
    declaration: { name: "getSystemConnections", description: "Messages to connected systems by status, messages that need review, and the number of security events in the last 7 days.", parameters: noParams },
    allow: isGovernance,
    execute: systemConnections
  }
};

/** Only the tools this role may use. The model never learns that the others exist. */
export const aiToolDeclarations = (role: Role): FunctionDeclaration[] => Object.values(AI_TOOLS).filter((tool) => tool.allow(role)).map((tool) => tool.declaration);

/** Checked again here, because the model may ask for any name. */
export async function executeAiTool(name: string, actor: AiActor): Promise<unknown> {
  const tool = Object.hasOwn(AI_TOOLS, name) ? AI_TOOLS[name] : undefined;
  if (!tool || !tool.allow(actor.role)) throw new Error(`Unknown AI tool: ${name}`);
  return tool.execute(actor);
}
