import { prepareGuestBatch } from "@/lib/guest-request-priority";
import { publicJson } from "@/lib/server-errors";
import { validationBody } from "@/lib/errors";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { portalCatalogOptions } from "@/lib/request-catalog";
import { supabase } from "@/lib/supabase";
import { intakeFields, prepareIntake } from "@/lib/repair-intake";
import { readRepairJson, saveGuestRepairPhoto } from "@/lib/repair-evidence";

const schema = z.object({
  reservationId: z.string().min(1).max(80),
  requestTypes: z.array(z.string().min(1).max(60)).min(1).max(12),
  description: z.string().trim().max(500).optional(),
  requestedCheckOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  idempotencyKey: z.string().uuid(),
  repair: z.object(intakeFields).optional(),
}).superRefine((value, ctx) => {
  if (value.requestTypes.includes("stay_extension") && !value.requestedCheckOut)
    ctx.addIssue({ code: "custom", path: ["requestedCheckOut"], message: "Choose the requested new check-out date." });
  if (value.repair && !value.requestTypes.includes("maintenance"))
    ctx.addIssue({ code: "custom", path: ["repair"], message: "Choose Maintenance to report a repair." });
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (session.user.role !== "guest") return publicJson({ error: "Please sign in with a guest account to continue." }, { status: 403 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  try {
    const parsed = schema.safeParse(await readRepairJson(request));
    if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Please check the highlighted details." }), { status: 400 });
    const value = parsed.data;
    const allowed = new Set((await portalCatalogOptions()).map((option) => option.value));
    if (value.requestTypes.some((type) => !allowed.has(type))) return publicJson({ error: "That request type is not available. Choose from the current request list." }, { status: 400 });
    const maintenance = value.requestTypes.includes("maintenance");
    const intake = maintenance ? await prepareIntake({
      ...value.repair, flags: value.repair?.flags ?? [], description: value.description || "Maintenance concern", idempotencyKey: value.idempotencyKey,
    }, "front_desk", true).catch(() => null) : null;
    if (maintenance && !intake) return publicJson({ error: "Choose a valid repair photo up to 5 MB." }, { status: 400 });
    const action = {
      ...(value.requestedCheckOut ? { requestedCheckOut: value.requestedCheckOut } : {}),
      ...(intake ? { repair: { equipment: intake.equipment, issue: intake.issue, priority: intake.priority,
        reason: intake.reason, flags: intake.flags, hasPhoto: !!intake.photo } } : {}),
    };
    const { data, error } = await supabase.rpc("customer_submit_guest_requests", {
      p_user_id: session.user.id, p_reservation_id: value.reservationId, p_request_types: value.requestTypes,
      p_description: value.description ?? null, p_requested_action: action, p_idempotency_key: value.idempotencyKey,
    });
    if (error) {
      if (error.message.includes("RESERVATION_NOT_FOUND")) return publicJson({ error: "Reservation not found." }, { status: 404 });
      if (error.message.includes("RESERVATION_NOT_REQUEST_READY")) return publicJson({ error: "You can make a request once your reservation is confirmed. Contact Front Desk if you need help before then." }, { status: 409 });
      if (error.message.includes("INVALID_EXTENSION_DATE")) return publicJson({ error: "The requested check-out must extend the current stay." }, { status: 400 });
      throw error;
    }


    // Do not duplicate a successful submission if priority or media storage is temporarily unavailable.
    let warning: string | undefined;
    const ids = (data as { id: string }[] | null)?.map(row => row.id) ?? [];
    try {
      const result = await prepareGuestBatch(supabase, value.idempotencyKey, { reservationId: value.reservationId, ids });
      if (intake?.photo) {
        if (!result.repairIds.length) throw Error("PHOTO_UNAVAILABLE");
        for (const requestId of result.repairIds) {
          if (!await saveGuestRepairPhoto({ requestId, actorId: session.user.id, photo: intake.photo }))
            throw Error("PHOTO_UNAVAILABLE");
        }
      }
    } catch {
      warning = intake?.photo ? "Your request was sent. The photo could not be confirmed. Contact Front Desk rather than submitting again."
        : "Your request was sent. Front Desk will verify its priority before approval.";
    }
    return publicJson({ data: data ?? [], ...(warning ? { warning } : {}) }, { status: 201 });
  } catch { return publicJson({ error: "Unable to submit your request." }, { status: 500 }); }
}
