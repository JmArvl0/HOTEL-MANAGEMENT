import { CorrectionJournal } from "@/components/folios/correction-journal";
import { fromCentavos, toCentavos } from "@/lib/format";
import type { FolioFix } from "@/lib/folios";

type Props = {
  charges: { id: string; amount: number; description: string }[];
  adjustments: {
    id: string; transactionType?: string; sourceChargeId?: string | null;
    direction: string; amount: number; reason: string; createdAt: string;
  }[];
};

// Only include entries from the signed-in guest's own reservation.
// A historical running balance cannot be inferred from today's payment total.
export function GuestCorrections({ charges, adjustments }: Props) {
  const removed = new Map<string, number>();
  const fixes: FolioFix[] = adjustments.map(item => {
    const chargeId = item.sourceChargeId ?? null;
    if (chargeId && item.transactionType === "reversal") {
      removed.set(chargeId, (removed.get(chargeId) ?? 0) + toCentavos(item.amount));
    }
    return {
      id: item.id, kind: item.transactionType || "adjustment", at: item.createdAt, chargeId,
      reason: item.reason, amount: item.direction === "credit" ? -item.amount : item.amount,
    };
  });
  return <CorrectionJournal folio={{
    fixes,
    charges: charges.filter(item => removed.has(item.id)).map(item => ({
      id: item.id, name: item.description, amount: item.amount,
      removed: fromCentavos(removed.get(item.id) ?? 0),
    })),
  }} />;
}
