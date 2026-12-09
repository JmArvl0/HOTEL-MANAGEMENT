// Client-safe wording for finance_handoffs states (no server imports).
/** Staff and guest wording for a refund while Finance owns the payout. */
export function refundHandoffLabel(status: string | null | undefined, audience: "staff" | "guest"): string | null {
  if (!status) return null;
  if (audience === "guest") return status === "paid" ? "Refund paid" : status === "rejected" ? "Refund under review" : "Refund in process";
  return status === "ready_for_finance" ? "Sent to Finance" : status === "accepted" ? "Accepted by Finance" : status === "paid" ? "Paid by Finance" : "Returned by Finance";
}
