import { describe, expect, it, vi } from "vitest";
import { reportIntervals, summarizePeriod } from "@/lib/analytics/report-period";
import { GET } from "./route";

const source = vi.hoisted(() => ({
  role: "owner", rows: {} as Record<string, unknown[]>, reads: [] as string[],
}));
vi.mock("@/lib/manager-route", () => ({
  managerGuardFailed: (result: unknown) => result instanceof Response,
  guardManager: async (allowed: (role: string) => boolean) => {
    if (!allowed(source.role)) return Response.json({}, { status: 403 });
    return { client: { from(table: string) {
      source.reads.push(table);
      const chain = {
        select: () => chain, eq: () => chain, or: () => chain, gte: () => chain, lt: () => chain, lte: () => chain,
        order: () => chain, returns: () => chain,
        single: () => ({ data: { hotel_timezone: "Asia/Manila" } }),
        range: (start: number, end: number) => ({ data: (source.rows[table] ?? []).slice(start, end + 1) }),
      };
      return chain;
    } } };
  },
}));
vi.mock("@/lib/analytics/evaluation-data", () => ({
  readRecordedOccupancy: async () => new Map([["2025-01-02", { percent: 60 }]]),
  loadForecastEvaluation: async () => ({ rows: [
    ...Array.from({ length: 8 }, () => ({ leadDays: 1, modelVersion: "old", actual: 50, predicted: 40, baseline: 50 })),
    { leadDays: 1, modelVersion: "new", actual: 50, predicted: 60, baseline: 45 },
    { leadDays: 7, modelVersion: "other", actual: 50, predicted: 30, baseline: 45 },
  ] }),
}));

const get = (query: string) => GET(new Request("http://localhost/api/staff/analytical-report?" + query));
const audit = (business_date: string, bookedNights: number, serviceableCapacity: number, roomAccrual: number | null) =>
  ({ business_date, snapshot: { bookedNights, serviceableCapacity, roomAccrual, capacityBasis: "closing_active_inventory" } });

describe("Haven Reports data contract", () => {
  it.each(["front_desk", "accounting", "admin", "guest"])("rejects %s before any report reads", async role => {
    source.role = role;
    source.reads = [];
    expect((await get("")).status).toBe(403);
    expect(source.reads).toEqual([]);
  });

  it("rejects a 91-day period and accepts 90 inclusive days with an equal prior range", async () => {
    source.role = "manager";
    expect((await get("from=2025-01-01&through=2025-04-01")).status).toBe(400);
    const { data } = await (await get("from=2025-01-01&through=2025-03-31")).json();
    expect(data.previous).toEqual({ from: "2024-10-03", through: "2024-12-31" });
    expect(data.previousTrend).toHaveLength(90);
    expect(data.trend).toHaveLength(90);
    expect(reportIntervals(data.trend, 7).at(-1)).toMatchObject({ expected: 6, accrual: null });
  });

  it("keeps closing ratios weighted, hotel-wide receipts independent and inspection dates traceable", async () => {
    source.role = "owner";
    const stay = { id: "a", check_in: "2025-01-01", check_out: "2025-01-03", created_at: "2024-12-31T16:05:00Z",
      status: "confirmed", room_type: "Twin", source: "Direct", nightly_rates: [{ date: "2025-01-01", rate: 120 }] };
    source.rows = {
      hotel_night_audits: [audit("2024-12-31", 0, 10, 0), audit("2025-01-01", 5, 10, 500), audit("2025-01-02", 4, 20, 600)],
      reservations: [stay, { ...stay, id: "b", source: "Agent" }, { ...stay, id: "c", room_type: "King" }],
      payments: [{ operating_date: "2025-01-01", amount: 123 }, { purpose: "refund", amount: 51, verified_at: "2025-01-01T16:01:00Z" }],
      housekeeping_tasks: [{ reservation_id: "old", inspection_status: "passed", inspected_at: "2025-01-01T04:00:00Z",
        stay: { checked_out_at: "2024-12-27T04:00:00Z" } }],
    };
    const { data } = await (await get("from=2025-01-01&through=2025-01-02&roomType=Twin&source=Direct")).json();
    expect(data.previousTrend[0].booked).toBeNull();
    expect(data.previousTrend[1].booked).toBe(0);
    expect(data.current).toMatchObject({ bookedOccupancy: 30, adr: 122.22, revpar: 36.67, accrual: 1100, refunds: 51, collections: 123, actualDays: 1, actual: null });
    expect(reportIntervals(data.trend, 7)[0]).toMatchObject(data.current);
    expect(data.prior).toMatchObject({ bookedOccupancy: null, closedDays: 1 });
    expect(data.booking.count).toBe(1);
    expect(data.byRoomType).toEqual([{ type: "Twin", bookedNights: 2, pricedNights: 1, roomAccrual: null, adr: null }]);
    expect(data.service).toMatchObject({ readyCount: 1, turnaround: 7200 });
    expect(data.forecast).toMatchObject({ observations: 1, model: "new", meanError: null });
    expect(summarizePeriod(data.previousTrend)).toEqual(data.prior);
  });
});
