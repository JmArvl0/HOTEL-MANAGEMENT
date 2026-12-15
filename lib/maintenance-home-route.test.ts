import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ session: null as { user: { id: string; role: string } } | null, load: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => state.session) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/maintenance-home", async importOriginal => ({ ...(await importOriginal<typeof import("@/lib/maintenance-home")>()), loadMaintenanceHome: state.load }));

// Kept outside app/api/maintenance: the governance tests scan that folder for role names.
import { GET } from "@/app/api/maintenance/home/route";

describe("GET /api/maintenance/home", () => {
  beforeEach(() => { state.load.mockReset(); state.load.mockResolvedValue({ today: "2026-12-15" }); });

  it("asks signed-out visitors to sign in", async () => {
    state.session = null;
    expect((await GET()).status).toBe(401);
  });

  it.each(["owner", "admin", "front_desk", "housekeeping", "accounting", "guest"])("refuses the %s role", async role => {
    state.session = { user: { id: "u1", role } };
    expect((await GET()).status).toBe(403);
    expect(state.load).not.toHaveBeenCalled();
  });

  it.each(["maintenance", "manager"])("returns the overview to %s for the caller", async role => {
    state.session = { user: { id: "u7", role } };
    const response = await GET();
    expect(response.status).toBe(200);
    expect(state.load).toHaveBeenCalledWith(expect.anything(), "u7");
  });

  it("hides database errors behind a short message", async () => {
    state.session = { user: { id: "u1", role: "maintenance" } };
    state.load.mockRejectedValue(new Error("relation maintenance_orders does not exist"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("relation");
  });
});
