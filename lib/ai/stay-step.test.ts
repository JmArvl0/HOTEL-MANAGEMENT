import { beforeEach, expect, it, vi } from "vitest";
import type { FakeDb } from "@/lib/fake-supabase";
import { hotelToday } from "@/lib/booking";
import { shiftDate } from "@/lib/analytics/types";

const fake = vi.hoisted(() => ({ db: {} as FakeDb }));
vi.mock("@/lib/supabase", async () => {
  const { fakeSupabase } = await import("@/lib/fake-supabase");
  return { get supabase() { return fakeSupabase(fake.db); } };
});
const { draftStayStep } = await import("./stay-step");
const today = hotelToday(), day = (n: number) => shiftDate(today, n);
const stay = (id: string, room_id: string | null, status: string, check_in: string, check_out: string) => ({ id, room_id, status, check_in, check_out, guest_name: `Guest ${id}`, room_type: "Garden Twin" });
const kept = (reservation_id: string, room_id: string, check_in: string, check_out: string, status = "active") => ({ reservation_id, room_id, check_in, check_out, status });

beforeEach(() => {
  fake.db = {
    rooms: [{ id: "r203", number: "203" }, { id: "r204", number: "204" }, { id: "r205", number: "205" }],
    reservations: [stay("in", "r203", "checked_in", day(-2), day(1)), stay("old", "r204", "checked_out", day(-4), day(-1)), stay("new", "r204", "confirmed", today, day(2)), stay("later", "r205", "confirmed", day(3), day(5))],
    reservation_room_assignments: [kept("in", "r203", day(-2), day(1)), kept("new", "r204", today, day(2)), kept("later", "r205", day(3), day(5))],
  } as unknown as FakeDb;
});

it("finds the guest who is in the room and fills the new check-out", async () => {
  expect(await draftStayStep({ step: "extend", room: "Room 203", until: day(4) })).toMatchObject({ reservationId: "in", guest: "Guest in", room: "203", checkOut: day(1), newCheckOut: day(4) });
  expect(await draftStayStep({ step: "extend", room: "203", nights: 2 })).toMatchObject({ newCheckOut: day(3) });
  // The date they asked for changes nothing, so they are told and no other date is guessed.
  for (const until of [day(1), day(-3)]) expect(await draftStayStep({ step: "extend", room: "203", until })).toContain(`already stays until ${day(1)}`);
  // Without a date, one more night is offered, and the person can change it.
  for (const until of ["Sunday", undefined]) expect(await draftStayStep({ step: "extend", room: "203", until })).toMatchObject({ newCheckOut: day(2) });
});

it("fills the new room and the request with only what was said", async () => {
  expect(await draftStayStep({ step: "change-room", room: "203", newRoom: "Room 205" })).toMatchObject({ newRoom: "205", reason: "" });
  expect(await draftStayStep({ step: "request", room: "203", request: "x".repeat(3000), team: "kitchen" })).toMatchObject({ team: "housekeeping", request: "x".repeat(1000) });
});

it("opens check-in for today's arrival, and payment for either guest", async () => {
  expect(await draftStayStep({ step: "check-in", room: "204" })).toMatchObject({ reservationId: "new" });
  expect(await draftStayStep({ step: "payment", room: "204" })).toMatchObject({ reservationId: "new" });
  expect(await draftStayStep({ step: "payment", room: "203" })).toMatchObject({ reservationId: "in" });
  expect(await draftStayStep({ step: "check-in", room: "203" })).toBe("The guest in room 203 is already checked in.");
  expect(await draftStayStep({ step: "check-in", room: "205" })).toContain("No guest arriving today");
});

it("shows nothing when there is no such guest, room or step", async () => {
  for (const step of ["extend", "change-room", "request", "check-out"]) expect(await draftStayStep({ step, room: "204" })).toBe("No guest is checked in to room 204 now.");
  expect(await draftStayStep({ step: "extend", room: "999" })).toContain("There is no room 999");
  expect(await draftStayStep({ step: "extend" })).toBe("Ask for the room number.");
  expect(await draftStayStep({ step: "refund", room: "203" })).toBe("Ask what they want to do for the guest.");
});
