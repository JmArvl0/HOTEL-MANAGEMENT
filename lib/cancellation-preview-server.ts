import type { SupabaseClient } from "@supabase/supabase-js";
import { hotelToday } from "@/lib/booking";
import { cancellationWindowsFromSnapshot, previewCancellationRefund, type CancellationPreview } from "@/lib/cancellation-preview";

/** What cancelling one reservation today would settle. Reads only. Null when the folio can't be read. */
export async function loadCancellationPreview(
  db: SupabaseClient,
  reservation: { id: string; check_in: string; operational_policy_snapshot: unknown },
): Promise<CancellationPreview | null> {
  return (await loadCancellationPreviews(db, [reservation]))?.[0] ?? null;
}

/** A single read per financial table, even when reviewing a whole group. */
export async function loadCancellationPreviews(
  db: SupabaseClient,
  reservations: { id: string; check_in: string; operational_policy_snapshot: unknown }[],
) {
  const ids = reservations.map(room => room.id);
  const [paymentResult, chargeResult, adjustmentResult, invoiceResult] = await Promise.all([
    db.from("payments").select("reservation_id,amount,purpose").in("reservation_id", ids).eq("status", "paid"),
    db.from("folio_charges").select("reservation_id,id,amount,status").in("reservation_id", ids).eq("category", "transportation"),
    db.from("financial_adjustments").select("reservation_id,source_charge_id,amount,transaction_type").in("reservation_id", ids).eq("transaction_type", "reversal"),
    db.from("invoices").select("reservation_id,amount").in("reservation_id", ids),
  ]);
  if (paymentResult.error || chargeResult.error || adjustmentResult.error || invoiceResult.error) return null;
  const previews: CancellationPreview[] = [];
  for (const reservation of reservations) {
    const invoices = invoiceResult.data.filter(row => row.reservation_id === reservation.id);
    if (invoices.length !== 1) return null;
    const deposits = paymentResult.data.filter(row => row.reservation_id === reservation.id);
    const retainedCharges = Math.min(Number(invoices[0].amount), chargeResult.data.reduce((sum, charge) => {
      if (charge.reservation_id !== reservation.id || charge.status === "reversed") return sum;
      const reversed = adjustmentResult.data.filter(row => row.reservation_id === reservation.id && row.source_charge_id === charge.id)
        .reduce((total, row) => total + Math.round(Number(row.amount) * 100), 0);
      return sum + Math.max(0, Math.round(Number(charge.amount) * 100) - reversed) / 100;
    }, 0));
    const depositPaid = deposits.filter(row => row.purpose === "reservation_deposit").reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const policy = cancellationWindowsFromSnapshot(reservation.operational_policy_snapshot);
    previews.push(previewCancellationRefund({
      checkIn: String(reservation.check_in),
      today: hotelToday(policy.hotelTimezone),
      policy,
      depositPaid,
      retainedCharges,
      netPaid: deposits.reduce((sum, row) => sum + (row.purpose === "refund" ? -1 : 1) * Number(row.amount || 0), 0),
    }));
  }
  return previews;
}
