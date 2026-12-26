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
import { canViewBacktest, canViewForecast, canViewLongRange, type ForecastView } from "@/lib/analytics/access";
import { readLatestBacktest } from "@/lib/analytics/backtest-data";
import { canReadBusinessPerformance, loadBusinessPerformance } from "@/lib/analytics/performance-data";
import { getPricingRecommendations } from "@/lib/analytics/pricing-service";
import { loadRevenue } from "@/lib/analytics/revenue-data";
import { loadCashReview } from "@/lib/cash-review-read";
import { addAmounts, STAGES } from "@/lib/cash-review";
import { canReadHotelOverview } from "@/lib/command-center";
import { readAllRows } from "@/lib/read-all-rows";
import { hotelTime } from "@/lib/request-workspace";
import { canReconcileFinancials, canViewStaffDuty } from "@/lib/permissions";
import { getStaffDutySnapshot } from "@/lib/staff-duty";
import type { Role } from "@/lib/types";
import { hotelToday } from "@/lib/booking";
import { hotelBreakfastEnabled } from "@/lib/breakfast";
import { operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { publicCancellationSummary, publicHotelTime, roomPriceTerms } from "@/lib/public-booking-information";
import { nightlyRates, type RatePlan } from "@/lib/rate-plans";
import { listForRole } from "@/lib/staff-data";
import { canReadMaintenanceHome, loadMaintenanceHome } from "@/lib/maintenance-home";
import { hasAttention } from "./attention";
import { BLOCKING_REPAIR, whyRoomNotReady, type RoomState } from "@/lib/room-readiness";
import { loadAccounts, loadAttention, loadConnections, loadDecisions, loadDesk, loadFailedSignIns, loadForecastRun } from "./attention-data";
import { careGroups, repairGroups } from "./attention-staff";
import { canReadRecentActivity, lastYearComparison, longOutlook, recentActivity, weekPlan } from "./outlook-records";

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
const only = (role: Role) => (actual: Role) => actual === role;
/** Front Desk works with rooms, bookings, requests and rides, so it reads the same totals. */
const canReadStays = (role: Role) => canReadHotelOverview(role) || role === "front_desk";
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
  return forecastHousekeeping({ reservations: inputs.reservations, tasks: inputs.tasks, today: inputs.today });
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

export async function guestRequestSummary(department?: string) {
  if (supabase) {
    const open = supabase.from("guest_requests").select("department,status,escalation_status").in("status", ["open", "in_progress", "pending_approval"]);
    const { data, error } = await (department ? open.eq("department", department) : open);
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

/** Every room by number. A guest is in a room only when a stay is checked in, whatever its cleaning or repair state says. */
async function roomStatus() {
  const db = database();
  const today = hotelToday();
  const [rooms, stays, orders, kept] = await Promise.all([
    readAllRows<RoomState & { id: string; number: string; type: string }>(() => db.from("rooms").select("id,number,type,status,housekeeping,administratively_active").order("number")),
    readAllRows<{ room_id: string | null; check_out: string }>(() => db.from("reservations").select("room_id,check_out").eq("status", "checked_in").order("id")),
    readAllRows<{ room_id: string | null; status: string; serviceability_impact: string | null }>(() => db.from("maintenance_orders").select("room_id,status,serviceability_impact").in("status", maintenanceStatuses).order("id")),
    readAllRows<{ room_id: string }>(() => db.from("reservation_room_assignments").select("room_id").eq("status", "active").lt("check_in", shiftDate(today, 1)).gt("check_out", today).order("id")),
  ]);
  const blocked = new Set(orders.filter(order => BLOCKING_REPAIR.statuses.includes(order.status) && BLOCKING_REPAIR.impacts.includes(order.serviceability_impact ?? "")).map(order => order.room_id));
  const taken = new Set(kept.map(row => row.room_id));
  const leaves = new Map(stays.map(stay => [stay.room_id, stay.check_out]));
  return {
    rooms: rooms.filter(room => room.administratively_active !== false).map(room => { const why = whyRoomNotReady(room, blocked.has(room.id)) ?? (taken.has(room.id) ? "is kept for another booking tonight" : null); return {
      room: room.number, type: room.type, canGiveToAGuestNow: why ? `No, it ${why}` : "Yes", guestInRoom: leaves.has(room.id), guestLeavesOn: leaves.get(room.id) ?? null,
      cleaning: room.housekeeping ?? "not recorded", roomStatus: room.status.replaceAll("_", " "), openRepairs: orders.filter(order => order.room_id === room.id).length,
    }; }),
    note: "canGiveToAGuestNow is the only answer to whether a room can be assigned, sold to a walk-in or used for check-in now. Never say yes when it says no, even if the room is empty with no repair: give its reason. guestInRoom is the only sign that a room is occupied. A dirty room or one waiting for inspection can be empty.",
  };
}

async function operationalSummary() {
  const [inputs, roomCounts, openMaintenance] = await Promise.all([getAnalyticsInputs(), roomStatusCounts(), openRepairCount()]);
  const today = inputs.today;
  const arrivalsToday = inputs.reservations.filter((r) => r.check_in === today && ["confirmed", "checked_in"].includes(r.status)).length;
  const departuresToday = inputs.reservations.filter((r) => r.check_out === today && ["confirmed", "checked_in"].includes(r.status)).length;
  const occupiedNow = roomCounts.occupied ?? 0;
  return { today, roomCounts, occupiedNow, arrivalsToday, departuresToday, openMaintenance };
}

/** Housekeeping sees only its own department's requests, as on its page. */
const requestsFor = ({ role }: AiActor) => guestRequestSummary(role === "housekeeping" ? "housekeeping" : undefined);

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
    periods: periods.map(({ days, revenue, previousRevenue, sources, losses }) => ({ days, revenue, previousRevenue, sources, losses })), note: "Room revenue in Philippine pesos, already recorded. This month is not finished: compare monthToDate only with its own 'Same days last month', and each period only with its own previousRevenue. ADR is the average rate per room sold. RevPAR is revenue per available room." };
}

async function revenueForecast() {
  const outlook = await loadRevenue();
  if (!outlook) throw new Error("The revenue forecast needs the hotel database.");
  return { today: outlook.today, periods: outlook.periods, note: "Philippine pesos. Booked is a fact. Expected is a prediction. When expected is null, HAVEN has too little history: give the booked amount and say that no forecast is available for that period. The forecast accuracy tool holds how close past revenue forecasts were." };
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

/** The rules guests can read too. A failed read is an error here, never the built-in defaults. */
async function hotelRules() {
  const db = database(), [saved, meals] = await Promise.all([
    db.rpc("current_operational_policy_snapshot"),
    hotelBreakfastEnabled() ? db.from("hotel_breakfast_offers").select("mode,price_minor,service_start,service_end,venue,room_types(name)").eq("status", "published").neq("mode", "off").gte("last_day", hotelToday()) : null,
  ]);
  if (saved.error || !saved.data) throw new Error("The hotel rules could not be read.");
  const policy = operationalPolicyFromSnapshot(saved.data);
  return {
    checkIn: publicHotelTime(policy.checkInTime), checkOut: publicHotelTime(policy.checkOutTime), cancellation: publicCancellationSummary(policy),
    guestsCanChangeABookingUntil: `${policy.selfServiceModificationDays} days before check-in`, minimumAgeToBook: policy.minimumBookingAge, validIdRequired: policy.validIdRequired,
    pets: policy.petsAllowed ? "allowed" : "not allowed", smoking: policy.smokingAllowed ? "allowed" : "not allowed", extraChargesArePaid: policy.incidentalsDue,
    breakfast: !meals ? "No breakfast offer is set up in HAVEN." : meals.error ? "could not be read" : meals.data.length ? meals.data.map(meal => ({
      roomType: (meal.room_types as unknown as { name: string } | null)?.name ?? "not given", from: publicHotelTime(meal.service_start), until: publicHotelTime(meal.service_end), place: meal.venue, price: meal.mode === "included" ? "included" : meal.price_minor / 100,
    })) : "No breakfast offer is published now.",
    note: "A booking keeps the rules it was made with. Wi-Fi details and other house rules are not recorded here.",
  };
}

/** What a new booking pays per night, by the rules the booking page uses. */
async function roomPrices() {
  const db = database(), today = hotelToday(), end = shiftDate(today, 7);
  const [types, plans, saved] = await Promise.all([
    db.from("room_types").select("id,name,base_rate").eq("active", true),
    db.from("room_rate_plans").select("id,room_type_id,name,start_date,end_date,days_of_week,nightly_rate,status,decided_at").eq("status", "active").gte("end_date", today),
    db.rpc("current_operational_policy_snapshot"),
  ]);
  if (types.error || plans.error || saved.error || !saved.data) throw new Error("Room prices could not be read.");
  return {
    tonight: today, publishedRoomTypes: types.data.map(type => ({ roomType: type.name, pricePerNight: nightlyRates(type.base_rate, (plans.data as RatePlan[]).filter(plan => plan.room_type_id === type.id), today, end) })),
    note: `Only the room types that guests can book. Names are exact: Garden Twin and Garden Twin Deluxe are different. When the name the person gave is not here, say it is not published and never give the price of another one. Philippine pesos per room for a new booking, before any promo code. ${roomPriceTerms(operationalPolicyFromSnapshot(saved.data), undefined, today).taxes ?? ""}`.trim(),
  };
}

/** Every room type by its exact name, with the ones guests cannot book yet and the rates that wait for a decision. */
async function roomTypes() {
  const db = database();
  const [types, rooms, { rates }] = await Promise.all([
    readAllRows<{ id: string; name: string; base_rate: number | string; active: boolean | null }>(() => db.from("room_types").select("id,name,base_rate,active").order("name")),
    readAllRows<{ type: string; administratively_active: boolean | null }>(() => db.from("rooms").select("type,administratively_active").order("id")),
    loadDecisions(db),
  ]);
  return {
    roomTypes: types.map(type => ({
      exactName: type.name, published: type.active === true, standardRate: Number(type.base_rate), activeRooms: rooms.filter(room => room.type === type.name && room.administratively_active !== false).length,
      ratesWaitingForApproval: rates.filter(rate => rate.roomType === type.name).map(rate => ({ proposedRate: rate.rate, rateNow: rate.now, nights: rate.from ? `${rate.from} to ${rate.to ?? rate.from}` : "standard rate, every night" })),
    })),
    note: "Philippine pesos per night. Use only the entry whose exactName is the full name the person means. Names can start with the same words, such as Garden Twin and Garden Twin Deluxe. Never answer with another entry. A rate of 0 or a type that is not published is unfinished: say to check it before deciding.",
  };
}

/** Counts per department. Staff names stay in Staff & Duty. */
async function staffWorkload() {
  const { departments, unassigned, summary, basisNote } = await getStaffDutySnapshot(supabase);
  return { departments: departments.map(({ name, working, assigned, noActiveWork, total }) => ({ name, working, assigned, noActiveWork, total })), workWithNoStaffAssigned: unassigned.length, summary, note: basisNote };
}

async function systemConnections() {
  const db = database(), since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [connections, security] = await Promise.all([
    loadConnections(db),
    db.from("audit_logs").select("id", { count: "exact", head: true }).gte("created_at", since).or("action.ilike.security_%,action.ilike.auth_%,action.ilike.otp_%"),
  ]);
  if (security.error || security.count === null) throw new Error("System records could not be read.");
  return { ...connections, securityEventsInTheLast7Days: security.count };
}

async function accountSummary() {
  const db = database();
  const [accounts, failedSignInsInTheLast24Hours] = await Promise.all([loadAccounts(db), loadFailedSignIns(db)]);
  return { ...accounts, failedSignInsInTheLast24Hours };
}

async function forecastUpdate() {
  const { failed, at } = await loadForecastRun(database());
  return { lastForecastUpdate: !at ? "none recorded" : { result: failed ? "failed" : "worked", at: hotelTime.format(new Date(at)) } };
}

/** Front Desk's day by room number. No guest names, notes or contact details. */
async function frontDeskDay({ userId }: AiActor) {
  const { today, requests, rides, cash } = await loadDesk(database(), userId);
  if (!today.data) throw new Error("Today's bookings could not be read.");
  const { arrivals, departures, transfers, roomTypes, replaceRooms = [], inHouse = [], now } = today.data;
  return {
    timeNow: now, roomsWithGuestsNow: inHouse.length,
    arrivals: arrivals.map(row => ({ room: row.roomNumber ?? "not assigned", roomType: row.roomType, roomReady: Boolean(row.roomReady), expectedAt: row.expectedArrival ?? "no time given", minutesLate: row.minutesLate, depositStillDue: row.depositDue })),
    departures: departures.map(row => ({ room: row.roomNumber ?? "no room", amountOwed: row.balance, pastCheckout: row.overdue })),
    readyRoomsByType: roomTypes, bookingsThatNeedAnotherRoom: replaceRooms.map(row => ({ blockedRoom: row.roomNumber, arrivesOn: row.checkIn })),
    ridesToday: transfers?.map(trip => ({ time: trip.time, kind: trip.kind, passengers: trip.passengers, driverAssigned: Boolean(trip.driver) })) ?? "could not be read",
    guestRequests: requests.data ?? "could not be read", newRideRequests: rides.data ?? "could not be read",
    cashShift: cash.data ? cash.data.openedOn ? { open: true, openedOn: cash.data.openedOn, openedByThisPerson: cash.data.mine } : { open: false } : "could not be read",
    note: "Amounts are in Philippine pesos. amountOwed is null when it could not be read. Do not treat it as zero. The guest's name is in Bookings.",
  };
}

/** This housekeeper's own work and the work nobody has taken. Written notes and other staff stay out. */
async function cleaningWork({ userId, role }: AiActor) {
  const today = hotelToday();
  const [rows, requests] = await Promise.all([listForRole("housekeeping_tasks", role), listForRole("guest_requests", role)]);
  const groups = careGroups(rows, requests, userId, today);
  const show = (tasks: typeof rows) => ({ count: tasks.length, tasks: tasks.slice(0, 20).map(task => ({ room: task.room_number ?? "hotel area", work: String(task.task_type ?? "cleaning").replaceAll("_", " "), status: task.status, nextGuestArrives: task.next_arrival ?? null, at: task.next_arrival_time ?? null })) });
  return {
    today, mineWithAGuestToday: show(groups.mineArriving), sentBackToClean: show(groups.sentBack), guestRequestsForMe: show(groups.guest), myOtherWork: show(groups.mine),
    noHousekeeperYetWithAGuestToday: show(groups.freeArriving), noHousekeeperYet: show(groups.free), doNotDisturb: show(groups.later),
    finishedTodayByMe: rows.filter(task => task.assigned_user_id === userId && task.status === "completed").length,
  };
}

/** This technician's repairs and the unclaimed ones. The written problem stays in Maintenance. */
async function repairWork({ userId }: AiActor) {
  const home = await loadMaintenanceHome(database(), userId), groups = repairGroups(home.orders);
  const show = (orders: typeof home.orders) => ({ count: orders.length, repairs: orders.slice(0, 20).map(order => ({ place: order.room ?? "hotel facility", kind: order.category, priority: order.priority, status: order.status.replaceAll("_", " "), daysOpen: order.ageDays, guestArrivesToday: order.arrivalToday, guestInRoom: order.occupied, roomCannotBeSold: order.blocksRoom, claimedByThisPerson: order.mine })) });
  return {
    today: home.today, allOpenRepairs: home.total, affectGuestsToday: show(groups.arrivals), urgentNotClaimed: show(groups.urgent), mine: show(groups.mine), onHold: show(groups.waiting), otherNotClaimed: show(groups.free),
    equipmentChecks: home.preventive ? { overdue: home.preventive.overdue.map(row => ({ name: row.name, due: row.dueDate })), dueIn7Days: home.preventive.dueSoon.map(row => ({ name: row.name, due: row.dueDate })) } : "could not be read",
  };
}

export const AI_TOOLS: Record<string, AiTool> = {
  getOperationalSummary: {
    declaration: { name: "getOperationalSummary", description: "Current hotel operational snapshot: room status counts, arrivals and departures today, open maintenance orders.", parameters: noParams },
    allow: canReadStays,
    execute: operationalSummary
  },
  getRoomStatus: {
    declaration: { name: "getRoomStatus", description: "Each room by number right now: whether it can be given to a guest now and why not, whether a guest is in it, its cleaning state, its room status and its open repairs. Use it for any question about one room, and always before you say a room can be used. No guest names.", parameters: noParams },
    allow: canReadStays,
    execute: roomStatus
  },
  getOccupancyForecast: {
    declaration: { name: "getOccupancyForecast", description: "HAVEN's 7-day occupancy forecast: known booked occupancy per night and, where history supports it, predicted final occupancy with data quality.", parameters: noParams },
    allow: forecast("occupancy"),
    execute: occupancyForecast
  },
  getWeekPlan: {
    declaration: { name: "getWeekPlan", description: "HAVEN's plan for the next 7 days, made from all the forecasts this person may see: the busiest night, cleaning, supplies to order and repairs to plan, with the day for each. Also what changed since the last saved forecast and why. Use it to plan the week, to prepare for busy days, or to say what changed in the forecast.", parameters: noParams },
    allow: forecast("plan"),
    execute: ({ role }) => weekPlan(role)
  },
  getLongOutlook: {
    declaration: { name: "getLongOutlook", description: "Occupancy for the next 90 nights: totals per week, the busiest nights, holidays and events with their nights, and how many past bookings did not stay. Use it for anything later than 7 days, next month, or a holiday.", parameters: noParams },
    allow: canViewLongRange,
    execute: longOutlook
  },
  getLastYearComparison: {
    declaration: { name: "getLastYearComparison", description: "Average occupancy of this month and the next two months beside the same dates last year, with the busiest nights last year.", parameters: noParams },
    allow: forecast("seasonal"),
    execute: lastYearComparison
  },
  getRecentActivity: {
    declaration: { name: "getRecentActivity", description: "What happened in the last 12 hours in this person's kind of work: check-ins, check-outs, new bookings, finished cleaning, guest requests and repairs. Use it when someone starts a shift or asks what they missed.", parameters: noParams },
    allow: canReadRecentActivity,
    execute: ({ role }) => recentActivity(role)
  },
  getArrivalsSummary: {
    declaration: { name: "getArrivalsSummary", description: "Expected arrivals for today and tomorrow, aggregated by date and room type. No guest names.", parameters: noParams },
    allow: canReadStays,
    execute: () => arrivalsDepartures("arrivals")
  },
  getDeparturesSummary: {
    declaration: { name: "getDeparturesSummary", description: "Expected departures for today and tomorrow, aggregated by date and room type. No guest names.", parameters: noParams },
    allow: canReadStays,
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
    allow: (role) => canReadStays(role) || role === "housekeeping",
    execute: requestsFor
  },
  getTransportationSummary: {
    declaration: { name: "getTransportationSummary", description: "How many ride requests wait for an answer, by service type. It has no times and no drivers.", parameters: noParams },
    allow: canReadStays,
    execute: transportationSummary
  },
  getNeedsYouToday: {
    declaration: { name: "getNeedsYouToday", description: "The list of what needs this person today, most urgent first. Use it for questions such as what should I do first.", parameters: noParams },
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
  getHotelRules: {
    declaration: { name: "getHotelRules", description: "The hotel's rules: check-in and check-out times, cancellation and deposit refunds, booking changes, minimum age, ID, pets, smoking, and breakfast hours and prices.", parameters: noParams },
    allow: hasAttention,
    execute: hotelRules
  },
  getRoomPrices: {
    declaration: { name: "getRoomPrices", description: "The price per night a new guest pays for each room type, tonight and the next 6 nights.", parameters: noParams },
    allow: canReadStays,
    execute: roomPrices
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
  },
  getAccountSummary: {
    declaration: { name: "getAccountSummary", description: "User accounts by role and state, and failed sign-ins in the last 24 hours. Counts only, no names.", parameters: noParams },
    allow: only("admin"),
    execute: accountSummary
  },
  getForecastUpdate: {
    declaration: { name: "getForecastUpdate", description: "When the last forecast update ran and whether it worked.", parameters: noParams },
    allow: only("admin"),
    execute: forecastUpdate
  },
  getRoomTypes: {
    declaration: { name: "getRoomTypes", description: "Every room type by its exact name, also the ones not published yet: standard rate, published or not, number of active rooms, and rates that wait for approval. Use it for any question about one room type, its rate, its publication or a proposed rate.", parameters: noParams },
    allow: role => role === "owner" || role === "manager",
    execute: roomTypes
  },
  getFrontDeskDay: {
    declaration: { name: "getFrontDeskDay", description: "Front Desk's work for today by room number: arrivals with room readiness and lateness, departures with the amount owed, bookings that need another room, today's rides with time and whether a driver is assigned, guest requests and the cash shift. No guest names.", parameters: noParams },
    allow: only("front_desk"),
    execute: frontDeskDay
  },
  getMyCleaningWork: {
    declaration: { name: "getMyCleaningWork", description: "This housekeeper's cleaning tasks, rooms sent back, guest requests and do-not-disturb rooms, and the tasks nobody has taken, by room number.", parameters: noParams },
    allow: only("housekeeping"),
    execute: cleaningWork
  },
  getMyRepairs: {
    declaration: { name: "getMyRepairs", description: "This technician's repairs, repairs nobody has claimed, repairs that affect guests today, repairs on hold, and equipment checks that are due.", parameters: noParams },
    allow: (role) => role === "maintenance" && canReadMaintenanceHome(role),
    execute: repairWork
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
