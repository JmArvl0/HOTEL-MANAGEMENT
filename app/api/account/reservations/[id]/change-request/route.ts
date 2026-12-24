import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { calendarDate, integerInput } from "@/lib/input-validation";
import { getServerSession } from "next-auth";

import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { stayBlockFromError, stayBlockMessage } from "@/lib/stay-rules";
import { notifyWithOptionalEmail } from "@/lib/notifications";

const schema = z.object({
  checkIn: calendarDate.optional(),
  checkOut: calendarDate.optional(),
  roomType: z.string().trim().min(1).max(100).optional(),
  guests: integerInput(1, 8).optional(),
  specialRequests: z.string().trim().max(1000).optional(),
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().uuid(),
  // What the guest was shown before confirming.
  expectedTotal: z.number().finite().nonnegative(),
  expectedReview: z.boolean(),
});
const previewSchema = z.object({ checkIn: calendarDate, checkOut: calendarDate, roomType: z.string().trim().min(1).max(100) });
const BREAKFAST = "This stay includes breakfast. Contact Front Desk to review booking change options.";


/** The signed-in guest's own reservation, or the answer to send instead. */
async function ownReservation(params: Promise<{ id: string }>) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled) return { refused: publicJson({ error: "Please sign in to continue." }, { status: 401 }) };
  if (session.user.role !== "guest") return { refused: publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 }) };
  if (!supabase) return { refused: publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 }) };
  const id = (await params).id;
  const { data: owned, error } = await supabase
    .from("reservations")
    .select("id,guest_email,confirmation_number,operational_policy_snapshot,breakfast_snapshot,check_in,check_out,room_type,guests")
    .eq("id", id)
    .eq("user_id", session.user.id)
    .maybeSingle();
  if (error) return { refused: publicJson({ error: "Unable to load the reservation." }, { status: 503 }) };
  if (!owned) return { refused: publicJson({ error: "Reservation not found." }, { status: 404 }) };
  return { id, owned, db: supabase, userId: session.user.id };
}

function changeRefused(message: string) {
  if (message.includes("CHANGE_PREVIEW_MOVED")) return publicJson({ error: "The price or approval for this change was just updated. Check the new details before you confirm.", code: "CHANGE_PREVIEW_MOVED" }, { status: 409 });
  const block = stayBlockFromError(message);
  if (block) return publicJson({ error: stayBlockMessage(block), code: block.reason }, { status: 409 });
  if (message.includes("MODIFICATION_PAYMENT_IN_PROGRESS")) return publicJson({ error: "A payment is already in progress for this stay. Check its status before changing the reservation." }, { status: 409 });
  if (message.includes("AMENDMENT_BUSY") || message.includes("AMENDMENT_QUOTE_CHANGED")) return publicJson({ error: "Availability or pricing changed while saving. Refresh your reservation and try again." }, { status: 409 });
  if (message.includes("PARTY_CAPACITY")) return publicJson({ error: "The guest count cannot be lower than the number of guests already on the reservation." }, { status: 409 });
  if (message.includes("PROMO_AMENDMENT_UNAVAILABLE")) return publicJson({ error: "Your promo code doesn't cover this change. Choose other dates or contact Front Desk." }, { status: 409 });
  if (message.includes("BREAKFAST_AMENDMENT_UNAVAILABLE")) return publicJson({ error: "This stay includes breakfast. Contact Front Desk for help changing the booking." }, { status: 409 });
  if (message.includes("RESERVATION_NOT_FOUND")) return publicJson({ error: "Reservation not found." }, { status: 404 });
  if (message.includes("MODIFICATION_INVENTORY_UNAVAILABLE") || message.includes("ROOM_TYPE_UNAVAILABLE")) return publicJson({ error: "This room type is no longer available for your selected dates. Choose another room type or change the dates." }, { status: 409 });
  if (message.includes("CHANGE_ALREADY_OPEN")) return publicJson({ error: "A change to this reservation is already being reviewed or completed. Check its status before requesting another change." }, { status: 409 });
  if (message.includes("INVALID_MODIFICATION")) return publicJson({ error: "Choose a check-in date from today onward, and a check-out date after it." }, { status: 400 });
  if (message.includes("RESERVATION_NOT_MODIFIABLE")) return publicJson({ error: "This reservation cannot be modified." }, { status: 409 });
  if (message.includes("TRANSPORT_REQUIRES_STAFF")) return publicJson({ error: "Contact Front Desk to coordinate your hotel transport before changing the stay." }, { status: 409 });
  if (message.includes("RETRY_PAYLOAD_CONFLICT")) return publicJson({ error: "These details differ from your earlier change request. Check its status before starting another request." }, { status: 409 });
  return publicJson({ error: "Unable to process the reservation change." }, { status: 503 });
}

/** The new price, and whether the hotel must review the change. Writes nothing. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const own = await ownReservation(params);
  if (own.refused) return own.refused;
  const parsed = previewSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Please check the dates and room type for this change." }), { status: 400 });
  if (own.owned.breakfast_snapshot) return publicJson({ error: BREAKFAST }, { status: 409 });
  const { data, error } = await own.db.rpc("customer_preview_reservation_change", {
    p_user_id: own.userId, p_reservation_id: own.id,
    p_check_in: parsed.data.checkIn, p_check_out: parsed.data.checkOut, p_room_type: parsed.data.roomType,
  });
  if (error) return changeRefused(error.message);
  const total = Number(data.calculatedTotal), difference = Number(data.paymentDifference);
  return publicJson({ data: { currentTotal: total - difference, total, difference, requiresReview: data.requiresReview === true } });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const own = await ownReservation(params);
  if (own.refused) return own.refused;
  const { id, owned, db, userId } = own;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Please check the dates, room type and reason for this change." }), { status: 400 });
  if (owned.breakfast_snapshot && ((parsed.data.checkIn && parsed.data.checkIn !== owned.check_in)
    || (parsed.data.checkOut && parsed.data.checkOut !== owned.check_out) || (parsed.data.roomType && parsed.data.roomType !== owned.room_type)
    || (parsed.data.guests !== undefined && parsed.data.guests !== owned.guests))) {
    return publicJson({ error: BREAKFAST }, { status: 409 });
  }
  const { selfServiceModificationDays } = operationalPolicyFromSnapshot(owned.operational_policy_snapshot);
  const { data, error } = await db.rpc("customer_confirm_reservation_change", {
    p_user_id: userId,
    p_reservation_id: id,
    p_check_in: parsed.data.checkIn ?? null,
    p_check_out: parsed.data.checkOut ?? null,
    p_room_type: parsed.data.roomType ?? null,
    p_guests: parsed.data.guests ?? null,
    p_special_requests: parsed.data.specialRequests ?? null,
    p_reason: parsed.data.reason,
    p_idempotency_key: parsed.data.idempotencyKey,
    p_expected_total: parsed.data.expectedTotal,
    p_expected_review: parsed.data.expectedReview,
  });
  if (error) return changeRefused(error.message);
  // Bell entry, addressed per change request so replays of the same
  // idempotency key collapse into the partial unique index instead of a
  // second item. Never throws; the committed request stays authoritative.
  const confirmation = String(owned.confirmation_number ?? id);
  const executed = (data as { status?: string } | null)?.status === "executed";
  const changeId = String((data as { id?: string } | null)?.id ?? parsed.data.idempotencyKey);
  await notifyWithOptionalEmail(
    {
      userId,
      type: "reservation_change_submitted",
      title: executed ? "Reservation change completed" : "Change request submitted",
      detail: executed
        ? `${confirmation} was updated as requested.`
        : `${confirmation} — your requested changes are now under review.`,
      href: `/my-reservations/${id}#change-${changeId}`,
    },
    typeof owned.guest_email === "string" ? owned.guest_email : null,
    executed
      ? {
          subject: "Your reservation change is complete",
          heading: "Reservation updated",
          bodyHtml: `<p>Reservation <strong>${confirmation}</strong> was updated as you requested.</p>`,
        }
      : {
          subject: "Your reservation change is under review",
          heading: "Change request submitted",
          bodyHtml: `<p>Your requested changes to reservation <strong>${confirmation}</strong> are now under review. We will notify you when there is an update.</p>`,
        }
  );
  return publicJson({ data: { ...data, selfServiceModificationDays } }, { status: 201 });
}
