"use client";

import { useCallback, useRef, useState } from "react";
import { AmenitySnapshot } from "@/components/booking/amenity-snapshot";
import { StayProgress } from "./stay-progress";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, BedDouble, BookOpenText, CalendarDays, CarTaxiFront,
  Check, ChevronDown, ClipboardCheck, CreditCard, Copy,
  FileText, HelpCircle, Info, ReceiptText, RotateCcw, Users,
} from "lucide-react";
import { formatPeso } from "@/lib/format";
import { CheckInQr, CheckInQrExpired } from "@/components/customer/check-in-qr";
import { ReservationActions, type OpenChangeRequest } from "@/components/customer/reservation-actions";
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
  confirmationNumber: string;
  roomType: string;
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

const STATUS_STEPS = ["pending", "confirmed", "checked_in", "checked_out"] as const;
const STEP_LABELS: Record<string, string> = { pending: "Pending", confirmed: "Confirmed", checked_in: "Checked in", checked_out: "Checked out" };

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
  { key: "folio", label: "Folio & activity", icon: ReceiptText },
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

export function ReservationDetailView({ data, breakfast }: { data: ReservationDetailViewData; breakfast?: React.ReactNode }) {
  const [tab, setTab] = useState<TabKey>("stay");
  const [copied, setCopied] = useState(false);
  const [refundInfoOpen, setRefundInfoOpen] = useState(false);
  const router = useRouter();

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

  const goBack = useCallback(() => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/my-reservations");
  }, [router]);

  const copyCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(data.confirmationNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard unavailable — no-op, the code remains selectable text */ }
  }, [data.confirmationNumber]);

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

  const currentStep = terminal(data.status) ? -1 : STATUS_STEPS.indexOf(data.status as (typeof STATUS_STEPS)[number]);

  const money = data.money;
  const paidRatio = money.folioTotal > 0 ? Math.min(100, Math.round((money.paid / money.folioTotal) * 100)) : 0;
  // Newest first from the server; the first unresolved row is the active one.
  const openRequestRow = data.changeRequests.find((request) => openChangeStatus(request.status)) ?? null;
  const openRequest: OpenChangeRequest | null = openRequestRow
    ? {
        requestedCheckIn: openRequestRow.requestedCheckIn,
        requestedCheckOut: openRequestRow.requestedCheckOut,
        requestedRoomType: openRequestRow.requestedRoomType,
        reason: openRequestRow.reason,
      }
    : null;
  // The active refund outcome for a cancelled stay: prefer an actionable
  // request, otherwise the most recent row. Policy refunds are created
  // automatically on cancellation — the UI offers tracking, never a new claim.
  const activeRefund =
    data.refunds.find((refund) => refund.status === "pending" || refund.status === "processed") ??
    data.refunds[0] ??
    null;

  return (
    <div className="customer-reservation-detail">
      <section className="customer-reservation-hero">
        <nav className="crd-breadcrumbs" aria-label="Breadcrumb">
          <Link href="/my-reservations">My Reservations</Link>
          <span aria-hidden="true">›</span>
          <Link href="/my-reservations">{data.roomType}</Link>
          <span aria-hidden="true">›</span>
          <span aria-current="page">{data.confirmationNumber}</span>
        </nav>
        <button type="button" className="customer-back customer-back-circle" onClick={goBack} aria-label="Go back to the previous page">
          <span className="customer-back-icon" aria-hidden="true"><ArrowLeft size={17} /></span>
          <span>Back</span>
        </button>
        <div className="customer-reservation-heading">
          <div>
            <p className="customer-reservation-reference">
              {data.confirmationNumber}
              <button type="button" className="crd-copy" onClick={copyCode} aria-label="Copy confirmation number" title="Copy confirmation number">
                {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
              </button>
              <span className="crd-copy-status" role="status" aria-live="polite">{copied ? "Copied" : ""}</span>
            </p>
            <h1 className="room-title">{data.roomType}</h1>
            <p className="customer-reservation-dates">{formatStayDate(data.checkIn)} – {formatStayDate(data.checkOut)}</p>
            <p className="crd-hero-facts">
              <span><CalendarDays size={14} aria-hidden="true" />{data.nights} night{data.nights !== 1 ? "s" : ""}</span>
              <span><Users size={14} aria-hidden="true" />{data.guests} guest{data.guests !== 1 ? "s" : ""}</span>
            </p>
          </div>
          <div className="customer-reservation-summary">
            <div className="customer-title-status" aria-label="Reservation and payment status">
              <span><small>Reservation</small><span className={`customer-status ${data.status}`}>{friendly(data.status)}</span></span>
              <span><small>Payment</small><span className={`customer-status ${data.paymentStatus}`}>{friendly(data.paymentStatus)}</span></span>
            </div>
            <ReservationActions id={data.id} status={data.status} checkIn={data.checkIn} checkOut={data.checkOut} roomType={data.roomType} openRequest={openRequest} breakfastIncluded={data.breakfastIncluded} />
            {data.canDownloadConfirmation && <HotelPdfDownload kind="booking-confirmation" id={data.id} label="Download confirmation PDF" />}
            {openRequestRow && (
              <section className="crd-change-status" aria-label="Reservation change request status">
                <p className="crd-change-eyebrow">Reservation change request</p>
                <p className="crd-change-state">{CHANGE_STATUS_LABEL[openRequestRow.status] ?? friendly(openRequestRow.status)}</p>
                <dl>
                  <div><dt>Requested</dt><dd>{openRequestRow.requestedCheckIn && openRequestRow.requestedCheckOut ? `${formatStayDate(openRequestRow.requestedCheckIn)} – ${formatStayDate(openRequestRow.requestedCheckOut)}` : "—"}{openRequestRow.requestedRoomType ? ` · ${openRequestRow.requestedRoomType}` : ""}</dd></div>
                  <div><dt>Submitted</dt><dd>{formatStamp(openRequestRow.createdAt)}</dd></div>
                  <div><dt>Reason</dt><dd>&ldquo;{openRequestRow.reason}&rdquo;</dd></div>
                </dl>
              </section>
            )}
          </div>
        </div>
        {!terminal(data.status) && <StayProgress stage={data.status !== "pending" ? "confirmed" : data.payments.some((payment) => payment.status === "pending_verification" && ["manual_gcash", "manual_bank_transfer"].includes(payment.method)) ? "verification" : "payment"} />}
        <Link className="customer-inline-action" href="/account/stay-guide">Stay guide & directions</Link>
        {!terminal(data.status) && data.status !== "pending" && (
          <ol className="crd-stepper" aria-label="Reservation progress">
            {STATUS_STEPS.map((step, index) => (
              <li key={step} data-state={index < currentStep ? "past" : index === currentStep ? "current" : "future"} aria-current={index === currentStep ? "step" : undefined}>
                <i aria-hidden="true" />
                <span>{STEP_LABELS[step]}</span>
                {index < STATUS_STEPS.length - 1 && <em aria-hidden="true" />}
              </li>
            ))}
          </ol>
        )}
        {terminal(data.status) && (
          <div className="crd-terminal">
            <span className={`customer-status ${data.status}`}>{friendly(data.status)}</span>
            <p>{data.cancellationReason ?? "This reservation will not proceed."}</p>
          </div>
        )}
        {data.status === "cancelled" && (
          <section className="crd-refund-status" aria-label="Refund status">
            <p className="crd-change-eyebrow">Refund</p>
            {activeRefund ? (
              <>
                <p className="crd-change-state">Eligible refund {formatPeso(activeRefund.eligibleAmount)}</p>
                <dl>
                  <div><dt>Status</dt><dd>{REFUND_STATUS_LABEL[activeRefund.status] ?? friendly(activeRefund.status)}</dd></div>
                </dl>
                <p>Your eligible refund has been sent to Accounting for processing.</p>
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
      </section>

      {/* Digital Express Pass: its own full-width strip, in the same slot the
          expired notice uses (the two states are mutually exclusive). */}
      {(data.status === "confirmed" || data.status === "checked_in") && (
        <CheckInQr reservationId={data.id} confirmationNumber={data.confirmationNumber} />
      )}
      {(data.status === "checked_out" || terminal(data.status)) && <CheckInQrExpired completed={data.status === "checked_out"} />}

      {breakfast}

      <section className="crd-folio-strip" aria-label="Payment summary">
        {data.breakfastLines?.map(line => <p key={line.label}>{line.label} · {line.amount ? formatPeso(line.amount) : "Included"}</p>)}
        <div className="crd-folio-figures">
          <div><span>Paid</span><strong>{formatPeso(money.paid)}</strong></div>
          <div><span>Balance{money.balance > 0 ? " due" : ""}</span><strong className={money.balance > 0 ? "crd-balance-due" : "crd-balance-clear"}>{formatPeso(money.balance)}</strong></div>
          <div><span>Deposit required</span><strong>{formatPeso(money.depositRequired)}</strong></div>
          <div><span>Folio total</span><strong>{formatPeso(money.folioTotal)}</strong></div>
        </div>
        <div className="crd-folio-bar" role="progressbar" aria-valuenow={paidRatio} aria-valuemin={0} aria-valuemax={100} aria-label="Portion of folio paid">
          <div className={money.balance > 0 ? "crd-folio-fill partial" : "crd-folio-fill clear"} style={{ width: `${paidRatio}%` }} />
        </div>
      </section>

      <AmenitySnapshot value={data.amenitySnapshot} /><div className="crd-tabs" role="tablist" aria-label="Reservation details">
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
        <h2>Stay details</h2>
        <dl>
          <DetailRow term="Check-in"><span>{formatStayDate(data.checkIn)} · from {data.checkInTime}</span></DetailRow>
          <DetailRow term="Check-out"><span>{formatStayDate(data.checkOut)} · by {data.checkOutTime}</span></DetailRow>
          {data.expectedArrival && <DetailRow term="Expected arrival">{data.expectedArrival}</DetailRow>}
          <DetailRow term="Guests">{data.guests}</DetailRow>
          <DetailRow term="Guest">{data.guestName}</DetailRow>
          <DetailRow term="Email">{data.guestEmail}</DetailRow>
          <DetailRow term="Mobile">{data.guestPhone}</DetailRow>
          <DetailRow term="Physical room">{["checked_in", "checked_out"].includes(data.status) && data.roomNumber ? data.roomNumber : "Assigned by Front Desk when operationally appropriate"}</DetailRow>
          <DetailRow term="Identity check">{friendly(data.identityStatus)}</DetailRow>
          <DetailRow term="Booking source">{friendly(data.source)}</DetailRow>
        </dl>
        {data.specialRequests && (
          <div className="customer-special-request"><strong>Special requests</strong><p>{data.specialRequests}</p></div>
        )}
        {data.transportLines.length > 0 && (
          <div className="customer-special-request"><strong>Hotel transport</strong><p>{data.transportLines.map((line) => <span key={line.name}>{line.name} · {formatPeso(line.price)}</span>)}<small className="summary-note">Included in your stay total and covered by the reservation deposit. Total {formatPeso(data.transportLines.reduce((sum, line) => sum + line.price, 0))}.</small></p></div>
        )}
      </section>

      <section className="customer-detail-card crd-panel" role="tabpanel" id="crd-panel-folio" aria-labelledby="crd-tab-folio" hidden={tab !== "folio"}>
        <h2>Rate &amp; folio</h2>
        {data.canDownloadFolio && <HotelPdfDownload kind="checkout-folio" id={data.id} label="Download folio PDF" />}
        <dl>
          <DetailRow term={`Nightly rate × ${data.nights}`}>{formatPeso(money.nightly * data.nights)}</DetailRow>
          <DetailRow term="Original stay total">{formatPeso(money.stayTotal)}</DetailRow>
          <DetailRow term="Current folio total">{formatPeso(money.folioTotal)}</DetailRow>
          <DetailRow term="Refundable folio credit">{formatPeso(money.creditBalance ?? 0)}</DetailRow>
          <DetailRow term="Net payments received">{formatPeso(money.paid)}</DetailRow>
          <div className="detail-balance"><dt>Remaining balance</dt><dd>{formatPeso(money.balance)}</dd></div>
        </dl>
        <LoyaltyRedemptionSelector reservationId={data.id} folioBalance={money.balance} />

        <div className="crd-activity">
          <ActivityGroup title="Folio charges" icon={CreditCard} count={data.charges.length}>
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
                <div><b>{friendly(payment.purpose)} · {friendly(payment.method)}</b><small>{friendly(payment.status)} · {formatStamp(payment.createdAt)}</small></div>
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
          <ActivityGroup title="Change requests" icon={ClipboardCheck} count={data.changeRequests.length}>
            {data.changeRequests.map((request) => (
              <div key={request.id} className="crd-activity-row">
                <TimelineDot tone="change" />
                <div><b>{request.reason}</b><small>{CHANGE_STATUS_LABEL[request.status] ?? friendly(request.status)} · {formatStamp(request.createdAt)}</small></div>
                <span>—</span>
              </div>
            ))}
          </ActivityGroup>
          {!data.charges.length && !data.payments.length && !data.refunds.length && !data.changeRequests.length && (
            <div className="crd-activity-empty"><ReceiptText /><p>No folio activity yet. Charges and payments will appear here.</p></div>
          )}
        </div>
        <Link className="customer-inline-action" href="/account/payments"><ReceiptText size={15} />View payments &amp; folio</Link>
        <Link className="customer-inline-action" href="/account/requests"><BookOpenText size={15} />Submit a guest request</Link>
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
        <p className="crd-policy-eyebrow">Booking policy for this reservation</p>
        <h2>What you agreed to when booking</h2>
        {data.pendingNotice && <p className="crd-policy-notice">{data.pendingNotice}</p>}
        {data.policyItems && data.policyItems.length > 0 ? (
          <ul className="crd-policy-list">
            {data.policyItems.map((item) => (
              <li key={item.title} className="crd-policy-card">
                <header className="crd-policy-header">
                  <h3>{item.title}</h3>
                </header>
                <div className="crd-policy-body">{item.body}</div>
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
          {money.paid === 0 ? (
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
                  A deposit of {formatPeso(money.paid)} was recorded for this stay. However, under the cancellation policy agreed to at booking, cancellations submitted less than {cancellationPolicy.partialRefundDays} days before scheduled arrival forfeit the reservation deposit.
                </p>
              </div>
            </div>
          )}

          <div className="crd-refund-summary-box">
            <div className="crd-refund-summary-head">Reservation financial breakdown</div>
            <div className="crd-refund-summary-grid">
              <div className="crd-refund-summary-item">
                <span>Total stay folio</span>
                <strong>{formatPeso(money.folioTotal)}</strong>
              </div>
              <div className="crd-refund-summary-item">
                <span>Amount paid</span>
                <strong>{formatPeso(money.paid)}</strong>
              </div>
              <div className="crd-refund-summary-item">
                <span>Balance outstanding</span>
                <strong>{formatPeso(0)}</strong>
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
              <div className={`crd-refund-tier-chip ${money.paid > 0 ? "active-outcome" : ""}`}>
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
