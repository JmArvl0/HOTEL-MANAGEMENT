import { ChevronDown, Undo2 } from "lucide-react";
import { formatHotelDateTime, formatPeso } from "@/lib/format";
import type { RecordItem } from "@/lib/types";
import { RefundTracker, type RefundProgress } from "./refund-tracker";
import "./reservation-refund.css";

// A request isn't evidence of a handoff or a payout. Reservation reads
// only include request state, unlike the Owner and cash review endpoints.
export function requestStage(status: string): RefundProgress {
  switch (status) {
    case "processed": return "paid";
    case "pending": return "pending";
    case "cancelled": return "cancelled";
    default: return "review";
  }
}
export function requestLabel(status: string) {
  switch (requestStage(status)) {
    case "paid": return "Refund issued";
    case "pending": return "Refund in process";
    case "cancelled": return "Refund cancelled";
    default: return "Refund under review";
  }
}

type Request = {
  amount: number | string | null;
  status: string;
  requestedAt?: string | null;
  processedAt?: string | null;
  reference?: string | null;
  reason?: string;
  timeZone?: string;
};
export function ReservationRefund({ amount, status, requestedAt, processedAt, reference, reason, timeZone }: Request) {
  const stage = requestStage(status);
  return (
    <section className="stay-refund" aria-label={requestLabel(status)}>
      <header><h3><Undo2 size={17} aria-hidden />{requestLabel(status)}</h3>
        <strong>{amount != null && Number.isFinite(Number(amount)) ? formatPeso(amount) : "Unavailable"}</strong>
      </header>
      <RefundTracker stage={stage} requestedAt={requestedAt} updatedAt={processedAt} timeZone={timeZone} guest />
      {stage === "review" && <p>Contact Front Desk to check this refund.</p>}
      <dl>
        {reason && <div><dt>Reason</dt><dd>{reason}</dd></div>}
        {requestedAt && <div><dt>Requested</dt><dd>{formatHotelDateTime(requestedAt, timeZone)}</dd></div>}
        {processedAt && <div><dt>{stage === "paid" ? "Processed" : "Updated"}</dt><dd>{formatHotelDateTime(processedAt, timeZone)}</dd></div>}
        {reference && <div><dt>Reference</dt><dd>{reference}</dd></div>}
      </dl>
    </section>
  );
}

export function BookingRefunds({ refunds }: { refunds: RecordItem[] }) {
  if (!refunds.length) return null;
  return <details className="booking-refunds">
    <summary><Undo2 size={17} aria-hidden />Refunds<ChevronDown size={16} aria-hidden /></summary>
    {refunds.map(r => <ReservationRefund key={String(r.id)} status={String(r.status)}
      amount={r.eligible_amount == null ? null : Number(r.eligible_amount)}
      requestedAt={r.created_at ? String(r.created_at) : null}
      processedAt={r.processed_at ? String(r.processed_at) : null}
      reference={r.reference ? String(r.reference) : null} />)}
  </details>;
}
