import { z } from "zod";
import { pesoAmount } from "@/lib/input-validation";
import { publicJson } from "@/lib/server-errors";

/** What Front Desk enters for a payment, for one folio or for rooms booked together. */
export const deskPaymentFields = {
  amount: pesoAmount(0.01, 10000000),
  method: z.enum(["cash", "card", "bank_transfer", "gcash"]),
  reference: z.string().trim().max(120).optional().nullable(),
  idempotencyKey: z.string().uuid(),
};

export function requireReference(value: { method: string; reference?: string | null }, ctx: z.RefinementCtx) {
  if (value.method !== "cash" && (!value.reference || value.reference.length < 2)) {
    ctx.addIssue({ code: "custom", message: "A transaction reference is required for electronic payment methods." });
  }
}

const messages: Record<string, string> = {
  PAYMENT_EXCEEDS_BALANCE: "Payment exceeds the outstanding folio balance. Collect the exact remaining balance. The day-close Manager or the Owner can accept an overpayment only before departure.",
  OVERPAYMENT_FORBIDDEN: "Only the day-close Manager or the Owner can accept an overpayment.",
  FINANCIAL_MANAGER_NOT_DESIGNATED: "Only the Owner or an assigned day-close Manager can accept an overpayment.",
  CASH_SHIFT_REQUIRED: "Open a cash shift in Cash & Shifts before collecting a cash payment.",
  RESERVATION_NOT_PAYMENT_READY: "This folio is closed to collection. Review the balance and any approved departure arrangement.",
};

export function deskPaymentFailure(error: { code?: string; message: string }, method: string) {
  if (method !== "cash" && error.code === "23505" && error.message.includes('"payments_manual_reference_unique"')) {
    return publicJson({
      code: "DUPLICATE_PAYMENT_REFERENCE",
      error: "This transaction reference is already recorded for this payment method. Check this folio's payment history. If you can't find it, ask the Manager to verify the reference before collecting again.",
    }, { status: 409 });
  }
  const known = Object.keys(messages).find(key => error.message.includes(key));
  return publicJson({ error: known ? messages[known] : "Unable to record payment." }, { status: error.message.includes("FORBIDDEN") ? 403 : 409 });
}
