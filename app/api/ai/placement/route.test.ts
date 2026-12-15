import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = vi.hoisted(() => ({
  session: { user: { id: "u1", role: "front_desk", disabled: false } } as { user: { id: string; role: string; disabled: boolean } } | null,
  sourceVersion: "v1",
  result: { kind: "absent" } as Record<string, unknown>,
  contextKind: "supported",
}));

vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => state.session) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/ai/gemini-client", () => ({
  aiConfigured: () => true,
  generateJson: vi.fn(async () => ({ ok: true, model: "gemini-test", latencyMs: 10, data: { answer: "Review the reservation and room readiness in HAVEN.", fact_ids: [] } })),
  geminiModel: () => "gemini-test",
}));
vi.mock("@/lib/ai/audit", () => ({
  aiRateLimitStatus: vi.fn(async () => "allowed"),
  recordAiInteraction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/ai/modules.server", () => ({ getModuleAssistant: () => null }));
vi.mock("@/lib/ai/placement-context.server", () => ({
  buildPlacementFacts: vi.fn(async () => state.contextKind === "supported" ? ({ kind: "supported", sourceVersion: state.sourceVersion, actionIds: ["review_arrivals"],
    facts: [{ id: "front_desk.arrivals_today", label: "Arrivals today", display: "3", basis: "FACT", source: "HAVEN reservations", asOf: "2026-11-29T00:00:00Z" }],
    definition: { actions: { review_arrivals: { action: "Review arrivals", rationale: "Check the booking queue." } } } }) : ({ kind: state.contextKind })),
}));
vi.mock("@/lib/ai/placement-results.server", () => ({
  readPlacementResult: vi.fn(async () => state.result),
  classifyPlacementResult: (result: { kind: string; sourceVersion?: string }, version: string) => result.kind === "found" ? result.sourceVersion === version ? "current" : "stale" : result.kind,
}));

const { GET, POST } = await import("./route");
const { generateJson } = await import("@/lib/ai/gemini-client");
const { aiRateLimitStatus, recordAiInteraction } = await import("@/lib/ai/audit");

const get = (module: string) => new NextRequest(`http://localhost/api/ai/placement?module=${encodeURIComponent(module)}`);
const post = (module: string, question: string) => new NextRequest("http://localhost/api/ai/placement", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ module, question }),
});

beforeEach(() => {
  state.session = { user: { id: "u1", role: "front_desk", disabled: false } };
  state.sourceVersion = "v1";
  state.contextKind = "supported";
  state.result = { kind: "absent" };
  vi.clearAllMocks();
});

describe("live AI placement route", () => {
  it("limits reads across modules to twenty per hour for the signed-in user", async () => {
    vi.mocked(aiRateLimitStatus).mockResolvedValueOnce("limited");
    expect((await GET(get("Bookings"))).status).toBe(429);
    expect(aiRateLimitStatus).toHaveBeenCalledWith("u1", "placement_read", 20, 60);
    expect(generateJson).not.toHaveBeenCalled();
    expect(recordAiInteraction).not.toHaveBeenCalled();
  });

  it("blocks placement reads when usage storage is unavailable", async () => {
    vi.mocked(aiRateLimitStatus).mockResolvedValueOnce("unavailable");
    expect((await GET(get("Bookings"))).status).toBe(503);
  });

  it("withholds results if a read cannot be counted", async () => {
    vi.mocked(recordAiInteraction).mockResolvedValueOnce({ ok: false });
    expect((await GET(get("Bookings"))).status).toBe(503);
  });

  it("returns grounded stored guidance without a Gemini call", async () => {
    state.result = { kind: "found", actionId: "review_arrivals", factIds: ["front_desk.arrivals_today"], sourceVersion: "v1", analyzedAt: "2026-11-29T00:00:00Z", expiresAt: "2026-11-30T00:00:00Z" };
    const body = (await (await GET(get("Bookings"))).json()).data;
    expect(recordAiInteraction).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1", feature: "placement_read" }));
    expect(body.state).toBe("current");
    expect(body.recommendation).toContain("Review arrivals");
    expect(body.factIds).toEqual(["front_desk.arrivals_today"]);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("marks changed guidance stale", async () => {
    state.result = { kind: "found", actionId: "review_arrivals", factIds: ["front_desk.arrivals_today"], sourceVersion: "v1", analyzedAt: "2026-11-29T00:00:00Z", expiresAt: "2026-11-30T00:00:00Z" };
    state.sourceVersion = "v2";
    expect((await (await GET(get("Bookings"))).json()).data.state).toBe("stale");
  });
  it("reports a saved no-action outcome without inventing advice", async () => {
    state.result = { kind: "found", actionId: null, factIds: [], sourceVersion: "v1", analyzedAt: "2026-11-29T00:00:00Z", expiresAt: "2026-11-30T00:00:00Z" };
    const body = (await (await GET(get("Bookings"))).json()).data;
    expect(body.state).toBe("absent");
    expect(body.recommendation).toBeNull();
  });
  it("fails closed when facts or result storage is unavailable", async () => {
    state.contextKind = "unavailable";
    expect((await (await GET(get("Bookings"))).json()).data.state).toBe("unavailable");
    state.contextKind = "supported";
    state.result = { kind: "unavailable" };
    expect((await (await GET(get("Bookings"))).json()).data.state).toBe("unavailable");
    expect(generateJson).not.toHaveBeenCalled();
  });
  it("reads a role-scoped module purpose without a Gemini call", async () => {
    const response = await GET(get("Bookings"));
    expect(response.status).toBe(200);
    expect((await response.json()).data.purpose).toBe("Booking process guide");
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("denies another role's module before any Gemini call", async () => {
    state.session = { user: { id: "u1", role: "housekeeping", disabled: false } };
    expect((await GET(get("Deposit Verification"))).status).toBe(403);
    expect((await POST(post("Deposit Verification", "What is pending?"))).status).toBe(403);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("rejects personal code requests before a Gemini call", async () => {
    const response = await POST(post("Bookings", "Write Python code for my class"));
    expect(response.status).toBe(422);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("fails closed if audited usage storage is unavailable", async () => {
    vi.mocked(aiRateLimitStatus).mockResolvedValueOnce("unavailable");
    const response = await POST(post("Bookings", "How should I prepare this arrival?"));
    expect(response.status).toBe(503);
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("rejects an ungrounded number in a Gemini answer", async () => {
    vi.mocked(generateJson).mockResolvedValueOnce({ ok: true, model: "gemini-test", latencyMs: 10, data: { answer: "There are 99 ready rooms.", fact_ids: [] } });
    const response = await POST(post("Bookings", "How should I prepare this arrival?"));
    expect(response.status).toBe(503);
  });

  it("answers an authorized hotel question only after explicit Ask", async () => {
    const response = await POST(post("Bookings", "How should I prepare this arrival?"));
    expect(response.status).toBe(200);
    expect((await response.json()).data.answer).toContain("reservation");
    expect(generateJson).toHaveBeenCalledTimes(1);
    const prompt = JSON.parse(String(vi.mocked(generateJson).mock.calls[0][0].contents));
    expect(prompt.allowed_modules).toContain("Lost & Found");
    expect(prompt.allowed_modules).not.toContain("Admin Governance");
  });
});
