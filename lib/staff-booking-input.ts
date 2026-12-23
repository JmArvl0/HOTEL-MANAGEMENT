import { NextResponse } from "next/server";
import { z } from "zod";
import { BOOKING_QUOTE_CHANGED_MESSAGE } from "@/lib/error-messages";
import { hotelGuard } from "@/lib/hotel-operations-route";
import { calendarDate, localTimePattern, phoneInput } from "@/lib/input-validation";
import { publicJson } from "@/lib/server-errors";

/** The guest and stay a Front Desk booking needs, for one room or for several. */
export const staffBookingFields = {
  guestId: z.string().trim().min(1).max(60).optional(),
  guestName: z.string().trim().max(120),
  email: z.string().trim().max(200),
  phone: z.string().trim().max(40),
  stayPhone: phoneInput.optional(),
  checkIn: calendarDate,
  checkOut: calendarDate,
  source: z.enum(["Front Desk", "Walk-In", "Phone"]),
  specialRequests: z.string().trim().max(1000).optional(),
  expectedArrival: z.union([z.literal(""), z.string().trim().regex(localTimePattern)]).optional(),
  idempotencyKey: z.string().uuid(),
};
type StaffBooking = z.infer<z.ZodObject<typeof staffBookingFields>>;

export function checkStaffBooking(value: StaffBooking, context: z.RefinementCtx) {
  if (value.checkOut <= value.checkIn) context.addIssue({ code: "custom", path: ["checkOut"], message: "Check-out must be after check-in." });
  if (value.guestId) {
    if (value.email && !z.string().email().safeParse(value.email).success) context.addIssue({ code: "custom", path: ["email"], message: "Enter a valid email for this stay." });
    return;
  }
  if (value.guestName.length < 2) context.addIssue({ code: "custom", path: ["guestName"], message: "Enter the guest's full name." });
  if (!z.string().email().safeParse(value.email).success) context.addIssue({ code: "custom", path: ["email"], message: "Enter a valid guest email." });
  if (!phoneInput.safeParse(value.phone).success) context.addIssue({ code: "custom", path: ["phone"], message: "Enter a valid guest phone number." });
}

/** The booking RPC arguments both kinds of booking share. */
export const staffBookingArguments = (booking: StaffBooking, actor: string) => ({
  p_actor: actor,
  p_key: booking.idempotencyKey,
  p_guest_id: booking.guestId ?? null,
  p_guest_name: booking.guestId ? null : booking.guestName,
  p_email: booking.email || null,
  p_phone: booking.guestId ? null : phoneInput.parse(booking.phone),
  p_stay_phone: booking.stayPhone ?? null,
  p_check_in: booking.checkIn,
  p_check_out: booking.checkOut,
  p_source: booking.source,
  p_requests: booking.specialRequests ?? null,
  p_arrival: booking.expectedArrival || null,
});

const rejected: Record<string, string> = {
  INVALID_DATES: "Choose valid stay dates in the hotel’s time zone.",
  ROOM_TYPE_UNAVAILABLE: "That room type is no longer available for those dates. Review the updated availability.",
  BOOKING_QUOTE_CHANGED: BOOKING_QUOTE_CHANGED_MESSAGE,
  INVALID_GUEST_DETAILS: "Confirm the contact details for this stay before booking.",
  INVALID_GROUP_ROOMS: "Choose 2 to 4 rooms for one booking.",
  GUEST_PROFILE_CHANGED: "The selected guest profile changed. Search again to confirm the correct profile.",
  GUEST_SELECTION_REQUIRED: "A saved profile already uses that email. Select it to continue.",
  GUEST_DO_NOT_RENT: "This reservation requires Management review.",
  IDEMPOTENCY_CONFLICT: "This request was already used. Review Reservations before making a new booking.",
};

export function staffBookingFailure(message: string) {
  const code = Object.keys(rejected).find(value => message.includes(value));
  if (code) return publicJson({ error: rejected[code], code, outcome: "rejected" }, { status: 409 });
  if (message.includes("HOTEL_FORBIDDEN")) return publicJson({ error: "Only Front Desk can create a booking here." }, { status: 403 });
  return publicJson({ error: "The booking could not be confirmed. Check this request before retrying.", outcome: "unknown" }, { status: 503 });
}

/** Looks up what an earlier booking request saved, for a request whose answer was lost. */
export async function staffBookingResult(request: Request, rpc: "hotel_staff_booking_result" | "hotel_staff_booking_group_result") {
  const context = await hotelGuard(["front_desk"]);
  if (context instanceof NextResponse) return context;
  const key = staffBookingFields.idempotencyKey.safeParse(new URL(request.url).searchParams.get("requestId"));
  if (!key.success) return publicJson({ error: "A valid booking request is required." }, { status: 400 });
  const { data, error } = await context.client.rpc(rpc, { p_actor: context.actor, p_key: key.data });
  if (error) return publicJson({ error: "The earlier booking could not be checked. Try checking again." }, { status: 503 });
  return publicJson({ data });
}
