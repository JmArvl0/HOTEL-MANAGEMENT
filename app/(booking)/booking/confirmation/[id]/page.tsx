import { AmenitySnapshot } from "@/components/booking/amenity-snapshot";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, CircleAlert, Clock3 } from "lucide-react";
import { getAuthenticatedSession } from "@/lib/authorization";
import { BookingPageFrame } from "@/components/booking/booking-page-frame";
import { calculateNights, formatPeso, hotelToday, policyFromSnapshot } from "@/lib/booking";
import { folioMoney, friendlyStatus, getCustomerReservationDetail } from "@/lib/customer";
import { BookingReference } from "@/components/booking/booking-reference";
import { verifiedReceipt, VerifiedPaymentReceipt } from "@/components/booking/verified-payment-receipt";
import { displayTime, operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { bookedPromo } from "@/lib/promo-codes";
import { summarizeCollections } from "@/lib/accounting";
import { isBookingConfirmationStatus } from "@/lib/hotel-document-data";
import { BreakfastEntry } from "@/components/customer/breakfast-entry";
import { CheckInQr } from "@/components/customer/check-in-qr";
import { ProofThumbnail } from "@/components/booking/proof-thumbnail";
import { GuestAccountCard } from "@/components/booking/guest-account-card";
import { ConfirmationActions } from "@/components/booking/confirmation-actions";
import { GatewayPendingActions } from "@/components/booking/gateway-pending-actions";
import { HoldCountdown } from "@/components/booking/hold-countdown";
import { PaymentJourney } from "@/components/booking/payment-journey";
import { PaymentStatusPoller } from "@/components/booking/payment-status-poller";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { scheduleFleetDelivery } from "@/lib/fleet-delivery";
import { XenditCheckout } from "@/components/booking/xendit-checkout";
import { FLEET_RIDE_STATUS_LABELS, getCustomerTransportation, isTerminalStatus, reservationTransportationHref, SERVICE_TYPE_LABELS, TRANSPORTATION_STATUS_LABELS } from "@/lib/transportation";
import { CancelReservation } from "@/components/customer/cancel-reservation";
import { RoomPasses } from "@/components/booking/room-passes";
import { BookedTogether } from "@/components/booking/booked-together";
import { getBookingGroup } from "@/lib/booking-groups";
import { roomCount, sumPesos } from "@/lib/group-booking";
import { ReservationStay } from "@/components/booking/reservation-stay";
import { roomPhotosFor } from "@/lib/room-images";

export default async function ConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ checkout?: string }>;
}) {
  const session = await getAuthenticatedSession();
  const { id } = await params;
  const returned = (await searchParams).checkout;
  if (!session) redirect(`/login?callbackUrl=${encodeURIComponent(`/booking/confirmation/${id}`)}`);
  if (session.user.role !== "guest") redirect("/manager_dashboard");

  const reservation = await getCustomerReservationDetail(session.user.id, id);
  if (!reservation) notFound();

  // One payment covers every room booked together, so the page shows all of them.
  const [group, catalogRoom] = await Promise.all([
    getBookingGroup(reservation.booking_group_id, session.user.id),
    supabase?.from("room_types").select("photo_urls").eq("name", reservation.room_type).eq("active", true).maybeSingle(),
  ]);
  const managedPhotos = Array.isArray(catalogRoom?.data?.photo_urls)
    ? catalogRoom.data.photo_urls.map(String).filter((url: string) => url.trim())
    : [];
  const allConfirmed = Boolean(group?.rooms.every(room => room.status === "confirmed"));
  const groupRooms = group ? roomCount(group.rooms.length) : null;
  const finance = folioMoney(reservation);
  const confirmed = reservation.status === "confirmed";
  const fulfilled = isBookingConfirmationStatus(reservation.status);
  const completed = reservation.status === "checked_out";
  const pending = reservation.status === "pending";
  const policy = policyFromSnapshot(reservation.deposit_policy_snapshot);

  const canArrangeRide = confirmed && reservation.check_out >= hotelToday();
  const rideRequests = confirmed
    ? await getCustomerTransportation(session.user.id, reservation.id).catch(() => null)
    : [];
  const ride = rideRequests?.find((request) => !isTerminalStatus(request.status)) ?? rideRequests?.[0];
  if (supabase && !session.user.disabled && !session.user.otpPending && confirmed &&
      ride?.fleetDelivery && ride.fleetDelivery !== "accepted") {
    scheduleFleetDelivery(supabase, { reservationId: reservation.id });
  }
  const passwordless = confirmed && supabase
    ? (await supabase.from("user_accounts").select("email").eq("id", session.user.id).is("password_hash", null).maybeSingle()).data
    : null;
  const transportationHref = reservationTransportationHref(reservation.id);

  const depositPayment =
    reservation.payments.find((payment) => payment.purpose === "reservation_deposit") ?? null;
  const xendit = reservation.payment_method === "gateway_xendit";
  const review = xendit && supabase ? await supabase.rpc("guest_xendit_review_status", { p_reservation: reservation.id, p_guest: session.user.id }) : null;
  const paymentUnderReview = review?.data === true;
  const reviewUnavailable = xendit && (review?.data == null || Boolean(review.error));
  const stayTotal = Number(reservation.total);
  const promo = bookedPromo(reservation);
  const paidInFull = xendit && stayTotal > 0 && finance.paid >= stayTotal;
  const terminal = reservation.status === "cancelled" || reservation.status === "no_show";
  const collections = terminal ? summarizeCollections(reservation.payments) : null;
  const checkoutExpired = reservation.status === "cancelled" && xendit &&
    reservation.cancellation_reason === "Xendit sandbox checkout expired" &&
    depositPayment?.status === "expired" && collections?.grossCollected === 0;
  const settlement = reservation.invoice?.terminal_settlement as { feeAmount?: number } | null;
  const refunds = reservation.refunds.filter((item) => ["pending", "failed", "processed"].includes(item.status));
  const roomReceipt = verifiedReceipt({
    confirmed: confirmed && xendit && !refunds.length,
    reviewClear: review?.data === false && !review.error,
    payment: depositPayment,
    reference: reservation.confirmation_number,
    balance: finance.balance,
    stayTotal,
  });
  const receipt = roomReceipt && group ? { ...roomReceipt, reference: group.reference,
    amount: sumPesos(group.rooms.map(room => room.onlineShare)), balance: sumPesos(group.rooms.map(room => room.balance)) } : roomReceipt;
  const actions = <ConfirmationActions reservationId={reservation.id} canDownload={fulfilled} />;
  const collected = terminal ? collections?.grossCollected ?? 0 : finance.paid;
  const collectionAvailable = !terminal || collected > 0 || Boolean(settlement) || checkoutExpired;
  const manualDepositPending = pending && !xendit && depositPayment?.status === "pending_verification" &&
    (depositPayment.method === "manual_gcash" || depositPayment.method === "manual_bank_transfer");
  let xenditHold: string | null = null;
  let checkoutAmount = Number(reservation.deposit_required ?? 0);
  if (xendit && pending && !reviewUnavailable && !paymentUnderReview && supabase) {
    const [hold, payment] = await Promise.all([
      supabase.from("booking_holds").select("token").eq("reservation_id", id).eq("user_id", session.user.id).maybeSingle(),
      supabase.from("payments").select("gateway_checkout_amount").eq("reservation_id", id).eq("purpose", "reservation_deposit").eq("payment_gateway", "xendit").maybeSingle(),
    ]);
    xenditHold = payment.error ? null : hold.data?.token ?? null;
    checkoutAmount = group ? sumPesos(group.rooms.map(room => room.onlineShare)) : Number(payment.data?.gateway_checkout_amount ?? checkoutAmount);
  }
  const gatewayPending =
    pending &&
    (reservation.payment_method === "gateway_paymongo" ||
      depositPayment?.method === "gateway_paymongo");

  const roomsHref = `/account/find-room?${new URLSearchParams({
    checkIn: reservation.check_in,
    checkOut: reservation.check_out,
    guests: String(reservation.guests),
  })}`;
  const breadcrumb = [
    { label: "Find a Room", href: roomsHref },
    { label: "Confirmation", current: true },
  ];

  const schedule = operationalPolicyFromSnapshot(reservation.operational_policy_snapshot);
  const nights = calculateNights(reservation.check_in, reservation.check_out);
  const successful = fulfilled || completed;
  const canResume = Number.isFinite(checkoutAmount) && checkoutAmount > 0 && (!group || group.rooms.every(room => room.onlineShare > 0));
  const needsAttention = (pending && reviewUnavailable) || paymentUnderReview || manualDepositPending || gatewayPending || terminal;
  const StatusIcon = needsAttention ? CircleAlert : successful ? CheckCircle2 : Clock3;
  const title = confirmed ? groupRooms && allConfirmed ? `Confirmed for ${groupRooms}` : "Your stay is confirmed"
    : reservation.status === "checked_in" ? "You’re checked in"
    : completed ? "Your stay is complete"
    : reservation.status === "no_show" ? "Reservation closed as a no-show"
    : checkoutExpired ? "Checkout expired"
    : terminal ? "Reservation cancelled"
    : reviewUnavailable ? "Payment status unavailable"
    : paymentUnderReview ? "Payment under review"
    : xendit && returned === "cancelled" ? "Checkout incomplete"
    : xendit ? "Waiting for payment verification"
    : gatewayPending ? "This online checkout has closed."
    : manualDepositPending ? "Contact Front Desk about your deposit"
    : "Awaiting payment";

  return (
    <BookingPageFrame
      session={session}
      step={checkoutExpired ? "Checkout expired" : pending ? "Payment" : friendlyStatus(reservation.status)}
      breadcrumb={breadcrumb}
    >
      <section className="booking-result gallery-confirmation" aria-labelledby="result-title">
        {receipt ? (
          <div className="result-verified">
            <header className="result-header" data-tone="success">
              <div>
                <h1 id="result-title">{title}</h1>
                <p role="status">{receipt.full ? "Full payment" : "Deposit"} received{groupRooms && !allConfirmed && ` for ${groupRooms}`}.{confirmed && " Keep your booking reference for check-in."}</p>
                <p className="result-test">Xendit sandbox · Test mode · No real money</p>
              </div>
              <PaymentJourney step="confirmed" />
            </header>
            <VerifiedPaymentReceipt receipt={receipt} />
            {actions}
          </div>
        ) : (
          <header className="result-header" data-tone={needsAttention ? "attention" : successful ? "success" : "pending"}>
            <StatusIcon className="result-icon" size={40} strokeWidth={1.6} aria-hidden="true" />
            <div>
              <h1 id="result-title">{title}</h1>
              <p>{confirmed
                ? paidInFull ? "We’ve received your full stay payment." : "Keep your booking reference handy for check-in."
                : checkoutExpired ? "Your room hold has ended. If you completed a test payment, contact Front Desk before trying again."
                : terminal ? "Review your payment details below or contact Front Desk with your booking reference."
                : completed ? "Thank you for staying at Haven. You can review your final charges below."
                : fulfilled ? "You can manage your reservation and review charges during your stay."
                : reviewUnavailable ? "Check with Front Desk before paying again."
                : paymentUnderReview ? "Contact Front Desk with your booking reference before paying again."
                : xendit ? "Your stay will be confirmed once Haven verifies your payment."
                : gatewayPending ? "If you attempted payment, ask Front Desk to check the transaction before paying again."
                : manualDepositPending ? "Have your original payment reference ready so Front Desk can check the transaction before you pay again."
                : "Check your reservation for the latest payment status and available actions."}</p>
            </div>
            {reservation.confirmation_number && <BookingReference value={reservation.confirmation_number} />}
          </header>
        )}

        {pending && !manualDepositPending && <section className="result-payment-status" aria-label="Payment updates">
          <PaymentStatusPoller key={reservation.id + String(paymentUnderReview)} reservationId={reservation.id}
            status={reservation.status} initialReview={paymentUnderReview} reviewUnavailable={reviewUnavailable} legacy={gatewayPending}
            journey={xendit && !reviewUnavailable ? returned === "cancelled" ? "checkout" : "verification" : undefined}>
            {xendit && !reviewUnavailable && !paymentUnderReview && <div className="result-payment-retry">
              {reservation.payment_due_at && <div className="result-deadline">
                <HoldCountdown expiresAt={reservation.payment_due_at} checkout />
                <div>Checkout deadline<time dateTime={reservation.payment_due_at}>
                  {formatHotelDateTime(reservation.payment_due_at, schedule.hotelTimezone)} · Hotel time
                </time></div>
              </div>}
              {canResume && xenditHold && <details open={returned === "cancelled"}>
                <summary>Resume checkout · {formatPeso(checkoutAmount)}</summary>
                <p>Already paid? Wait for verification before retrying.</p>
                <XenditCheckout holdToken={xenditHold} amount={checkoutAmount} retry />
              </details>}
            </div>}
          </PaymentStatusPoller>
          {xendit && <p className="result-test">Xendit sandbox · Test mode · No real money</p>}
        </section>}
        {manualDepositPending && <PaymentJourney step="review" />}
        {paymentUnderReview && !pending && <p role="status" className="result-alert">The hotel is reviewing your Xendit payment. Please don’t pay again.</p>}
        {(manualDepositPending || paymentUnderReview || gatewayPending || (xendit && (pending || checkoutExpired))) &&
          <Link className="btn btn-soft" href="/account/help">Contact Front Desk</Link>}
        {checkoutExpired && !paymentUnderReview && !reviewUnavailable && <>
          <PaymentJourney step="checkoutExpired" />
          <Link className="btn btn-accent" href={roomsHref}>Find another room</Link>
        </>}
        {gatewayPending && (
          <GatewayPendingActions
            reservationId={reservation.id}
            checkIn={reservation.check_in}
            checkOut={reservation.check_out}
            guests={reservation.guests}
          />
        )}
        {!receipt && actions}

        {group && allConfirmed ? <>
          <RoomPasses rooms={group.rooms} reference={group.reference} />
          <div className="room-passes-cancel"><CancelReservation id={reservation.id} status={reservation.status} group={group} /></div>
        </> : group && <BookedTogether group={group} currentId={reservation.id} note={confirmed
          ? "Each room has its own pass and bill. Open a room to cancel it or the whole booking."
          : pending ? "One payment confirms all of these rooms." : undefined} />}

        <div className="result-layout" data-pass={confirmed || undefined}>
          <ReservationStay
            roomType={reservation.room_type}
            roomNumber={reservation.room_number}
            photo={roomPhotosFor(managedPhotos, reservation.room_type, { localSamples: true })[0]}
            illustrativePhoto={!managedPhotos.length}
            assignmentNote={reservation.room_number && ["pending", "confirmed"].includes(reservation.status) ? "Room selection · Final assignment at check-in" : undefined}
            checkIn={reservation.check_in}
            checkOut={reservation.check_out}
            checkInTime={displayTime(schedule.checkInTime)}
            checkOutTime={displayTime(schedule.checkOutTime)}
            nights={nights}
            guests={reservation.guests}
          />

          {confirmed && (
            <div className="result-pass deposit-confirmation">
              <CheckInQr reservationId={reservation.id} confirmationNumber={reservation.confirmation_number} checkedIn={reservation.status === "checked_in"} />
            </div>
          )}

          <section className="result-finance" aria-labelledby="payment-summary">
            <h2 id="payment-summary">{group ? "Payment summary for this room" : "Payment summary"}</h2>
            <dl>
              <div>
                <dt>Payment status</dt>
                <dd>{paymentUnderReview ? "Under review" : manualDepositPending ? "Awaiting Front Desk review" : friendlyStatus(reservation.invoice?.status ?? reservation.payment_status)}</dd>
              </div>
              {pending && <div>
                <dt>Reservation status</dt>
                <dd>{friendlyStatus(reservation.status)}</dd>
              </div>}
              <div>
                <dt>Folio total</dt>
                <dd>{formatPeso(finance.total)}</dd>
              </div>
              {promo && !terminal && <div>
                <dt>Saved with {promo.code}</dt>
                <dd>{formatPeso(promo.discount)}</dd>
              </div>}
              {!terminal && <div>
                <dt>Required deposit</dt>
                <dd>{formatPeso(reservation.deposit_required ?? 0)}</dd>
              </div>}
              {manualDepositPending && <div><dt>Previously submitted</dt><dd>{formatPeso(depositPayment.amount)}</dd></div>}
              <div>
                <dt>{terminal ? "Original payments collected" : xendit ? "Amount paid" : "Deposit paid"}</dt>
                <dd>{collectionAvailable ? formatPeso(collected) : "Unavailable in guest records"}</dd>
              </div>
              {terminal && typeof settlement?.feeAmount === "number" && <div>
                <dt>{reservation.status === "no_show" ? "No-show fee assessed" : "Cancellation fee assessed"}</dt>
                <dd>{formatPeso(settlement.feeAmount)}</dd>
              </div>}
              {terminal && refunds.map((refund) => <div key={refund.id}>
                <dt>{refund.status === "processed" ? "Refund issued" : "Eligible refund"}</dt>
                <dd>{formatPeso(refund.eligible_amount)} · {refund.status === "processed" ? "Processed" : refund.status === "failed" ? "Needs review" : "Refund in process"}</dd>
              </div>)}
              <div className="result-balance">
                <dt>
                  Remaining balance
                  {!terminal && !pending && finance.balance > 0 && <small>Due {policy.remainingBalanceDue.toLowerCase()}</small>}
                </dt>
                <dd>{formatPeso(finance.balance)}</dd>
              </div>
              {(xendit || manualDepositPending || gatewayPending) && depositPayment?.reference && <div><dt>{depositPayment.status === "paid" ? "Transaction reference" : "Payment reference"}</dt><dd>{depositPayment.reference}</dd></div>}
              {depositPayment?.proof_original_name && (
                <div>
                  <dt>Payment proof</dt>
                  <dd>
                    <ProofThumbnail
                      paymentId={depositPayment.id}
                      alt={depositPayment.proof_original_name}
                    />
                  </dd>
                </div>
              )}
            </dl>
            <p>VAT included. See your folio for VAT and service charges.</p>
          </section>

          <div className="result-extras">
            <BreakfastEntry id={reservation.id} snapshot={reservation.breakfast_snapshot} status={reservation.status} />
            {confirmed && (ride || rideRequests === null || reservation.transportation_preferences || canArrangeRide) ? (
              <section className="confirmation-transportation" aria-label="Transportation">
                {ride ? <>
                  <h2>{ride.status === "REQUESTED" ? "Transportation request submitted" : "Transportation"}</h2>
                  <p><strong>{SERVICE_TYPE_LABELS[ride.service_type]}</strong>{!ride.rideUpdates.length && ` · ${TRANSPORTATION_STATUS_LABELS[ride.status]}`}</p>
                  <p>{ride.pickup_location} → {ride.dropoff_location} · {formatStayDate(ride.pickup_date)} at {ride.pickup_time}</p>
                  {ride.return_location && ride.return_date && <p>{ride.dropoff_location} → {ride.return_location} · {formatStayDate(ride.return_date)} at {ride.return_time}</p>}
                  {ride.rideUpdates.map(({ leg, status }) => <p key={leg}>{leg === "RETURN" ? "Return ride" : "Outbound ride"} · {FLEET_RIDE_STATUS_LABELS[status]}</p>)}
                  {ride.status === "REQUESTED" && <p>{ride.fleetDelivery === "pending"
                    ? "We’re sending your request to Fleet. The confirmed fare will appear on your folio."
                    : ride.fleetDelivery === "attention"
                      ? "We saved your request. Front Desk can help check Fleet delivery."
                      : "The confirmed fare will appear on your folio."}</p>}
                  <Link className="btn btn-soft" href={transportationHref}>View transportation</Link>
                </> : rideRequests === null ? <>
                  <h2>Transportation</h2>
                  <p>Your stay is confirmed. We couldn&apos;t check your ride details right now.</p>
                  <Link className="btn btn-soft" href={transportationHref}>Check transportation</Link>
                </> : <>
                  <h2>{reservation.transportation_preferences ? "Transportation request needs attention" : "Getting to the hotel?"}</h2>
                  <p>{reservation.transportation_preferences
                    ? "Your stay is confirmed. We couldn’t submit your ride request automatically."
                    : "Request a pickup or drop-off for this stay."}</p>
                  {canArrangeRide && <Link className="btn btn-soft" href={reservationTransportationHref(reservation.id, true)}>Arrange transportation</Link>}
                </>}
              </section>
            ) : null}
            <AmenitySnapshot value={reservation.amenity_snapshot} />
            {confirmed && <GuestAccountCard reservationId={reservation.id} email={passwordless?.email ?? null} />}
          </div>
        </div>
      </section>
    </BookingPageFrame>
  );
}
