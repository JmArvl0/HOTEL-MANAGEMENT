import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as { user: { id: string; role: string } } | null, load: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => state.session) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/analytics/performance-data", async importOriginal => ({ ...(await importOriginal<typeof import("@/lib/analytics/performance-data")>()), loadBusinessPerformance: state.load }));

import { GET } from "@/app/api/owner/performance/route";

describe("GET /api/owner/performance", () => {
  beforeEach(() => { state.load.mockReset(); state.load.mockResolvedValue({ today: "2026-12-15" }); });

  it("asks signed-out visitors to sign in", async () => {
    state.session = null;
    expect((await GET()).status).toBe(401);
    expect(state.load).not.toHaveBeenCalled();
  });

  it.each(["manager", "admin", "front_desk", "housekeeping", "maintenance", "accounting", "guest"])("refuses the %s role", async role => {
    state.session = { user: { id: "u1", role } };
    expect((await GET()).status).toBe(403);
    expect(state.load).not.toHaveBeenCalled();
  });

  it("returns the figures to the Owner", async () => {
    state.session = { user: { id: "u1", role: "owner" } };
    const response = await GET();
    expect(response.status).toBe(200);
    expect((await response.json()).data.today).toBe("2026-12-15");
  });

  it("hides database errors behind a short message", async () => {
    state.session = { user: { id: "u1", role: "owner" } };
    state.load.mockRejectedValue(new Error("relation reservations does not exist"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("relation");
  });
});
