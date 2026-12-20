import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as { user: { id: string; role: string } } | null, load: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => state.session) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/manager-outlook", async importOriginal => ({ ...(await importOriginal<typeof import("@/lib/manager-outlook")>()), loadManagerOutlook: state.load }));

import { GET } from "@/app/api/manager/outlook/route";

describe("GET /api/manager/outlook", () => {
  beforeEach(() => { state.load.mockReset(); state.load.mockResolvedValue({ today: "2026-12-19" }); });

  it("asks signed-out visitors to sign in", async () => {
    state.session = null;
    expect((await GET()).status).toBe(401);
  });

  it.each(["owner", "admin", "front_desk", "housekeeping", "maintenance", "guest"])("refuses the %s role", async role => {
    state.session = { user: { id: "u1", role } };
    expect((await GET()).status).toBe(403);
    expect(state.load).not.toHaveBeenCalled();
  });

  it("returns the week ahead to a Manager", async () => {
    state.session = { user: { id: "u7", role: "manager" } };
    const response = await GET();
    expect(response.status).toBe(200);
    expect((await response.json()).data).toEqual({ today: "2026-12-19" });
  });

  it("hides database errors behind a short message", async () => {
    state.session = { user: { id: "u7", role: "manager" } };
    state.load.mockRejectedValue(new Error("relation staff_roster does not exist"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("relation");
  });
});
