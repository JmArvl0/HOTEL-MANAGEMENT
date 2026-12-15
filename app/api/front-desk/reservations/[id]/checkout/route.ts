import { z } from "zod";
import { getAuthenticatedSession } from "@/lib/authorization";
import { scheduleGuestStayEmail, sendCheckoutReceiptEmail } from "@/lib/guest-stay-emails";
import { logServerError, publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

const checkoutRequest = z.object({ idempotencyKey: z.string().uuid() });
const checkoutErrors: Record<string, string> = {
  FOLIO_BALANCE_REQUIRED: "Settle the folio balance or obtain a checkout exception before departure.",
  FOLIO_NOT_FOUND: "The folio balance is unavailable. Review the booking before checkout.",
  ACTIVE_ASSIGNMENT_NOT_FOUND: "The booking has no matching active room assignment. Review the assigned room.",
  RESERVATION_NOT_CHECKOUT_READY: "This booking is not ready for checkout. Refresh it before continuing.",
  IDEMPOTENCY_CONFLICT: "This checkout attempt belongs to a different booking or operator. Refresh the booking.",
  TURNOVER_NOT_CREATED: "The turnover task could not be saved. Checkout was not completed. Try again.",
};

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAuthenticatedSession();
  if (!session) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (session.user.role !== "front_desk") {
    return publicJson({ error: "Only Front Desk can perform this action. Ask Front Desk for help." }, { status: 403 });
  }
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });

  let key: string | null = null;
  if (request.body) {
    const parsed = checkoutRequest.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return publicJson({ error: "Invalid checkout request." }, { status: 400 });
    key = parsed.data.idempotencyKey;
  }

  const reservationId = (await params).id;
  const { data, error } = await supabase.rpc("front_desk_checkout_result", {
    p_reservation_id: reservationId,
    p_staff_user_id: session.user.id,
    p_key: key,
  });
  if (error?.message === "CHECKOUT_FORBIDDEN") {
    return publicJson({ error: "Only Front Desk can perform this action. Ask Front Desk for help." }, { status: 403 });
  }
  if (error) {
    const code = Object.keys(checkoutErrors).find(key => key === error.message);
    if (code) return publicJson({ error: checkoutErrors[code], code }, { status: 409 });
    logServerError("front-desk.checkout", error);
    return publicJson({ error: "We couldn’t confirm checkout. Refresh the booking or retry this checkout.", outcome: "unknown" }, { status: 503 });
  }
  // Receipt email is sent after the response; it skips unless the folio is settled.
  const db = supabase;
  scheduleGuestStayEmail(() => sendCheckoutReceiptEmail(db, reservationId));
  return publicJson({ ok: true, data });
}
