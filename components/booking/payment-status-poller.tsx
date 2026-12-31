"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PaymentJourney } from "./payment-journey";

/**
 * Live payment-status watcher for the gateway checkout flow. While the
 * reservation is still pending, it polls the guest-scoped status endpoint and
 * refreshes the server-rendered confirmation page the moment the webhook
 * settles the deposit, so "Awaiting Payment" becomes "Payment Confirmed!"
 * without a manual reload. Polling stops once confirmed or on unmount.
 */

const POLL_INTERVAL_MS = 5000;
const MAX_ATTEMPTS = 216; // 18 minutes includes the sandbox session expiry.

export function PaymentStatusPoller({
  reservationId,
  status,
  initialReview = false,
  reviewUnavailable = false,
  legacy = false,
  journey,
  children,
}: {
  reservationId: string;
  status: string;
  initialReview?: boolean;
  reviewUnavailable?: boolean;
  legacy?: boolean;
  journey?: "verification" | "checkout";
  children?: ReactNode;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [state, setState] = useState<"watching" | "settling" | "stopped" | "done">(status === "pending" ? "watching" : "done");
  const [connectionFailed, setConnectionFailed] = useState(false);
  const [underReview, setUnderReview] = useState(initialReview);
  const lastReview = useRef(initialReview);
  const inFlight = useRef(false);

  useEffect(() => {
    if (state !== "watching") return;
    let attempts = 0;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (cancelled || inFlight.current) return;
      inFlight.current = true;
      attempts += 1;
      let settled = false;
      try {
        const response = await fetchPublic(`/api/account/reservations/${reservationId}/payments`, {
          cache: "no-store",
        });
        if (cancelled) return;
        if (response.ok) {
          setConnectionFailed(false);
          const body = (await readResponse(response)) as { data?: { status?: string; payment_status?: string; payment_under_review?: boolean } };
          if (cancelled) return;
          const reservationStatus = body.data?.status;
          if (reservationStatus && reservationStatus !== "pending") {
            settled = true;
            setState("settling");
            window.clearInterval(timer);
            router.refresh();
            return;
          }
          const review = body.data?.payment_under_review;
          if (typeof review === "boolean" && review !== lastReview.current) {
            lastReview.current = review;
            setUnderReview(review);
            // Keep the server-rendered retry controls in sync with a pending review.
            router.refresh();
          }
        } else setConnectionFailed(true);
      } catch {
        if (!cancelled) setConnectionFailed(true);
      } finally {
        inFlight.current = false;
        if (!cancelled && !settled && attempts >= MAX_ATTEMPTS) {
          setState("stopped");
          window.clearInterval(timer);
        }
      }
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [reservationId, router, state]);

  if (state === "done") return null;
  return <>
    {journey && <PaymentJourney step={underReview ? "review" : journey} />}
    <p className="payment-status-poller" data-review={underReview || undefined} role="status" aria-live="polite">
      {state === "settling"
        ? "Updating your reservation status…"
        : state === "stopped" ? "Payment confirmation is taking longer than expected. Check your reservation or contact Front Desk before paying again."
        : connectionFailed ? "We couldn't refresh your payment status. Please check your connection, then check this reservation before paying again."
        : underReview ? "Please don’t pay again while the hotel checks this transaction."
        : reviewUnavailable ? "We couldn’t verify the payment status."
        : legacy ? "Check your original payment reference before cancelling this attempt."
        : "This page updates automatically when the payment provider responds."}
      {reviewUnavailable && state === "watching" && <button type="button" className="btn btn-soft"
        disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>{refreshing ? "Checking…" : "Refresh status"}</button>}
      {state === "stopped" && <button className="btn btn-soft" type="button" onClick={() => { setConnectionFailed(false); setState("watching"); }}>Check status again</button>}
    </p>
    {children && !underReview && !initialReview && <div hidden={state !== "watching" || connectionFailed}>{children}</div>}
  </>;
}
