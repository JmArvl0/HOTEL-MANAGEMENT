import { AmenitySnapshot } from "@/components/booking/amenity-snapshot";
import { GroupStaySummary } from "@/components/booking/group-stay-summary";
import { getHeldGroup, heldGroupStay } from "@/lib/booking-groups";
import { guestCount, roomCount } from "@/lib/group-booking";
import { displayTime, getOperationalPolicy } from "@/lib/hotel-policy";
import { formatPeso, formatStayDay } from "@/lib/format";
import { formatArrival } from "@/lib/arrival-time-options";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronDown, Clock3 } from "lucide-react";
import { getAuthenticatedSession } from "@/lib/authorization";
import { supabase } from "@/lib/supabase";
import { BookingPageFrame } from "@/components/booking/booking-page-frame";
import { ReviewGuestCard, ReviewStayCard, ReviewTimeline } from "@/components/booking/booking-review";
import "@/components/booking/booking-focus.css";
import { HeldStayHeader } from "@/components/booking/held-stay-header";
import { calculateNights, depositPolicyLabel, getOwnedHold, policyFromSnapshot, transportTotal } from "@/lib/booking";
import { parseFrozenRates } from "@/lib/rate-plans";
import { requestLabel } from "@/lib/request-options";
import { breakfastLine } from "@/lib/breakfast";
import { bookedPromo, promoLines } from "@/lib/promo-codes";
import { SERVICE_TYPE_LABELS, type TransportationPreferences } from "@/lib/transportation-display";

type TransportLineRow = { name: string; price: number | string; note?: string | null };

export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const session = await getAuthenticatedSession(); const { token } = await params;
  if (!session) redirect(`/login?booking=1&callbackUrl=${encodeURIComponent(`/booking/review/${token}`)}`); if(session.user.role!=="guest")redirect("/manager_dashboard");
  const opened = await getOwnedHold(token, session.user.id); if (!opened) notFound();
  // Several rooms booked together share one review. Any of their links opens it.
  const rooms = await getHeldGroup(opened); const group = rooms && heldGroupStay(rooms); const hold = group?.lead ?? opened;
  if (hold.status === "payment_submitted" && hold.reservation_id) redirect(`/booking/confirmation/${hold.reservation_id}`);
  if (hold.status === "completed") redirect("/my-reservations");
  const recovery = group?.againHref ?? `/booking/rooms/${encodeURIComponent(hold.room_type)}?${new URLSearchParams({ checkIn: hold.check_in, checkOut: hold.check_out, guests: String(hold.guest_count), expired: "1" })}`;
  if (hold.status !== "active" || new Date(hold.expires_at) <= new Date()) return <BookingPageFrame session={session}><div className="booking-empty"><Clock3/><h1>Your reservation hold expired</h1><p>Your reservation hold expired before payment was completed. Please choose from the currently available rooms.</p><Link className="btn btn-accent" href={recovery}>Search rooms</Link></div></BookingPageFrame>;
  const nights = calculateNights(hold.check_in, hold.check_out);
  const policy = policyFromSnapshot(hold.deposit_policy_snapshot);
  const hotel = await getOperationalPolicy();
  const requested = Array.isArray(hold.request_options) ? hold.request_options.map((value: string) => requestLabel(value)) : [];
  const transport = Array.isArray(hold.transport_lines) ? (hold.transport_lines as TransportLineRow[]).filter((line) => line && Number(line.price) > 0) : [];
  const ride = hold.transportation_preferences as TransportationPreferences | null ?? null;
  const detailsHref = group?.detailsHref ?? `/booking/details?${new URLSearchParams({ roomType: hold.room_type, ...(hold.selected_room_id?{roomId:hold.selected_room_id}:{}), checkIn: hold.check_in, checkOut: hold.check_out, guests: String(hold.guest_count), hold: token })}`;
  const total = group?.total ?? Number(hold.total), deposit = group?.deposit ?? Number(hold.deposit_required);
  const payHref = `/booking/payment/${hold.token}`;
  const breadcrumb = [
    group ? { label: "Your rooms", href: group.roomsHref } : { label: "Find a Room", href: `/account/find-room?${new URLSearchParams({ checkIn: hold.check_in, checkOut: hold.check_out, guests: String(hold.guest_count) })}` },
    { label: "Guest details", href: detailsHref },
    { label: "Review", current: true },
  ];
  // Display-only room photo: DB photo_urls for the held room type, teal fallback when none.
  let stayPhotos: string[] = [];
  if (supabase && !group) {
    const { data } = await supabase.from("room_types").select("photo_urls").eq("name", hold.room_type).eq("active", true).maybeSingle();
    const urls = (data as { photo_urls?: unknown } | null)?.photo_urls;
    if (Array.isArray(urls)) stayPhotos = urls.map(String).filter((url) => url.trim() !== "");
  }
  return <BookingPageFrame session={session} step="Review" breadcrumb={breadcrumb}>
    <section className="booking-stage customer-booking-stage-inner review-stage held-stay bk-focus bk-review">
      <div id="review-details">
        <HeldStayHeader title="Here is what happens next" expiresAt={hold.expires_at} recoveryUrl={recovery}
          text={`${hold.first_name} ${hold.last_name}, ${group?.title ?? `${hold.room_type}${hold.selected_room_number ? `, room ${hold.selected_room_number}` : ""} for ${guestCount(hold.guest_count)}`}`} />
        <ReviewTimeline deposit={deposit} depositLabel={depositPolicyLabel(policy)} remaining={total - deposit} remainingDue={policy.remainingBalanceDue} total={total}
          email={hold.email} checkIn={hold.check_in} checkOut={hold.check_out} nights={nights} checkInFrom={displayTime(hotel.checkInTime)} checkOutBy={displayTime(hotel.checkOutTime)}
          expectedArrival={hold.expected_arrival} pickupTime={ride && ride.serviceType !== "DROPOFF" ? ride.pickupTime : null} validIdRequired={hotel.validIdRequired} payHref={payHref} />
        <div className="bk-more">
          {ride && <section>
            <h2>Your ride</h2>
            <p><strong>{SERVICE_TYPE_LABELS[ride.serviceType]}</strong> · {ride.passengerCount} passenger{ride.passengerCount === 1 ? "" : "s"}</p>
            <p>{ride.serviceType === "DROPOFF" ? `Hotel → ${ride.dropoffLocation}` : `${ride.pickupLocation} → Hotel`} · {formatStayDay(ride.pickupDate)} at {formatArrival(ride.pickupTime)}</p>
            {ride.returnDate && <p>Hotel → {ride.returnLocation} · {formatStayDay(ride.returnDate)} at {formatArrival(ride.returnTime ?? "")}</p>}
            {ride.specialInstructions && <p>{ride.specialInstructions}</p>}
            <p>Fare to be confirmed. Front Desk will review your request after payment and add the confirmed fare to your folio.</p>
          </section>}
          {!ride && <Link className="bk-link" href={`${detailsHref}#booking-transportation`}>Add a ride</Link>}
          {!group && <AmenitySnapshot value={hold.amenity_snapshot} />}
          <details className="bk-price" open={Boolean(group)}>
            <summary>Room and price details <b>{formatPeso(total)}</b><ChevronDown size={20} aria-hidden="true" /></summary>
      {group ? <GroupStaySummary id="stay-summary" {...group} depositDue={{ label: `Deposit for ${roomCount(group.rooms.length)}`, amount: deposit }} remainingBalance={group.balance}
        footnote={<Link className="group-stay-edit" href={group.roomsHref}>Change rooms</Link>} />
      : <ReviewStayCard id="stay-summary"
        depositDue={{ label: "Required deposit", amount: deposit }}
        remainingBalance={total - deposit}
        roomNumber={hold.selected_room_number??undefined} roomType={hold.room_type} checkIn={hold.check_in} checkOut={hold.check_out} guests={hold.guest_count} nights={nights} rate={hold.nightly_rate==null?null:Number(hold.nightly_rate)} total={total} nightly={parseFrozenRates(hold.nightly_rates)} lines={[...promoLines(bookedPromo(hold), Number(hold.subtotal)), ...breakfastLine(hold.breakfast_snapshot), ...(transport.length > 0 ? [{ label: "Hotel transfer", amount: transportTotal(transport) }] : [])]} photos={stayPhotos}/>}
          </details>
        </div>
      </div>
      <ReviewGuestCard firstName={hold.first_name} lastName={hold.last_name} email={hold.email} mobile={hold.mobile} address={hold.address} expectedArrival={hold.expected_arrival} requested={requested} specialRequests={hold.special_requests} detailsHref={detailsHref} payHref={payHref} deposit={deposit} />
    </section>
  </BookingPageFrame>;
}
