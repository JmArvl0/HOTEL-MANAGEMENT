import { notFound } from "next/navigation";
import { requireCustomerSession } from "@/lib/customer-auth";
import { getCustomerReservationDetail } from "@/lib/customer";
import { displayTime, operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { getCustomerTransportation } from "@/lib/transportation";
import { hotelToday, policyFromSnapshot } from "@/lib/booking";
import { summarizeCollections } from "@/lib/accounting";
import { changeRates, originalStay } from "@/lib/change-stay";
import { roomPrimary } from "@/lib/room-images";
import { supabase } from "@/lib/supabase";
import { CancellationTimeline } from "@/components/reservations/cancellation-desk";
import { cancellationWindowsFromSnapshot } from "@/lib/cancellation-preview";
import { ReservationDetailView } from "@/components/customer/reservation-detail-view";
import { maskGuestName, stayLabel } from "@/lib/stay-reviews";
import { StayReviewCard } from "@/components/customer/stay-review-card";
import { BreakfastEntry } from "@/components/customer/breakfast-entry";
import { breakfastLine } from "@/lib/breakfast";
import { bookedPromo } from "@/lib/promo-codes";
import { isLegacyGuestPayment } from "@/lib/payment-display";
import { getBookingGroup } from "@/lib/booking-groups";
import { BookedTogether } from "@/components/booking/booked-together";
import { findCheckoutFolio, isBookingConfirmationStatus } from "@/lib/hotel-document-data";
export default async function ReservationPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireCustomerSession();
  const { id } = await params;
  const [reservation, transportation] = await Promise.all([getCustomerReservationDetail(session.user.id, id), getCustomerTransportation(session.user.id, id)]);
  if (!reservation) notFound();

  const [checkoutFolio, room, group] = await Promise.all([
    reservation.status === "checked_out" ? findCheckoutFolio(id, reservation.checked_out_at).catch(() => null) : null,
    supabase?.from("room_types").select("photo_urls").eq("name", reservation.room_type).eq("active", true).maybeSingle(),
    getBookingGroup(reservation.booking_group_id, session.user.id),
  ]);
  const photos = Array.isArray(room?.data?.photo_urls) ? room.data.photo_urls.map(String).filter((url: string) => url.trim()) : [];

  const invoice = reservation.invoice;
  const closed = ["cancelled", "no_show"].includes(reservation.status);
  const settlement = invoice?.terminal_settlement as { feeAmount?: number; settledAt?: string } | null;
  const collections = closed ? summarizeCollections(reservation.payments) : null;
  const { remainingBalanceDue } = policyFromSnapshot(reservation.deposit_policy_snapshot);
  const stayTotal = Number(reservation.total || 0);
  const folioTotal = Number(invoice?.amount ?? stayTotal);
  const paid = Number(invoice?.paid ?? reservation.deposit ?? 0) + Number(invoice?.credit_balance ?? 0);
  const balance = Number(invoice?.balance ?? Math.max(folioTotal - paid, 0));
  const breakfastLines = breakfastLine(reservation.breakfast_snapshot);
  const promo = bookedPromo(reservation);
  const roomCharge = stayTotal - (breakfastLines[0]?.amount ?? 0) + (promo?.discount ?? 0);
  const nightly = reservation.nights ? roomCharge / reservation.nights : stayTotal;
  const policy = operationalPolicyFromSnapshot(reservation.operational_policy_snapshot);

  const rawLines: unknown = reservation.transport_lines;
  const transportLines = (Array.isArray(rawLines) ? rawLines : [])
    .filter((line): line is { name: string; price: number | string; note?: string | null } =>
      line !== null && typeof line === "object" && Number((line as { price?: unknown }).price ?? 0) > 0)
    .map((line) => ({ name: line.name, price: Number(line.price), note: line.note ?? null }));

  // Stay review: only a completed stay can be reviewed, one per stay.
  let reviewUnavailable = !supabase;
  let existingReview: { rating: number; comment: string } | null = null;
  if (reservation.status === "checked_out" && supabase) {
    const { data, error } = await supabase
      .from("stay_reviews")
      .select("rating,comment")
      .eq("reservation_id", id)
      .eq("user_id", session.user.id)
      .maybeSingle();
    reviewUnavailable = !!error;
    if (data) existingReview = { rating: Number(data.rating), comment: String(data.comment) };
  }

  const windows = cancellationWindowsFromSnapshot(reservation.operational_policy_snapshot);
  const settledAt = settlement?.settledAt && Number.isFinite(Date.parse(settlement.settledAt))
    ? new Date(settlement.settledAt) : null;
  const policyDay = closed
    ? settledAt && new Intl.DateTimeFormat("sv-SE", { timeZone: policy.hotelTimezone }).format(settledAt)
    : ["pending", "confirmed"].includes(reservation.status) ? hotelToday(policy.hotelTimezone) : null;
  const daysBefore = policyDay == null ? null
    : Math.round((Date.parse(reservation.check_in) - Date.parse(policyDay)) / 86_400_000);
  const partialPct = policy.cancellationPartialRefundBasisPoints / 100;
  const policyItems = [
    {
      title: "Check-in & check-out",
      body: (
        <div className="crd-policy-metrics">
          <div className="crd-policy-metric">
            <span className="crd-metric-label">Check-in</span>
            <span className="crd-metric-val">From <strong>{displayTime(policy.checkInTime)}</strong></span>
          </div>
          <div className="crd-policy-metric">
            <span className="crd-metric-label">Check-out</span>
            <span className="crd-metric-val">By <strong>{displayTime(policy.checkOutTime)}</strong></span>
          </div>
          <div className="crd-policy-metric">
            <span className="crd-metric-label">Timezone</span>
            <span className="crd-metric-val"><strong>{policy.hotelTimezone}</strong></span>
          </div>
        </div>
      ),
    },
    {
      title: "Valid ID & Age Requirement",
      body: (
        <div className="crd-policy-spec-list">
          <div className="crd-policy-spec-row">
            <span className="crd-spec-label">Government ID</span>
            <span className={`crd-spec-badge ${policy.validIdRequired ? "positive" : "neutral"}`}>
              {policy.validIdRequired ? "Required at check-in" : "Not required"}
            </span>
            {policy.validIdRequired && <span className="crd-spec-desc">Bring an original government-issued photo ID for verification at reception.</span>}
          </div>
          <div className="crd-policy-spec-row">
            <span className="crd-spec-label">Minimum Age</span>
            <span className="crd-spec-badge neutral">{policy.minimumBookingAge}+ years old</span>
            <span className="crd-spec-desc">Primary guest must meet the minimum age requirement to book.</span>
          </div>
        </div>
      ),
    },
    {
      title: "Balance & incidentals",
      body: (
        <div className="crd-policy-spec-list">
          <div className="crd-policy-spec-row">
            <span className="crd-spec-label">Stay balance</span>
            <span className="crd-spec-desc">{remainingBalanceDue}</span>
          </div>
          <div className="crd-policy-spec-row">
            <span className="crd-spec-label">Incidentals</span>
            <span className="crd-spec-badge neutral">Due {policy.incidentalsDue.toLowerCase()}</span>
            <span className="crd-spec-desc">This applies to incidental charges during your stay.</span>
          </div>
        </div>
      ),
    },
    {
      title: "Cancellation refunds",
      body: (
        <>
          <CancellationTimeline checkIn={reservation.check_in} policy={windows} daysBefore={daysBefore} historical={closed} />
          <p className="crd-spec-desc">No-show after {displayTime(policy.noShowCutoffTime)} on arrival day forfeits the deposit.</p>
        </>
      ),
    },
    {
      title: "Changes to your booking",
      body: (
        <div className="crd-policy-spec-list">
          <div className="crd-policy-spec-row">
            <span className="crd-spec-label">Notice Window</span>
            <span className="crd-spec-badge neutral">At least {policy.selfServiceModificationDays} days before arrival</span>
            <span className="crd-spec-desc">Self-service change requests can be initiated from this reservation page.</span>
          </div>
          <div className="crd-policy-spec-row">
            <span className="crd-spec-label">Conditions</span>
            <span className="crd-spec-desc">Subject to room availability, seasonal repricing, and staff approval.</span>
          </div>
        </div>
      ),
    },
    {
      title: "Special requests",
      body: (
        <div className="crd-policy-spec-list">
          <div className="crd-policy-spec-row">
            <span className="crd-spec-label">Fulfillment</span>
            <span className={`crd-spec-badge ${policy.specialRequestsGuaranteed ? "positive" : "neutral"}`}>
              {policy.specialRequestsGuaranteed ? "Guaranteed" : "Subject to availability"}
            </span>
            <span className="crd-spec-desc">Special requests are recorded upon booking and accommodated based on check-in availability.</span>
          </div>
        </div>
      ),
    },
    {
      title: "House rules",
      body: (
        <div className="crd-policy-rules-grid">
          <div className={`crd-rule-card ${policy.petsAllowed ? "allowed" : "prohibited"}`}>
            <span className="crd-rule-icon" aria-hidden="true">{policy.petsAllowed ? "✓" : "✕"}</span>
            <div className="crd-rule-info">
              <strong>Pets {policy.petsAllowed ? "Allowed" : "Not Allowed"}</strong>
              <small>{policy.petsAllowed ? "Pets permitted per property guidelines" : "Strict no-pet policy across all suites"}</small>
            </div>
          </div>
          <div className={`crd-rule-card ${policy.smokingAllowed ? "allowed" : "prohibited"}`}>
            <span className="crd-rule-icon" aria-hidden="true">{policy.smokingAllowed ? "✓" : "✕"}</span>
            <div className="crd-rule-info">
              <strong>{policy.smokingAllowed ? "Smoking Allowed" : "100% Smoke-Free"}</strong>
              <small>{policy.smokingAllowed ? "Designated smoking areas only" : "Smoking is strictly prohibited in rooms and corridors"}</small>
            </div>
          </div>
          <div className={`crd-rule-card ${policy.earlyCheckInAllowed ? "allowed" : "neutral"}`}>
            <span className="crd-rule-icon" aria-hidden="true">{policy.earlyCheckInAllowed ? "✓" : "—"}</span>
            <div className="crd-rule-info">
              <strong>Early Check-in {policy.earlyCheckInAllowed ? "Offered" : "Not Offered"}</strong>
              <small>{policy.earlyCheckInAllowed ? "Available upon advance request" : `Standard check-in starts at ${displayTime(policy.checkInTime)}`}</small>
            </div>
          </div>
        </div>
      ),
    },
  ];
  return (
    <>
    <ReservationDetailView
      group={group && <BookedTogether group={group} currentId={id} note={["pending", "confirmed"].includes(reservation.status)
        ? "Check-in, charges and checkout are separate for each room." : undefined} />}
      breakfast={<BreakfastEntry id={id} snapshot={reservation.breakfast_snapshot} status={reservation.status} />}
      data={{
        id: reservation.id,
        bookingGroup: group,
        createdAt: reservation.created_at,
        checkedInAt: reservation.checked_in_at,
        checkedOutAt: reservation.checked_out_at,
        confirmationNumber: String(reservation.confirmation_number ?? reservation.id),
        roomType: reservation.room_type,
        photo: roomPrimary(photos, reservation.room_type),
        illustrativePhoto: !photos.length,
        remainingBalanceDue,
        paymentDeadline: reservation.status === "pending" && reservation.payment_method === "gateway_xendit" ? reservation.payment_due_at : null,
        settlement: collections ? {
          collected: collections.grossCollected || (settlement ? 0 : null),
          fee: settlement?.feeAmount ?? null,
          balance: settlement && invoice?.balance != null ? Number(invoice.balance) : null,
        } : undefined,
        amenitySnapshot: reservation.amenity_snapshot,
        checkIn: reservation.check_in,
        checkOut: reservation.check_out,
        nights: reservation.nights,
        guests: reservation.guests,
        status: reservation.status,
        canDownloadConfirmation: isBookingConfirmationStatus(reservation.status),
        canDownloadFolio: Boolean(checkoutFolio),
        paymentStatus: String(invoice?.status ?? reservation.payment_status),
        hasOpenInvoice: Boolean(invoice && invoice.status !== "cancelled" && Number(invoice.balance) > 0),
        guestName: reservation.guest?.name ?? reservation.guest_name ?? "-",
        guestEmail: reservation.guest?.email ?? reservation.guest_email ?? "-",
        guestPhone: reservation.guest?.phone ?? "-",
        roomNumber: reservation.room_number ? String(reservation.room_number) : null,
        identityStatus: String(reservation.identity_status),
        validIdRequired: policy.validIdRequired,
        source: String(reservation.source),
        specialRequests: reservation.special_requests ?? null,
        expectedArrival: reservation.expected_arrival ? String(reservation.expected_arrival) : null,
        cancellationReason: reservation.cancellation_reason ?? null,
        checkInTime: displayTime(policy.checkInTime),
        checkOutTime: displayTime(policy.checkOutTime),
        transportLines,
        breakfastLines,
        promo,
        breakfastIncluded: Boolean(reservation.breakfast_snapshot),
        pendingNotice: reservation.status === "pending"
          ? reservation.payments.some((payment) => payment.purpose === "reservation_deposit" && payment.status === "pending_verification" && isLegacyGuestPayment(payment.method))
            ? "Contact Front Desk with your original deposit reference before paying again."
            : "This reservation is awaiting payment confirmation."
          : null,
        policyText: `Valid government ID is ${policy.validIdRequired ? "required" : "not required by the current configuration"} at check-in. Stay balance: ${remainingBalanceDue}. Incidental charges are due ${policy.incidentalsDue.toLowerCase()}. Deposit refund: 100% at least ${policy.cancellationFullRefundDays} days before arrival, ${policy.cancellationPartialRefundBasisPoints / 100}% at least ${policy.cancellationPartialRefundDays} days before arrival, otherwise non-refundable. Special requests are recorded but ${policy.specialRequestsGuaranteed ? "guaranteed" : "not guaranteed"}.`,
        policyItems,
        cancellationPolicy: {
          daysBefore,
          fullRefundDays: policy.cancellationFullRefundDays,
          partialRefundDays: policy.cancellationPartialRefundDays,
          partialRefundPercent: partialPct,
          noShowCutoffTime: displayTime(policy.noShowCutoffTime),
          hotelTimezone: policy.hotelTimezone,
        },
        money: {
          stayTotal,
          folioTotal,
          depositRequired: Number(reservation.deposit_required ?? 0),
          paid,
          balance,
          nightly,
          creditBalance: Number(invoice?.credit_balance ?? 0),
        },
        adjustments: reservation.adjustments.map((row) => ({ id: String(row.id), reason: String(row.reason), transactionType: row.transaction_type, sourceChargeId: row.source_charge_id, direction: String(row.direction), amount: Number(row.amount), createdAt: String(row.created_at) })),
        roomNights: reservation.roomNights,
        charges: reservation.charges.map((charge) => ({ id: charge.id, description: charge.description, category: charge.category, amount: Number(charge.amount), status: charge.status, createdAt: String(charge.created_at) })),
        payments: reservation.payments.map((payment) => ({ id: payment.id, amount: Number(payment.amount), method: payment.method, purpose: payment.purpose, status: payment.status, createdAt: String(payment.created_at), verifiedAt: payment.verified_at, submittedAt: payment.submitted_at })),
        refunds: reservation.refunds.map((refund) => ({ id: refund.id, reason: refund.reason, eligibleAmount: Number(refund.eligible_amount), status: refund.status, reference: refund.reference, processedAt: refund.processed_at, createdAt: String(refund.created_at) })),
        changeRequests: reservation.changeRequests.map((request) => ({
          id: request.id, reason: request.reason, status: request.status,
          executionStatus: String(request.execution_status ?? ""),
          original: originalStay(request), nightlyRates: changeRates(request.quoted_rates),
          reviewedAt: request.reviewed_at ? String(request.reviewed_at) : null,
          requestedCheckIn: request.requested_check_in ? String(request.requested_check_in) : null,
          requestedCheckOut: request.requested_check_out ? String(request.requested_check_out) : null,
          requestedRoomType: request.requested_room_type ? String(request.requested_room_type) : null,
          total: request.calculated_total == null ? null : Number(request.calculated_total),
          difference: request.payment_difference == null ? null : Number(request.payment_difference),
          createdAt: String(request.created_at),
        })),
        transportation,
        currentOrUpcoming: ["confirmed", "checked_in"].includes(reservation.status) && reservation.check_out >= hotelToday(),
      }}
    />
    {reservation.status === "checked_out" && (
      <StayReviewCard key={id} reservationId={id} existing={existingReview} unavailable={reviewUnavailable}
        guestName={maskGuestName(reservation.guest_name ?? "")} roomType={reservation.room_type}
        privateDates={new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
          .formatRange(new Date(reservation.check_in), new Date(reservation.check_out))}
        stayLabel={stayLabel(reservation.check_out)} photo={photos[0]} illustrativePhoto={!photos.length} />
    )}
    </>
  );
}
