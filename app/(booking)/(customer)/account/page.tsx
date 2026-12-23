import Link from "next/link";
import { ArrowRight, BookOpenText, CalendarDays, CarTaxiFront, MapPin, MessageCircle, ReceiptText } from "lucide-react";
import { requireCustomerSession } from "@/lib/customer-auth";
import { calculateNights, hotelToday, getActiveGuestHolds, getRoomCatalog, policyFromSnapshot } from "@/lib/booking";
import { formatStayRange, getCustomerOverview, guestFolioAmounts } from "@/lib/customer";
import { formatHotelDateTime, formatStayDate } from "@/lib/format";
import { emailConfigured } from "@/lib/email";
import { ReceiptAction } from "@/components/customer/receipt-action";
import { displayTime, getOperationalPolicy, operationalPolicyFromSnapshot } from "@/lib/hotel-policy";
import { groupHeldRooms, groupListText, roomCount, sumPesos } from "@/lib/group-booking";
import { roomPrimary } from "@/lib/room-images";
import { requestLabel } from "@/lib/request-options";
import { ActiveBookingHolds } from "@/components/customer/active-booking-holds";
import { MyStayCard, type MyStayCardData } from "@/components/customer/my-stay-card";
import { FrontDeskSupport } from "@/components/customer/front-desk-support";

export default async function CustomerOverviewPage() {
  const session = await requireCustomerSession();
  const [data, holds, catalog, policy] = await Promise.all([
    getCustomerOverview(session.user.id), getActiveGuestHolds(session.user.id),
    getRoomCatalog().catch(() => []), getOperationalPolicy(),
  ]);
  const photo = (roomType: string) => roomPrimary(catalog.find((room) => room.name === roomType)?.photos, roomType);
  const stay = data.primary;
  const financial = stay ? guestFolioAmounts(stay) : null;
  const receipt = data.recentReceipt;
  const verification = stay?.payments.some((payment) => payment.purpose === "reservation_deposit" && payment.status === "pending_verification" && ["manual_gcash", "manual_bank_transfer"].includes(payment.method));
  const detailHref = stay ? `/my-reservations/${stay.id}` : "/my-reservations";
  const inHouse = stay?.status === "checked_in";
  const active = inHouse || stay?.status === "confirmed";
  const reservationQuery = active ? "?reservation=" + encodeURIComponent(stay.id) : "";
  const requestsHref = "/account/requests" + reservationQuery;
  const times = operationalPolicyFromSnapshot(stay?.operational_policy_snapshot);
  const primary: MyStayCardData | null = stay && financial?.balance != null && financial.total != null ? {
    roomType: stay.room_type, credit: financial.credit, photo: photo(stay.room_type),
    dates: formatStayRange(stay.check_in, stay.check_out),
    guests: stay.guests, reference: stay.confirmation_number ?? stay.id,
    total: financial.total, paid: financial.paid, balance: financial.balance, deposit: Number(stay.deposit_required ?? 0),
    submitted: stay.payments.reduce((sum, payment) => sum + Number(payment.amount), 0),
    due: financial.balance === 0 ? "Your stay balance is settled."
      : !active && stay.payment_due_at && !verification ? `Pay by ${formatHotelDateTime(stay.payment_due_at, policy.hotelTimezone)} (hotel time).`
      : inHouse ? "Contact Front Desk to settle your remaining balance."
      : `Remaining balance due ${policyFromSnapshot(stay.deposit_policy_snapshot).remainingBalanceDue.toLowerCase()}.`,
    ...(active ? {
      stage: inHouse ? "checked_in" : "confirmed",
      status: inHouse ? "Checked in" : "Confirmed",
      roomNumber: inHouse ? stay.room_number : null,
      checkIn: stay.check_in, checkOut: stay.check_out,
      arrivalTime: displayTime(times.checkInTime), departureTime: displayTime(times.checkOutTime),
      arrivalDays: inHouse ? undefined : calculateNights(hotelToday(), stay.check_in),
      nights: calculateNights(stay.check_in, stay.check_out),
      detailsHref: detailHref, requestsHref,
    } : verification ? {
      stage: "verification", status: "Payment needs review",
      nextTitle: "Check with Front Desk about your deposit",
      nextDetail: "Have your payment reference ready so Front Desk can check it before you pay again.",
      action: "View booking status", href: detailHref,
    } : {
      stage: "payment", status: "Awaiting payment",
      nextTitle: "Complete your reservation payment",
      nextDetail: "Your reservation is not confirmed yet. Open your booking to check or retry payment.",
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
        roomType, roomNumber: several ? null : hold.selected_room_number, photo: photo(hold.room_type),
        dates: formatStayRange(hold.check_in, hold.check_out), guests: rooms.reduce((sum, room) => sum + Number(room.guest_count), 0),
        status: several ? `${roomCount(rooms.length)} held` : "Room held", stage: "held" as const, total, paid: 0,
        balance: total, deposit: sumPesos(rooms.map((room) => room.deposit_required)), preferences,
        due: `Deposit due before the hold ends: ${expiryLabel} (hotel time).`,
        nextTitle: "Finish booking your stay", nextDetail: `${several ? "Your rooms are" : "Your room is"} held until ${expiryLabel} (hotel time). ${several ? "They are" : "It is"} not confirmed. If the hold expires, check availability again.`,
        action: "Resume booking", href: `/booking/review/${hold.token}`,
      },
    };
  });
  return <div className="my-stay-overview">
    <header className="my-stay-greeting"><div><h1>My Stay</h1><p>Welcome back, {(session.user.name ?? "Guest").split(" ")[0]}.</p></div><Link href="/my-reservations">All reservations <ArrowRight size={16} aria-hidden="true" /></Link></header>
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
    ) : <section className="my-stay-empty"><div><h2>Your next stay starts here.</h2><p>Choose your dates and find a room. Your booking and next steps will appear here.</p></div><Link className="btn btn-accent" href="/account/find-room">Find a room <ArrowRight size={16} aria-hidden="true" /></Link></section>)}
    <nav className="my-stay-shortcuts" aria-label="Stay shortcuts">
      <h2>{inHouse ? "During your stay" : "Stay shortcuts"}</h2>
      <div>
        {!active && <Link href={detailHref}><CalendarDays size={19} aria-hidden="true" />Reservation details<ArrowRight size={15} aria-hidden="true" /></Link>}
        {!active && <Link href="/account/payments"><ReceiptText size={19} aria-hidden="true" />Payments & receipts<ArrowRight size={15} aria-hidden="true" /></Link>}
        <Link href={"/account/transportation" + reservationQuery}><CarTaxiFront size={19} aria-hidden="true" />Transportation<ArrowRight size={15} aria-hidden="true" /></Link>
        <Link href="/account/stay-guide"><MapPin size={19} aria-hidden="true" />Stay guide & directions<ArrowRight size={15} aria-hidden="true" /></Link>
        <Link href={requestsHref}><BookOpenText size={19} aria-hidden="true" />My requests<ArrowRight size={15} aria-hidden="true" /></Link>
        {active && <a href="#front-desk"><MessageCircle size={19} aria-hidden="true" />Contact Front Desk<ArrowRight size={15} aria-hidden="true" /></a>}
      </div>
    </nav>
    <div className="my-stay-lower"><section className="my-stay-updates"><div className="my-stay-section-heading"><h2>Recent updates</h2><Link href="/account/notifications">View all</Link></div>
      {data.notifications.length ? <ul>{data.notifications.slice(0, 3).map((item) => <li key={item.id}><Link href={item.href}><strong>{item.title}</strong><span>{item.detail}</span></Link></li>)}</ul> : <p>Booking updates, payment verification and hotel replies will appear here.</p>}
    </section><FrontDeskSupport /></div>
  </div>;
}
