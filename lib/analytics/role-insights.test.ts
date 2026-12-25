import { expect, it, vi } from "vitest";
import type { Role } from "@/lib/types";
import type { AnalyticsInputs } from "./data";

const events = vi.hoisted(() => ({ read: vi.fn(async () => ({ events: [], unavailable: false })) }));
vi.mock("@/lib/supabase", () => ({ supabase: null }));
vi.mock("./events-data", () => ({ readHotelEvents: events.read }));
const { insightsForRole, weekPlanForRole } = await import("./role-insights");

const today = "2026-12-21";
const input = {
  today, pickupHistory: [], tasks: [], orders: [], assets: [], movements: [],
  rooms: [{ id: "r1", number: "201", status: "available" }, { id: "r2", number: "202", status: "available" }],
  reservations: [{ id: "b1", status: "confirmed", check_in: today, check_out: "2026-12-23", created_at: "2026-12-01T00:00:00Z", room_id: "r1" }],
  inventoryItems: [{ id: "i1", name: "Bath towels", category: "linen", unit: "pcs", quantity: 1, reorder_level: 10 }],
} as unknown as AnalyticsInputs;
const planFor = async (role: Role) => weekPlanForRole(role, input, await insightsForRole(role, input));

it("builds the plan only from forecasts the role may read", async () => {
  const views = async (role: Role) => [...new Set((await planFor(role)).steps.map(step => step.view))].sort();
  expect(await views("manager")).toContain("occupancy");
  expect(await views("manager")).toContain("housekeeping");
  expect(await views("front_desk")).not.toContain("housekeeping");
  expect(await views("housekeeping")).not.toContain("occupancy");
  expect(await views("maintenance")).not.toContain("occupancy");
  expect(await views("maintenance")).not.toContain("housekeeping");
  expect(await views("admin")).toEqual([]);
});

it("keeps rates and the holiday list with the people who plan them", async () => {
  events.read.mockClear();
  expect((await planFor("front_desk")).steps.some(step => step.view === "rates")).toBe(false);
  expect(events.read).not.toHaveBeenCalled();
  await planFor("manager");
  expect(events.read).toHaveBeenCalledTimes(1);
});

it("still plans when the holiday list cannot be read, and shows Front Desk seven nights", async () => {
  events.read.mockRejectedValueOnce(new Error("down"));
  expect((await planFor("manager")).steps.length).toBeGreaterThan(0);
  expect((await insightsForRole("front_desk", input)).occupancy.days).toHaveLength(7);
});
