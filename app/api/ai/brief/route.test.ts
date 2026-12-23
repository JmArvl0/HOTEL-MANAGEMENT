import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const mocks = vi.hoisted(() => ({ limited: vi.fn(), brief: vi.fn(), generate: vi.fn() }));
vi.mock("@/lib/ai/guard", () => ({
  guardAiSession: async () => ({ userId: "manager-1", role: "manager" }),
  aiGuardFailed: () => false,
}));
vi.mock("@/lib/ai/audit", () => ({ aiRateLimited: mocks.limited, recordAiInteraction: vi.fn() }));
vi.mock("@/lib/ai/gemini-client", () => ({ aiConfigured: () => true, geminiModel: () => "test-model", generateJson: mocks.generate }));
vi.mock("@/lib/ai/brief", () => ({ buildBriefInput: mocks.brief, formatBriefInput: JSON.stringify }));

beforeEach(() => vi.resetAllMocks());

it("limits uncached brief generation even without the refresh parameter", async () => {
  mocks.limited.mockResolvedValue(true);
  const result = await GET(new NextRequest("https://hotel.example.invalid/api/ai/brief"));
  expect(result.status).toBe(429);
  expect(mocks.limited).toHaveBeenCalledWith("manager-1", "brief", 20, 60);
  expect(mocks.brief).not.toHaveBeenCalled();
  expect(mocks.generate).not.toHaveBeenCalled();
});

it("keeps the tighter refresh budget in addition to the hourly cap", async () => {
  mocks.limited.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const result = await GET(new NextRequest("https://hotel.example.invalid/api/ai/brief?refresh=1"));
  expect(result.status).toBe(429);
  expect(mocks.limited.mock.calls).toEqual([["manager-1", "brief", 20, 60], ["manager-1", "brief", 3, 10]]);
  expect(mocks.generate).not.toHaveBeenCalled();
});

it("keeps the time the suggestions were written when it serves them again", async () => {
  mocks.limited.mockResolvedValue(false);
  mocks.brief.mockResolvedValue({});
  mocks.generate.mockResolvedValue({ ok: true, latencyMs: 1, model: "test-model", data: { summary: "Quiet day.", priority_actions: [] } });
  const get = async () => (await GET(new NextRequest("https://hotel.example.invalid/api/ai/brief"))).json();
  const first = await get();
  expect(Date.parse(first.generatedAt)).not.toBeNaN();
  expect(await get()).toMatchObject({ cached: true, generatedAt: first.generatedAt, data: { summary: "Quiet day." } });
  expect(mocks.generate).toHaveBeenCalledTimes(1);
});
