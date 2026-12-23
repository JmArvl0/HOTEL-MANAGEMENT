import { NextResponse } from "next/server";
import { z } from "zod";
import { validationBody } from "@/lib/errors";
import { MAX_GROUP_ROOMS } from "@/lib/group-booking";
import { hotelGuard } from "@/lib/hotel-operations-route";
import { integerInput, pesoAmount } from "@/lib/input-validation";
import { publicJson } from "@/lib/server-errors";
import { checkStaffBooking, staffBookingArguments, staffBookingFailure, staffBookingFields, staffBookingResult } from "@/lib/staff-booking-input";

const schema = z.object({
  ...staffBookingFields,
  rooms: z.array(z.object({
    roomType: z.string().trim().min(2).max(100),
    guests: integerInput(1, 20),
    quotedTotal: pesoAmount(0, 100_000_000),
  })).min(2, "Choose at least 2 rooms.").max(MAX_GROUP_ROOMS, `Choose up to ${MAX_GROUP_ROOMS} rooms.`),
}).superRefine(checkStaffBooking);

export async function GET(request: Request) {
  return staffBookingResult(request, "hotel_staff_booking_group_result");
}

/** Books several rooms for one guest. Every room is booked or none is. */
export async function POST(request: Request) {
  const context = await hotelGuard(["front_desk"]);
  if (context instanceof NextResponse) return context;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Check the guest and stay details." }), { status: 400 });
  const { data, error } = await context.client.rpc("hotel_staff_booking_group_create", {
    ...staffBookingArguments(parsed.data, context.actor), p_rooms: parsed.data.rooms,
  });
  return error ? staffBookingFailure(error.message) : publicJson({ data }, { status: 201 });
}
