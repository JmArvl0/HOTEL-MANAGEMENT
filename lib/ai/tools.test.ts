// The Ask HAVEN tool registry: a fixed list of named read-only tools returning
// aggregated, PII-free payloads. No generic SQL tool exists or can be smuggled in.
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

vi.mock("@/lib/analytics/data", async (load) => ({ ...(await load<typeof import("@/lib/analytics/data")>()) }));

const manager = { userId: "manager-1", role: "manager" } as const;
const { AI_TOOLS, aiToolDeclarations, executeAiTool, openRepairCount } = await import("@/lib/ai/tools");
const { buildBriefInput } = await import("@/lib/ai/brief");
const analytics = await import("@/lib/analytics/data");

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
      "getArrivalsSummary", "getBusinessPerformance", "getCashReview", "getDeparturesSummary", "getForecastAccuracy", "getGuestRequestSummary",
      "getHousekeepingForecast", "getInventoryRiskSummary", "getMaintenanceRiskSummary", "getNeedsYouToday", "getOccupancyForecast", "getOperationalSummary",
      "getRateSuggestions", "getRevenueForecast", "getStaffWorkload", "getSystemConnections", "getTransportationSummary"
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
    expect(names("admin")).toEqual(["getSystemConnections"]);
    expect(names("housekeeping")).not.toEqual(expect.arrayContaining(["getCashReview"]));
    expect(names("guest")).toEqual([]);
    // The model can ask for any name, so running a tool checks the role again.
    await expect(executeAiTool("getBusinessPerformance", manager)).rejects.toThrow(/Unknown AI tool/);
    await expect(executeAiTool("getCashReview", { userId: "h1", role: "housekeeping" })).rejects.toThrow(/Unknown AI tool/);
    await expect(executeAiTool("toString", manager)).rejects.toThrow(/Unknown AI tool/);
  });

  it("refuses unknown tool names", async () => {
    await expect(executeAiTool("dropReservations", manager)).rejects.toThrow(/Unknown AI tool/);
  });
});

describe("tool payloads — aggregated, PII-free", () => {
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
    vi.spyOn(analytics, "getAnalyticsInputs").mockResolvedValue({ today: TODAY, reservations: [], rooms: [], tasks: [], orders: [], inventoryItems: [], movements: [], inspectionRequired: true, databaseMode: "supabase" });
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
