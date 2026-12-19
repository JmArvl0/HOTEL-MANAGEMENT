import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronDown, CircleAlert, CircleCheck, Clock3, List, Undo2, Wallet } from "lucide-react";
import { BookingReference } from "@/components/booking/booking-reference";
import { ReceiptAction } from "./receipt-action";
import { StatusBadge } from "@/components/ui";
import { policyFromSnapshot } from "@/lib/booking";
import { financialPaymentState, formatStayRange, friendlyStatus, guestFolioAmounts, type getCustomerFolioDetails } from "@/lib/customer";
import { formatHotelDateTime, formatPeso } from "@/lib/format";
import { operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { pendingPaymentLabel } from "@/lib/payment-display";
import { receiptEligible } from "@/lib/receipt";
import { roomPhotoNeedsDirectUrl, roomPrimary } from "@/lib/room-images";
import "./guest-finance.css";

type FinancialRecord = Awaited<ReturnType<typeof getCustomerFolioDetails>>[number];
type Payment = FinancialRecord["payments"][number];
const paymentTime = (payment: Payment) => payment.verified_at ?? payment.submitted_at ?? payment.created_at;

function balanceSummary(record: FinancialRecord) {
  const state = financialPaymentState(record);
  const { balance, closed } = guestFolioAmounts(record);
  const pending = record.payments.find(payment => payment.status === "pending_verification");
  if (balance == null) return {
    icon: CircleAlert, label: "Final balance unavailable",
    detail: "Contact Front Desk to confirm your final bill.",
  };
  if (state === "pending") return {
    icon: Clock3, label: pendingPaymentLabel(pending?.status, pending?.method) ?? "Payment pending",
    detail: "Check your payment status before paying again.",
  };
  if (state === "refund") return {
    icon: Undo2, label: "Refund activity", detail: "Review the refund status below.",
  };
  if (state === "settled") return {
    icon: CircleCheck, label: "No balance due", detail: "Your bill is settled.",
  };
  if (record.status === "pending") return {
    icon: Clock3, label: "Awaiting payment",
    detail: "Open your reservation to review the payment needed to confirm it.",
  };
  const due = policyFromSnapshot(record.deposit_policy_snapshot).remainingBalanceDue;
  return {
    icon: Wallet, label: closed ? "Final balance due" : "Balance due",
    detail: record.status === "confirmed" ? due : "Settle with Front Desk.",
  };
}

function PaymentRow({ payment, emailAvailable, timezone, latest = false, showReceipt = true }: {
  payment: Payment; emailAvailable: boolean; timezone: string; latest?: boolean; showReceipt?: boolean;
}) {
  const eligible = receiptEligible(payment);
  const method = payment.method === "gateway_xendit" ? "Xendit" : friendlyStatus(payment.method);
  return (
    <div className="guest-bill-row">
      <div>
        <strong>{friendlyStatus(payment.purpose)}</strong>
        <small>{formatHotelDateTime(paymentTime(payment), timezone)} · {method}</small>
        {payment.reference && <small>Ref. {payment.reference}</small>}
      </div>
      <div className="guest-bill-amount">
        <strong>{payment.purpose === "refund" ? "−" : ""}{formatPeso(payment.amount)}</strong>
        {!latest && <StatusBadge status={payment.status} label={pendingPaymentLabel(payment.status, payment.method) ?? friendlyStatus(payment.status)} size="sm" />}
      </div>
      {showReceipt && eligible && <ReceiptAction paymentId={payment.id} emailAvailable={emailAvailable} />}
    </div>
  );
}

function Activity({ record, emailAvailable, timezone, latest }: {
  record: FinancialRecord; emailAvailable: boolean; timezone: string; latest?: Payment;
}) {
  const entries = [
    ...record.payments.map(payment => ({
      key: "payment-" + payment.id, date: paymentTime(payment),
      row: <PaymentRow payment={payment} emailAvailable={emailAvailable} timezone={timezone} showReceipt={payment !== latest} />,
    })),
    ...record.charges.map(charge => ({
      key: "charge-" + charge.id, date: charge.created_at,
      row: <div className="guest-bill-row">
        <div><strong>{charge.description}</strong><small>{formatHotelDateTime(charge.created_at, timezone)} · {friendlyStatus(charge.category)}</small></div>
        <div className="guest-bill-amount">
          {charge.status === "reversed" ? <><s>{formatPeso(charge.amount)}</s><small>Reversed</small></> : <strong>{formatPeso(charge.amount)}</strong>}
        </div>
      </div>,
    })),
    ...record.adjustments.map(item => ({
      key: "adjustment-" + item.id, date: item.created_at,
      row: <div className="guest-bill-row">
        <div><strong>{item.reason}</strong><small>{formatHotelDateTime(item.created_at, timezone)} · {friendlyStatus(item.transaction_type)}</small></div>
        <strong>{item.direction === "credit" ? "−" : "+"}{formatPeso(item.amount)}</strong>
      </div>,
    })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  if (!entries.length) return null;
  return (
    <details className="guest-bill-history">
      <summary><List size={18} aria-hidden="true" />Charges &amp; payments ({entries.length})<ChevronDown size={17} aria-hidden="true" /></summary>
      <ol>{entries.map(({ key, row }) => <li key={key}>{row}</li>)}</ol>
    </details>
  );
}

export function FolioCard({ record, emailAvailable, photos }: {
  record: FinancialRecord; emailAvailable: boolean; photos?: string[];
}) {
  const { total, paid, balance, credit, closed } = guestFolioAmounts(record);
  const { icon: Indicator, label, detail } = balanceSummary(record);
  const { hotelTimezone, incidentalsDue } = operationalPolicyFromSnapshot(record.operational_policy_snapshot);
  const photo = roomPrimary(photos, record.room_type);
  const latest = record.payments.filter(receiptEligible)
    .sort((a, b) => Date.parse(paymentTime(b)) - Date.parse(paymentTime(a)))[0];
  const fee = (record.invoice?.terminal_settlement as { feeAmount?: number } | null)?.feeAmount;
  return (
    <article className="guest-bill">
      <div className="guest-bill-heading">
        {photo && <Image alt="" width={90} height={70} src={photo} unoptimized={roomPhotoNeedsDirectUrl(photo)} />}
        <div>
          <h2>{record.room_type}</h2>
          <small>{formatStayRange(record.check_in, record.check_out)} · {friendlyStatus(record.status)}</small>
        </div>
        <BookingReference value={record.confirmation_number ?? record.id} />
      </div>
      <div className="guest-bill-summary">
        <div>
          <h3><Indicator size={17} aria-hidden="true" />{label}</h3>
          {balance != null && <strong className="guest-bill-balance">{formatPeso(balance)}</strong>}
          <small>{detail}</small>
        </div>
        <dl>
          {total != null && <div><dt>{closed ? "Final charges" : "Stay total"}</dt><dd>{formatPeso(total)}</dd></div>}
          {closed && fee != null && <div><dt>Included fee</dt><dd>{formatPeso(fee)}</dd></div>}
          <div><dt>Verified payments</dt><dd>{formatPeso(paid)}</dd></div>
          {credit > 0 && <div><dt>Folio credit</dt><dd>{formatPeso(credit)}</dd></div>}
        </dl>
      </div>
      {record.refunds.length > 0 && (
        <section className="guest-bill-section">
          <h3>Refund status</h3>
          {record.refunds.map(refund => (
            <div className="guest-bill-row" key={refund.id}>
              <div><strong>{refund.reason}</strong><small>{refund.reference ? "Reference " + refund.reference : "Reference pending"}</small></div>
              <div className="guest-bill-amount">
                <strong>{formatPeso(refund.eligible_amount)}</strong>
                <StatusBadge status={refund.status} label={friendlyStatus(refund.status)} size="sm" />
              </div>
            </div>
          ))}
        </section>
      )}
      {latest && (
        <section className="guest-bill-section">
          <h3>Latest payment <StatusBadge status="paid" label="Verified" size="sm" /></h3>
          <PaymentRow payment={latest} emailAvailable={emailAvailable} timezone={hotelTimezone} latest />
        </section>
      )}
      <Activity record={record} emailAvailable={emailAvailable} timezone={hotelTimezone} latest={latest} />
      <div className="guest-bill-footer">
        <Link href={`/my-reservations/${record.id}`}><CalendarDays size={18} aria-hidden="true" />Reservation details <ArrowRight size={16} aria-hidden="true" /></Link>
        {!closed && record.status !== "checked_out" && <small>Incidentals due: {incidentalsDue}</small>}
      </div>
    </article>
  );
}
