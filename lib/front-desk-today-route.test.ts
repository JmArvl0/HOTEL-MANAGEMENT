import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as { user: { id: string; role: string } } | null, load: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => state.session) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/front-desk-today", async importOriginal => ({ ...(await importOriginal<typeof import("@/lib/front-desk-today")>()), loadFrontDeskToday: state.load, loadDeskFollowUp: vi.fn(async () => ({ handovers: 1, approvals: [] })) }));

// Kept outside app/api/front-desk: the governance tests scan that folder for role names.
import { GET } from "@/app/api/front-desk/today/route";

describe("GET /api/front-desk/today", () => {
  beforeEach(() => { state.load.mockReset(); state.load.mockResolvedValue({ today: "2026-12-15", arrivals: [] }); });

  it("asks signed-out visitors to sign in", async () => {
    state.session = null;
    expect((await GET()).status).toBe(401);
    expect(state.load).not.toHaveBeenCalled();
  });

  it.each(["owner", "admin", "housekeeping", "maintenance", "accounting", "guest"])("refuses the %s role", async role => {
    state.session = { user: { id: "u1", role } };
    expect((await GET()).status).toBe(403);
    expect(state.load).not.toHaveBeenCalled();
  });

  it.each(["front_desk", "manager"])("returns the list to %s with the caller's role", async role => {
    state.session = { user: { id: "u1", role } };
    const response = await GET();
    expect(response.status).toBe(200);
    const { data } = await response.json();
    expect(data.today).toBe("2026-12-15");
    expect(data.followUp).toEqual(role === "front_desk" ? { handovers: 1, approvals: [] } : undefined);
    expect(state.load).toHaveBeenCalledWith(expect.anything(), role);
  });

  it("hides database errors behind a short message", async () => {
    state.session = { user: { id: "u1", role: "front_desk" } };
    state.load.mockRejectedValue(new Error("relation reservations does not exist"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("relation");
  });
});
