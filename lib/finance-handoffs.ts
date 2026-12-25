import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { publicJson } from "@/lib/server-errors";
export { refundHandoffLabel } from "@/lib/finance-handoff-labels";

/**
 * Finance-ready handoff records (`finance_handoffs`). The hotel writes one row
 * per refund request, closed cash drawer and closed operating day, and never
 * calls Finance. The Owner records Finance's outcome until Finance can post
 * it through the token-guarded inbound route. Format: docs/plans/2026-11-23-hotel-integration-readiness.md.
 */
export const FINANCE_HANDOFF_KINDS = ["refund_request", "cash_shift", "operating_day"] as const;
export const FINANCE_HANDOFF_STATUSES = ["ready_for_finance", "accepted", "paid", "rejected"] as const;
export type FinanceHandoffStatus = (typeof FINANCE_HANDOFF_STATUSES)[number];

export const FINANCE_HANDOFF_FIELDS = "id,kind,source_id,business_date,amount_centavos,currency,payload,status,finance_reference,decision_note,decided_by,decided_via,decided_at,created_at";

export const financeOutcomeSchema = z.object({
  status: z.enum(["accepted", "paid", "rejected"]),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().uuid(),
}).strict().superRefine((value, ctx) => {
  if (value.status === "paid" && (value.reference ?? "").length < 2) ctx.addIssue({ code: "custom", path: ["reference"], message: "Enter Finance's payout reference." });
  if (value.status === "rejected" && (value.note ?? "").length < 3) ctx.addIssue({ code: "custom", path: ["note"], message: "Enter Finance's reason for rejecting this record." });
});
export type FinanceOutcome = z.infer<typeof financeOutcomeSchema>;

export const financeResendSchema = z.object({
  note: z.string().trim().min(3, "Write what was fixed.").max(500),
  idempotencyKey: z.string().uuid(),
}).strict();

/** Constant-time bearer check; false when the token is unset or differs. */
export function financeTokenMatches(request: Request, token: string | null): boolean {
  if (!token) return false;
  const header = request.headers.get("authorization") ?? "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return supplied.length > 0 && timingSafeEqual(digest(supplied), digest(token));
}

const messages: Record<string, [number, string]> = {
  FINANCE_HANDOFF_NOT_FOUND: [404, "This Finance record no longer exists. Refresh the list."],
  FINANCE_HANDOFF_CLOSED: [409, "This Finance record already has an outcome. Refresh the list."],
  FINANCE_HANDOFF_SENDING: [409, "This record is being sent to Finance right now. Wait a minute, then try again."],
  FINANCE_RESEND_NOT_RETURNED: [409, "Finance has not returned this refund, or it was already sent again. Refresh the list."],
  FINANCE_RESEND_ALREADY_COVERED: [409, "Another refund for this booking already covers this money. Nothing was sent."],
  FINANCE_RESEND_REFUND_ONLY: [409, "Only a refund can be sent to Finance again."],
  FINANCE_RESEND_NOTE_REQUIRED: [400, "Write what was fixed."],
  FINANCE_STATUS_INVALID: [409, "Only refund records can be marked as paid."],
  FINANCE_PAYOUT_REQUIRES_OWNER: [409, "Finance can accept or reject this record. The Owner records the payout."],
  FINANCE_REFERENCE_REQUIRED: [400, "Enter Finance's payout reference."],
  FINANCE_NOTE_REQUIRED: [400, "Enter Finance's reason for rejecting this record."],
  IDEMPOTENCY_CONFLICT: [409, "These details differ from the earlier submission. Refresh before trying again."],
  REFUND_NOT_PENDING: [409, "This refund is no longer pending. Refresh the list."],
  REFUND_EXCEEDS_RECEIVED: [409, "The refund exceeds the payments received on this folio."],
  REFUND_EXCEEDS_FOLIO_CREDIT: [409, "The refund exceeds the folio credit. Ask the Manager to review the folio."],
  REFUND_EXCEPTION_NOT_APPROVED: [409, "The approved refund exception is no longer awaiting execution."],
  REFUND_PAYOUT_CONFLICT: [409, "A different payout was already recorded for this refund."],
  HOTEL_FORBIDDEN: [403, "Only the Owner can record Finance outcomes."],
  FINANCE_CHANNEL_INVALID: [403, "This Finance outcome channel is not allowed."],
};

export function financeOutcomeFailure(error: { message: string }) {
  const code = Object.keys(messages).find(key => error.message.includes(key));
  if (!code) return publicJson({ error: "The Finance outcome could not be confirmed. Retry with the same details to recover the result." }, { status: 503 });
  const [status, message] = messages[code];
  return publicJson({ error: message, code }, { status });
}
