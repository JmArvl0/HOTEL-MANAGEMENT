import { hotelToday } from "@/lib/booking";
import { shiftDate } from "@/lib/analytics/types";
import { isCalendarDate } from "@/lib/input-validation";
import { supabase } from "@/lib/supabase";
import { REPORT_MAX, REQUEST_TEAMS, STAY_STEPS, type RequestTeam, type StayStep, type StayStepName } from "./actions";

/** Finds the guest's stay by room number and fills the step. A sentence means that nothing can be shown, and why. */
type Stay = { id: string; guest_name: string | null; room_type: string | null; check_in: string; check_out: string };
const FIELDS = "id,guest_name,room_type,check_in,check_out";
const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const roomNumber = (value: unknown) => text(value, 40).replace(/^room\s*/i, "").slice(0, 20);

export async function draftStayStep(args: Record<string, unknown>): Promise<StayStep | string> {
  const step = args.step as StayStepName, room = roomNumber(args.room);
  if (!STAY_STEPS.includes(step)) return "Ask what they want to do for the guest.";
  if (!room) return "Ask for the room number.";
  if (!supabase) throw new Error("Stays need the hotel database.");
  const db = supabase, today = hotelToday();

  const found = await db.from("rooms").select("id").eq("number", room).maybeSingle();
  if (found.error) throw found.error;
  if (!found.data) return `There is no room ${room}. Ask for the right room number.`;
  const inHouse = await db.from("reservations").select(FIELDS).eq("status", "checked_in").eq("room_id", found.data.id).limit(1).returns<Stay[]>();
  if (inHouse.error) throw inHouse.error;
  let stay: Stay | undefined = step === "check-in" ? undefined : inHouse.data?.[0];
  if (!stay && (step === "check-in" || step === "payment")) {
    const kept = await db.from("reservation_room_assignments").select("reservation_id").eq("room_id", found.data.id).eq("status", "active").lt("check_in", shiftDate(today, 1)).gt("check_out", today);
    if (kept.error) throw kept.error;
    const ids = (kept.data ?? []).map(row => row.reservation_id);
    const arriving = ids.length ? await db.from("reservations").select(FIELDS).in("id", ids).eq("status", "confirmed").limit(1).returns<Stay[]>() : null;
    if (arriving?.error) throw arriving.error;
    stay = arriving?.data?.[0];
  }
  if (!stay) return step === "check-in" ? inHouse.data?.length ? `The guest in room ${room} is already checked in.` : `No guest arriving today has room ${room}. Tell them to open Bookings and choose the guest there.` : `No guest is checked in to room ${room} now.`;

  const filled: StayStep = { step, reservationId: stay.id, guest: stay.guest_name ?? "Guest", room, roomType: stay.room_type ?? "", checkIn: stay.check_in.slice(0, 10), checkOut: stay.check_out.slice(0, 10) };
  if (step === "extend") {
    const nights = Math.trunc(Number(args.nights)), until = text(args.until, 10);
    if (isCalendarDate(until) && until <= filled.checkOut) return `The guest in room ${room} already stays until ${filled.checkOut}. Tell them, and ask for a later check-out date.`;
    filled.newCheckOut = isCalendarDate(until) ? until : shiftDate(filled.checkOut, nights > 0 && nights <= 60 ? nights : 1);
  }
  if (step === "change-room") filled.newRoom = roomNumber(args.newRoom);
  if (step === "extend" || step === "change-room") filled.reason = text(args.reason, 500);
  if (step === "request") { filled.request = text(args.request, REPORT_MAX); filled.team = REQUEST_TEAMS.includes(args.team as RequestTeam) ? args.team as RequestTeam : "housekeeping"; }
  return filled;
}
