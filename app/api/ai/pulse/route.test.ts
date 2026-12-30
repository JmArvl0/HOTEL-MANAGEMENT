import { beforeEach, expect, it, vi } from "vitest";
import { pulseViews } from "@/lib/ai/pulse";
import { GET } from "./route";

const { guard, allow, execute } = vi.hoisted(() => ({ guard: vi.fn(), allow: vi.fn(), execute: vi.fn() }));
vi.mock("@/lib/manager-route", () => ({ guardManager: guard, managerGuardFailed: (context: unknown) => context instanceof Response }));
vi.mock("@/lib/ai/tools", () => ({
  AI_TOOLS: {
    getOccupancyForecast: { allow, execute },
    getSystemConnections: { allow, execute },
    getBusinessPerformance: { allow, execute },
    getInventoryRiskSummary: { allow, execute },
  },
}));

const read = (chart: string) => GET(new Request("https://haven.test/api/ai/pulse?chart=" + chart));
beforeEach(() => {
  vi.resetAllMocks();
  guard.mockResolvedValue({ role: "front_desk", actorId: "staff-id" });
  allow.mockReturnValue(true);
});

it("offers each role only the charts backed by records they may read", () => {
  expect(pulseViews("owner")).toEqual(["occupancy", "income", "cleaning", "supplies"]);
  expect(pulseViews("manager")).toEqual(["occupancy", "cleaning", "supplies"]);
  expect(pulseViews("front_desk")).toEqual(["occupancy", "supplies"]);
  expect(pulseViews("maintenance")).toEqual(["supplies"]);
  expect(pulseViews("housekeeping")).toEqual(["cleaning", "supplies"]);
  expect(pulseViews("admin")).toEqual(["delivery"]);
  expect(pulseViews("guest")).toEqual([]);
});

it("enforces authentication, the role chart list and the source tool guard before reading records", async () => {
  guard.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect((await read("occupancy")).status).toBe(401);
  expect((await read("income")).status).toBe(403);
  expect((await read("getBusinessPerformance")).status).toBe(403);
  expect((await read("constructor")).status).toBe(403);
  allow.mockReturnValue(false);
  expect((await read("occupancy")).status).toBe(403);
  expect(allow).toHaveBeenCalledWith("front_desk");
  expect(execute).not.toHaveBeenCalled();
});

it("returns a private seven-night chart with no extra tool fields or invented forecasts", async () => {
  execute.mockResolvedValue({ days: Array.from({ length: 8 }, (_, i) => ({
    date: "2026-12-0" + (i + 1), knownOccupancyPct: 22, internal: "private field",
  })) });
  const response = await read("occupancy");
  expect(execute).toHaveBeenCalledWith({ role: "front_desk", userId: "staff-id" });
  expect(response.headers.get("cache-control")).toContain("no-store");
  const body = await response.json();
  expect(body.data.points).toHaveLength(7);
  expect(body.data.points[0].text).toBe("22% booked, no forecast");
  expect(JSON.stringify(body)).not.toContain("private field");
});

it("sums delivery counts without disclosing connection details", async () => {
  guard.mockResolvedValue({ role: "admin", actorId: "admin-id" });
  execute.mockResolvedValue({ connections: [{ name: "private", messages: { failed: 4 } }, { messages: { failed: 3 } }] });
  const body = await (await read("delivery")).json();
  expect(body.data.points).toMatchObject([{ name: "Failed", values: [7] }]);
  expect(JSON.stringify(body)).not.toContain("private");
});

it("distinguishes missing forecast history from read failure", async () => {
  execute.mockResolvedValueOnce({ items: [] }).mockRejectedValueOnce(new Error("internal"));
  expect((await (await read("supplies")).json()).data).toBeNull();
  const failed = await read("supplies");
  expect(failed.status).toBe(503);
  expect(await failed.text()).not.toContain("internal");
});
