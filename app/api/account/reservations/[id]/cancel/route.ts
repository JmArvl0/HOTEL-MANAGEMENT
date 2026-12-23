import { GROUP_PAYMENT_PENDING_MESSAGE } from "@/lib/error-messages";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { getServerSession } from "next-auth";

import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { loadCancellationPreview } from "@/lib/cancellation-preview-server";
import { notifyWithOptionalEmail } from "@/lib/notifications";

const schema = z.object({ reason: z.string().trim().min(3).max(500) });

async function guestSession() {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled) return { error: publicJson({ error: "Please sign in to continue." }, { status: 401 }) };
  if (session.user.role !== "guest")
    return { error: publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 }) };
  if (!supabase) return { error: publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 }) };
  return { session, db: supabase };
}

/**
 * Read-only cancellation preview. Shows the snapshot-derived consequences
 * BEFORE the customer commits. Never writes: final eligibility is always
 * recalculated by cancel_reservation on POST.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await guestSession();
  if ("error" in gate) return gate.error;
  const { session, db } = gate;
  const { data: reservation } = await db
    .from("reservations")
    .select("id,user_id,status,check_in,operational_policy_snapshot")
    .eq("id", (await params).id)
    .maybeSingle();
  if (!reservation || reservation.user_id !== session.user.id)
    return publicJson({ error: "Reservation not found." }, { status: 404 });
  if (!["pending", "confirmed"].includes(String(reservation.status)))
    return publicJson({ error: "This reservation can no longer be cancelled online. Please contact Front Desk for help." }, { status: 409 });
  const preview = await loadCancellationPreview(db, reservation);
  if (!preview)
    return publicJson({ error: "We couldn't load the cancellation charges and refund details. Please try again before confirming the cancellation." }, { status: 503 });
  return publicJson({ data: preview });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const gate = await guestSession();
  if ("error" in gate) return gate.error;
  const { session, db } = gate;
  const id = (await params).id;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: "Please enter a reason for cancelling." }), { status: 400 });
  const { data, error } = await db.rpc("cancel_reservation", {
    p_reservation_id: id,
    p_actor_user_id: session.user.id,
    p_reason: parsed.data.reason,
  });
  if (error) {
    const message = error.message.includes("OWNERSHIP")
      ? "Reservation not found."
      : error.message.includes("NOT_CANCELLABLE")
        ? "This reservation can no longer be cancelled online. Please contact Front Desk for help."
        : error.message.includes("GROUP_PAYMENT_PENDING")
          ? GROUP_PAYMENT_PENDING_MESSAGE
          : "Unable to cancel this reservation.";
    return publicJson(
      { error: message },
      { status: error.message.includes("OWNERSHIP") ? 404 : 409 },
    );
  }
  const row = data?.[0] ?? null;
  const eligible = Number(row?.eligible_refund ?? 0);
  // Persistent bell entry + optional email copy. Never throws and never
  // blocks the already-committed cancellation (see lib/notifications).
  await notifyWithOptionalEmail(
    {
      userId: session.user.id,
      type: "reservation_cancelled",
      title: "Reservation cancelled",
      detail:
        eligible > 0
          ? "Your eligible refund has been sent to Finance for processing."
          : "No refund is due under the policy that applied to this reservation.",
      href: `/my-reservations/${id}`,
    },
    session.user.email ?? null,
    {
      subject: "Your Haven reservation was cancelled",
      heading: "Reservation cancelled",
      bodyHtml:
        eligible > 0
          ? "Your reservation has been cancelled. Your eligible refund has been sent to Finance for processing — track it in Payments & Folio."
          : "Your reservation has been cancelled. No refund is due under the policy that applied to this reservation.",
    },
  );
  return publicJson({ data: row });
}
