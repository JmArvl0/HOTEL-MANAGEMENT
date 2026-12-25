import { beforeEach, expect, it, vi } from "vitest";
import type { Role } from "@/lib/types";

const read = vi.hoisted(() => ({ tables: [] as string[], fail: "" }));
const rows: Record<string, Record<string, unknown>[]> = {
  reservations: [{ id: "r1", room_number: "201", status: "confirmed" }],
  housekeeping_tasks: [{ id: "h1", room_number: "203" }],
  guest_requests: [{ id: "g1", department: "housekeeping" }, { id: "g2", department: "front_desk" }],
  maintenance_orders: [{ id: "m1", room_number: "305", category: "air_conditioning", priority: "high", status: "open", issue: "Reported by Maria Santos" }],
};
vi.mock("@/lib/supabase", () => ({ supabase: { from: (table: string) => ({ select: () => ({ gte: () => ({ returns: () => table }) }) }) } }));
vi.mock("@/lib/read-all-rows", () => ({ readAllRows: async (build: () => string) => { const table = build(); read.tables.push(table); if (table === read.fail) throw new Error("down"); return rows[table]; } }));
const { recentActivity, canReadRecentActivity } = await import("./outlook-records");

beforeEach(() => { read.tables = []; read.fail = ""; });

it.each<[Role, string[]]>([
  ["manager", ["guest_requests", "housekeeping_tasks", "maintenance_orders", "reservations"]],
  ["front_desk", ["guest_requests", "housekeeping_tasks", "reservations"]],
  ["housekeeping", ["guest_requests", "housekeeping_tasks"]],
  ["maintenance", ["maintenance_orders"]],
])("reads only the records of %s", async (role, tables) => {
  await recentActivity(role);
  expect([...new Set(read.tables)].sort()).toEqual(tables);
});

it("counts a housekeeper's own requests, and never passes on written text", async () => {
  expect(await recentActivity("housekeeping")).toMatchObject({ guestRequests: { newRequests: 1, finishedRequests: 1 }, cleaning: { finished: { count: 1, rooms: ["203"] } } });
  expect(JSON.stringify(await recentActivity("manager"))).not.toContain("Maria");
});

it("says what could not be read, and is closed to the System Administrator", async () => {
  read.fail = "maintenance_orders";
  expect(await recentActivity("manager")).toMatchObject({ repairs: "could not be read", stays: { newBookings: 1 } });
  expect(canReadRecentActivity("admin")).toBe(false);
});
