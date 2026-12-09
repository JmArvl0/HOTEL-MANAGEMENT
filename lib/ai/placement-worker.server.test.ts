import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  versions: ["v1", "v1"] as string[],
  stored: { kind: "absent" } as Record<string, unknown>,
  selection: { kind: "selected", actionId: "review_arrivals", factIds: ["x"], model: "test" } as Record<string, unknown>,
}));
vi.mock("./placement-context.server", () => ({ buildPlacementFacts: vi.fn(async () => ({ kind: "supported", sourceVersion: state.versions.shift() ?? "v1", facts: [{ id: "x" }], actionIds: ["review_arrivals"], definition: { actions: {} } })) }));
vi.mock("./placement-results.server", () => ({
  readPlacementResult: vi.fn(async () => state.stored),
  classifyPlacementResult: (value: { kind: string; sourceVersion?: string }, version: string) => value.kind === "found" ? value.sourceVersion === version ? "current" : "stale" : value.kind,
  reservePlacementCall: vi.fn(async () => "audit-1"),
  finishPlacementCall: vi.fn(async () => undefined),
  completePlacementWork: vi.fn(async () => true),
  enqueuePlacementWork: vi.fn(async () => true),
  releasePlacementWork: vi.fn(async () => true),
  syncPlacementTargets: vi.fn(async () => true),
  claimPlacementReconciliation: vi.fn(async () => []),
  claimPlacementWork: vi.fn(async () => []),
  ensurePlacementWork: vi.fn(async () => true),
}));
vi.mock("./placement-recommendation.server", () => ({ selectPlacementRecommendation: vi.fn(async () => state.selection) }));

const { runPlacementJob } = await import("./placement-worker.server");
const store = await import("./placement-results.server");
const { selectPlacementRecommendation } = await import("./placement-recommendation.server");
const job = { role: "front_desk" as const, module_name: "Bookings", module_id: "front_desk_bookings", generation: 1 };

beforeEach(() => {
  vi.clearAllMocks(); state.versions = ["v1", "v1"]; state.stored = { kind: "absent" };
  state.selection = { kind: "selected", actionId: "review_arrivals", factIds: ["x"], model: "test" };
});

describe("placement worker", () => {
  it("skips the provider when the saved result is current", async () => {
    state.stored = { kind: "found", sourceVersion: "v1" };
    expect(await runPlacementJob(job)).toBe("unchanged");
    expect(selectPlacementRecommendation).not.toHaveBeenCalled();
    expect(store.reservePlacementCall).not.toHaveBeenCalled();
  });

  it("rejects a late result after the source changes", async () => {
    state.versions = ["v1", "v2"];
    expect(await runPlacementJob(job)).toBe("source_changed");
    expect(store.enqueuePlacementWork).toHaveBeenCalledWith(job.role, job.module_id);
    expect(store.completePlacementWork).not.toHaveBeenCalled();
  });

  it("persists an approved selection", async () => {
    expect(await runPlacementJob(job)).toBe("selected");
    expect(store.completePlacementWork).toHaveBeenCalledWith(job, expect.objectContaining({ outcome: "selected", sourceVersion: "v1", actionId: "review_arrivals", factIds: ["x"] }));
  });
});
