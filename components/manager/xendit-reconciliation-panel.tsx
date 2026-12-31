"use client";

import { useCallback, useState } from "react";
import { useInitialLoad } from "@/hooks/use-initial-load";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import type { OnlineCheck } from "@/lib/owner-money";
import { OnlineDialog, reviewEndpoint } from "@/components/payments/online-review-dialog";
import { PaymentRecoveryDesk, reviewCase } from "@/components/payments/payment-recovery-desk";
import { hotelRequest } from "./hotel-operations-client";

type Payment = { reservation_id: string; amount: number; gateway_checkout_amount: number | null;
  provider_reference_id: string; gateway_reference_id: string | null; gateway_payment_id: string | null };
type Review = { payment_id: string; opened_at: string; reason: "session_unknown" | "capture_after_release"; payments: Payment | Payment[] };

function toCheck(review: Review): OnlineCheck {
  const payment = Array.isArray(review.payments) ? review.payments[0] : review.payments;
  return {
    id: review.payment_id, at: review.opened_at, late: review.reason === "capture_after_release",
    amount: Number(payment.gateway_checkout_amount ?? payment.amount), needsSession: !payment.gateway_reference_id,
    guest: "Xendit", booking: payment.reservation_id, merchant: payment.provider_reference_id, transaction: payment.gateway_payment_id ?? undefined,
  };
}

export default function XenditReconciliationPanel() {
  const [reviews, setReviews] = useState<OnlineCheck[]>([]);
  const [selected, select] = useState<OnlineCheck>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState(0);
  const load = useCallback(async (nextPage = 0, signal?: AbortSignal) => {
    setLoading(true);
    try {
      const response = await fetchPublic(reviewEndpoint + "?page=" + nextPage, { cache: "no-store", signal });
      if (!response.ok) throw new Error();
      const body = await readResponse(response) as { data: Review[]; total: number };
      if (signal?.aborted) return;
      setReviews(body.data.map(toCheck));
      setTotal(body.total ?? body.data.length);
      setPage(nextPage);
      setError("");
    } catch {
      if (!signal?.aborted) setError("Could not load Xendit reviews.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);
  useInitialLoad(useCallback((signal) => load(0, signal), [load]));
  const current = reviews.find(item => item.id === selected?.id);
  const refresh = () => void load(page);
  const live = !loading && !error;
  return <section className="panel" aria-label="Xendit reconciliation" aria-busy={loading}>
    <div className="panel-heading">
      <h3>Xendit reconciliation</h3>
      <button className="btn btn-soft" type="button" disabled={loading} onClick={refresh}>Refresh</button>
    </div>
    {error && <p role="alert" className="booking-error">{error}</p>}
    {loading && <p role="status">Loading payments…</p>}
    {live && !reviews.length && <p>{page ? "No reviews left on this page." : "No payments need review."}</p>}
    {!!reviews.length && <PaymentRecoveryDesk key={page} rows={reviews.map(reviewCase)} onReview={live ? select : undefined} />}
    {selected && <OnlineDialog key={selected.id} item={current ?? selected} waiting={!!current} live={live}
      retry={error && !loading ? refresh : undefined} onClose={() => select(undefined)}
      send={async <T,>(url: string, body: object) => {
        if (!live || !current) throw new Error("Refresh the payment list.");
        try { return await hotelRequest<T>(url, body); } finally { await load(page); }
      }} />}
    {(total > 50 || page > 0) && <nav aria-label="Xendit review pages" className="reservation-actions">
      <button className="btn btn-soft" type="button" disabled={loading || page === 0} onClick={() => void load(page - 1)}>Previous</button>
      <span>Page {page + 1} of {Math.max(page + 1, Math.ceil(total / 50))}</span>
      <button className="btn btn-soft" type="button" disabled={loading || (page + 1) * 50 >= total} onClick={() => void load(page + 1)}>Next</button>
    </nav>}
  </section>;
}
