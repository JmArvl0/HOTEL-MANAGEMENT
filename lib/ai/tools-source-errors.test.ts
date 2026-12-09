import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: { from: () => ({ select: () => ({
  in: async () => ({ data: null, error: new Error("source unavailable") }),
  eq: async () => ({ data: null, error: new Error("source unavailable") }),
}) }) } }));
const { guestRequestSummary, transportationSummary } = await import("./tools");

describe("AI source reads", () => {
  it("does not turn a source outage into zero open requests", async () => {
    await expect(guestRequestSummary()).rejects.toThrow("source unavailable");
  });
  it("does not turn a source outage into zero pending transfers", async () => {
    await expect(transportationSummary()).rejects.toThrow("source unavailable");
  });
});
