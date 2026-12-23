import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildArrivals } from "@/lib/housekeeping-arrivals";
import { roomLook } from "@/lib/housekeeping-home";
import { guestText, untilText } from "@/lib/shift-time";
import type { RecordItem } from "@/lib/types";

const state = vi.hoisted(() => ({ session: null as { user: { id: string; role: string } } | null, load: vi.fn() }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next-auth", () => ({ getServerSession: vi.fn(async () => state.session) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/lib/housekeeping-arrivals", async importOriginal => ({ ...(await importOriginal<typeof import("@/lib/housekeeping-arrivals")>()), loadArrivalsToday: state.load }));
import { GET } from "@/app/api/housekeeping/arrivals/route";

describe("GET /api/housekeeping/arrivals", () => {
  beforeEach(() => { state.load.mockReset(); state.load.mockResolvedValue({ arrivals: [], withoutRoom: 0 }); });
  it("is for signed-in Housekeeping only", async () => {
    state.session = null;
    expect((await GET()).status).toBe(401);
    for (const role of ["owner", "admin", "manager", "front_desk", "maintenance", "guest"]) { state.session = { user: { id: "u1", role } }; expect((await GET()).status).toBe(403); }
    expect(state.load).not.toHaveBeenCalled();
    state.session = { user: { id: "u1", role: "housekeeping" } };
    expect((await GET()).status).toBe(200);
  });
  it("hides database errors behind a short message", async () => {
    state.session = { user: { id: "u1", role: "housekeeping" } };
    state.load.mockRejectedValue(new Error("relation reservations does not exist"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("relation");
  });
});

it("lists each arriving room once, earliest time first, and counts arrivals without a room", () => {
  expect(buildArrivals([
    { room_number: "305", expected_arrival: null }, { room_number: "210", expected_arrival: "15:00:00" }, { room_number: null, expected_arrival: "12:00" },
    { room_number: "305", expected_arrival: "14:00" }, { room_number: "102", expected_arrival: "after lunch" },
  ])).toEqual({ arrivals: [{ room: "305", time: "14:00" }, { room: "210", time: "15:00" }, { room: "102", time: null }], withoutRoom: 1 });
});

it("calls a room ready only when it is clean, empty and not blocked", () => {
  const look = (over: Record<string, unknown>) => roomLook({ id: "r", status: "available", housekeeping: "clean", board_state: "available", ...over } as unknown as RecordItem);
  expect([look({}), look({ status: "reserved", board_state: "reserved" }), look({ board_state: "out_of_service" }), look({ status: "occupied" }), look({ housekeeping: "inspection" }), look({ housekeeping: "reclean_required" })])
    .toEqual(["ready", "ready", "held", "guest", "inspect", "dirty"]);
});

it("writes times the way people say them", () => {
  const now = new Date("2026-12-12T02:00:00Z"); // 10:00 AM in Manila
  expect([untilText("10:25", now), untilText("11:30", now), untilText("10:00", now), untilText("09:15", now)]).toEqual(["in 25 min", "in 1 hr 30 min", "now", "45 min ago"]);
  expect([guestText(null, now), guestText("14:00", now), guestText("09:15", now)]).toEqual(["Guest arrives today", "Guest arrives 2:00 PM, in 4 hr", "Guest was expected 9:15 AM, 45 min ago"]);
});
