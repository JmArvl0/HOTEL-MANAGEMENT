import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BedDouble, CheckCircle2, ChevronRight, Info, ReceiptText, Scale, Undo2, Wallet } from "lucide-react";
import { BookingReference } from "@/components/booking/booking-reference";
import { ReservationRefund, requestLabel } from "@/components/refunds/reservation-refund";
import { GuestCorrections } from "./guest-corrections";
import { GuestActivity, WalletDialog } from "./guest-wallet";
import { ReceiptAction } from "./receipt-action";
import type { WalletStay } from "./payments-folio-panel";
import { policyFromSnapshot } from "@/lib/booking";
import { financialPaymentState, formatStayRange, friendlyStatus, guestFolioAmounts, type getCustomerFolioDetails } from "@/lib/customer";
import { formatHotelDateTime, formatPeso } from "@/lib/format";
import { operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { isLegacyGuestPayment, pendingPaymentLabel } from "@/lib/payment-display";
import { receiptEligible } from "@/lib/receipt";
import { roomPhotoNeedsDirectUrl, roomPhotosFor } from "@/lib/room-images";
import "./guest-finance.css";

type FinancialRecord = Awaited<ReturnType<typeof getCustomerFolioDetails>>[number];
type Payment = FinancialRecord["payments"][number];
const paymentTime = (payment: Payment) => payment.verified_at ?? payment.submitted_at ?? payment.created_at;
const reference = (record: FinancialRecord) => record.confirmation_number ?? record.id;
const context = (record: FinancialRecord) => record.room_type + " · " + reference(record);
const paymentMethod = (payment: Payment) => payment.method === "gateway_xendit" ? "Xendit" : friendlyStatus(payment.method);
function guestPaymentStatus(payment?: Payment) {
  if (payment?.status !== "pending_verification") return null;
  if (isLegacyGuestPayment(payment.method)) return "Payment needs review";
  if (payment.method === "gateway_paymongo") return "Check payment with Front Desk";
  return pendingPaymentLabel(payment.status, payment.method);
}

export function walletStays(records: FinancialRecord[], emailAvailable: boolean, catalog: { name: string; photos?: string[] }[]): WalletStay[] {
  return records.map(record => {
    const { balance, credit } = guestFolioAmounts(record);
    const state = financialPaymentState(record);
    const showCredit = balance === 0 && credit > 0 && state !== "pending";
    const paymentLabel = balance == null ? "Unavailable" : ({
      settled: "Settled", due: "Balance due", refund: "Refund", pending: "Payment pending", unavailable: "Unavailable",
    })[state];
    const [photo] = roomPhotosFor(catalog.find(room => room.name === record.room_type)?.photos, record.room_type, { localSamples: true });
    return {
      id: record.id, title: record.room_type, dates: formatStayRange(record.check_in, record.check_out),
      reference: reference(record), state: showCredit ? "credit" : state,
      status: showCredit ? paymentLabel + " · Credit" : paymentLabel,
      amount: balance == null ? null : formatPeso(showCredit ? credit : balance),
      thumbnail: photo ? <Image src={photo} alt="" width={62} height={44} unoptimized={roomPhotoNeedsDirectUrl(photo)} />
        : <BedDouble size={20} aria-hidden="true" />,
      detail: <FolioCard key={record.id} record={record} emailAvailable={emailAvailable} />,
    };
  });
}

function balanceSummary(record: FinancialRecord) {
  const state = financialPaymentState(record);
  const { balance, closed, credit } = guestFolioAmounts(record);
  if (balance == null) return {
    label: "Final balance unavailable", amount: null, detail: "Ask Front Desk for your final bill.",
  };
  if (state === "pending") {
    const pending = record.payments.find(payment => payment.status === "pending_verification");
    return {
      label: guestPaymentStatus(pending) ?? "Payment pending",
      amount: pending?.amount ?? null, detail: "Check your payment status before paying again.",
    };
  }
  if (state === "refund") {
    const refund = record.refunds.find(row => row.status === "pending" || row.status === "failed") ?? record.refunds[0];
    return {
      label: requestLabel(refund.status),
      amount: refund.eligible_amount, detail: refund.reason,
    };
  }
  if (state === "settled") return {
    label: "No balance due", amount: balance, detail: credit > 0 ? "Credit remains on this folio." : null,
  };
  if (record.status === "pending") return {
    label: Number(record.deposit_required) > 0 ? "Required deposit" : "Awaiting payment",
    amount: Number(record.deposit_required) > 0 ? record.deposit_required : null,
    detail: "Review the payment needed to confirm your stay.",
  };
  return {
    label: closed ? "Final balance due" : "Balance due", amount: balance,
    detail: record.status === "confirmed" ? policyFromSnapshot(record.deposit_policy_snapshot).remainingBalanceDue : "Settle with Front Desk.",
  };
}

function Totals({ record, showBalance }: { record: FinancialRecord; showBalance: boolean }) {
  const { total, balance, paid, closed, credit } = guestFolioAmounts(record);
  const fee = (record.invoice?.terminal_settlement as { feeAmount?: number } | null)?.feeAmount;
  return (
    <dl className="wallet-totals">
      {total != null && <div><dt>{closed ? "Final charges" : "Stay total"}</dt><dd>{formatPeso(total)}</dd></div>}
      {closed && fee != null && <div><dt>Included fee</dt><dd>{formatPeso(fee)}</dd></div>}
      <div><dt>Verified payments</dt><dd>{formatPeso(paid)}</dd></div>
      {credit > 0 && <div><dt>Folio credit</dt><dd>{formatPeso(credit)}</dd></div>}
      {showBalance && <div><dt>{closed ? "Final balance" : "Balance"}</dt><dd>{balance == null ? "Unavailable" : formatPeso(balance)}</dd></div>}
    </dl>
  );
}

function Refunds({ record, timezone }: { record: FinancialRecord; timezone: string }) {
  return record.refunds.map(refund => (
    <ReservationRefund key={refund.id} amount={refund.eligible_amount} status={refund.status}
      requestedAt={refund.created_at} processedAt={refund.processed_at} reason={refund.reason}
      reference={refund.reference} timeZone={timezone} />
  ));
}

function ChargeLines({ record, timezone }: { record: FinancialRecord; timezone: string }) {
  return (
    <>
      <dl className="wallet-totals">
        {!["cancelled", "no_show"].includes(record.status) && <div><dt>Booked stay</dt><dd>{formatPeso(record.total)}</dd></div>}
        {record.charges.map(charge => <div key={charge.id}>
          <dt>{charge.description}<small>{formatHotelDateTime(charge.created_at, timezone)}</small></dt>
          <dd>{charge.status === "reversed" ? <><s>{formatPeso(charge.amount)}</s><small>Reversed</small></> : formatPeso(charge.amount)}</dd>
        </div>)}
        {record.adjustments.map(item => <div key={item.id}>
          <dt>{item.reason}<small>{friendlyStatus(item.transaction_type)}</small></dt>
          <dd>{item.direction === "credit" ? "−" : "+"}{formatPeso(item.amount)}</dd>
        </div>)}
      </dl>
      <Totals record={record} showBalance />
    </>
  );
}

function WalletAction({ record, timezone, emailAvailable, latest }: {
  record: FinancialRecord; timezone: string; emailAvailable: boolean; latest?: Payment;
}) {
  const state = financialPaymentState(record);
  const { balance, closed } = guestFolioAmounts(record);
  const verification = state === "pending";
  const pending = !closed && (record.status === "pending" || verification);
  const refund = state === "refund";
  if (balance == null) return <Link href="/account/help" className="wallet-primary">Contact Front Desk <ArrowRight size={16} aria-hidden="true" /></Link>;
  if (state === "settled" && latest) return <ReceiptAction paymentId={latest.id} emailAvailable={emailAvailable} primary />;
  const title = pending ? (verification ? "Payment status" : "Deposit details") : refund ? "Refund details" : "Charge breakdown";
  return (
    <WalletDialog title={title} description={context(record)}
      trigger={<>{pending || refund ? title : "View breakdown"}<ArrowRight size={16} aria-hidden="true" /></>}
      footer={<Link className="wallet-link" href={record.status === "pending" ? `/booking/confirmation/${record.id}` : `/my-reservations/${record.id}`}>
        {record.status === "pending" ? "Check payment status" : "Reservation details"}<ArrowRight size={16} aria-hidden="true" />
      </Link>}>
      {pending && <>
        {verification && <p>Check your payment status before paying again.</p>}
        <dl className="wallet-totals">
          {record.status === "pending" && Number(record.deposit_required) > 0 && <div><dt>Required deposit</dt><dd>{formatPeso(record.deposit_required!)}</dd></div>}
          {record.status === "pending" && record.payment_due_at && <div><dt>Payment deadline</dt><dd>{formatHotelDateTime(record.payment_due_at, timezone)}</dd></div>}
          {record.payments.filter(p => p.status === "pending_verification").map(p => <div key={p.id}>
            <dt>{paymentMethod(p)}<small>{guestPaymentStatus(p) ?? "Pending verification"}</small></dt>
            <dd>{formatPeso(p.amount)}<small>{formatHotelDateTime(paymentTime(p), timezone)}</small></dd>
          </div>)}
        </dl>
      </>}
      {refund && <Refunds record={record} timezone={timezone} />}
      {pending || refund ? <Totals record={record} showBalance /> : <ChargeLines record={record} timezone={timezone} />}
      {!closed && record.status !== "checked_out" && <p>Incidentals due: {operationalPolicyFromSnapshot(record.operational_policy_snapshot).incidentalsDue}</p>}
    </WalletDialog>
  );
}

function Activity({ record, emailAvailable, timezone, latest }: {
  record: FinancialRecord; emailAvailable: boolean; timezone: string; latest?: Payment;
}) {
  const entries = [
    ...record.payments.map(payment => ({
      key: "payment-" + payment.id, date: paymentTime(payment),
      payment,
      title: friendlyStatus(payment.purpose), subtitle: paymentMethod(payment),
      status: receiptEligible(payment) ? "Verified" : guestPaymentStatus(payment) ?? friendlyStatus(payment.status),
      amount: (payment.purpose === "refund" ? "−" : "") + formatPeso(payment.amount),
      icon: payment.purpose === "refund" ? Undo2 : Wallet,
      reversed: false,
    })),
    ...record.charges.map(charge => ({
      key: "charge-" + charge.id, date: charge.created_at, title: charge.description, subtitle: friendlyStatus(charge.category),
      status: charge.status === "posted" ? "Charge" : friendlyStatus(charge.status),
      amount: formatPeso(charge.amount), icon: ReceiptText, reversed: charge.status === "reversed", payment: null,
    })),
    ...record.adjustments.map(item => ({
      key: "adjustment-" + item.id, date: item.created_at, title: item.reason, subtitle: friendlyStatus(item.transaction_type),
      status: friendlyStatus(item.direction), amount: (item.direction === "credit" ? "−" : "+") + formatPeso(item.amount),
      icon: Scale, reversed: false, payment: null,
    })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return <GuestActivity journal={record.adjustments.length > 0 && <GuestCorrections
    charges={record.charges.map(item => ({ id: item.id, amount: Number(item.amount), description: item.description }))}
    adjustments={record.adjustments.map(item => ({
      id: item.id, amount: Number(item.amount), direction: item.direction, reason: item.reason ?? "",
      createdAt: item.created_at, transactionType: item.transaction_type, sourceChargeId: item.source_charge_id,
    }))} />} entries={entries.map(entry => {
    const { key, title, subtitle, date, amount, status, icon: Icon, reversed } = entry;
    const { payment } = entry;
    const time = formatHotelDateTime(date, timezone);
    const receipt = payment != null && receiptEligible(payment);
    const trigger = <>
      <Icon size={18} aria-hidden="true" />
      <span><b>{title}</b><small>{time} · {subtitle}</small></span>
      <span><b>{reversed ? <s>{amount}</s> : amount}</b><small>{receipt && <CheckCircle2 size={14} aria-hidden="true" />}{status}</small></span>
      {receipt ? <span className="wallet-receipt"><ReceiptText size={16} aria-hidden="true" />{payment === latest ? "Latest receipt" : "Receipt"}</span> : <ChevronRight size={16} aria-hidden="true" />}
    </>;
    const row = receipt ? (
      <ReceiptAction paymentId={payment.id} emailAvailable={emailAvailable}>{trigger}</ReceiptAction>
    ) : (
      <WalletDialog row title={title} description={context(record)} trigger={trigger}
        footer={<Link className="wallet-link" href="/account/help">Ask Front Desk <ArrowUpRight size={16} aria-hidden="true" /></Link>}>
        <dl className="wallet-totals">
          <div><dt>Amount</dt><dd>{reversed ? <s>{amount}</s> : amount}</dd></div>
          <div><dt>Status</dt><dd>{status}</dd></div>
          <div><dt>{payment ? "Method" : "Category"}</dt><dd>{subtitle}</dd></div>
          <div><dt>Date</dt><dd>{time}</dd></div>
          {payment?.reference && <div><dt>Reference</dt><dd>{payment.reference}</dd></div>}
        </dl>
      </WalletDialog>
    );
    return { key, payment: Boolean(payment), receipt, row };
  })} />;
}

export function FolioCard({ record, emailAvailable }: {
  record: FinancialRecord; emailAvailable: boolean;
}) {
  const { total, paid, balance, credit } = guestFolioAmounts(record);
  const state = financialPaymentState(record);
  const { label, amount, detail } = balanceSummary(record);
  const { hotelTimezone } = operationalPolicyFromSnapshot(record.operational_policy_snapshot);
  const latest = record.payments.filter(receiptEligible)
    .sort((a, b) => Date.parse(paymentTime(b)) - Date.parse(paymentTime(a)))[0];
  // The meter describes verified payments only. Don't imply settlement on
  // a rounded percentage, overpayment, credit, refund or missing final bill.
  const percent = total != null && total > 0 && paid >= 0 && paid <= total &&
    balance != null && !credit && !record.refunds.length && Math.abs(total - paid - balance) < 0.005
    ? Math.min(balance > 0 ? 99 : 100, Math.round(paid * 100 / total)) : null;
  return (
    <article className="guest-wallet">
      <div className="wallet-split">
        <section className="wallet-face">
          <svg className="wallet-arch" viewBox="0 0 235 215" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
            {Array.from({length: 12}, (_,i) => <path key={i} d={`M${14+i*6} 215V108a${103-i*6} ${103-i*6} 0 0 1 ${206-i*12} 0V215`}/>)}
            <circle cx="117" cy="112" r="19"/><path d="M86 148h62M86 155h62M86 162h62M86 169h62M86 176h62"/>
          </svg>
          <span className="wallet-eyebrow"><Wallet size={17} aria-hidden="true" />
            {record.status === "checked_in" ? "Current stay" : friendlyStatus(record.status)}
            {record.status === "checked_in" && record.room_number && " · Room " + record.room_number}
          </span>
          <div className="wallet-value">
            <h2>{label}</h2>
            {amount != null && <strong>{formatPeso(amount)}</strong>}
            {detail && <p>{detail}</p>}
          </div>
          <WalletAction record={record} emailAvailable={emailAvailable} timezone={hotelTimezone} latest={latest} />
        </section>
        <section className="wallet-summary wallet-panel">
          <h2>Stay summary</h2>
          {percent != null && <div className="wallet-progress">
            <div aria-hidden="true">
              {Array.from({ length: 38 }, (_, i) => <i key={i} data-paid={i < Math.floor(percent * 38 / 100)} />)}
            </div>
            <span>{percent}% paid</span>
          </div>}
          <Totals record={record} showBalance={state === "pending" || state === "refund" || record.status === "pending"} />
          <footer>
            <Link className="wallet-link" href={`/my-reservations/${record.id}`}>Reservation details <ArrowUpRight size={16} aria-hidden="true" /></Link>
            <BookingReference value={reference(record)} />
          </footer>
        </section>
      </div>
      {record.refunds.length > 0 && (state !== "refund" || balance == null) &&
        <div className="wallet-panel"><Refunds record={record} timezone={hotelTimezone} /></div>}
      <Activity record={record} emailAvailable={emailAvailable} timezone={hotelTimezone} latest={latest} />
      <Link className="wallet-link wallet-help" href="/account/help"><Info size={16} aria-hidden="true" />Question about your bill?</Link>
    </article>
  );
}
