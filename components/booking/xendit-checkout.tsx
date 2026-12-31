"use client";

import { fetchPublic, readResponse } from "@/lib/client-errors";

import { userMessage } from "@/lib/errors";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, CreditCard, FlaskConical, LockKeyhole, Wallet } from "lucide-react";
import { HavenErrorAlert } from "@/components/ui/haven-data-controls";
import { formatPeso } from "@/lib/format";
import "./xendit-checkout.css";

type PaymentChoice = "deposit" | "full";
const PaymentChoiceContext = createContext<{
  choice: PaymentChoice;
  setChoice: (choice: PaymentChoice) => void;
  deposit: number;
  total: number;
  balanceDue: string;
} | null>(null);

export function XenditPaymentChoice({ deposit, total, balanceDue, children }: {
  deposit: number; total: number; balanceDue: string; children: ReactNode;
}) {
  const [choice, setChoice] = useState<PaymentChoice>(deposit < total ? "deposit" : "full");
  return <PaymentChoiceContext.Provider value={{ choice, setChoice, deposit, total, balanceDue }}>
    {children}
  </PaymentChoiceContext.Provider>;
}

/** The amount the guest chose to pay now, or null where there is no choice. */
export const usePaymentChoice = () => useContext(PaymentChoiceContext);

export function XenditPaymentBreakdown() {
  const payment = useContext(PaymentChoiceContext);
  if (!payment) return null;
  const due = payment.choice === "full" ? payment.total : payment.deposit;
  const remaining = Math.max(0, payment.total - due);
  return <>
    <div className="review-stay-deposit">
      <dt><CreditCard size={14} aria-hidden="true" /> Pay today</dt>
      <dd>{formatPeso(due)}</dd>
    </div>
    <div>
      <dt><Wallet size={14} aria-hidden="true" /> Remaining balance</dt>
      <dd>{formatPeso(remaining)}</dd>
    </div>
  </>;
}

export function XenditCheckout({ holdToken, amount, retry = false }: { holdToken: string; amount: number; retry?: boolean }) {
  const router = useRouter();
  const payment = useContext(PaymentChoiceContext);
  const [channel, setChannel] = useState<"GCASH" | "PAYMAYA">("GCASH");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const inFlight = useRef(false);
  const [checking, setChecking] = useState(false);
  async function checkout() {
    if (inFlight.current || checking) return;
    inFlight.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetchPublic("/api/booking/payments/xendit", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ holdToken, channel, paymentChoice: payment?.choice }) });
      const body = await readResponse(response);
      if (!response.ok) { setError(userMessage(body.error, "We couldn't open online checkout. Please try again shortly.")); return; }
      if (body.data?.checkoutUrl) { window.location.assign(body.data.checkoutUrl); return; }
      setChecking(true);
      setNotice(body.message ?? "We're waiting for payment confirmation. Check your reservation before making another payment.");
      if (!retry && body.data?.confirmationUrl) router.push(body.data.confirmationUrl);
      router.refresh();
    } catch { setError("Checkout could not be reached. Retry to check your existing attempt safely."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const wallet = channel === "GCASH" ? "GCash" : "Maya";
  const due = payment?.choice === "full" ? payment.total : amount;
  const canChooseAmount = payment && payment.deposit < payment.total;
  return <section className="xendit-checkout" aria-label="Reservation payment">
      <header className="xendit-checkout-heading">
        <h2 id="xendit-payment-heading">{canChooseAmount ? "Choose an amount" : "Payment details"}</h2>
        <span className="xendit-test-label"><FlaskConical size={16} aria-hidden="true" />Test mode — no real money</span>
      </header>
      {canChooseAmount ? (
        <fieldset className="xendit-method-group xendit-amount-group" aria-labelledby="xendit-payment-heading" disabled={busy || checking}>
          <div className="xendit-methods">
            <label className="xendit-method xendit-amount-option">
              <input type="radio" name="xendit-amount" value="deposit" aria-labelledby="xendit-deposit-label" aria-describedby="xendit-deposit-amount xendit-deposit-details" checked={payment.choice === "deposit"} onChange={() => payment.setChoice("deposit")} />
              <span><span className="xendit-method-caption" id="xendit-deposit-label">Pay deposit</span><small id="xendit-deposit-details">{formatPeso(payment.total - payment.deposit)} due {payment.balanceDue.toLowerCase()}</small></span>
              <strong id="xendit-deposit-amount">{formatPeso(payment.deposit)}</strong>
            </label>
            <label className="xendit-method xendit-amount-option">
              <input type="radio" name="xendit-amount" value="full" aria-labelledby="xendit-full-label" aria-describedby="xendit-full-amount xendit-full-details" checked={payment.choice === "full"} onChange={() => payment.setChoice("full")} />
              <span><span className="xendit-method-caption" id="xendit-full-label">Pay in full</span><small id="xendit-full-details">No remaining room balance</small></span>
              <strong id="xendit-full-amount">{formatPeso(payment.total)}</strong>
            </label>
          </div>
        </fieldset>
      ) : <div className="xendit-deposit-due">
        <span>Amount to pay</span>
        <strong>{formatPeso(due)}</strong>
      </div>}
      <fieldset className="xendit-method-group" disabled={busy || checking}>
        <legend>Choose a wallet</legend>
        <div className="xendit-methods">
          <label className="xendit-method">
            <input type="radio" name="xendit-channel" value="GCASH" aria-label="GCash" checked={channel === "GCASH"} onChange={() => setChannel("GCASH")} />
            <span className="xendit-method-caption">GCash</span>
            <span className="xendit-method-logo"><Image src="/payments/gcash.avif" alt="" width={112} height={27} unoptimized /></span>
          </label>
          <label className="xendit-method">
            <input type="radio" name="xendit-channel" value="PAYMAYA" aria-label="Maya" checked={channel === "PAYMAYA"} onChange={() => setChannel("PAYMAYA")} />
            <span className="xendit-method-caption">Maya</span>
            <span className="xendit-method-logo"><Image src="/payments/maya.svg" alt="" width={87} height={26} unoptimized /></span>
          </label>
        </div>
      </fieldset>
      <p className="xendit-method-explanation">
        <LockKeyhole size={16} aria-hidden="true" />
        <span>{retry
          ? "Approve on Xendit. An existing checkout keeps its original wallet."
          : `Approve your ${wallet} payment on Xendit.`}</span>
      </p>
      <button className="btn btn-accent xendit-proceed" type="button" disabled={busy || checking} aria-busy={busy} onClick={() => void checkout()}>
        <span aria-live="polite" aria-atomic="true">{busy ? "Opening checkout…" : checking ? "Waiting for confirmation" : retry ? "Retry payment" : payment ? `Pay ${formatPeso(due)} with ${wallet}` : `Continue with ${wallet}`}</span><ArrowRight size={17} aria-hidden="true" />
      </button>
    {notice && <div className="xendit-checkout-notice" role="status">{notice}
      <button className="btn btn-soft" type="button" onClick={() => router.refresh()}>Check payment status</button>
      <Link href="/account/help">Contact Front Desk</Link>
    </div>}
    {error && <>
      <HavenErrorAlert title="Payment needs attention" body={error} variant="customer" />
      <p className="xendit-checkout-notice">
        Check your reservation status before making another payment. If the hold expired, check availability again.
        {" "}<Link href="/account">Go to My Stay</Link> or <Link href="/account/help">contact Front Desk</Link>.
      </p>
    </>}
  </section>;
}
