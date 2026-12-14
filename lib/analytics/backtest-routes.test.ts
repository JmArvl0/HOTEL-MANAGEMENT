import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), read: vi.fn(), save: vi.fn(), long: vi.fn(), generate: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: mocks.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/analytics/backtest-data", () => ({ readLatestBacktest: mocks.read, saveBacktest: mocks.save }));
vi.mock("@/lib/analytics/long-range-data", () => ({ loadLongRange: mocks.long }));
vi.mock("@/lib/analytics/runner", () => ({
  generateAndPersistInsights: mocks.generate, generationCoolingDown: async () => false, generateInsights: vi.fn(), markDemoGeneration: vi.fn(), GENERATION_COOLDOWN_MS: 3_600_000
}));

import { GET } from "@/app/api/analytics/backtest/route";
import { GET as getLongRange } from "@/app/api/analytics/long-range/route";
import { GET as runDaily } from "@/app/api/analytics/generate/route";

beforeEach(() => { vi.resetAllMocks(); vi.stubEnv("CRON_SECRET", "unit-test-only"); vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("forecast accuracy route", () => {
  it.each([["manager", 200], ["owner", 200], ["admin", 403], ["front_desk", 403], ["housekeeping", 403], ["maintenance", 403], ["guest", 403]])("answers %s with %i", async (role, status) => {
    mocks.session.mockResolvedValue({ user: { role } });
    mocks.read.mockResolvedValue(null);
    expect((await GET()).status).toBe(status);
    expect(mocks.read).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
  });

  it("refuses signed-out and unfinished sign-ins", async () => {
    for (const session of [null, { user: { role: "owner", otpPending: true } }, { user: { role: "owner", disabled: true } }]) {
      mocks.session.mockResolvedValue(session);
      expect((await GET()).status).toBe(401);
    }
    expect(mocks.read).not.toHaveBeenCalled();
  });
});

describe("longer outlook route", () => {
  const ask = (days: string) => getLongRange(new Request(`http://localhost/api/analytics/long-range?days=${days}`));

  it.each([["manager", 200], ["owner", 200], ["front_desk", 403], ["admin", 403], ["guest", 403]])("answers %s with %i", async (role, status) => {
    mocks.session.mockResolvedValue({ user: { role } });
    mocks.long.mockResolvedValue({ days: [] });
    expect((await ask("30")).status).toBe(status);
  });

  it("offers only 30, 60 and 90 days", async () => {
    mocks.session.mockResolvedValue({ user: { role: "owner" } });
    for (const days of ["7", "30", "60", "90"]) { await ask(days); expect(mocks.long).toHaveBeenLastCalledWith(Number(days)); }
    for (const days of ["", "14", "365", "30.0", "x"]) expect((await ask(days)).status).toBe(400);
    expect(mocks.long).toHaveBeenCalledTimes(4);
  });

  it("refuses signed-out requests", async () => {
    mocks.session.mockResolvedValue(null);
    expect((await ask("30")).status).toBe(401);
  });
});

describe("daily forecast job", () => {
  const run = () => runDaily(new NextRequest("http://localhost/api/analytics/generate", { headers: { authorization: "Bearer unit-test-only" } }));
  beforeEach(() => mocks.generate.mockResolvedValue({ generatedAt: "2026-12-13T18:35:00Z", occupancy: { days: [] }, inventory: { shortageCount: 0 }, maintenance: { elevatedCount: 0 } }));

  it("checks accuracy after the forecast is saved", async () => {
    mocks.save.mockResolvedValue(undefined);
    expect((await (await run()).json()).data).toMatchObject({ persisted: true, backtestSaved: true });
    expect(mocks.generate.mock.invocationCallOrder[0]).toBeLessThan(mocks.save.mock.invocationCallOrder[0]);
  });

  it("still succeeds when the accuracy check fails", async () => {
    mocks.save.mockRejectedValue(new Error("missing table"));
    const response = await run();
    expect(response.status).toBe(200);
    expect((await response.json()).data).toMatchObject({ persisted: true, backtestSaved: false });
  });
});
