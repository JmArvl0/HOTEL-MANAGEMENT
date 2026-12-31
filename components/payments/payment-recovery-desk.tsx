"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleHelp, Clock3, CreditCard, FileText, History, ReceiptText, Search, Wallet, X } from "lucide-react";
import type { OnlineCheck, OwnerMoney, PaymentRow } from "@/lib/owner-money";
import { methodName, words } from "@/lib/owner-money";
import { formatHotelDateTime } from "@/lib/format";
import { isLegacyGuestPayment, pendingPaymentLabel } from "@/lib/payment-display";
import type { RecordItem } from "@/lib/types";
import css from "./payment-recovery.module.css";

export const isBookingPayment = (item: RecordItem) => item.purpose !== "refund" &&
  (item.method === "gateway_xendit" || item.method === "gateway_paymongo" || isLegacyGuestPayment(item.method));

export type Case = Omit<PaymentRow, "amount"> & { amount: number | null; review?: OnlineCheck };
// A full checkout posts the deposit and stay balance as two receipt entries.
export function hasSeparateBalance(row: Case): row is Case & { checkoutAmount: number } {
  return !row.review && row.status === "paid" && row.amount != null && row.checkoutAmount != null && row.checkoutAmount > row.amount;
}
export function paymentCase(item: RecordItem, stay?: RecordItem | null): Case {
  const checkout = item.gateway_checkout_amount;
  const raw = item.status === "paid" ? item.amount : checkout ?? item.amount;
  return {
    id: item.id, booking: String(stay?.confirmation_number || item.reservation_id || ""), guest: String(stay?.guest_name || "Guest"),
    amount: raw == null || raw === "" || !Number.isFinite(Number(raw)) ? null : Number(raw),
    checkoutAmount: checkout == null || checkout === "" || !Number.isFinite(Number(checkout)) ? undefined : Number(checkout),
    status: String(item.status ?? ""), at: String(item.verified_at || item.submitted_at || item.created_at || ""),
    purpose: String(item.purpose || ""), reference: String(item.reference || ""),
    method: String(item.method || ""), channel: String(item.gateway_channel || ""),
  };
}

export function reviewCase(review: OnlineCheck): Case {
  return { id: review.id, guest: review.guest, booking: review.booking, amount: review.amount, method: "gateway_xendit",
    reference: "", at: review.at, timeZone: review.timeZone, purpose: "", status: "", review };
}

const pesos = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
export const displayAmount = (value: number | null) => value == null || !Number.isFinite(value) ? "Unavailable" : pesos.format(value);
const channel = (c: Case) => {
  const wallet = c.channel?.toUpperCase();
  return [methodName(c.method), wallet === "PAYMAYA" || wallet === "MAYA" ? "Maya" : wallet === "GCASH" ? "GCash" : ""].filter(Boolean).join(" · ");
};
export function paymentState(c: Case) {
  if (c.review?.late) return { tone: "alert", Icon: AlertTriangle, label: "Paid after release", advice: "The room was released. Check the payment with Xendit before resolving it." };
  if (c.review) return { tone: "wait", Icon: CircleHelp, label: "Needs review", advice: "Match this checkout with Xendit before collecting again." };
  if (c.status === "paid") return { tone: "paid", Icon: CheckCircle2, label: "Paid", advice: "Payment recorded. Check the folio for any remaining balance." };
  if (c.status === "pending_verification" || c.status === "pending") return {
    tone: "wait", Icon: Clock3, label: pendingPaymentLabel(c.status, c.method) || "Pending",
    advice: c.method === "gateway_xendit" ? "Xendit confirms payments automatically. Wait for confirmation before collecting again." : "Check the original payment reference with the Owner before collecting again.",
  };
  if (["expired", "cancelled", "failed", "rejected"].includes(c.status)) return {
    tone: "alert", Icon: AlertTriangle, label: words(c.status),
    advice: "If the guest was charged, refer the payment to the Owner before retrying.",
  };
  return { tone: "neutral", Icon: CircleHelp, label: words(c.status) || "Status unavailable", advice: "Check the payment record before collecting again." };
}

export function PaymentStatus({ row }: { row: Case }) {
  const { tone, Icon, label } = paymentState(row);
  return <span className={css.tag} data-tone={tone}><Icon size={15} aria-hidden />{label}</span>;
}

function PaymentSummary({ row }: { row: Case }) {
  const review = row.review;
  const at = (date: string) => date ? formatHotelDateTime(date, row.timeZone) : "Unavailable";
  return <>
    <div className={css.head}>
      <div><strong>{row.guest}</strong>{row.booking && <small>{row.booking}</small>}</div>
      <PaymentStatus row={row} />
    </div>
    <div className={css.amount}><span>{review ? "Amount to check" : row.status === "paid" ? "Posted amount" : "Checkout amount"}</span>
      <strong>{displayAmount(row.amount)}</strong></div>
    <p className={css.note}>{paymentState(row).advice}</p>
    <dl className={css.facts}>
      <div><dt>Method</dt><dd>{channel(row)}</dd></div>
      {hasSeparateBalance(row) && <div><dt>Checkout including balance</dt><dd>{displayAmount(row.checkoutAmount)}</dd></div>}
      {row.purpose && <div><dt>For</dt><dd>{words(row.purpose)}</dd></div>}
      <div><dt>{row.at === review?.at ? "Review opened" : "Recorded"}</dt><dd>{at(row.at)}</dd></div>
      {row.reference && <div><dt>Reference</dt><dd>{row.reference}</dd></div>}
    </dl>
    <details className={css.history} key={row.id}>
      <summary><History size={16} aria-hidden />Payment history</summary>
      <dl className={css.facts}>
        <div><dt>Payment ID</dt><dd>{row.id}</dd></div>
        {review && row.at !== review.at && <div><dt>Review opened</dt><dd>{at(review.at)}</dd></div>}
        {review?.merchant && <div><dt>Merchant reference</dt><dd>{review.merchant}</dd></div>}
        {review?.transaction && <div><dt>Xendit payment ID</dt><dd>{review.transaction}</dd></div>}
      </dl>
    </details>
  </>;
}

export function PaymentRecoveryDesk({ rows, onReview, onDetails, onReceipt, scoped = false }: {
  rows: Case[];
  scoped?: boolean;
  onReview?: (item: OnlineCheck) => void;
  onDetails?: (id: string) => void;
  onReceipt?: (id: string) => void;
}) {
  const [query, search] = useState("");
  const [selected, pick] = useState("");
  const [limit, show] = useState(20);
  const [onlyOpen, filter] = useState(false);
  const matches = useMemo(() => {
    const text = query.trim().toLowerCase();
    return rows.filter(item => (!onlyOpen || item.review) && (!text ||
      [item.guest, item.booking, item.reference, words(item.purpose), channel(item), paymentState(item).label, item.review?.merchant, item.review?.transaction, item.id].join(" ").toLowerCase().includes(text)));
  }, [rows, query, onlyOpen]);
  const visible = matches.slice(0, limit);
  const current = visible.find(row => row.id === selected) ?? visible[0];
  const list = !scoped || rows.length > 1;
  return <section className={css.desk} data-split={list} aria-label="Online payments">
    {list && <div className={css.list}>
      <div className={css.head}><h3><Wallet size={18} aria-hidden />Online payments</h3>
        {!scoped && rows.some(row => !row.review) && <button type="button" className={css.filter} aria-pressed={onlyOpen} onClick={() => { filter(!onlyOpen); show(20); }}>Needs review</button>}
      </div>
      <label className={css.search}>
        <Search size={17} aria-hidden />
        <input type="search" value={query} aria-label="Search online payments" placeholder={scoped ? "Method, status or reference" : "Guest, booking or reference"}
          onChange={e => { search(e.target.value); show(20); }} />
        {query && <button type="button" onClick={() => search("")} aria-label="Clear payment search"><X size={16} aria-hidden /></button>}
      </label>
      <div className={css.queue}>{visible.map(row => <button type="button" key={row.id} aria-pressed={row === current} onClick={() => pick(row.id)}>
        <span><b>{scoped ? row.status === "paid" && row.purpose ? words(row.purpose) : channel(row) : row.guest}</b><strong>{displayAmount(row.amount)}</strong></span>
        <span><small>{scoped || !row.booking ? formatHotelDateTime(row.at, row.timeZone) : row.booking}</small><PaymentStatus row={row} /></span>
      </button>)}
        {matches.length > limit && <button type="button" onClick={() => show(limit + 20)}>Show more</button>}
      </div>
    </div>}
    {current ? <div className={css.detail} aria-live="polite">
      <PaymentSummary row={current} />
      <div className={css.actions}>
        {onDetails && <button className="btn btn-soft" type="button" onClick={() => onDetails(current.id)}><FileText size={16} aria-hidden />Payment details</button>}
        {onReceipt && current.status === "paid" && <button className="btn btn-soft" type="button" onClick={() => onReceipt(current.id)}><ReceiptText size={16} aria-hidden />View receipt</button>}
        {current.review && onReview && <button type="button" className="btn btn-accent" onClick={() => { if (current.review) onReview(current.review); }}>Review payment <ArrowRight size={16} aria-hidden /></button>}
      </div>
    </div> : <div className={css.empty} role="status"><CreditCard size={26} aria-hidden />
      <p>{!rows.length ? "No online payments recorded." : onlyOpen && !query ? "No payments need review." : "No matching payments."}</p>
      {(onlyOpen || query) && <button type="button" className="btn btn-soft" onClick={() => { search(""); filter(false); }}>Show all</button>}
    </div>}
  </section>;
}

export function OwnerPayments({ money, onReview }: { money: OwnerMoney; onReview?: (item: OnlineCheck) => void }) {
  const rows = useMemo(() => {
    const checks = new Map(money.online.map(c => [c.id, reviewCase(c)]));
    const list: Case[] = [];
    for (const row of money.payments) {
      const review = checks.get(row.id);
      if (review) {
        checks.set(row.id, { ...row, amount: review.amount, review: review.review });
      } else if (isBookingPayment(row)) {
        list.push({ ...row, amount: row.status === "paid" ? row.amount : row.checkoutAmount ?? row.amount });
      }
    }
    return [...checks.values(), ...list];
  }, [money.online, money.payments]);
  return <PaymentRecoveryDesk rows={rows} onReview={onReview} />;
}
