import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BellRing, BookOpenText, CalendarDays, CarFront, ChevronRight, MapPin, ReceiptText } from "lucide-react";
import { requireCustomerSession } from "@/lib/customer-auth";
import { calculateNights, hotelToday, getActiveGuestHolds, getRoomCatalog, policyFromSnapshot } from "@/lib/booking";
import { formatStayRange, getCustomerOverview, guestFolioAmounts } from "@/lib/customer";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { emailConfigured } from "@/lib/email";
import { ReceiptAction } from "@/components/customer/receipt-action";
import { displayTime, getOperationalPolicy, operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { groupHeldRooms, groupListText, roomCount, sumPesos } from "@/lib/group-booking";
import { parseBreakfast } from "@/lib/breakfast";
import { roomPhotoNeedsDirectUrl, roomPhotosFor } from "@/lib/room-images";
import { getPublishedWebsiteContent } from "@/lib/website-content-server";
import { hotelGalleryPhotos } from "@/lib/website-gallery";
import { requestLabel } from "@/lib/request-options";
import { ActiveBookingHolds } from "@/components/customer/active-booking-holds";
import { MyStayCard, type MyStayCardData } from "@/components/customer/my-stay-card";
import { FrontDeskSupport } from "@/components/customer/front-desk-support";

export default async function CustomerOverviewPage() {
  const session = await requireCustomerSession();
  const [data, holds, catalog, policy, website] = await Promise.all([
    getCustomerOverview(session.user.id), getActiveGuestHolds(session.user.id),
    getRoomCatalog().catch(() => []), getOperationalPolicy(), getPublishedWebsiteContent(),
  ]);
  const photos = (roomType: string) => roomPhotosFor(catalog.find((room) => room.name === roomType)?.photos, roomType, { localSamples: true });
  const gallery = website.unavailable ? [] : hotelGalleryPhotos(website.content, website.images);
  const guide = gallery.find(item => item.id === "exterior") ?? gallery.find(item => item.categories.includes("Exterior"));
  const stay = data.primary;
  const financial = stay ? guestFolioAmounts(stay) : null;
  const receipt = data.recentReceipt;
  const manualProofs = stay?.payments.filter(payment => payment.status === "pending_verification" && ["manual_gcash", "manual_bank_transfer"].includes(payment.method)) ?? [];
  const verification = manualProofs.some(payment => payment.purpose === "reservation_deposit");
  const detailHref = stay ? `/my-reservations/${stay.id}` : "/my-reservations";
  const inHouse = stay?.status === "checked_in";
  const active = inHouse || stay?.status === "confirmed";
  const reservationQuery = active ? "?reservation=" + encodeURIComponent(stay.id) : "";
  const requestsHref = "/account/requests" + reservationQuery;
  const times = operationalPolicyFromSnapshot(stay?.operational_policy_snapshot);
  const primary: MyStayCardData | null = stay && financial?.balance != null && financial.total != null ? {
    roomType: stay.room_type, credit: financial.credit, photo: photos(stay.room_type)[0],
    dates: formatStayRange(stay.check_in, stay.check_out),
    guests: stay.guests, reference: stay.confirmation_number ?? stay.id,
    total: financial.total, paid: financial.paid, balance: financial.balance, deposit: Number(stay.deposit_required ?? 0),
    submitted: manualProofs.reduce((sum, payment) => sum + Number(payment.amount), 0),
    due: financial.balance === 0 ? "Your stay balance is settled."
      : !active && stay.payment_due_at && !verification ? `Pay by ${formatHotelDateTime(stay.payment_due_at, policy.hotelTimezone)} (hotel time).`
      : inHouse ? "Contact Front Desk to settle your remaining balance."
      : `Remaining balance due ${policyFromSnapshot(stay.deposit_policy_snapshot).remainingBalanceDue.toLowerCase()}.`,
    ...(active ? {
      stage: inHouse ? "checked_in" : "confirmed",
      validIdRequired: times.validIdRequired,
      status: inHouse ? "Checked in" : "Confirmed",
      roomNumber: inHouse ? stay.room_number : null,
      checkIn: stay.check_in, checkOut: stay.check_out,
      arrivalTime: displayTime(times.checkInTime), departureTime: displayTime(times.checkOutTime),
      arrivalDays: inHouse ? undefined : calculateNights(hotelToday(), stay.check_in),
      nights: calculateNights(stay.check_in, stay.check_out),
      reservationId: stay.id, detailsHref: detailHref, requestsHref,
      photos: photos(stay.room_type), breakfast: Boolean(parseBreakfast(stay.breakfast_snapshot)),
    } : verification ? {
      stage: "verification", status: "Payment needs review",
      nextTitle: "Deposit under review",
      nextDetail: "Check with Front Desk before paying again. Have your payment reference ready.",
      action: "View booking status", href: detailHref,
    } : {
      stage: "payment", status: "Awaiting payment",
      nextTitle: "Pay your deposit",
      nextDetail: "Your booking is not confirmed yet. Check or retry payment.",
      action: "Continue payment", href: `/booking/confirmation/${stay.id}`,
    }),
  } : null;
  const activeHolds = groupHeldRooms(holds).map((rooms) => {
    const [hold] = rooms;
    const several = rooms.length > 1;
    const roomType = groupListText(rooms.map((room) => room.room_type));
    const total = sumPesos(rooms.map((room) => room.total));
    const expiryLabel = formatHotelDateTime(hold.expires_at, policy.hotelTimezone);
    const preferences = [...(Array.isArray(hold.request_options) ? hold.request_options.map((value: string) => requestLabel(value)) : []), ...(hold.special_requests ? [String(hold.special_requests)] : []), ...(hold.transportation_preferences ? ["Transportation requested"] : [])];
    return {
      token: hold.token, rooms: rooms.length, roomType, roomNumber: several ? null : hold.selected_room_number,
      dates: formatStayRange(hold.check_in, hold.check_out), expiresAt: hold.expires_at, expiryLabel,
      stay: {
        roomType, roomNumber: several ? null : hold.selected_room_number, photo: photos(hold.room_type)[0],
        dates: formatStayRange(hold.check_in, hold.check_out), guests: rooms.reduce((sum, room) => sum + Number(room.guest_count), 0),
        status: several ? `${roomCount(rooms.length)} held` : "Room held", stage: "held" as const, total, paid: 0,
        balance: total, deposit: sumPesos(rooms.map((room) => room.deposit_required)), preferences,
        due: "If the hold expires, check availability again.",
        nextTitle: "Finish booking your stay", nextDetail: `Deposit due by ${expiryLabel} (hotel time). ${several ? "These rooms are" : "This room is"} awaiting confirmation.`,
        action: "Resume booking", href: `/booking/review/${hold.token}`,
      },
    };
  });
  return <div className="my-stay-overview">
    <header className="my-stay-greeting"><h1>My Stay</h1><Link href="/my-reservations">All reservations <ArrowRight size={16} aria-hidden="true" /></Link></header>
    {primary && <MyStayCard stay={primary} />}
    {activeHolds.length > 0 && <ActiveBookingHolds holds={activeHolds} featured={!primary} />}
    {!primary && !activeHolds.length && (receipt ? (
      <section className="my-stay-empty">
        <div>
          <h2>Thanks for staying with us</h2>
          <p>{receipt.room} · Checked out {formatStayDate(receipt.departure)}</p>
          <p>{receipt.purpose} · {receipt.reference}</p>
          <Link className="stay-bill-link" href={"/account/payments?q=" + encodeURIComponent(receipt.reference)}>View full bill</Link>
        </div>
        <ReceiptAction paymentId={receipt.paymentId} emailAvailable={emailConfigured()} />
      </section>
    ) : <section className="my-stay-empty"><div><h2>Find your next stay</h2><p>You have no upcoming reservations.</p></div><Link className="btn btn-accent" href="/account/find-room">Find a room <ArrowRight size={16} aria-hidden="true" /></Link></section>)}
    {!active && <nav className="pocket-links" aria-label="Stay shortcuts">
      {stay && <Link href={detailHref}><CalendarDays size={19} aria-hidden />Reservation details</Link>}
      <Link href="/account/payments"><ReceiptText size={19} aria-hidden />Payments &amp; receipts</Link>
      <Link href="/account/transportation"><CarFront size={19} aria-hidden />Transportation</Link>
      <Link href={requestsHref}><BookOpenText size={19} aria-hidden />My requests</Link>
    </nav>}
    <div className="pocket-lower">
      <section className="pocket-updates">
        <header>
          <h2>Recent updates</h2>
          <Link href="/account/notifications">View all <ArrowRight size={15} aria-hidden /></Link>
        </header>
        {data.notifications.length ? <ul>{data.notifications.slice(0, 3).map((item) => {
          const Icon = item.id.startsWith("transportation-") ? CarFront : item.id.startsWith("request-") ? BellRing
            : item.id.startsWith("payment-") || item.id.startsWith("refund-") ? ReceiptText : CalendarDays;
          return <li key={item.id}><Link href={item.href}>
            <Icon size={20} aria-hidden />
            <span><strong>{item.title}</strong><small>{item.detail}</small></span>
            <time dateTime={item.createdAt}>{formatHotelDateTime(item.createdAt, policy.hotelTimezone)}</time>
            <ChevronRight size={17} aria-hidden />
          </Link></li>;
        })}</ul> : <p>No updates yet.</p>}
      </section>
      <Link className="pocket-guide" href={"/account/stay-guide" + reservationQuery}>
        {guide && <span className="pocket-hero"><Image src={guide.photo.src} fill sizes="(max-width: 800px) 100vw, 420px" alt=""
          unoptimized={guide.photo.src.startsWith("/api/") || roomPhotoNeedsDirectUrl(guide.photo.src)} />
          {guide.photo.isIllustrative && <small>Illustration</small>}</span>}
        <span className="pocket-guide-caption"><MapPin size={20} aria-hidden /><span>Stay guide<small>Facilities &amp; directions</small></span><ChevronRight size={17} aria-hidden /></span>
      </Link>
    </div>
    <FrontDeskSupport />
  </div>;
}
