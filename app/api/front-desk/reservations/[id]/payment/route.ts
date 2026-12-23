import { getServerSession } from "next-auth";
import { z } from "zod";
import { authOptions } from "@/lib/auth";
import { validationBody } from "@/lib/errors";
import { canAcceptOverpayment } from "@/lib/permissions";
import { publicJson } from "@/lib/server-errors";
import { deskPaymentFields, deskPaymentFailure, requireReference } from "@/lib/desk-payment";
import { supabase } from "@/lib/supabase";
import type { Role } from "@/lib/types";

// Front Desk collects; the day-close Manager or the Owner may record an accepted overpayment.
const allowed = new Set(["front_desk", "manager", "owner"]);
const schema = z.object({ ...deskPaymentFields, allowOverpayment: z.boolean().optional() }).superRefine(requireReference);

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session || session.user.disabled || session.user.otpPending) return publicJson({ error: "Please sign in to continue." }, { status: 401 });
  if (!allowed.has(session.user.role)) return publicJson({ error: "Payment access required." }, { status: 403 });
  if (!supabase) return publicJson({ error: "This service is temporarily unavailable. Please try again shortly." }, { status: 503 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return publicJson(validationBody(parsed.error, { error: parsed.error.issues[0]?.message ?? "Please check the payment amount, method and reference." }), { status: 400 });

  const { amount, method, reference, idempotencyKey, allowOverpayment } = parsed.data;
  const overpay = allowOverpayment === true;
  if (overpay && !canAcceptOverpayment(session.user.role as Role)) return publicJson({ error: "Only the day-close Manager or the Owner can accept an overpayment." }, { status: 403 });
  if (!overpay && session.user.role !== "front_desk") return publicJson({ error: "Front Desk collects payments. Managers and the Owner record accepted overpayments only." }, { status: 403 });
  const isCash = method === "cash";
  const { data, error } = await supabase.rpc("hms_collect_payment", {
    p_reservation_id: (await params).id,
    p_amount: amount,
    p_method: method,
    p_reference: isCash ? null : (reference ?? ""),
    p_idempotency_key: idempotencyKey,
    p_staff_user_id: session.user.id,
    p_allow_overpayment: overpay,
  });
  if (error) return deskPaymentFailure(error, method);
  return publicJson({ data: { ...(data ?? {}), unattributedCash: false } });
}
