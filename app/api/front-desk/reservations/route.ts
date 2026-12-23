import { NextResponse } from "next/server";
import { z } from "zod";
import { validationBody } from "@/lib/errors";
import { hotelGuard } from "@/lib/hotel-operations-route";
import { integerInput, pesoAmount } from "@/lib/input-validation";
import { publicJson } from "@/lib/server-errors";
import { checkStaffBooking, staffBookingArguments, staffBookingFailure, staffBookingFields, staffBookingResult } from "@/lib/staff-booking-input";

const schema = z.object({
  ...staffBookingFields,
  roomType: z.string().trim().min(2).max(100),
  guests: integerInput(1, 20),
  quotedTotal: pesoAmount(0, 100_000_000).optional(),
}).superRefine(checkStaffBooking);

export async function GET(request: Request) {
  return staffBookingResult(request, "hotel_staff_booking_result");
}

export async function POST(request: Request) {
  const context = await hotelGuard(["front_desk"]);
  if (context instanceof NextResponse) return context;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Check the guest and stay details." }), { status: 400 });

  const booking = parsed.data;
  const { data, error } = await context.client.rpc("hotel_staff_booking_create", {
    ...staffBookingArguments(booking, context.actor),
    p_room_type: booking.roomType,
    p_guest_count: booking.guests,
    p_quoted_total: booking.quotedTotal ?? null,
    p_legacy: booking.quotedTotal === undefined && !booking.guestId && !booking.stayPhone,
  });
  return error ? staffBookingFailure(error.message) : publicJson({ data }, { status: 201 });
}
