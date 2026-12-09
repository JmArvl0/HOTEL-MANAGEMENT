import { beforeEach, describe, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({
  output: { ok: true, model: "gemini-test", latencyMs: 1, data: { action_id: "review_arrivals", fact_ids: ["front_desk.arrivals_today"], unanswered: false } } as Record<string, unknown>,
}));
vi.mock("./gemini-client", () => ({ generateJson: vi.fn(async () => model.output) }));

const { selectPlacementRecommendation } = await import("./placement-recommendation.server");
const { generateJson } = await import("./gemini-client");

const context = {
  kind: "supported" as const,
  sourceVersion: "v1",
  facts: [{ id: "front_desk.arrivals_today", label: "Arrivals today", display: "3", basis: "FACT" as const, source: "HAVEN reservations", asOf: "now" }],
  actionIds: ["review_arrivals"],
  definition: { actions: { review_arrivals: { action: "Review arrivals", rationale: "Check bookings." } } },
};

beforeEach(() => {
  vi.clearAllMocks();
  model.output = { ok: true, model: "gemini-test", latencyMs: 1, data: { action_id: "review_arrivals", fact_ids: ["front_desk.arrivals_today"], unanswered: false } };
});

describe("background recommendation selection", () => {
  it("selects only approved IDs from current facts", async () => {
    expect(await selectPlacementRecommendation("Bookings", "Booking process guide", context)).toEqual({ kind: "selected", actionId: "review_arrivals", factIds: ["front_desk.arrivals_today"], model: "gemini-test" });
    const prompt = JSON.parse(String(vi.mocked(generateJson).mock.calls[0][0].contents));
    expect(prompt.facts).toEqual([{ id: "front_desk.arrivals_today", label: "Arrivals today", display: "3", basis: "FACT", source: "HAVEN reservations" }]);
  });

  it("rejects an invented action or fact", async () => {
    model.output = { ok: true, model: "gemini-test", data: { action_id: "approve_deposit", fact_ids: ["front_desk.arrivals_today"], unanswered: false } };
    expect((await selectPlacementRecommendation("Bookings", "Booking process guide", context)).kind).toBe("invalid");
    model.output = { ok: true, model: "gemini-test", data: { action_id: "review_arrivals", fact_ids: ["guest.name"], unanswered: false } };
    expect((await selectPlacementRecommendation("Bookings", "Booking process guide", context)).kind).toBe("invalid");
  });

  it("records no action when current facts do not support one", async () => {
    model.output = { ok: true, model: "gemini-test", data: { action_id: "", fact_ids: [], unanswered: true } };
    expect((await selectPlacementRecommendation("Bookings", "Booking process guide", context)).kind).toBe("absent");
  });

  it("does not invent guidance when Gemini is unavailable", async () => {
    model.output = { ok: false, reason: "unavailable", message: "outage" };
    expect((await selectPlacementRecommendation("Bookings", "Booking process guide", context)).kind).toBe("unavailable");
  });
});
