"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, Info, ShieldCheck, Wallet } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { userMessage } from "@/lib/errors";
import { canAcceptOverpayment } from "@/lib/permissions";
import type { RecordItem, Role } from "@/lib/types";
import type { BookingGroup } from "@/lib/booking-groups";
import { roomCount, sumPesos } from "@/lib/group-booking";
import { payableRooms } from "@/components/front-desk/rooms-booked-together";
import { DeskSheet, DeskTotals, TenderIcon, deskMoney, folioAmount } from "@/components/front-desk/desk-finance";
import { ReceiptPaper } from "@/components/ui/receipt-paper";

const methods = { cash: "Cash", card: "Card", gcash: "GCash", bank_transfer: "Bank transfer" };
type Document = { documentNumber: string; snapshot?: { balance: number; creditBalance?: number } };
type Receipt = { balance?: number; creditBalance?: number; documents: { label: string; number: string; amount?: number }[]; checkoutFolioNumber?: string };
type GroupPayment = { balance: number; payments: { position: number; confirmationNumber?: string; amount: number; receipt?: Document }[] };

/** One room gives one receipt. Rooms booked together give one receipt for each room's folio. */
function readReceipt(data: unknown, group: boolean): Receipt {
  if (group) {
    const { balance, payments } = (data ?? {}) as Partial<GroupPayment>;
    if (!payments?.length || payments.some(payment => !payment.receipt?.documentNumber)) throw new Error("Incomplete payment receipt");
    return { balance, documents: payments.map(payment => ({ label: payment.confirmationNumber || "Room " + payment.position, amount: payment.amount, number: payment.receipt!.documentNumber })) };
  }
  const { receipt, checkoutFolioNumber } = (data ?? {}) as { receipt?: Document; checkoutFolioNumber?: string };
  if (!receipt?.documentNumber) throw new Error("Incomplete payment receipt");
  return { ...receipt.snapshot, documents: [{ label: "Receipt", number: receipt.documentNumber }], checkoutFolioNumber };
}
// Match hms_collect_group_payment. Truncate to cents, then award the remaining
// centavos in group order. The server makes the final allocation and issues receipts.
export function previewGroupShares(balances: number[], value: number) {
  const cents = balances.map(amount => Math.round(amount * 100));
  const total = cents.reduce((sum, amount) => sum + amount, 0);
  const payment = Math.round(value * 100);
  if (!total || payment <= 0 || payment > total || !Number.isSafeInteger(payment) || !Number.isSafeInteger(total)) return [];
  const parts = cents.map(amount => Number(BigInt(amount) * BigInt(payment) / BigInt(total)));
  let left = payment - parts.reduce((sum, amount) => sum + amount, 0);
  return parts.map((amount, index) => {
    if (left > 0 && amount < cents[index]) { left--; return (amount + 1) / 100; }
    return amount / 100;
  });
}

// A group receipt describes the posting. Only a fresh read of the same
// rooms can confirm what remains payable after concurrent front-desk work.
export function currentGroupBalance(original: BookingGroup, refreshed?: BookingGroup | null) {
  if (!refreshed || refreshed.id !== original.id || !original.rooms.length ||
      refreshed.rooms.length !== original.rooms.length) return null;
  const rooms = original.rooms.map(room => refreshed.rooms.find(row => row.id === room.id));
  if (rooms.some(row => !row || row.balanceAvailable !== true || folioAmount(row.balance) === null)) return null;
  return sumPesos(payableRooms(refreshed).map(room => room.balance));
}

type RefreshedFolio = { balance: number | null; credit: number | null };

type Props = {
  reservation: RecordItem;
  role: Role;
  suggestedAmount?: number;
  drawerOpen?: boolean;
  onRefreshDrawer?: () => void;
  onClose: () => void;
  onSaved: () => void | Promise<number | RefreshedFolio | null | void>;
  returnToCheckout?: boolean;
  /** Collects once for every room booked together. */
  group?: BookingGroup;
};

export default function PaymentCollectionDialog(props: Props) {
  return <Collection key={props.group?.id ?? props.reservation.id} {...props} />;
}

function Collection({ reservation, role, drawerOpen, onRefreshDrawer, suggestedAmount, onClose, onSaved, returnToCheckout, group }: Props) {
  const overpayOnly = canAcceptOverpayment(role);
  const rooms = group ? payableRooms(group) : [];
  const balance = group ? sumPesos(rooms.map(room => room.balance)) : folioAmount(suggestedAmount ?? reservation.balance);
  const [amount, setAmount] = useState(() => !overpayOnly && balance ? balance.toFixed(2) : "");
  const [method, setMethod] = useState<keyof typeof methods>("cash");
  const [references, setReferences] = useState<Partial<Record<keyof typeof methods, string>>>({});
  const reference = references[method] ?? "";
  const [review, setReview] = useState(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const receiptStatus = useRef<HTMLParagraphElement>(null);
  const [current, setCurrent] = useState<RefreshedFolio>({ balance: null, credit: null });
  const formId = useId();
  const retry = useRef<{ signature: string; key: string } | null>(null);
  const maximum = balance === null || (overpayOnly && reservation.status !== "checked_out") ? 10000000 : Math.min(balance, 10000000);
  const value = Number(amount);
  const amountIssue = !amount ? "" : value < 0.01 || !/^\d+(\.\d{1,2})?$/.test(amount)
    ? "Enter a positive amount with up to two decimal places."
    : value > maximum ? `Enter up to ${deskMoney(maximum)} for this payment.` : "";
  const preview = balance !== null && amount && !amountIssue
    ? (Math.round(balance * 100) - Math.round(value * 100)) / 100 : null;
  const shares = group && preview !== null ? previewGroupShares(rooms.map(room => room.balance), value) : [];
  const drawerClosed = method === "cash" && drawerOpen === false;
  const { balance: refreshedBalance, credit: refreshedCredit } = current;
  const settled = !group && refreshedBalance === 0 && refreshedCredit === 0;
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);
  useEffect(() => {
    if (receipt && !busy && !error) receiptStatus.current?.focus();
  }, [busy, receipt, error]);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error && !busy) errorRef.current?.focus();
  }, [error, busy]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || lock.current || drawerClosed || receipt || !amount || amountIssue) return;
    if (method !== "cash" && reference.trim().length < 2) {
      setError("Enter the provider’s transaction reference.");
      return;
    }
    if (!review) { setError(""); setReview(true); return; }
    const payload = { amount: value, method, reference: method === "cash" ? null : reference.trim(), ...(group ? {} : { allowOverpayment: overpayOnly }) };
    const signature = JSON.stringify(payload);
    if (retry.current?.signature !== signature) retry.current = { signature, key: crypto.randomUUID() };
    lock.current = true;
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
        setCurrent(typeof refreshed === "object" && refreshed !== null
          ? refreshed : { balance: folioAmount(refreshed), credit: null });
      } catch {
        setError("Payment recorded. We couldn't refresh the balance. Refresh the folio to check it.");
      }
    } catch (e) {
      setError(userMessage(e, "We couldn't confirm the payment. Check the folio and receipt history before collecting payment again."));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <DeskSheet title={receipt ? "Payment recorded" : group ? "Group payment" : overpayOnly ? "Accept overpayment" : "Collect payment"}
      busy={busy} onClose={onClose} className="desk-transaction"
      footer={<div className="desk-actions">
        {!receipt && <button type="button" className="btn btn-soft" disabled={busy} onClick={review ? () => {
          setReview(false); setError(""); requestAnimationFrame(() => input.current?.focus());
        } : onClose}>{review ? "Edit" : "Cancel"}</button>}
        {receipt ? <button type="button" className="btn desk-primary" disabled={busy} onClick={onClose}>
          {busy ? "Refreshing folio…" : returnToCheckout ? "Return to checkout" : "Done"}
        </button> : <button key={review ? "record" : "review"} type="submit" form={formId} className="btn desk-primary"
          disabled={busy || drawerClosed || !!amountIssue || !amount}>
          {busy ? "Recording payment…" : review ? `Record ${deskMoney(value)} via ${methods[method]}` : "Review payment"}
          <ArrowRight size={16} aria-hidden="true" />
        </button>}
      </div>}>
      {receipt ? <div className="desk-receipt">
        <div className="desk-identity">
          <strong>{reservation.guest_name || "Guest"}</strong>
          <span>{group ? group.reference : reservation.confirmation_number || reservation.id}</span>
        </div>
        <ReceiptPaper amount={deskMoney(amount)} caption={`Payment via ${methods[method]}`} stamp="Recorded"
          balance={deskMoney(receipt.balance)}>
          {(folioAmount(receipt.creditBalance) ?? 0) > 0 &&
            <div className="desk-document">Folio credit <strong>{deskMoney(receipt.creditBalance)}</strong></div>}
          {receipt.documents.map(document => <div key={document.number} className="desk-document">
            {group ? <><span>{document.label}<strong>{document.number}</strong></span><b>{deskMoney(document.amount)}</b></>
              : <>{document.label} <strong>{document.number}</strong></>}
          </div>)}
          {receipt.checkoutFolioNumber && <div className="desk-document">Checkout folio <strong>{receipt.checkoutFolioNumber}</strong></div>}
        </ReceiptPaper>
        <p role="status" ref={receiptStatus} tabIndex={-1}>{busy ? "Checking the folio…" : settled ? <strong className="desk-settled"><CheckCircle2 size={18} /> Folio settled</strong>
          : refreshedBalance === 0 && refreshedCredit ? <strong>{deskMoney(refreshedCredit)} folio credit</strong>
          : refreshedBalance === 0 ? <strong>{group ? "No amount due for active rooms" : "No amount due"}</strong>
          : refreshedBalance !== null ? <strong>{deskMoney(refreshedBalance)} still due</strong>
          : error ? null : "Refresh the folio to confirm the current balance."}</p>
        {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
      </div> : <form id={formId} className="desk-payment" onSubmit={submit}>
        {review && <h3 tabIndex={-1} ref={reviewHeading}><ShieldCheck size={17} /> Review payment</h3>}
        <div className="desk-identity">
          <strong>{reservation.guest_name || "Guest"}</strong>
          <span>{group ? `${roomCount(rooms.length)} · ${group.reference}` :
            [reservation.room_number && `Room ${reservation.room_number}`, reservation.confirmation_number || reservation.id].filter(Boolean).join(" · ")}</span>
        </div>
        {!review && <>
          <fieldset className="desk-methods">
            <legend>Payment method</legend>
            <div>{Object.entries(methods).map(([key, name]) => <label key={key}>
              <input type="radio" name="method" value={key} checked={method === key}
                onChange={() => { setMethod(key as keyof typeof methods); setError(""); }} />
              <TenderIcon method={key} />{name}
            </label>)}</div>
          </fieldset>
          <div className="desk-amount-entry">
            <div className="desk-stay">
              <label htmlFor={formId + "-amount"}>Amount (PHP)</label>
              {!overpayOnly && balance !== null && balance > 0 && balance <= maximum &&
                <button type="button" onClick={() => { setAmount(balance.toFixed(2)); setError(""); }}>Pay in full</button>}
            </div>
            <div className="desk-price"><span aria-hidden="true">₱</span>
              <input id={formId + "-amount"} ref={input} type="number" inputMode="decimal" min="0.01" max={maximum} step="0.01"
                autoComplete="off" placeholder="0.00" value={amount}
                aria-invalid={!!amountIssue} aria-describedby={amountIssue ? formId + "-issue" : undefined}
                onChange={event => { setAmount(event.target.value); setError(""); }} required />
            </div>
            {amountIssue && <p id={formId + "-issue"} role="alert">{amountIssue}</p>}
          </div>
          {method !== "cash" && <label>Transaction reference
            <input autoComplete="off" value={reference} onChange={event => { setReferences({ ...references, [method]: event.target.value }); setError(""); }} required minLength={2} maxLength={120} />
          </label>}
        </>}
        {drawerClosed ? <div className="desk-guidance" role="alert">
          Cash is unavailable. Open the shared drawer in Cash &amp; Shifts or choose another method.
          {onRefreshDrawer && <button className="btn btn-soft" type="button" onClick={onRefreshDrawer}>Refresh drawer</button>}
        </div> : !review && <p className="desk-hint">
          {method === "cash" ? <><Wallet size={16} />{drawerOpen ? "Shared drawer open" : "Cash requires an open shared drawer."}</>
            : <><Info size={16} />Verify the payment with the provider first.</>}
        </p>}
        {group && <div className="desk-split">
          <table aria-label="Payment by room"><thead><tr><th scope="col">Room</th><th scope="col">Due</th><th scope="col">Payment</th></tr></thead>
            <tbody>{rooms.map((room, i) => <tr key={room.id}>
              <th scope="row">{room.roomNumber || room.confirmationNumber}<small>{room.roomType}</small></th>
              <td>{deskMoney(room.balance)}</td>
              <td>{deskMoney(shares[i])}
                {preview !== null && preview > 0 && shares[i] != null &&
                  <small>{deskMoney(sumPesos([room.balance, -shares[i]]))} left</small>}
              </td>
            </tr>)}</tbody>
          </table><p>One receipt per room receiving payment.</p>
        </div>}
        <DeskTotals rows={[[balance === null ? "Balance unavailable" : "Currently due", deskMoney(balance)],
          ...(review && method !== "cash" ? [["Reference", reference.trim()] as [string, string]] : []),
          [methods[method], amount && !amountIssue ? "−" + deskMoney(value) : "—"]]}
          label={preview !== null && preview < 0 ? "Additional folio credit" : "Remaining due"}
          value={deskMoney(preview === null ? null : Math.abs(preview))} />
        {review && returnToCheckout && <p className="desk-hint"><Info size={16} />Confirm departure separately after payment.</p>}
        {overpayOnly && <p>Any excess becomes folio credit before departure.</p>}
        {error && <p ref={errorRef} tabIndex={-1} role="alert">{error}</p>}
      </form>}
    </DeskSheet>
  );
}
