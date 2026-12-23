import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), generate: vi.fn(), audit: vi.fn(), backtest: vi.fn(), pricing: vi.fn(), revenue: vi.fn(), events: vi.fn(), evaluation: vi.fn() }));
vi.mock("@/lib/ai/guard", () => ({ guardAiSession: mocks.guard, aiGuardFailed: () => false }));
vi.mock("@/lib/ai/gemini-client", () => ({ aiConfigured: () => true, generateJson: mocks.generate, geminiModel: () => "test-model" }));
vi.mock("@/lib/ai/audit", () => ({ aiRateLimited: async () => false, recordAiInteraction: mocks.audit }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/analytics/backtest-data", () => ({ readLatestBacktest: mocks.backtest }));
vi.mock("@/lib/analytics/pricing-service", () => ({ getPricingRecommendations: mocks.pricing }));
vi.mock("@/lib/analytics/revenue-data", () => ({ loadRevenue: mocks.revenue }));
vi.mock("@/lib/analytics/events-data", () => ({ readHotelEvents: mocks.events }));
vi.mock("@/lib/analytics/evaluation-data", () => ({ evaluationRange: () => ({ from: "2026-12-01", through: "2026-12-22" }), loadForecastEvaluation: mocks.evaluation }));
vi.mock("@/lib/analytics/seasonal-data", () => ({ loadSeasonalOccupancy: async (range: { from: string }) => ({ activeRooms: 36, summary: { baselinePercent: 61.234, periodOccupancy: null }, days: [{ date: range.from, reference: { percent: 61.234 }, bookedPercent: 10, projectedPercent: null }] }) }));
vi.mock("@/lib/analytics/data", () => ({ getAnalyticsInputs: async () => ({
  today: "2026-12-23", reservations: [], tasks: [], inspectionRequired: true, inventoryItems: [], movements: [], orders: [], assets: [], pickupHistory: [], eventPickup: {},
  rooms: [{ id: "a", number: "101", status: "available" }, { id: "b", number: "102", status: "available" }]
}) }));

import { POST } from "@/app/api/ai/explain/route";

const ask = (body: unknown) => POST(new NextRequest("http://localhost/api/ai/explain", { method: "POST", body: JSON.stringify(body) }));
const draft = (explanation: string) => ({ ok: true, model: "test-model", latencyMs: 1, data: { explanation, key_factors: ["Bookings"], data_quality_note: "Limited history." } });
const sent = () => String(mocks.generate.mock.calls[0][0].contents);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.guard.mockResolvedValue({ userId: "u", role: "owner" });
  mocks.generate.mockResolvedValue(draft("Bookings are steady."));
  mocks.events.mockResolvedValue({ events: [{ id: "e", name: "Christmas Day", type: "national_holiday", startDate: "2026-12-25", endDate: "2026-12-25", confirmed: true, note: null }], unavailable: false });
  mocks.evaluation.mockResolvedValue({ rows: [] });
  mocks.backtest.mockResolvedValue({ nightsChecked: 90, scores: [{ key: "week", meanError: 6.4 }], revenue: [{ key: "revenue-7", days: 7, errorPercent: 9.1 }] });
  mocks.pricing.mockResolvedValue({ confidence: { level: "medium", basis: "Saved" }, learning: [], recommendations: [{ roomTypeId: "d", roomTypeName: "Deluxe", targetDate: "2026-12-26", sellingRate: 4800, recommendedRate: 5300, percentageChange: 10.4, floorRate: 4000, ceilingRate: 6000, reasoning: "Busy." }] });
  mocks.revenue.mockResolvedValue({ periods: [{ days: 7, expected: { revenue: 250000 } }, { days: 30, expected: null }] });
});

describe("explaining a forecast", () => {
  it.each(["occupancy", "rates", "revenue", "housekeeping", "inventory", "maintenance", "seasonal", "evaluation"])("covers the %s view", async type => {
    const response = await ask({ type });
    // This hotel has no supplies, so there is nothing to explain for them.
    expect(response.status).toBe(type === "inventory" ? 409 : 200);
  });

  it("tells Gemini about the holiday, its effect and past accuracy", async () => {
    await ask({ type: "occupancy", focus: "2026-12-25" });
    expect(sent()).toContain("Christmas Day");
    expect(sent()).toContain("not enough similar past nights");
    expect(sent()).toContain("6.4");
  });

  it("sends only the chosen rate and period", async () => {
    await ask({ type: "revenue", focus: "7" });
    expect(sent()).toContain("250000");
    expect(sent()).toContain("9.1");
    expect((await ask({ type: "rates", focus: "d:2026-12-27" })).status).toBe(409);
    expect((await ask({ type: "revenue", focus: "8" })).status).toBe(409);
  });

  it.each(["month", "month|2027-01|2027|calendar", "month|2027-01|2026|other", "date||2026|calendar"])("refuses the seasonal filter %s", async focus => {
    expect((await ask({ type: "seasonal", focus })).status).toBe(409);
    expect(mocks.generate).not.toHaveBeenCalled();
  });

  it("refuses a view the role cannot open, and unknown views", async () => {
    mocks.guard.mockResolvedValue({ userId: "u", role: "housekeeping" });
    expect((await ask({ type: "revenue" })).status).toBe(403);
    expect((await ask({ type: "toString" })).status).toBe(400);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});

describe("checking the numbers", () => {
  it("asks once more when a number is not in the forecast, then shows the corrected text", async () => {
    mocks.generate.mockResolvedValueOnce(draft("Expect 97% occupancy.")).mockResolvedValueOnce(draft("The rate would rise to ₱5,300."));
    const body = await (await ask({ type: "rates" })).json();
    expect(body.data.explanation).toContain("5,300");
    expect(String(mocks.generate.mock.calls[1][0].contents)).toContain("not in the input: 97");
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ status: "ok" }));
  });

  it("shows nothing when the numbers are still wrong", async () => {
    mocks.generate.mockResolvedValue(draft("Expect 97% occupancy."));
    const body = await (await ask({ type: "rates" })).json();
    expect(body).toMatchObject({ data: null, message: expect.stringContaining("could not confirm the numbers") });
    expect(mocks.generate).toHaveBeenCalledTimes(2);
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ status: "invalid" }));
  });
});
