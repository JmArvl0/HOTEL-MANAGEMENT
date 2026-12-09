import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const run = vi.hoisted(() => vi.fn(async () => ({ ok: true, outcomes: ["selected"] })));
vi.mock("@/lib/ai/placement-worker.server", () => ({ runRecommendationWorker: run }));
const { GET } = await import("./route");

beforeEach(() => { vi.clearAllMocks(); process.env.CRON_SECRET = "test-cron-secret"; });

describe("recommendation worker route", () => {
  it("denies requests without the scheduler secret", async () => {
    expect((await GET(new NextRequest("http://localhost/api/ai/recommendations/worker"))).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });
  it("runs bounded background work for the scheduler", async () => {
    const request = new NextRequest("http://localhost/api/ai/recommendations/worker", { headers: { authorization: "Bearer test-cron-secret" } });
    expect((await GET(request)).status).toBe(200);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
