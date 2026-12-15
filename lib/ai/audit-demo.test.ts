import { afterEach, expect, it, vi } from "vitest";
import { aiRateLimited, recordAiInteraction } from "./audit";

vi.mock("@/lib/supabase", () => ({ supabase: null }));
afterEach(() => { vi.useRealTimers(); });

it("keeps earlier demo interactions for the entire hourly budget", async () => {
  vi.useFakeTimers();
  const log = () => recordAiInteraction({
    userId: "guest", role: "guest", feature: "guest_concierge", toolCalls: [], status: "ok",
  });
  await log();
  vi.advanceTimersByTime(2 * 60_000);
  await log();
  expect(await aiRateLimited("guest", "guest_concierge", 2, 60)).toBe(true);
  vi.advanceTimersByTime(59 * 60_000);
  expect(await aiRateLimited("guest", "guest_concierge", 2, 60)).toBe(false);
});
