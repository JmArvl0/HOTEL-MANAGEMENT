// The Ask HAVEN tool registry: a fixed list of named read-only tools returning
// aggregated, PII-free payloads. No generic SQL tool exists or can be smuggled in.
import { ASK_RECORDS, FOLLOW_UPS, followUps } from "@/lib/ai/ask";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeDb } from "@/lib/fake-supabase";
import { hotelToday } from "@/lib/booking";
import type { Role } from "@/lib/types";
import { shiftDate } from "@/lib/analytics/types";

const fake = vi.hoisted(() => ({ db: {} as FakeDb }));
vi.mock("@/lib/supabase", async () => {
  const { fakeSupabase: make } = await import("@/lib/fake-supabase");
  const client = make(fake.db);
  return { supabase: { ...client, from: (table: string) => {
    const query = client.from(table);
    const emptyFilter = () => {
      if (fake.db[table]?.length) throw new Error(`Add fixture support for this filter on ${table}`);
      return query;
    };
    return Object.assign(query, { or: emptyFilter, not: emptyFilter });
  } } };
});

vi.mock("@/lib/maintenance-home", async (load) => ({ ...(await load<typeof import("@/lib/maintenance-home")>()) }));
vi.mock("@/lib/ai/attention-data", async (load) => ({ ...(await load<typeof import("@/lib/ai/attention-data")>()) }));
vi.mock("@/lib/analytics/data", async (load) => ({ ...(await load<typeof import("@/lib/analytics/data")>()) }));

const manager = { userId: "manager-1", role: "manager" } as const;
const { AI_TOOLS, aiToolDeclarations, executeAiTool, openRepairCount } = await import("@/lib/ai/tools");
const { buildBriefInput } = await import("@/lib/ai/brief");
const analytics = await import("@/lib/analytics/data");
const repairs = await import("@/lib/maintenance-home");
const desk = await import("@/lib/ai/attention-data");

const TODAY = hotelToday();
// A guest PII marker planted in the fixture rows: if any tool output ever
// contains it, the aggregation is leaking guest data to Gemini.
const PII_MARKER = "Juan Delacruz";
const PII_EMAIL = "juan.delacruz@example.com";

function seed(): FakeDb {
  return {
    reservations: [
      { id: "res-1", status: "confirmed", check_in: TODAY, check_out: shiftDate(TODAY, 2), created_at: `${TODAY}T01:00:00Z`, room_type: "Deluxe King", guests: 2, guest_name: PII_MARKER, email: PII_EMAIL },
      { id: "res-2", status: "checked_in", check_in: shiftDate(TODAY, -1), check_out: shiftDate(TODAY, 1), created_at: `${shiftDate(TODAY, -1)}T01:00:00Z`, room_type: "Twin", guests: 1, guest_name: PII_MARKER },
      { id: "res-3", status: "cancelled", check_in: TODAY, check_out: shiftDate(TODAY, 1), created_at: `${TODAY}T02:00:00Z`, room_type: "Twin", guests: 1, guest_name: PII_MARKER }
    ],
    rooms: [
      { id: "room-1", number: "101", status: "occupied", administratively_active: true },
      { id: "room-2", number: "102", status: "available", administratively_active: true },
      { id: "room-3", number: "103", status: "available", administratively_active: false } // retired — never counted
    ],
    housekeeping_tasks: [],
    maintenance_orders: [],
    inventory: [],
    inventory_movements: [],
    hotel_operational_policies: [{ key: "default", housekeeping_inspection_required: true }],
    guest_requests: [
      { department: "housekeeping", status: "open", escalation_status: "normal" },
      { department: "housekeeping", status: "in_progress", escalation_status: "escalated" },
      { department: "maintenance", status: "open", escalation_status: "normal" },
      { department: "front_desk", status: "resolved", escalation_status: "normal" } // not open — excluded
    ],
    transportation_requests: [
      { service_type: "airport_pickup", status: "REQUESTED" },
      { service_type: "airport_pickup", status: "REQUESTED" },
      { service_type: "city_tour", status: "COMPLETED" } // not pending — excluded
    ]
  };
}

beforeEach(() => {
  for (const key of Object.keys(fake.db)) delete (fake.db as Record<string, unknown>)[key];
  Object.assign(fake.db, seed());
});

describe("the registry itself", () => {
  it("is a fixed list of named read-only summary tools", () => {
    expect(Object.keys(AI_TOOLS).sort()).toEqual([
      "getAccountSummary", "getArrivalsSummary", "getBusinessPerformance", "getCashReview", "getDeparturesSummary", "getForecastAccuracy", "getForecastUpdate", "getFrontDeskDay", "getGuestRequestSummary",
      "getHotelRules", "getHousekeepingForecast", "getInventoryRiskSummary", "getLastYearComparison", "getLongOutlook", "getMaintenanceRiskSummary", "getMyCleaningWork", "getMyRepairs", "getNeedsYouToday", "getOccupancyForecast", "getOperationalSummary",
      "getRateSuggestions", "getRecentActivity", "getRevenueForecast", "getRoomPrices", "getRoomStatus", "getRoomTypes", "getStaffWorkload", "getSystemConnections", "getTransportationSummary", "getWeekPlan"
    ]);
  });

  it("exposes no generic SQL or arbitrary query capability", () => {
    const serialized = JSON.stringify(aiToolDeclarations("manager"));
    expect(serialized).not.toMatch(/sql|select \*|arbitrary|freeform/i);
    for (const declaration of aiToolDeclarations("manager")) {
      expect(declaration.parameters).toEqual({ type: "OBJECT", properties: {} }); // every tool takes zero parameters — nothing injectable
    }
  });

  it("gives each role only the tools for its own pages", async () => {
    const names = (role: Role) => aiToolDeclarations(role).map((tool) => tool.name);
    expect(names("owner")).toEqual(expect.arrayContaining(["getBusinessPerformance", "getCashReview", "getSystemConnections", "getRevenueForecast"]));
    expect(names("owner")).not.toContain("getStaffWorkload");
    expect(names("manager")).toEqual(expect.arrayContaining(["getStaffWorkload", "getCashReview", "getRevenueForecast"]));
    expect(names("manager")).not.toContain("getBusinessPerformance");
    expect(names("manager")).not.toContain("getSystemConnections");
    // Exact lists, so a new tool never reaches a role by accident.
    expect(names("front_desk").sort()).toEqual(["getArrivalsSummary", "getDeparturesSummary", "getFrontDeskDay", "getGuestRequestSummary", "getHotelRules", "getInventoryRiskSummary", "getNeedsYouToday", "getOccupancyForecast", "getOperationalSummary", "getRecentActivity", "getRoomPrices", "getRoomStatus", "getTransportationSummary", "getWeekPlan"]);
    expect(names("housekeeping").sort()).toEqual(["getGuestRequestSummary", "getHotelRules", "getHousekeepingForecast", "getInventoryRiskSummary", "getMyCleaningWork", "getNeedsYouToday", "getRecentActivity", "getWeekPlan"]);
    expect(names("maintenance").sort()).toEqual(["getHotelRules", "getInventoryRiskSummary", "getMaintenanceRiskSummary", "getMyRepairs", "getNeedsYouToday", "getRecentActivity", "getWeekPlan"]);
    expect(names("admin").sort()).toEqual(["getAccountSummary", "getForecastUpdate", "getHotelRules", "getNeedsYouToday", "getSystemConnections"]);
    expect(names("accounting")).toEqual([]);
    expect(names("guest")).toEqual([]);
    // The model can ask for any name, so running a tool checks the role again.
    await expect(executeAiTool("getBusinessPerformance", manager)).rejects.toThrow(/Unknown AI tool/);
    await expect(executeAiTool("getCashReview", { userId: "h1", role: "housekeeping" })).rejects.toThrow(/Unknown AI tool/);
    const outside: [Role, string[]][] = [
      ["front_desk", ["getCashReview", "getRevenueForecast", "getRateSuggestions", "getBusinessPerformance", "getStaffWorkload", "getSystemConnections", "getAccountSummary", "getMyRepairs", "getLongOutlook", "getLastYearComparison", "getRoomTypes"]],
      ["housekeeping", ["getRoomPrices", "getFrontDeskDay", "getArrivalsSummary", "getCashReview", "getRevenueForecast", "getMyRepairs", "getSystemConnections"]],
      ["maintenance", ["getFrontDeskDay", "getGuestRequestSummary", "getOccupancyForecast", "getCashReview", "getMyCleaningWork", "getSystemConnections"]],
      ["admin", ["getFrontDeskDay", "getCashReview", "getRevenueForecast", "getOccupancyForecast", "getGuestRequestSummary", "getWeekPlan", "getRecentActivity"]],
    ];
    for (const [role, tools] of outside) for (const tool of tools) await expect(executeAiTool(tool, { userId: "x", role }), `${role} ${tool}`).rejects.toThrow(/Unknown AI tool/);
    await expect(executeAiTool("toString", manager)).rejects.toThrow(/Unknown AI tool/);
  });

  it("suggests a next question only to a role that can get its answer", () => {
    for (const { ask, after, reads, roles } of FOLLOW_UPS) {
      for (const name of [...after, reads]) expect(Object.keys(AI_TOOLS), name).toContain(name);
      for (const role of roles) expect(AI_TOOLS[reads].allow(role), `${role}: ${ask}`).toBe(true);
    }
    expect(followUps("housekeeping", ["getWeekPlan"])).toEqual(["Which supplies will run short?"]);
    expect(followUps("owner", [])).toEqual([]);
  });

  it("refuses unknown tool names", async () => {
    await expect(executeAiTool("dropReservations", manager)).rejects.toThrow(/Unknown AI tool/);
  });
});

describe("tool payloads — aggregated, PII-free", () => {
  it("gives Housekeeping its own requests only", async () => {
    expect(await executeAiTool("getGuestRequestSummary", { userId: "h1", role: "housekeeping" })).toEqual({ open: 2, byDepartment: { housekeeping: 2 }, escalated: 1 });
  });
  it("gives a technician their own and unclaimed repairs, without the written problem", async () => {
    vi.spyOn(repairs, "loadMaintenanceHome").mockResolvedValueOnce({ today: TODAY, total: 2, preventive: null, repeats: [], orders: [
      { id: "m1", room: "201", issue: `Reported by ${PII_MARKER}`, category: "Plumbing", priority: "high", status: "in_progress", ageDays: 2, arrivalToday: false, occupied: true, blocksRoom: false, mine: true, unassigned: false },
      { id: "m2", room: "999", issue: "Not theirs", category: "Door", priority: "high", status: "in_progress", ageDays: 2, arrivalToday: false, occupied: true, blocksRoom: false, mine: false, unassigned: false },
    ] } as unknown as import("@/lib/maintenance-home").MaintenanceHome);
    const output = await executeAiTool("getMyRepairs", { userId: "t1", role: "maintenance" });
    expect(output).toMatchObject({ allOpenRepairs: 2, mine: { count: 1, repairs: [{ place: "201", kind: "Plumbing", claimedByThisPerson: true }] } });
    expect(JSON.stringify(output)).not.toMatch(new RegExp(`${PII_MARKER}|999`));
  });
  it("gives Front Desk its day by room number, without guest names", async () => {
    vi.spyOn(desk, "loadDesk").mockResolvedValueOnce({ requests: { data: null, at: null }, rides: { data: 1, at: TODAY }, cash: { data: { openedOn: null, mine: false }, at: TODAY }, today: { at: TODAY, data: {
      today: TODAY, now: "09:00", money: true, roomTypes: [], replaceRooms: [], followUp: { handovers: 0, approvals: [] }, inHouse: [],
      arrivals: [{ id: "a", reference: "HVN-1", guestName: PII_MARKER, roomType: "Deluxe", roomNumber: null, hasRoom: false, roomReady: false, expectedArrival: "14:00", minutesLate: 0, balance: 0, depositDue: true, flags: [{ type: "vip", instructions: PII_MARKER }], notes: PII_EMAIL, requests: [] }],
      departures: [{ id: "d", reference: "HVN-2", guestName: PII_MARKER, roomNumber: "305", balance: 900, overdue: false }],
      transfers: [{ id: "t", reservationId: "a", guestName: PII_MARKER, kind: "pickup", time: "10:00", from: "Airport", to: "Hotel", passengers: 1, status: "ASSIGNED", driver: "Ben" }],
    } } });
    const output = await executeAiTool("getFrontDeskDay", { userId: "f1", role: "front_desk" });
    expect(output).toMatchObject({ arrivals: [{ room: "not assigned", depositStillDue: true }], departures: [{ room: "305", amountOwed: 900 }], guestRequests: "could not be read", cashShift: { open: false } });
    expect(JSON.stringify(output)).not.toMatch(new RegExp(`${PII_MARKER}|${PII_EMAIL}|HVN-|Ben`));
  });
  it("getArrivalsSummary counts by date and room type, never by guest", async () => {
    const output = await executeAiTool("getArrivalsSummary", manager);
    expect(output).toMatchObject({ totalTodayAndTomorrow: 1 }); // cancelled row excluded
    expect(JSON.stringify(output)).not.toContain(PII_MARKER);
    expect(JSON.stringify(output)).not.toContain(PII_EMAIL);
  });

  it("getOperationalSummary reports room counts with retired rooms excluded", async () => {
    const output = await executeAiTool("getOperationalSummary", manager);
    expect(output).toMatchObject({ occupiedNow: 1, arrivalsToday: 1, openMaintenance: 0 });
    expect(JSON.stringify(output)).not.toContain(PII_MARKER);
  });

  it("counts open repairs by one rule in the summary and the brief", async () => {
    // Every status the database allows. Fixed, closed and cancelled work is not open.
    const statuses = ["open", "assigned", "in_progress", "waiting_parts", "deferred", "resolved", "completed", "cancelled"];
    const orders = statuses.map((status, index) => ({ id: `order-${index}`, status }));
    fake.db.maintenance_orders = orders;
    expect(await openRepairCount()).toBe(5);
    // The analytics read uses a filter this fake cannot apply, so give it no history.
    vi.spyOn(analytics, "getAnalyticsInputs").mockResolvedValue({ today: TODAY, reservations: [], rooms: [], tasks: [], orders: [], inventoryItems: [], movements: [], databaseMode: "supabase" });
    expect(await executeAiTool("getOperationalSummary", manager)).toMatchObject({ openMaintenance: 5 });
    expect((await buildBriefInput()).operational.openMaintenanceOrders).toBe(5);
    vi.restoreAllMocks();
  });

  it("getGuestRequestSummary aggregates open requests by department and escalation", async () => {
    const output = await executeAiTool("getGuestRequestSummary", manager);
    expect(output).toMatchObject({ open: 3, escalated: 1 });
    expect(JSON.stringify(output)).not.toContain(PII_MARKER);
  });

  it("getTransportationSummary aggregates pending requests by service type", async () => {
    const output = await executeAiTool("getTransportationSummary", manager);
    expect(output).toMatchObject({ pending: 2 });
  });

  it("getOccupancyForecast returns HAVEN's own forecast structure with honest quality labels", async () => {
    const output = (await executeAiTool("getOccupancyForecast", manager)) as { days: { date: string; knownOccupied: number; dataQuality: string }[]; method: string };
    expect(output.days).toHaveLength(8);
    expect(output.days[0].knownOccupied).toBe(2); // confirmed + checked_in cover tonight
    expect(output.method).toContain("average net pickup");
    expect(JSON.stringify(output)).not.toContain(PII_MARKER);
  });
});

describe("hotel rules and prices", () => {
  const desk1 = { userId: "f1", role: "front_desk" } as const;
  const rules = async (result: unknown) => { const { supabase } = await import("@/lib/supabase"); Object.assign(supabase!, { rpc: async () => result }); };
  it("reads the saved rules, and fails instead of giving the built-in ones", async () => {
    await rules({ data: { checkInTime: "14:00", checkOutTime: "11:30", petsAllowed: true, cancellationFullRefundDays: 10 }, error: null });
    const read = JSON.stringify(await executeAiTool("getHotelRules", desk1)).replace(/\u202f/g, " ").toLowerCase();
    for (const fact of ["2:00 pm", "11:30 am", '"pets":"allowed"', "cancel 10 or more"]) expect(read).toContain(fact);
    await rules({ data: null, error: { message: "down" } });
    await expect(executeAiTool("getHotelRules", desk1)).rejects.toThrow(/could not be read/);
    await expect(executeAiTool("getRoomPrices", desk1)).rejects.toThrow(/could not be read/);
  });
  it("prices tonight by the approved rate, not a pending one", async () => {
    await rules({ data: {}, error: null });
    const plan = { room_type_id: "d", start_date: TODAY, end_date: TODAY, days_of_week: 127, name: "x" };
    Object.assign(fake.db, { room_types: [{ id: "d", name: "Deluxe", base_rate: 4800, active: true }], room_rate_plans: [{ ...plan, id: "p1", status: "active", nightly_rate: 5300 }, { ...plan, id: "p2", status: "pending", nightly_rate: 9000 }] });
    const { publishedRoomTypes } = await executeAiTool("getRoomPrices", desk1) as { publishedRoomTypes: { pricePerNight: { rate: number }[] }[] };
    expect(publishedRoomTypes[0].pricePerNight.map(night => night.rate)).toEqual([5300, 4800, 4800, 4800, 4800, 4800, 4800]);
  });
});

describe("one room and the last forecast update", () => {
  it("says a room waiting for inspection, blocked or kept for a booking cannot be given to a guest", async () => {
    const room = (id: string, change = {}) => ({ id, number: id, type: "Twin", status: "available", housekeeping: "clean", administratively_active: true, ...change });
    Object.assign(fake.db, {
      rooms: [room("101", { housekeeping: "inspection" }), room("102"), room("103"), room("104")], reservations: [],
      maintenance_orders: [{ id: "o1", room_id: "103", status: "open", serviceability_impact: "blocked" }, { id: "o2", room_id: "102", status: "open", serviceability_impact: "none" }],
      reservation_room_assignments: [{ id: "a1", room_id: "104", status: "active", check_in: TODAY, check_out: shiftDate(TODAY, 1) }, { id: "a2", room_id: "102", status: "active", check_in: shiftDate(TODAY, 1), check_out: shiftDate(TODAY, 2) }],
    });
    const { rooms } = await executeAiTool("getRoomStatus", manager) as { rooms: { canGiveToAGuestNow: string }[] };
    expect(rooms.map(row => row.canGiveToAGuestNow)).toEqual(["No, it is waiting for inspection", "Yes", "No, it is blocked by a repair", "No, it is kept for another booking tonight"]);
  });
  it("keeps two room types with a similar name apart", async () => {
    vi.spyOn(desk, "loadDecisions").mockResolvedValue({ promos: 0, rules: 0, rates: [{ id: "p", roomType: "Garden Twin Deluxe", rate: 0, now: 0, from: null, to: null, reason: "private words", published: false }] });
    Object.assign(fake.db, { room_types: [{ id: "a", name: "Garden Twin", base_rate: "5800", active: true }, { id: "b", name: "Garden Twin Deluxe", base_rate: 0, active: false }], rooms: [{ id: "1", type: "Garden Twin", administratively_active: true }, { id: "2", type: "Garden Twin", administratively_active: false }] });
    const result = await executeAiTool("getRoomTypes", { userId: "o", role: "owner" }) as { roomTypes: unknown[] };
    expect(result.roomTypes).toEqual([
      { exactName: "Garden Twin", published: true, standardRate: 5800, activeRooms: 1, ratesWaitingForApproval: [] },
      { exactName: "Garden Twin Deluxe", published: false, standardRate: 0, activeRooms: 0, ratesWaitingForApproval: [{ proposedRate: 0, rateNow: 0, nights: "standard rate, every night" }] },
    ]);
    expect(JSON.stringify(result)).not.toContain("private words");
    vi.restoreAllMocks();
  });
  it("opens System Health for the forecast update", () => { expect(ASK_RECORDS.getForecastUpdate.admin).toBe("system"); });
  it("calls a room occupied only when a guest is checked in", async () => {
    Object.assign(fake.db, {
      rooms: [{ id: "room-1", number: "101", type: "Twin", status: "occupied", housekeeping: "clean", administratively_active: true }, { id: "room-2", number: "102", type: "Twin", status: "available", housekeeping: "dirty", administratively_active: true }, { id: "room-3", number: "103", status: "available", administratively_active: false }],
      reservations: [{ id: "r1", room_id: "room-1", status: "checked_in", check_out: TODAY, guest_name: PII_MARKER }, { id: "r2", room_id: "room-2", status: "confirmed", check_out: TODAY, guest_name: PII_MARKER }],
      maintenance_orders: [{ id: "o1", room_id: "room-2", status: "open" }, { id: "o2", room_id: "room-2", status: "closed" }],
    });
    const result = await executeAiTool("getRoomStatus", manager) as { rooms: unknown[] };
    expect(result.rooms).toEqual([
      { room: "101", type: "Twin", canGiveToAGuestNow: "No, it has a guest in it now", guestInRoom: true, guestLeavesOn: TODAY, cleaning: "clean", roomStatus: "occupied", openRepairs: 0 },
      { room: "102", type: "Twin", canGiveToAGuestNow: "No, it is not clean yet", guestInRoom: false, guestLeavesOn: null, cleaning: "dirty", roomStatus: "available", openRepairs: 1 },
    ]);
    expect(JSON.stringify(result)).not.toContain(PII_MARKER);
  });
  it("says in one word whether the forecast update worked", async () => {
    const run = vi.spyOn(desk, "loadForecastRun"), read = async () => (await executeAiTool("getForecastUpdate", { userId: "a", role: "admin" }) as { lastForecastUpdate: unknown }).lastForecastUpdate;
    run.mockResolvedValue({ failed: false, at: "2026-12-25T10:00:00Z" });
    expect(await read()).toMatchObject({ result: "worked", at: expect.stringContaining("Dec 25, 2026") });
    run.mockResolvedValue({ failed: true, at: "2026-12-25T10:00:00Z" });
    expect(await read()).toMatchObject({ result: "failed" });
    run.mockResolvedValue({ failed: false, at: null });
    expect(await read()).toBe("none recorded");
    vi.restoreAllMocks();
  });
});
