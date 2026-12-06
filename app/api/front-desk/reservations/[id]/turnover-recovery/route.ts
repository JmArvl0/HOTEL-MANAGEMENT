import { getAuthenticatedSession } from "@/lib/authorization";
import { publicJson } from "@/lib/server-errors";
import { supabase } from "@/lib/supabase";

// Creates the missing turnover for a departure that was recorded without one.
// Front Desk only; the database repeats the role check and the room-occupancy guard.
const recoveryErrors: Record<string, string> = {
  RESERVATION_NOT_CHECKOUT_READY: "This booking is not a completed departure. Refresh the booking.",
  DEPARTURE_NOT_RECORDED: "No recorded departure was found for this booking. Review the booking before creating a turnover.",
  ROOM_IN_USE: "Another guest occupies this room, so a turnover cannot be created now. Review the room assignment.",
  ROOM_NOT_FOUND: "The room for this departure could not be found. Review the booking.",
  TURNOVER_NOT_CREATED: "The turnover task could not be saved. Try again.",
};

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAuthenticatedSession();
  if (!session) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (session.user.role !== "front_desk") {
    return publicJson({ error: "Only Front Desk can perform this action. Ask Front Desk for help." }, { status: 403 });
  }
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });

  const { data, error } = await supabase.rpc("front_desk_recover_departure_turnover", {
    p_reservation_id: (await params).id,
    p_staff_user_id: session.user.id,
  });
  if (error?.message?.includes("HOTEL_FORBIDDEN")) {
    return publicJson({ error: "Only Front Desk can perform this action. Ask Front Desk for help." }, { status: 403 });
  }
  if (error) {
    const code = Object.keys(recoveryErrors).find(key => error.message.includes(key));
    if (code) return publicJson({ error: recoveryErrors[code], code }, { status: 409 });
    return publicJson({ error: "We couldn’t create the turnover. Refresh the booking and check the Housekeeping queue before retrying.", outcome: "unknown" }, { status: 503 });
  }
  return publicJson({ ok: true, data });
}
