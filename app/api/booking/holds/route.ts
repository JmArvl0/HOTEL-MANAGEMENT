import { publicJson } from "@/lib/server-errors";
import { invalidBookingInput as invalid } from "@/lib/booking-validation";
import { getServerSession } from "next-auth";

import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { bookingDetailsSchemaFor, hotelToday, searchSchemaFor } from "@/lib/booking";
import { groupListText } from "@/lib/group-booking";
import { authRequestBudget } from "@/lib/auth-request-budget";
import { promoReason, promoReasonMessage } from "@/lib/promo-codes";
import { stayBlockFromError, stayBlockMessage } from "@/lib/stay-rules";
import { hotelBreakfastEnabled } from "@/lib/breakfast-server";
import { supabase } from "@/lib/supabase";
import { findUnavailableSelections, getPreArrivalOptions, PRE_ARRIVAL_UNAVAILABLE_MESSAGE } from "@/lib/inventory-request-options";
import { escapeEmailText, guestEmailHtml } from "@/lib/email";
import { deliverGuestEmail } from "@/lib/guest-email-delivery";
import { xenditConfigured } from "@/lib/xendit";
import { fleetRideInstructions } from "@/lib/fleet-pickup-input";

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) {
    return publicJson({ error: "Sign in to continue your reservation." }, { status: 401 });
  }
  if (session.user.role !== "guest") return publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 });
  if (!supabase) return publicJson({ error: "Booking is temporarily unavailable." }, { status: 503 });
  const input = await request.json().catch(() => null);
  const parsed = bookingDetailsSchemaFor(input).safeParse(input);
  if (!parsed.success) return invalid(parsed.error, "Check your guest details.");
  const attempt = z.object({ attemptId: z.string().uuid() }).safeParse(input);
  if (!attempt.success) return invalid(attempt.error, "Reload the page to start a new booking attempt.");
  const details = parsed.data;
  const rooms = "rooms" in details ? details.rooms : [details];
  const several = "rooms" in details;
  const ride = details.transportationPreferences;
  const bookingDetails = ride?.fleetOptions ? {
    ...details,
    transportationPreferences: {
      ...ride,
      specialInstructions: fleetRideInstructions(ride.specialInstructions, ride.fleetOptions.vehicleSeats),
      fleetOptions: { ...ride.fleetOptions, contactPhone: details.mobile },
    },
  } : details;

  try {
    const prior = await supabase.rpc("read_booking_hold_attempt", {
      p_user: session.user.id, p_attempt: attempt.data.attemptId, p_details: bookingDetails,
    });
    if (prior.error) {
      const code = ["HOLD_ATTEMPT_EXPIRED", "RETRY_PAYLOAD_CONFLICT"].find(item => prior.error!.message.includes(item));
      if (code) return publicJson({ error: "Start a new attempt with the current booking details.", code }, { status: 409 });
      throw prior.error;
    }
    if (prior.data?.token) return publicJson({ token: prior.data.token });

    const policy = await supabase.from("hotel_operational_policies").select("deposit_method,hotel_timezone,transfer_hotel_label").eq("key", "default").single();
    if (policy.error) throw policy.error;
    if (policy.data.deposit_method !== "xendit" || !xenditConfigured()) {
      return publicJson({ error: "Online checkout is unavailable. Contact Front Desk for help booking this stay." }, { status: 409 });
    }
    const search = searchSchemaFor(hotelToday(policy.data.hotel_timezone)).safeParse({ ...details, guests: Math.max(...rooms.map(room => room.guests)) });
    if (!search.success) return invalid(search.error, "Please choose valid check-in and check-out dates.");
    if (ride) {
      const hotel = (policy.data.transfer_hotel_label?.trim() || "HAVEN Hotel & Residences").toLowerCase();
      const fields = Object.fromEntries((["pickupLocation", "dropoffLocation", "returnLocation"] as const)
        .filter((field) => ride[field]?.trim().toLowerCase() === hotel)
        .map((field) => [field, "Choose a different location from the hotel."]));
      if (Object.keys(fields).length) return publicJson({ error: "Check your transportation locations.", fields }, { status: 400 });
    }

    const live = await getPreArrivalOptions();
    if (findUnavailableSelections(details.requestOptions, live).length) {
      return publicJson({ error: PRE_ARRIVAL_UNAVAILABLE_MESSAGE, fields: { requestOptions: PRE_ARRIVAL_UNAVAILABLE_MESSAGE } }, { status: 400 });
    }
    if (rooms.some(room => room.breakfastOfferId && (!room.roomId || !hotelBreakfastEnabled()))) {
      return publicJson({ error: "Breakfast is unavailable. Review the current room offer.", code: "BREAKFAST_UNAVAILABLE" }, { status: 409 });
    }
    if (details.promoCode) {
      const budget = await authRequestBudget("promo_code", session.user.id, request.headers);
      if (budget !== "allowed") {
        const error = budget === "limited" ? "Too many codes tried. Try again in an hour, or continue without a code." : "We couldn't check this code. Please try again.";
        return publicJson({ error, code: "PROMO_CHECK_LIMIT", outcome: "rejected" }, { status: budget === "limited" ? 429 : 503 });
      }
    }
    const { data, error } = await supabase.rpc(several ? "create_group_booking_hold_attempt" : "create_booking_hold_attempt", {
      p_user: session.user.id, p_attempt: attempt.data.attemptId, p_details: bookingDetails, p_breakfast_enabled: hotelBreakfastEnabled(),
    });
    if (error) {
      if (error.message.includes("HOLD_LIMIT_REACHED")) {
        return publicJson({
          error: several ? "You can hold up to 4 rooms at a time, and rooms waiting for payment count. Finish or cancel your other booking first, or book fewer rooms."
            : "You already have rooms on hold. Finish or cancel one of those bookings first.",
          code: "HOLD_LIMIT_REACHED",
        }, { status: 429 });
      }
      const promo = promoReason(error.message);
      if (promo) return publicJson({ error: promoReasonMessage(promo), code: promo }, { status: 409 });
      const block = stayBlockFromError(error.message);
      if (block) return publicJson({ error: stayBlockMessage(block), code: block.reason }, { status: 409 });
      const roomGone = several ? "One of these rooms was just taken, so no room was held. Go back and choose your rooms again."
        : "This room is no longer available for your selected dates. Please choose another room.";
      const conflicts: Record<string, string> = {
        ROOM_TYPE_UNAVAILABLE: roomGone,
        EXACT_ROOM_UNAVAILABLE: roomGone,
        INVALID_GROUP_ROOMS: "Go back and choose 2 to 4 different rooms.",
        HOLD_NOT_FOUND: "The previous hold expired. Choose an available room.",
        HOLD_ATTEMPT_EXPIRED: "This booking attempt expired. Start a new booking.",
        RETRY_PAYLOAD_CONFLICT: "These details differ from your earlier booking attempt. Review your bookings before starting again.",
        DEPOSIT_AMOUNT_UNAVAILABLE: "This stay cannot be booked online. Please contact Front Desk for help.",
        DEPOSIT_POLICY_UNAVAILABLE: "Online checkout is unavailable. Contact Front Desk to book.",
        GUEST_DO_NOT_RENT: "Contact Front Desk for help with this reservation.",
        BREAKFAST_OFFER_CHANGED: "The breakfast offer changed. Reload to review the current options.",
        BREAKFAST_EXACT_ROOM_REQUIRED: "Choose an exact room to continue with this breakfast offer.",
      };
      const key = Object.keys(conflicts).find(code => error.message.includes(code));
      if (key) return publicJson({ error: conflicts[key], code: key }, { status: 409 });
      if (error.message.includes("BREAKFAST_FORBIDDEN")) {
        return publicJson({ error: "Please sign in with a guest account to continue.", code: "BREAKFAST_FORBIDDEN" }, { status: 403 });
      }
      if (/INVALID_TRANSPORTATION_PREFERENCES|INVALID_DATES|INVALID_GUEST_COUNT/.test(error.message)) {
        return publicJson({ error: "Check the stay and transportation details." }, { status: 400 });
      }
      throw error;
    }
    const hold = data as { token: string; expiresAt: string; replayed: boolean; roomType: string };
    if (details.email && Date.parse(hold.expiresAt) > Date.now()) {
      const base = new URL(process.env.NEXTAUTH_URL ?? request.url).origin;
      const expires = new Intl.DateTimeFormat("en-PH", { timeZone: policy.data.hotel_timezone, timeStyle: "short" }).format(new Date(hold.expiresAt));
      await deliverGuestEmail(`hold-payment:${hold.token}`, {
        to: details.email, subject: "Your Haven booking hold",
        html: guestEmailHtml(several ? "Your rooms are held" : "Your room is held", `<p>We are holding your ${escapeEmailText(several ? groupListText(rooms.map(room => room.roomType)) : hold.roomType)} from ${details.checkIn} to ${details.checkOut} until ${escapeEmailText(expires)} hotel time.</p><p><a href="${base}/booking/payment/${hold.token}">Open Haven checkout</a></p>`),
      }, hold.replayed);
    }
    return publicJson({ token: hold.token }, { status: hold.replayed ? 200 : 201 });
  } catch {
    return publicJson({ error: "We couldn't confirm your room hold. Try again with the same details to check this booking attempt." }, { status: 503 });
  }
}
