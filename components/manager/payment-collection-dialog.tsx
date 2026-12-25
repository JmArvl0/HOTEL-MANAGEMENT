"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, Info } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { canAcceptOverpayment } from "@/lib/permissions";
import type { RecordItem, Role } from "@/lib/types";
import type { BookingGroup } from "@/lib/booking-groups";
import { roomCount, sumPesos } from "@/lib/group-booking";
import { payableRooms } from "@/components/front-desk/rooms-booked-together";
import { SideSlip } from "@/components/ui/modal-parts";
import { DeskSheet, TenderIcon, deskMoney, folioAmount } from "@/components/front-desk/desk-finance";
import { ReceiptPaper } from "@/components/ui/receipt-paper";

const methods = { cash: "Cash", card: "Card", bank_transfer: "Bank transfer", gcash: "GCash" };
type Document = { documentNumber: string; snapshot?: { balance: number; creditBalance?: number } };
type Receipt = { balance?: number; creditBalance?: number; documents: { label: string; number: string }[]; checkoutFolioNumber?: string };
type GroupPayment = { balance: number; payments: { position: number; amount: number; receipt?: Document }[] };

/** One room gives one receipt. Rooms booked together give one receipt for each room's folio. */
function readReceipt(data: unknown, group: boolean): Receipt {
  if (group) {
    const { balance, payments } = (data ?? {}) as Partial<GroupPayment>;
    if (!payments?.length || payments.some(payment => !payment.receipt?.documentNumber)) throw new Error("Incomplete payment receipt");
    return { balance, documents: payments.map(payment => ({ label: `Room ${payment.position} · ${deskMoney(payment.amount)}`, number: payment.receipt!.documentNumber })) };
  }
  const { receipt, checkoutFolioNumber } = (data ?? {}) as { receipt?: Document; checkoutFolioNumber?: string };
  if (!receipt?.documentNumber) throw new Error("Incomplete payment receipt");
  return { ...receipt.snapshot, documents: [{ label: "Receipt", number: receipt.documentNumber }], checkoutFolioNumber };
}
type Props = {
  reservation: RecordItem;
  role: Role;
  suggestedAmount?: number;
  onClose: () => void;
  onSaved: () => void | Promise<number | null | void>;
  returnToCheckout?: boolean;
  /** Collects once for every room booked together. */
  group?: BookingGroup;
};

export default function PaymentCollectionDialog(props: Props) {
  return <Collection key={props.group?.id ?? props.reservation.id} {...props} />;
}

function Collection({ reservation, role, suggestedAmount, onClose, onSaved, returnToCheckout, group }: Props) {
  const overpayOnly = canAcceptOverpayment(role);
  const rooms = group ? payableRooms(group) : [];
  const balance = group ? sumPesos(rooms.map(room => room.balance)) : folioAmount(suggestedAmount ?? reservation.balance);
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
    const payload = { amount: value, method, reference: method === "cash" ? null : reference.trim(), ...(group ? {} : { allowOverpayment: overpayOnly }) };
    const signature = JSON.stringify(payload);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    setBusy(true);
    setError("");
    try {
      const res = await fetchPublic(group ? `/api/front-desk/booking-groups/${group.id}/payment` : `/api/front-desk/reservations/${reservation.id}/payment`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, idempotencyKey: retry.current.key }),
      });
      const body = await readResponse(res);
      if (!res.ok) throw new Error(body.error);
      const recorded = readReceipt(body.data, Boolean(group));
      setReceipt(recorded);
      try {
        const refreshed = await onSaved();
        setRefreshedBalance(folioAmount(group ? recorded.balance : refreshed));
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
      description={`${reservation.guest_name ?? "Guest"}${group ? ` · ${roomCount(rooms.length)} · ${group.reference}` : `${reservation.room_number ? ` · Room ${reservation.room_number}` : ""} · ${reservation.confirmation_number ?? reservation.id}`}`}
      busy={busy} onClose={onClose}
      aside={!receipt && <>
        <h3>{group ? "The balance after this" : "The folio after this"}</h3>
        <SideSlip title={String(reservation.guest_name ?? "Guest")} sub={group ? roomCount(rooms.length) : reservation.room_number ? `Room ${reservation.room_number}` : undefined}
          lines={[
            { label: balance === null ? "Balance unavailable" : group ? `Balance for ${roomCount(rooms.length)}` : "Folio balance", value: deskMoney(balance) },
            { label: "Payment", note: methods[method], value: amount && !amountIssue ? `-${deskMoney(value)}` : "–", hot: true },
          ]}
          total={preview === null ? undefined : [preview < 0 ? "Additional folio credit" : "Remaining after payment", deskMoney(Math.abs(preview))]} />
      </>}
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
          balance={deskMoney(receipt.balance)}>
          {(folioAmount(receipt.creditBalance) ?? 0) > 0 &&
            <div className="desk-document">Folio credit <strong>{deskMoney(receipt.creditBalance)}</strong></div>}
          {receipt.documents.map(document => <div key={document.number} className="desk-document">{document.label} <strong>{document.number}</strong></div>)}
          {receipt.checkoutFolioNumber && <div className="desk-document">Checkout folio <strong>{receipt.checkoutFolioNumber}</strong></div>}
        </ReceiptPaper>
        <p role="status">{busy ? "Checking the folio…" : settled ? <strong className="desk-settled"><CheckCircle2 size={18} /> {group ? "All rooms settled" : "Folio settled"}</strong>
          : refreshedBalance !== null ? <strong>{deskMoney(refreshedBalance)} still due</strong>
          : error ? null : "Refresh the folio to confirm the current balance."}</p>
        {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
      </div> : <form id={formId} className="desk-payment" onSubmit={submit}>
        <fieldset disabled={busy}>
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
              {amountIssue && <p role="alert">{amountIssue}</p>}
            </div>
          </div>
          {method !== "cash" && <label>Transaction reference
            <input autoComplete="off" value={reference} onChange={event => { setReferences({ ...references, [method]: event.target.value }); setError(""); }} required minLength={2} maxLength={120} />
          </label>}
          {group && <p>The payment is shared across the rooms by what each one still owes. Each room gets its own receipt.</p>}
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
