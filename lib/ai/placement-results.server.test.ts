import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  row: null as null | Record<string, unknown>,
  error: null as null | { message: string },
  role: "front_desk",
  module: "Bookings",
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.row, error: state.error }) }) }),
      }),
    }),
  },
}));

const { readPlacementResult, classifyPlacementResult } = await import("./placement-results.server");

beforeEach(() => { state.row = null; state.error = null; });

describe("stored placement guidance", () => {
  it("returns absent when no result exists", async () => {
    expect(await readPlacementResult("front_desk", "Bookings")).toEqual({ kind: "absent" });
  });

  it("fails closed on storage errors", async () => {
    state.error = { message: "offline" };
    expect(await readPlacementResult("front_desk", "Bookings")).toEqual({ kind: "unavailable" });
  });

  it("labels a changed or expired source stale", () => {
    const row = { kind: "found" as const, actionId: "review_arrivals", factIds: ["front_desk.arrivals_today"], sourceVersion: "old", promptVersion: "placement-v1", analyzedAt: "2026-11-29T00:00:00Z", expiresAt: "2026-11-30T00:00:00Z" };
    expect(classifyPlacementResult(row, "new", new Date("2026-11-29T01:00:00Z"))).toBe("stale");
    expect(classifyPlacementResult(row, "old", new Date("2026-12-01T01:00:00Z"))).toBe("stale");
    expect(classifyPlacementResult(row, "old", new Date("2026-11-29T01:00:00Z"))).toBe("current");
    expect(classifyPlacementResult({ ...row, promptVersion: "outdated" }, "old", new Date("2026-11-29T01:00:00Z"))).toBe("stale");
  });
});
