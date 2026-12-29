import Link from "next/link";
import { CalendarDays, ChevronDown, ChevronRight, Compass, ConciergeBell, ReceiptText } from "lucide-react";
import { FrontDeskSupport } from "@/components/customer/front-desk-support";
import { displayTime, getOperationalPolicy } from "@/lib/hotel-policy";

const destinations = [
  { href: "/account/stay-guide", label: "Stay guide & directions", icon: Compass },
  { href: "/account/requests", label: "My Requests", icon: ConciergeBell },
  { href: "/account/payments", label: "Payments & Folio", icon: ReceiptText },
  { href: "/my-reservations", label: "My Reservations", icon: CalendarDays },
];

export default async function HelpPage() {
  const policy = await getOperationalPolicy();
  const partial = policy.cancellationPartialRefundBasisPoints / 100;
  const faq = [
    ["When are check-in and check-out?", `Check in from ${displayTime(policy.checkInTime)} and check out by ${displayTime(policy.checkOutTime)} (${policy.hotelTimezone}). ${policy.validIdRequired ? "Bring a valid government-issued ID." : "A valid ID is not required."}`],
    ["How can I change a booking?", `Open My Reservations and request a change at least ${policy.selfServiceModificationDays} days before arrival. Changes depend on availability, the new price and staff approval.`],
    ["How much of my deposit is refundable?", `Cancel at least ${policy.cancellationFullRefundDays} days before arrival for a full deposit refund. After that, you can receive ${partial}% if you cancel at least ${policy.cancellationPartialRefundDays} days before arrival. Later cancellations are nonrefundable.`],
    ["When do I pay?", `Online bookings require deposit verification before confirmation. The remaining balance and incidentals are due ${policy.incidentalsDue.toLowerCase()}. See Payments & Folio for charges, payments and refunds.`],
    ["What if I don’t arrive?", `After ${displayTime(policy.noShowCutoffTime)} on arrival day, the hotel may mark your booking as a no-show and keep the verified deposit.`],
    ["How do I get room assistance?", "Use My Requests for a confirmed or checked-in stay. The hotel will review your request. Special requests are subject to availability."],
  ];
  return <div className="guest-handbook">
    <header className="customer-page-title"><h1>Help &amp; support</h1></header>
    <FrontDeskSupport showHelp={false} />
    <nav aria-label="Guest services" className="guest-help-links">
      {destinations.map(({ href, label, icon: Icon }) =>
        <Link key={href} href={href}><Icon size={19} aria-hidden="true" />{label}<ChevronRight size={16} aria-hidden="true" /></Link>)}
    </nav>
    <section className="guest-guide-panel">
      <h2>Common questions</h2>
      <p>These are the current hotel rules. See your reservation for the terms saved when you booked.</p>
      {faq.map(([question, answer]) =>
        <details key={question}>
          <summary>{question}<ChevronDown size={17} aria-hidden="true" /></summary>
          <p>{answer}</p>
        </details>)}
    </section>
    <Link href="/privacy">Guest privacy information <ChevronRight size={16} aria-hidden="true" /></Link>
  </div>;
}
