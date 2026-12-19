"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, Info } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { canAcceptOverpayment } from "@/lib/permissions";
import type { RecordItem, Role } from "@/lib/types";
import { DeskSheet, TenderIcon, deskMoney, folioAmount } from "@/components/front-desk/desk-finance";
import { ReceiptPaper } from "@/components/ui/receipt-paper";

const methods = { cash: "Cash", card: "Card", bank_transfer: "Bank transfer", gcash: "GCash" };
type Receipt = { documentNumber: string; snapshot?: { balance: number; creditBalance?: number }; checkoutFolioNumber?: string };
type Props = {
  reservation: RecordItem;
  role: Role;
  suggestedAmount?: number;
  onClose: () => void;
  onSaved: () => void | Promise<number | null | void>;
  returnToCheckout?: boolean;
};

export default function PaymentCollectionDialog(props: Props) {
  return <Collection key={props.reservation.id} {...props} />;
}

function Collection({ reservation, role, suggestedAmount, onClose, onSaved, returnToCheckout }: Props) {
  const overpayOnly = canAcceptOverpayment(role);
  const balance = folioAmount(suggestedAmount ?? reservation.balance);
  const [amount, setAmount] = useState(() => !overpayOnly && balance ? balance.toFixed(2) : "");
  const [method, setMethod] = useState<keyof typeof methods>("cash");
  const [references, setReferences] = useState<Partial<Record<keyof typeof methods, string>>>({});
  const reference = references[method] ?? "";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [refreshedBalance, setRefreshedBalance] = useState<number | null>(null);
  const formId = useId();
  const retry = useRef<{ signature: string; key: string } | null>(null);
  const maximum = balance === null || (overpayOnly && reservation.status !== "checked_out") ? 10000000 : Math.min(balance, 10000000);
  const value = Number(amount);
  const amountIssue = !amount ? "" : value < 0.01 || !/^\d+(\.\d{1,2})?$/.test(amount)
    ? "Enter a positive amount with up to two decimal places."
    : value > maximum ? `Enter up to ${deskMoney(maximum)} for this payment.` : "";
  const preview = balance !== null && amount && !amountIssue
    ? (Math.round(balance * 100) - Math.round(value * 100)) / 100 : null;
  const settled = refreshedBalance === 0;
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error && !busy) errorRef.current?.focus();
  }, [error, busy]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || receipt || !amount || amountIssue) return;
    if (method !== "cash" && reference.trim().length < 2) {
      setError("Enter the provider’s transaction reference.");
      return;
    }
    const payload = { amount: value, method, reference: method === "cash" ? null : reference.trim(), allowOverpayment: overpayOnly };
    const signature = JSON.stringify(payload);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const res = await fetchPublic(`/api/front-desk/reservations/${reservation.id}/payment`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, idempotencyKey: retry.current.key }),
      });
      const body = await readResponse(res);
      if (!res.ok) throw new Error(body.error);
      if (!body.data?.receipt?.documentNumber) throw new Error("Incomplete payment receipt");
      setReceipt({ ...body.data.receipt, checkoutFolioNumber: body.data.checkoutFolioNumber });
      try {
        setRefreshedBalance(folioAmount(await onSaved()));
      } catch {
        setError("Payment recorded. We couldn't refresh the balance. Refresh the folio to check it.");
      }
    } catch (e) {
      setError(userMessage(e, "We couldn't confirm the payment. Check the folio and receipt history before collecting payment again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <DeskSheet title={receipt ? "Payment recorded" : overpayOnly ? "Accept overpayment" : "Collect payment"}
      description={`${reservation.guest_name ?? "Guest"}${reservation.room_number ? ` · Room ${reservation.room_number}` : ""} · ${reservation.confirmation_number ?? reservation.id}`}
      busy={busy} onClose={onClose}
      footer={<div className="desk-actions">
        {!receipt && <button type="button" className="btn btn-soft" disabled={busy} onClick={onClose}>Cancel</button>}
        {receipt ? <button type="button" className="btn desk-primary" disabled={busy} onClick={onClose}>
          {busy ? "Refreshing folio…" : returnToCheckout ? "Return to checkout" : "Done"}
        </button> : <button type="submit" form={formId} className="btn desk-primary" disabled={busy || !!amountIssue || !amount}>
          {busy ? "Recording payment…" : amount && !amountIssue ? `Record ${deskMoney(value)} via ${methods[method]}` : "Record payment"}
          <ArrowRight size={16} aria-hidden="true" />
        </button>}
      </div>}>
      {receipt ? <div className="desk-receipt">
        <ReceiptPaper amount={deskMoney(amount)} caption={`Payment via ${methods[method]}`} stamp="Recorded"
          balance={deskMoney(receipt.snapshot?.balance)}>
          {(folioAmount(receipt.snapshot?.creditBalance) ?? 0) > 0 &&
            <div className="desk-document">Folio credit <strong>{deskMoney(receipt.snapshot?.creditBalance)}</strong></div>}
          <div className="desk-document">Receipt <strong>{receipt.documentNumber}</strong></div>
          {receipt.checkoutFolioNumber && <div className="desk-document">Checkout folio <strong>{receipt.checkoutFolioNumber}</strong></div>}
        </ReceiptPaper>
        <p role="status">{busy ? "Checking the folio…" : settled ? <strong className="desk-settled"><CheckCircle2 size={18} /> Folio settled</strong>
          : refreshedBalance !== null ? <strong>{deskMoney(refreshedBalance)} still due</strong>
          : error ? null : "Refresh the folio to confirm the current balance."}</p>
        {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
      </div> : <form id={formId} className="desk-payment" onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="desk-outstanding">{balance === null ? "Balance unavailable" : "Folio balance"} <strong>{deskMoney(balance)}</strong></div>
          <fieldset className="desk-methods">
            <legend>Payment method</legend>
            <div>{Object.entries(methods).map(([value, name]) => (
              <label key={value}>
                <input type="radio" name="method" value={value} checked={method === value}
                  onChange={() => { setMethod(value as keyof typeof methods); setError(""); }} />
                <TenderIcon method={value} />{name}
              </label>
            ))}</div>
          </fieldset>
          <div className="desk-amount-entry">
            <label>Amount (PHP)
              <input type="number" inputMode="decimal" min="0.01" step="0.01" max={maximum} value={amount}
                aria-invalid={!!amountIssue} aria-describedby={`${formId}-preview`}
                onChange={event => { setAmount(event.target.value); setError(""); }} required />
            </label>
            {!overpayOnly && balance !== null && balance > 0 && balance <= maximum &&
              <button type="button" onClick={() => { setAmount(balance.toFixed(2)); setError(""); }}>Pay in full</button>}
            <div className="desk-preview" id={`${formId}-preview`} aria-live="polite">
              {amountIssue ? <p role="alert">{amountIssue}</p> : preview !== null && <>
                {preview < 0 ? "Additional folio credit" : "Remaining after payment"}
                <strong>{deskMoney(Math.abs(preview))}</strong>
              </>}
            </div>
          </div>
          {method !== "cash" && <label>Transaction reference
            <input autoComplete="off" value={reference} onChange={event => { setReferences({ ...references, [method]: event.target.value }); setError(""); }} required minLength={2} maxLength={120} />
          </label>}
          {overpayOnly && <p>Any amount above the balance becomes folio credit before departure.</p>}
          <p className="desk-hint"><Info size={16} aria-hidden="true" />
            {method === "cash" ? "Cash requires an open shared drawer." : "Confirm the payment with the provider before recording its reference."}
          </p>
          {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
        </fieldset>
      </form>}
    </DeskSheet>
  );
}
