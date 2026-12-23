import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { authRequestBudget, requestAddress } from "@/lib/auth-request-budget";
import { MAX_GROUP_ROOMS } from "@/lib/group-booking";
import { calendarDate } from "@/lib/input-validation";
import { promoCodeInput, promoOffer, promoReasonMessage } from "@/lib/promo-codes";
import { logServerError, publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

const roomType = z.string().min(1).max(100);
const stayFields = {
  code: promoCodeInput,
  checkIn: calendarDate,
  checkOut: calendarDate,
  holdToken: z.string().uuid().optional(),
};
/** One room, or the room types of a several-room booking in order. */
const schema = z.union([
  z.object({ roomType, ...stayFields }),
  z.object({ roomTypes: z.array(roomType).min(2).max(MAX_GROUP_ROOMS), ...stayFields }),
]);
const codeOnly = z.object({ code: promoCodeInput });
const unavailable = () => publicJson({ error: "We couldn't check this code. Please try again.", outcome: "rejected" }, { status: 503 });

/**
 * Check a promo code for the stay on screen. Takes no use and holds nothing: the database
 * checks the code again when the room is held. Guests may ask before they sign in, like the
 * rest of this step, so every check counts against a limit that makes guessing impractical.
 */
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const user = session && !session.user.disabled && !session.user.otpPending ? session.user : null;
  if (user && user.role !== "guest") return publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 });
  if (!supabase) return unavailable();
  const input: unknown = await request.json().catch(() => null);
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return !codeOnly.safeParse(input).success ? publicJson({ error: promoReasonMessage("PROMO_UNKNOWN"), code: "PROMO_UNKNOWN" }, { status: 409 })
      : publicJson({ error: "Please choose valid check-in and check-out dates." }, { status: 400 });
  }
  const { code, checkIn, checkOut, holdToken } = parsed.data;

  const budget = await authRequestBudget("promo_code", user?.id ?? `visitor:${requestAddress(request.headers) ?? "unknown"}`, request.headers);
  if (budget === "unavailable") return unavailable();
  if (budget === "limited") return publicJson({ error: "Too many codes tried. Try again in an hour, or continue without a code.", code: "PROMO_CHECK_LIMIT" }, { status: 429 });

  const stay = { p_code: code, p_user: user?.id ?? null, p_check_in: checkIn, p_check_out: checkOut, p_hold: holdToken ?? null };
  const { data, error } = "roomTypes" in parsed.data
    ? await supabase.rpc("preview_group_promo_code", { ...stay, p_room_types: parsed.data.roomTypes })
    : await supabase.rpc("preview_promo_code", { ...stay, p_room_type: parsed.data.roomType });
  if (error || !data) {
    logServerError("booking.promo-code", error);
    return unavailable();
  }
  if (data.reason) return publicJson({ error: promoReasonMessage(data.reason), code: data.reason, detail: data.detail ?? undefined }, { status: 409 });
  return publicJson({ data: { code: data.code, offer: promoOffer(data.discountType, data.discountValue), discount: Number(data.discount),
    ...(data.position ? { position: Number(data.position) } : {}) } });
}
