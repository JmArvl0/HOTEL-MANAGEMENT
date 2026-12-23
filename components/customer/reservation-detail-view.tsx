"use client";

import { useRef, useState } from "react";
import { AmenitySnapshot } from "@/components/booking/amenity-snapshot";
import { StayProgress } from "./stay-progress";
import Link from "next/link";
import { BookingReference } from "@/components/booking/booking-reference";
import { ReservationStay } from "@/components/booking/reservation-stay";
import { formatArrival } from "@/lib/arrival-time-options";
import type { RoomNight } from "@/lib/room-nights";
import "./reservation-detail.css";
import {
  ArrowLeft, ArrowRight, BedDouble, BookOpenText, CarTaxiFront,
  CheckCircle2, ChevronDown, CircleAlert, ClipboardCheck, Clock3, CreditCard,
  FileText, HelpCircle, Info, ReceiptText, RotateCcw,
} from "lucide-react";
import type { AppliedPromo } from "@/lib/promo-codes";
import { formatPeso } from "@/lib/format";
import { CheckInQr, CheckInQrExpired } from "@/components/customer/check-in-qr";
import type { CancelGroup } from "@/components/customer/cancel-reservation";
import { ReservationActions } from "@/components/customer/reservation-actions";
import { HotelPdfDownload } from "@/components/ui/hotel-pdf-download";
import LoyaltyRedemptionSelector from "@/components/booking/loyalty-redemption-selector";
import { Modal } from "@/components/ui/Modal";
import {
  FLEET_RIDE_STATUS_LABELS, SERVICE_TYPE_LABELS, TRANSPORTATION_STATUS_LABELS, isAssignmentVisible, isTerminalStatus, reservationTransportationHref,
  type CustomerTransportationRequest,
} from "@/lib/transportation-display";

// All data arrives as plain serializable props from the server page — the view
// only renders and manages UI state (tabs, copy, disclosures). Money math and
// policy resolution happen server-side in the page.
export type PolicyItem = { title: string; body: React.ReactNode };

export type ReservationDetailViewData = {
  id: string;
  /** Set when the stay is one of several rooms booked together. */
  bookingGroup?: CancelGroup | null;
  confirmationNumber: string;
  roomType: string;
  photo?: string;
  illustrativePhoto?: boolean;
  remainingBalanceDue?: string;
  paymentDeadline?: string | null;
  settlement?: { collected: number | null; fee: number | null; balance: number | null };
  amenitySnapshot?: unknown;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  status: string;
  canDownloadConfirmation?: boolean;
  canDownloadFolio?: boolean;
  paymentStatus: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  roomNumber: string | null;
  identityStatus: string;
  source: string;
  specialRequests: string | null;
  expectedArrival: string | null;
  cancellationReason: string | null;
  checkInTime: string;
  checkOutTime: string;
  transportLines: { name: string; price: number; note?: string | null }[];
  breakfastLines?: { label: string; amount: number }[];
  promo?: AppliedPromo | null;
  breakfastIncluded?: boolean;
  policyText: string;
  policyItems?: PolicyItem[];
  cancellationPolicy?: {
    fullRefundDays: number;
    partialRefundDays: number;
    partialRefundPercent: number;
    noShowCutoffTime: string;
    hotelTimezone: string;
  };
  pendingNotice: string | null;
  money: {
    stayTotal: number;
    folioTotal: number;
    depositRequired: number;
    paid: number;
    balance: number;
    nightly: number;
    creditBalance?: number;
  };
  adjustments?: { id: string; reason: string; direction: string; amount: number; createdAt: string }[];
  charges: { id: string; description: string; category: string; amount: number; status: string; createdAt: string }[];
  roomNights: RoomNight[];
  payments: { id: string; amount: number; method: string; purpose: string; status: string; createdAt: string }[];
  refunds: { id: string; reason: string; eligibleAmount: number; status: string; createdAt: string }[];
  changeRequests: { id: string; reason: string; status: string; executionStatus: string; requestedCheckIn: string | null; requestedCheckOut: string | null; requestedRoomType: string | null; createdAt: string }[];
  transportation: CustomerTransportationRequest[];
  canArrangeTransportation?: boolean;
};

const friendly = (value: string) =>
  value.replaceAll("_", " ").replace(/^./, (char) => char.toUpperCase());
const formatStayDate = (value: string) =>
  new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
const formatStamp = (value: string) =>
  new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));

// Presentation mapping only — database statuses are never renamed for display.
const CHANGE_STATUS_LABEL: Record<string, string> = {
  pending: "Under review",
  approved: "Approved — preparing your update",
  executed: "Change completed",
  rejected: "Change request declined",
  cancelled: "Change request withdrawn",
};
// Presentation mapping only — database refund statuses are never renamed.
// Pending refunds are handed to Finance (finance_handoffs) for payout.
const REFUND_STATUS_LABEL: Record<string, string> = {
  pending: "Refund in process",
  processed: "Completed",
  failed: "Failed",
};
const openChangeStatus = (status: string) => ["pending", "approved"].includes(status);
const terminal = (status: string) => ["cancelled", "no_show"].includes(status);

type TabKey = "stay" | "folio" | "transportation" | "policy";
const TABS: { key: TabKey; label: string; icon: typeof BedDouble }[] = [
  { key: "stay", label: "Stay", icon: BedDouble },
  { key: "folio", label: "Charges & payments", icon: ReceiptText },
  { key: "transportation", label: "Transportation", icon: CarTaxiFront },
  { key: "policy", label: "Policy", icon: FileText },
];

function DetailRow({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function ActivityGroup({
  title, icon: Icon, count, children,
}: { title: string; icon: typeof ReceiptText; count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  if (!count) return null;
  return (
    <div className="crd-activity-group">
      <button
        type="button"
        className="crd-activity-heading"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon size={15} aria-hidden="true" />
        <span>{title}</span>
        <b>{count}</b>
        <ChevronDown size={15} aria-hidden="true" className="crd-activity-chevron" data-open={open} />
      </button>
      {open && <div className="crd-activity-list">{children}</div>}
    </div>
  );
}

function TimelineDot({ tone }: { tone: "payment" | "refund" | "charge" | "change" }) {
  return <i className={`crd-activity-dot ${tone}`} aria-hidden="true" />;
}

export function ReservationDetailView({ data, breakfast, group }: { data: ReservationDetailViewData; breakfast?: React.ReactNode; group?: React.ReactNode }) {
  const [tab, setTab] = useState<TabKey>("stay");
  const [refundInfoOpen, setRefundInfoOpen] = useState(false);

  const cancellationPolicy = data.cancellationPolicy ?? {
    fullRefundDays: 14,
    partialRefundDays: 7,
    partialRefundPercent: 50,
    noShowCutoffTime: "11:59 PM",
    hotelTimezone: "Asia/Manila",
  };
  const isNoShow = Boolean(
    data.cancellationReason &&
    (data.cancellationReason.toLowerCase().includes("no-show") ||
     data.cancellationReason.toLowerCase().includes("no show"))
  );

  const tabNodes = useRef<Partial<Record<TabKey, HTMLButtonElement>>>({});
  const onTabKeyDown = (event: React.KeyboardEvent, key: TabKey) => {
    const order = TABS.map((t) => t.key);
    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : event.key === "Home" ? -order.indexOf(key) : event.key === "End" ? order.length - 1 - order.indexOf(key) : 0;
    if (!delta) return;
    event.preventDefault();
    const next = order[(order.indexOf(key) + delta + order.length) % order.length];
    setTab(next);
    tabNodes.current[next]?.focus();
  };

  const closed = terminal(data.status);
  const activeStay = ["confirmed", "checked_in"].includes(data.status);
  const pending = data.status === "pending";
  const completed = data.status === "checked_out";
  const visibleRoom = data.status === "checked_in" || completed ? data.roomNumber : null;
  const StatusIcon = closed ? CircleAlert : pending ? Clock3 : CheckCircle2;

  function viewFolio() {
    setTab("folio");
    const target = tabNodes.current.folio;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "start" });
  }

  const money = data.money;
  const balance = closed ? data.settlement?.balance : money.balance;
  const balanceText = balance == null ? "Unavailable" : formatPeso(balance);
  const collected = closed && data.settlement ? data.settlement.collected : money.paid;
  const balanceTerms = data.remainingBalanceDue === "At hotel / check-in according to hotel policy"
    ? "At the hotel on check-in"
    : data.remainingBalanceDue;
  const paidRatio = money.folioTotal > 0 ? Math.max(0, Math.min(100, Math.round((money.paid / money.folioTotal) * 100))) : 0;
  // Newest first from the server; the first unresolved row is the active one.
  const openRequestRow = data.changeRequests.find((request) => openChangeStatus(request.status)) ?? null;
  const changeHistory = data.changeRequests.filter(request => request !== openRequestRow);
  // The active refund outcome for a cancelled stay: prefer an actionable
  // request, otherwise the most recent row. Policy refunds are created
  // automatically on cancellation — the UI offers tracking, never a new claim.
  const activeRefund =
    data.refunds.find((refund) => refund.status === "pending" || refund.status === "processed") ??
    data.refunds[0] ??
    null;

  return (
    <div className="customer-reservation-detail booking-result manage-stay">
      <nav className="manage-nav" aria-label="Reservation navigation">
        <Link href="/my-reservations"><ArrowLeft size={16} aria-hidden="true" /> My reservations</Link>
        <Link href="/account/stay-guide">Stay guide & directions <ArrowRight size={16} aria-hidden="true" /></Link>
      </nav>
      <header className="result-header customer-reservation-heading" data-tone={closed ? "attention" : pending ? "pending" : "success"}>
        <StatusIcon className="result-icon" size={40} strokeWidth={1.6} aria-hidden="true" />
        <div>
          <h1>Manage reservation</h1>
          <p>{pending ? data.pendingNotice ?? "Awaiting payment confirmation." : friendly(data.status)}
            {closed && data.cancellationReason && <> · {data.cancellationReason}</>}
          </p>
        </div>
        <BookingReference value={data.confirmationNumber} />
      </header>
      {pending && <Link className="btn btn-accent manage-payment" href={`/booking/confirmation/${data.id}`}>Check payment status</Link>}
      {pending && <StayProgress stage={data.payments.some(payment => payment.status === "pending_verification" && ["manual_gcash", "manual_bank_transfer"].includes(payment.method)) ? "verification" : "payment"} />}
      {openRequestRow && (
        <section className="crd-change-status" aria-label="Reservation change request status">
          <h2><span role="status">{openRequestRow.status === "pending" ? "Change request under review" : "Change approved · Update in progress"}</span></h2>
          <p>Your current booking stays in place until the update is complete.</p>
          <dl>
            <div><dt>Requested</dt><dd>{[
              openRequestRow.requestedCheckIn && openRequestRow.requestedCheckOut ? `${formatStayDate(openRequestRow.requestedCheckIn)} – ${formatStayDate(openRequestRow.requestedCheckOut)}` : null,
              openRequestRow.requestedRoomType,
            ].filter(Boolean).join(" · ") || "See request details"}</dd></div>
            <div><dt>Submitted</dt><dd>{formatStamp(openRequestRow.createdAt)}</dd></div>
            <div><dt>Reason</dt><dd>&ldquo;{openRequestRow.reason}&rdquo;</dd></div>
          </dl>
        </section>
      )}
      {(data.status === "cancelled" || (closed && activeRefund)) && (
        <section className="crd-refund-status" aria-label="Refund status">
          <h2>Refund details</h2>
          {activeRefund ? (
            <>
              <p className="crd-change-state">{activeRefund.status === "processed" ? "Refund issued" : "Eligible refund"} {formatPeso(activeRefund.eligibleAmount)}</p>
              <dl>
                <div><dt>Status</dt><dd>{REFUND_STATUS_LABEL[activeRefund.status] ?? friendly(activeRefund.status)}</dd></div>
              </dl>
              <p>{activeRefund.status === "processed" ? "Finance has processed your refund." : activeRefund.status === "failed" ? "Contact Front Desk for help with this refund." : "Finance is processing your refund."}</p>
              <Link className="customer-inline-action" href="/account/payments?stay=cancelled&pay=refund"><ReceiptText size={15} />View refund status</Link>
            </>
          ) : (
            <>
              <p className="crd-change-state">No refund due</p>
              <p>This cancellation is not eligible for a refund under the policy that applies to this reservation.</p>
              <button
                type="button"
                className="customer-inline-action crd-refund-more-btn"
                onClick={() => setRefundInfoOpen(true)}
                aria-label="See more details about why no refund is due"
              >
                <HelpCircle size={15} aria-hidden="true" />
                <span>See more</span>
              </button>
            </>
          )}
        </section>
      )}
      <div className="result-layout deposit-confirmation" data-pass={activeStay || closed || completed || undefined}>
        <ReservationStay
          className="customer-reservation-hero"
          roomType={data.roomType}
          roomNumber={visibleRoom}
          photo={data.photo}
          illustrativePhoto={data.illustrativePhoto}
          assignmentNote={pending || data.status === "confirmed" ? "Final room assignment at check-in" : undefined}
          checkIn={data.checkIn} checkOut={data.checkOut}
          checkInTime={data.checkInTime} checkOutTime={data.checkOutTime}
          nights={data.nights} guests={data.guests}
        />
        {activeStay && <CheckInQr reservationId={data.id} confirmationNumber={data.confirmationNumber} checkedIn={data.status === "checked_in"} />}
        {(completed || closed) && <CheckInQrExpired completed={completed} />}
        <div className="crd-folio-strip">
          <section className="result-finance" aria-label="Payment summary">
            <h2>{closed ? "Final charges" : "Payment summary"}</h2>
            <dl>
              <div className="result-balance">
                <dt>{closed ? "Final balance" : pending ? "Required deposit" : "Remaining balance"}</dt>
                <dd>{pending ? formatPeso(money.depositRequired) : balanceText}</dd>
              </div>
              {pending && data.paymentDeadline && (
                <div className="manage-due"><dt>Sandbox checkout deadline</dt><dd>
                  <time dateTime={data.paymentDeadline}>{new Date(data.paymentDeadline).toLocaleString("en-PH", {
                    timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short",
                  })} (Philippine time)</time>
                </dd></div>
              )}
              {!closed && balance != null && balance > 0 && !completed && balanceTerms && (
                <div className="manage-due"><dt>{pending ? "Remaining balance due" : "Balance due"}</dt><dd>{balanceTerms}</dd></div>
              )}
              {closed ? (
                <>
                  <DetailRow term="Original payments">{collected == null ? "Unavailable" : formatPeso(collected)}</DetailRow>
                  {data.settlement?.fee != null && <DetailRow term={data.status === "no_show" ? "No-show fee" : "Cancellation fee"}>{formatPeso(data.settlement.fee)}</DetailRow>}
                </>
              ) : (
                <>
                  <DetailRow term="Total charges">{formatPeso(money.folioTotal)}</DetailRow>
                  <DetailRow term="Amount paid">{formatPeso(money.paid)}</DetailRow>
                  <DetailRow term="Payment status">{friendly(data.paymentStatus)}</DetailRow>
                </>
              )}
            </dl>
            {closed && balance == null && <p>Contact the front desk to confirm the final balance.</p>}
            {!closed && money.folioTotal > 0 && (
              <div className="crd-folio-bar" role="progressbar" aria-valuenow={paidRatio} aria-valuemin={0} aria-valuemax={100} aria-label="Portion of charges paid">
                <div className="crd-folio-fill" style={{ transform: `scaleX(${paidRatio / 100})` }} />
              </div>
            )}
            <button type="button" className="btn btn-soft" onClick={viewFolio}>
              View charges & payments <ArrowRight size={16} aria-hidden="true" />
            </button>
          </section>
          <div className="manage-actions">
            <ReservationActions id={data.id} status={data.status} checkIn={data.checkIn} checkOut={data.checkOut}
              roomType={data.roomType} openRequest={openRequestRow} breakfastIncluded={data.breakfastIncluded} group={data.bookingGroup} />
            {data.canDownloadConfirmation && <HotelPdfDownload kind="booking-confirmation" id={data.id} label="Download confirmation PDF" />}
            {data.canDownloadFolio && <HotelPdfDownload kind="checkout-folio" id={data.id} label="Download folio PDF" />}
          </div>
        </div>
      </div>
      {group}
      {breakfast}
      <div className="crd-tabs" role="tablist" aria-label="Reservation details">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            ref={(node) => { tabNodes.current[key] = node ?? undefined; }}
            type="button"
            role="tab"
            id={`crd-tab-${key}`}
            aria-selected={tab === key}
            aria-controls={`crd-panel-${key}`}
            tabIndex={tab === key ? 0 : -1}
            className={tab === key ? "active" : ""}
            onClick={() => setTab(key)}
            onKeyDown={(event) => onTabKeyDown(event, key)}
          >
            <Icon size={15} aria-hidden="true" />{label}
          </button>
        ))}
      </div>

      <section className="customer-detail-card crd-panel" role="tabpanel" id="crd-panel-stay" aria-labelledby="crd-tab-stay" hidden={tab !== "stay"}>
        <h2>Guest details</h2>
        <dl>
          <DetailRow term="Guest">{data.guestName}</DetailRow>
          <DetailRow term="Email">{data.guestEmail}</DetailRow>
          <DetailRow term="Mobile">{data.guestPhone}</DetailRow>
          {data.expectedArrival && <DetailRow term="Expected arrival">{formatArrival(data.expectedArrival)}</DetailRow>}
          <DetailRow term="Identity check">{friendly(data.identityStatus)}</DetailRow>
          <DetailRow term="Booking source">{friendly(data.source)}</DetailRow>
        </dl>
        <AmenitySnapshot value={data.amenitySnapshot} />
        {data.specialRequests && (
          <div className="customer-special-request"><strong>Special requests</strong><p>{data.specialRequests}</p></div>
        )}
        {data.transportLines.length > 0 && (
          <div className="customer-special-request"><strong>Hotel transport</strong><p>{data.transportLines.map((line) => <span key={line.name}>{line.name} · {formatPeso(line.price)}</span>)}<small className="summary-note">Included in your stay total and covered by the reservation deposit. Total {formatPeso(data.transportLines.reduce((sum, line) => sum + line.price, 0))}.</small></p></div>
        )}
      </section>

      <section className="customer-detail-card crd-panel" role="tabpanel" id="crd-panel-folio" aria-labelledby="crd-tab-folio" hidden={tab !== "folio"}>
        <h2>Charges &amp; payments</h2>
        <dl>
          <DetailRow term={closed ? "Original stay total" : data.nights === 1 ? "Stay · 1 night" : `Nightly rate × ${data.nights} nights`}>
            {formatPeso(closed ? money.stayTotal : money.nightly * data.nights)}
          </DetailRow>
          {!closed && data.breakfastLines?.map(line => <DetailRow key={line.label} term={line.label}>{line.amount ? formatPeso(line.amount) : "Included"}</DetailRow>)}
          {!closed && data.promo && <>
            <DetailRow term={`Promo ${data.promo.code}`}>{formatPeso(-data.promo.discount)}</DetailRow>
            <DetailRow term="Stay total">{formatPeso(money.stayTotal)}</DetailRow>
          </>}
          {money.stayTotal !== money.folioTotal && !closed && <DetailRow term="Total after adjustments">{formatPeso(money.folioTotal)}</DetailRow>}
          {!!money.creditBalance && <DetailRow term="Refundable credit">{formatPeso(money.creditBalance)}</DetailRow>}
          {collected != null && <DetailRow term={closed ? "Original payments" : "Amount paid"}>{formatPeso(collected)}</DetailRow>}
          <div className="detail-balance"><dt>{closed ? "Final balance" : "Remaining balance"}</dt><dd>{balanceText}</dd></div>
        </dl>
        {!closed && <LoyaltyRedemptionSelector reservationId={data.id} folioBalance={money.balance} />}

        <div className="crd-activity">
          <ActivityGroup title="Room charges by night" icon={BedDouble} count={data.roomNights.length}>
            {data.roomNights.map((night) => (
              <div key={night.date} className="crd-activity-row">
                <TimelineDot tone="charge" />
                <div><b>Night of {formatStayDate(night.date)}</b><small>Already in your stay total</small></div>
                <span>{formatPeso(night.amount)}</span>
              </div>
            ))}
          </ActivityGroup>
          <ActivityGroup title="Additional charges" icon={CreditCard} count={data.charges.length}>
            {data.charges.map((charge) => (
              <div key={charge.id} className="crd-activity-row">
                <TimelineDot tone="charge" />
                <div><b>{charge.description}</b><small>{friendly(charge.category)} · {formatStamp(charge.createdAt)}{charge.status === "reversed" ? " · Reversed" : charge.status === "partially_reversed" ? " · Partially reversed" : ""}</small></div>
                <span>{formatPeso(charge.amount)}</span>
              </div>
            ))}
          </ActivityGroup>
          <ActivityGroup title="Credits & adjustments" icon={ReceiptText} count={data.adjustments?.length ?? 0}>
            {(data.adjustments ?? []).map((adjustment) => (
              <div key={adjustment.id} className="crd-activity-row">
                <TimelineDot tone="refund" />
                <div><b>{adjustment.reason}</b><small>{formatStamp(adjustment.createdAt)}</small></div>
                <span>{adjustment.direction === "credit" ? "−" : "+"}{formatPeso(adjustment.amount)}</span>
              </div>
            ))}
          </ActivityGroup>
          <ActivityGroup title="Transactions" icon={ReceiptText} count={data.payments.length}>
            {data.payments.map((payment) => (
              <div key={payment.id} className="crd-activity-row">
                <TimelineDot tone="payment" />
                <div><b>{friendly(payment.purpose)} · {payment.method === "gateway_xendit" ? "Xendit" : friendly(payment.method)}</b><small>{friendly(payment.status)} · {formatStamp(payment.createdAt)}</small></div>
                <span>{formatPeso(payment.amount)}{payment.status === "paid" && payment.purpose !== "refund" && <> · <Link href={`/account/receipts/${payment.id}`}>Receipt</Link></>}</span>
              </div>
            ))}
          </ActivityGroup>
          <ActivityGroup title="Refund requests" icon={RotateCcw} count={data.refunds.length}>
            {data.refunds.map((refund) => (
              <div key={refund.id} className="crd-activity-row">
                <TimelineDot tone="refund" />
                <div><b>{refund.reason}</b><small>{REFUND_STATUS_LABEL[refund.status] ?? friendly(refund.status)} · {formatStamp(refund.createdAt)}</small></div>
                <span>{formatPeso(refund.eligibleAmount)}</span>
              </div>
            ))}
          </ActivityGroup>
          <ActivityGroup title="Change requests" icon={ClipboardCheck} count={changeHistory.length}>
            {changeHistory.map((request) => (
              <div key={request.id} className="crd-activity-row">
                <TimelineDot tone="change" />
                <div><b>{request.reason}</b><small>{CHANGE_STATUS_LABEL[request.status] ?? friendly(request.status)} · {formatStamp(request.createdAt)}</small></div>
                <span>—</span>
              </div>
            ))}
          </ActivityGroup>
          {!data.roomNights.length && !data.charges.length && !data.adjustments?.length && !data.payments.length && !data.refunds.length && !changeHistory.length && (
            <div className="crd-activity-empty"><ReceiptText /><p>Your transactions will appear here.</p></div>
          )}
        </div>
        <Link className="customer-inline-action" href="/account/payments"><ReceiptText size={15} />View all payments</Link>
        <Link className="customer-inline-action" href={`/account/requests?reservation=${encodeURIComponent(data.id)}${activeStay ? "&arrange=1" : ""}`}>
          <BookOpenText size={15} />{activeStay ? "Submit a guest request" : "View guest requests"}
        </Link>
      </section>

      <section className="customer-detail-card crd-panel" role="tabpanel" id="crd-panel-transportation" aria-labelledby="crd-tab-transportation" hidden={tab !== "transportation"}>
        <h2>Transportation</h2>
        {data.transportation.length > 0 ? (
          <div className="crd-transport-list">
            {data.transportation.map((trip) => (
              <article key={trip.id} className="crd-transport-card">
                <header>
                  <b>{SERVICE_TYPE_LABELS[trip.service_type]}</b>
                  {!trip.rideUpdates.length && <span className={`customer-status ${trip.status.toLowerCase()}`}>{TRANSPORTATION_STATUS_LABELS[trip.status]}</span>}
                </header>
                <p>{trip.pickup_location} → {trip.dropoff_location}</p>
                <small>{formatStayDate(trip.pickup_date)} · {trip.pickup_time}{trip.passenger_count ? ` · ${trip.passenger_count} passenger${trip.passenger_count !== 1 ? "s" : ""}` : ""}</small>
                {trip.return_location && trip.return_date && <small>Return · {formatStayDate(trip.return_date)} · {trip.return_time} · {trip.dropoff_location} → {trip.return_location}</small>}
                {isAssignmentVisible(trip.status) && (trip.driver_name || trip.vehicle_type) && <small>{[trip.driver_name, trip.vehicle_type].filter(Boolean).join(" · ")}</small>}
                {trip.rideUpdates.map(({ leg, status }) => <small key={leg}>{leg === "RETURN" ? "Return ride" : "Outbound ride"} · {FLEET_RIDE_STATUS_LABELS[status]}</small>)}
                {trip.fare_amount != null ? <small>Confirmed fare · {formatPeso(trip.fare_amount)}</small> : !isTerminalStatus(trip.status) && <small>Fare to be confirmed</small>}
                {trip.customer_visible_notes && <small className="crd-transport-note">{trip.customer_visible_notes}</small>}
              </article>
            ))}
          </div>
        ) : (
          <div className="crd-activity-empty"><CarTaxiFront /><p>No transportation arranged for this stay.</p></div>
        )}
        {data.transportation.length > 0
          ? <Link className="customer-inline-action" href={reservationTransportationHref(data.id)}><CarTaxiFront size={15} />View transportation details</Link>
          : data.canArrangeTransportation && <Link className="customer-inline-action" href={reservationTransportationHref(data.id, true)}><CarTaxiFront size={15} />Arrange a ride</Link>}
      </section>

      <section className="customer-policy crd-panel" role="tabpanel" id="crd-panel-policy" aria-labelledby="crd-tab-policy" hidden={tab !== "policy"}>
        <h2>Policies for this reservation</h2>
        {data.pendingNotice && <p className="crd-policy-notice">{data.pendingNotice}</p>}
        {data.policyItems && data.policyItems.length > 0 ? (
          <ul className="crd-policy-list">
            {data.policyItems.map((item) => (
              <li key={item.title} className="crd-policy-card">
                <details>
                  <summary>{item.title}<ChevronDown size={18} aria-hidden="true" /></summary>
                  <div className="crd-policy-body">{item.body}</div>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <p className="crd-policy-fallback">{data.policyText}</p>
        )}
      </section>

      {/* Refund eligibility explanation modal */}
      <Modal
        isOpen={refundInfoOpen}
        onClose={() => setRefundInfoOpen(false)}
        title="Refund Policy & Eligibility"
        description={`Reservation ${data.confirmationNumber} · ${data.roomType}`}
        size="md"
        headerVariant="branded"
        portal={true}
        footer={
          <div className="prompt-actions">
            <button
              type="button"
              className="btn btn-soft"
              onClick={() => setRefundInfoOpen(false)}
            >
              Close
            </button>
            <Link
              href="/account/help"
              className="btn btn-accent"
              onClick={() => setRefundInfoOpen(false)}
            >
              Help &amp; Support
            </Link>
          </div>
        }
      >
        <div className="crd-refund-modal">
          {collected == null ? (
            <p>Payment history is unavailable. Contact the front desk to review this cancellation.</p>
          ) : collected === 0 ? (
            <div className="crd-refund-reason-card info">
              <span className="crd-refund-reason-icon" aria-hidden="true">
                <Info size={18} />
              </span>
              <div className="crd-refund-reason-text">
                <h3>No payments or deposits collected</h3>
                <p>
                  No reservation deposit or stay payment was collected or verified for this booking prior to cancellation. Because the verified deposit and amount paid were {formatPeso(0)}, there is no collected payment balance to refund.
                </p>
              </div>
            </div>
          ) : isNoShow ? (
            <div className="crd-refund-reason-card warning">
              <span className="crd-refund-reason-icon" aria-hidden="true">
                <Info size={18} />
              </span>
              <div className="crd-refund-reason-text">
                <h3>No-show forfeiture</h3>
                <p>
                  This reservation was marked as a no-show past the property&apos;s arrival cutoff time ({cancellationPolicy.noShowCutoffTime}). Under Haven&apos;s booking policy, deposits for no-show reservations are non-refundable.
                </p>
              </div>
            </div>
          ) : (
            <div className="crd-refund-reason-card warning">
              <span className="crd-refund-reason-icon" aria-hidden="true">
                <Info size={18} />
              </span>
              <div className="crd-refund-reason-text">
                <h3>Non-refundable notice window</h3>
                <p>
                  Under the cancellation policy agreed to at booking, cancellations submitted less than {cancellationPolicy.partialRefundDays} days before scheduled arrival forfeit the reservation deposit.
                </p>
              </div>
            </div>
          )}

          <div className="crd-refund-summary-box">
            <div className="crd-refund-summary-head">Reservation financial breakdown</div>
            <div className="crd-refund-summary-grid">
              <div className="crd-refund-summary-item">
                <span>Original stay total</span>
                <strong>{formatPeso(money.stayTotal)}</strong>
              </div>
              <div className="crd-refund-summary-item">
                <span>Original payments</span>
                <strong>{collected == null ? "Unavailable" : formatPeso(collected)}</strong>
              </div>
              <div className="crd-refund-summary-item">
                <span>Balance outstanding</span>
                <strong>{balanceText}</strong>
              </div>
              <div className="crd-refund-summary-item">
                <span>Eligible refund due</span>
                <strong className="highlight-zero">{formatPeso(0)}</strong>
              </div>
            </div>
          </div>

          <div className="crd-refund-policy-section">
            <h4>Booking cancellation policy rules</h4>
            <div className="crd-refund-tiers-mini">
              <div className="crd-refund-tier-chip">
                <b>100% Refund</b>
                <small>&ge; {cancellationPolicy.fullRefundDays} days before arrival</small>
              </div>
              <div className="crd-refund-tier-chip">
                <b>{cancellationPolicy.partialRefundPercent}% Refund</b>
                <small>&ge; {cancellationPolicy.partialRefundDays} days before arrival</small>
              </div>
              <div className={`crd-refund-tier-chip ${collected != null && collected > 0 ? "active-outcome" : ""}`}>
                <b>Non-Refundable</b>
                <small>&lt; {cancellationPolicy.partialRefundDays} days before arrival</small>
              </div>
            </div>
            <p className="crd-refund-policy-footnote">
              Arrival day cutoff: past {cancellationPolicy.noShowCutoffTime} on arrival forfeits the deposit.
            </p>
          </div>

          <div className="crd-refund-help-note">
            <strong>Extenuating circumstances:</strong> If this cancellation was caused by an unexpected medical emergency or travel disruption, please visit our Help &amp; Support page or contact Guest Concierge to have your reservation reviewed.
          </div>
        </div>
      </Modal>
    </div>
  );
}
