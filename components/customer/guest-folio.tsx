import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Banknote, BedDouble, CalendarDays, CircleAlert, CircleCheck, Clock3, ReceiptText, Scale, Undo2, Wallet } from "lucide-react";
import { BillingCoast } from "@/components/folios/billing-overview";
import { BookingReference } from "@/components/booking/booking-reference";
import { GuestActivity, GuestFolioDesk } from "./guest-folio-desk";
import { ReceiptAction } from "./receipt-action";
import { StatusBadge } from "@/components/ui";
import { policyFromSnapshot } from "@/lib/booking";
import { financialPaymentState, formatStayRange, friendlyStatus, guestFolioAmounts, reservationCategory, type getCustomerFolioDetails } from "@/lib/customer";
import { formatHotelDateTime, formatPeso } from "@/lib/format";
import { operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { pendingPaymentLabel } from "@/lib/payment-display";
import { receiptEligible } from "@/lib/receipt";
import { roomPhotoNeedsDirectUrl, roomPrimary } from "@/lib/room-images";
import "./guest-finance.css";

type FinancialRecord = Awaited<ReturnType<typeof getCustomerFolioDetails>>[number];
type Payment = FinancialRecord["payments"][number];
const paymentTime = (payment: Payment) => payment.verified_at ?? payment.submitted_at ?? payment.created_at;

export function FolioDesk({ records, emailAvailable, catalog, today }: {
  records: FinancialRecord[]; emailAvailable: boolean; catalog: { name: string; photos?: string[] }[]; today: string;
}) {
  const stays = records.map(record => {
    const { balance, credit } = guestFolioAmounts(record);
    const state = financialPaymentState(record);
    const showCredit = balance === 0 && credit > 0 && state !== "pending";
    const paymentLabel = balance == null ? "Unavailable" : ({
      settled: "Settled", due: "Balance due", refund: "Refund", pending: "Verifying", unavailable: "Unavailable",
    })[state];
    const photo = roomPrimary(catalog.find(room => room.name === record.room_type)?.photos, record.room_type);
    return {
      id: record.id, title: record.room_type, dates: formatStayRange(record.check_in, record.check_out),
      group: reservationCategory(record, today), reference: record.confirmation_number ?? record.id,
      state: showCredit ? "credit" as const : state,
      status: showCredit ? paymentLabel + " · Credit" : paymentLabel,
      amount: balance == null ? null : formatPeso(showCredit ? credit : balance),
      thumbnail: photo ? <Image src={photo} alt="" width={48} height={48} unoptimized={roomPhotoNeedsDirectUrl(photo)} />
        : <BedDouble size={20} aria-hidden="true"/>,
      detail: <FolioCard key={record.id} record={record} emailAvailable={emailAvailable}/>,
    };
  });
  return <GuestFolioDesk key={records.map(record => record.id).join(",")} stays={stays}/>;
}

function balanceSummary(record: FinancialRecord) {
  const state = financialPaymentState(record);
  const { balance, closed, credit } = guestFolioAmounts(record);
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
    icon: Undo2, label: "Refund activity", detail: null,
  };
  if (state === "settled") return {
    icon: CircleCheck, label: "No balance due", detail: credit > 0 ? "Credit remains on this folio." : null,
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

function PaymentRow({ payment, emailAvailable, timezone, latest }: {
  payment: Payment; emailAvailable: boolean; timezone: string; latest: boolean;
}) {
  const eligible = receiptEligible(payment);
  const method = payment.method === "gateway_xendit" ? "Xendit" : friendlyStatus(payment.method);
  const Icon = payment.purpose === "refund" ? Undo2 : Banknote;
  return (
    <section className="guest-bill-row" data-paid={eligible}>
      <Icon size={17} aria-hidden="true" />
      <div>
        {latest && <h3>Latest payment</h3>}
        <strong>{friendlyStatus(payment.purpose)}</strong>
        <small>{formatHotelDateTime(paymentTime(payment), timezone)} · {method}</small>
        {payment.reference && <small>Ref. {payment.reference}</small>}
      </div>
      <div className="guest-bill-amount">
        <strong>{payment.purpose === "refund" ? "−" : ""}{formatPeso(payment.amount)}</strong>
        <StatusBadge status={payment.status} label={eligible ? "Verified" : pendingPaymentLabel(payment.status, payment.method) ?? friendlyStatus(payment.status)} size="sm" />
      </div>
      {eligible && <ReceiptAction paymentId={payment.id} emailAvailable={emailAvailable} />}
    </section>
  );
}

function Activity({ record, emailAvailable, timezone, latest }: {
  record: FinancialRecord; emailAvailable: boolean; timezone: string; latest?: Payment;
}) {
  const entries = [
    ...record.payments.map(payment => ({
      key: "payment-" + payment.id, date: paymentTime(payment),
      payment: true, receipt: receiptEligible(payment),
      row: <PaymentRow payment={payment} emailAvailable={emailAvailable} timezone={timezone} latest={payment === latest} />,
    })),
    ...record.charges.map(charge => ({
      key: "charge-" + charge.id, date: charge.created_at,
      row: <div className="guest-bill-row">
        <ReceiptText size={17} aria-hidden="true"/>
        <div><strong>{charge.description}</strong><small>{formatHotelDateTime(charge.created_at, timezone)} · {friendlyStatus(charge.category)}</small></div>
        <div className="guest-bill-amount">
          {charge.status === "reversed" ? <><s>{formatPeso(charge.amount)}</s><small>Reversed</small></> : <strong>{formatPeso(charge.amount)}</strong>}
        </div>
      </div>,
    })),
    ...record.adjustments.map(item => ({
      key: "adjustment-" + item.id, date: item.created_at,
      row: <div className="guest-bill-row">
        <Scale size={17} aria-hidden="true"/>
        <div><strong>{item.reason}</strong><small>{formatHotelDateTime(item.created_at, timezone)} · {friendlyStatus(item.transaction_type)}</small></div>
        <strong>{item.direction === "credit" ? "−" : "+"}{formatPeso(item.amount)}</strong>
      </div>,
    })),
  ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return <GuestActivity entries={entries}/>;
}

export function FolioCard({ record, emailAvailable }: {
  record: FinancialRecord; emailAvailable: boolean;
}) {
  const { total, paid, balance, credit, closed } = guestFolioAmounts(record);
  const { icon: Indicator, label, detail } = balanceSummary(record);
  const { hotelTimezone, incidentalsDue } = operationalPolicyFromSnapshot(record.operational_policy_snapshot);
  const latest = record.payments.filter(receiptEligible)
    .sort((a, b) => Date.parse(paymentTime(b)) - Date.parse(paymentTime(a)))[0];
  const fee = (record.invoice?.terminal_settlement as { feeAmount?: number } | null)?.feeAmount;
  return (
    <article className="guest-bill">
      <div className="guest-bill-heading">
        <BillingCoast />
        <div className="guest-bill-stay">
          <span>{friendlyStatus(record.status)}</span>
          <BookingReference value={record.confirmation_number ?? record.id} />
        </div>
        <h2>{record.room_type}</h2>
        <small><CalendarDays size={15} aria-hidden="true" />{formatStayRange(record.check_in, record.check_out)}</small>
      </div>
      <div className="guest-bill-summary">
        <div data-state={financialPaymentState(record)}>
          <h3><Indicator size={17} aria-hidden="true" />{label}</h3>
          {balance != null && <strong className="guest-bill-balance">{formatPeso(balance)}</strong>}
          {detail && <small>{detail}</small>}
        </div>
        <Link href={`/my-reservations/${record.id}`}>Reservation details <ArrowUpRight size={16} aria-hidden="true" /></Link>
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
              <Undo2 size={17} aria-hidden="true"/>
              <div><strong>{refund.reason}</strong><small>{refund.reference ? "Reference " + refund.reference : "Reference pending"}</small></div>
              <div className="guest-bill-amount">
                <strong>{formatPeso(refund.eligible_amount)}</strong>
                <StatusBadge status={refund.status} label={friendlyStatus(refund.status)} size="sm" />
              </div>
            </div>
          ))}
        </section>
      )}
      <Activity record={record} emailAvailable={emailAvailable} timezone={hotelTimezone} latest={latest} />
      {!closed && record.status !== "checked_out" && <small className="guest-bill-footer">Incidentals due: {incidentalsDue}</small>}
    </article>
  );
}
