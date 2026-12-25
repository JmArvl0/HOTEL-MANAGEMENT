import { beforeEach, describe, expect, it, vi } from "vitest";
import { type FakeDb } from "@/lib/fake-supabase";
import { whyRoomNotReady } from "@/lib/room-readiness";

const fake = vi.hoisted(() => ({ db: {} as FakeDb, allowed: [] as unknown[] }));
vi.mock("@/lib/hotel-operations-route", async () => {
  const { fakeSupabase } = await import("@/lib/fake-supabase");
  return { hotelGuard: async (roles: string[]) => { fake.allowed.push(roles); return { actor: "desk-1", role: "front_desk", client: fakeSupabase(fake.db) }; } };
});
const { GET } = await import("@/app/api/front-desk/booking-room/route");
const check = async (query: string) => { const response = await GET(new Request(`http://haven.test/api/front-desk/booking-room?${query}`)); return { status: response.status, ...(await response.json()) }; };
const STAY = "checkIn=2026-12-28&checkOut=2026-12-30";
const room = (number: string, change = {}) => ({ id: `r${number}`, number, type: "Garden Twin", status: "available", housekeeping: "clean", administratively_active: true, ...change });

beforeEach(() => {
  fake.db = {
    rooms: [room("101", { housekeeping: "inspection" }), room("102"), room("103"), room("104"), room("105", { administratively_active: false }), room("201", { type: "Deluxe King" })],
    maintenance_orders: [{ room_id: "r103", status: "open", serviceability_impact: "blocked" }, { room_id: "r102", status: "open", serviceability_impact: "none" }],
    reservation_room_assignments: [
      { room_id: "r104", status: "active", check_in: "2026-12-29", check_out: "2026-12-31" },
      { room_id: "r102", status: "active", check_in: "2026-12-30", check_out: "2026-12-31" }, // starts on the check-out day
      { room_id: "r102", status: "reassigned", check_in: "2026-12-28", check_out: "2026-12-30" },
    ],
  } as unknown as FakeDb;
});

describe("one room for a new booking", () => {
  it("gives the type of a ready room", async () => {
    expect((await check(`room=102&${STAY}`)).data).toEqual({ room: "102", roomType: "Garden Twin", problem: null, others: [] });
    expect(fake.allowed.at(-1)).toEqual(["front_desk"]);
  });
  it("says why a room cannot be used and names only ready rooms of its type", async () => {
    expect((await check(`room=101&${STAY}`)).data).toEqual({ room: "101", roomType: "Garden Twin", problem: "Room 101 is waiting for inspection.", others: ["102"] });
    expect((await check(`room=103&${STAY}`)).data.problem).toBe("Room 103 is blocked by a repair.");
    expect((await check(`room=104&${STAY}`)).data.problem).toBe("Room 104 is kept for another booking on these dates.");
    expect((await check(`room=105&${STAY}`)).data.problem).toBe("Room 105 is no longer in use.");
  });
  it("does not guess a room that is not there, or accept wrong dates", async () => {
    expect((await check(`room=999&${STAY}`)).data).toMatchObject({ roomType: null, problem: "There is no room 999." });
    expect((await check("room=102&checkIn=2026-12-30&checkOut=2026-12-28")).status).toBe(400);
  });
});

it("follows the rules of room assignment and check-in", () => {
  const state = { status: "available", housekeeping: "clean", administratively_active: true };
  expect(whyRoomNotReady(state, false)).toBeNull();
  expect(whyRoomNotReady(state, true)).toMatch(/repair/);
  expect(whyRoomNotReady({ ...state, housekeeping: "reclean_required" }, false)).toMatch(/not clean/);
  expect(whyRoomNotReady({ ...state, status: "occupied" }, false)).toMatch(/guest/);
  expect(whyRoomNotReady({ ...state, status: "reserved" }, false)).toMatch(/not available/);
});
