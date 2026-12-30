import { BookingReference } from "@/components/booking/booking-reference";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BellRing, CalendarDays, CarFront, CircleCheck, CircleHelp, Clock3, Coffee, ConciergeBell, Headphones, MapPin, ScanLine, Users, WalletCards } from "lucide-react";
import { formatPeso, formatStayDay } from "@/lib/format";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import { ExpressPassLink } from "./express-pass-link";
import { PocketDetails } from "./pocket-details";
import { StayProgress } from "./stay-progress";

type StaySummary = {
  roomType: string; roomNumber?: string | null; photo?: string; dates: string;
  guests: number; status: string; reference?: string;
  total: number; paid: number; balance: number; deposit: number; due: string;
  preferences?: string[]; submitted?: number; credit?: number;
};

export type ActiveStay = StaySummary & {
  photos?: string[]; breakfast?: boolean; validIdRequired?: boolean;
  stage: "confirmed" | "checked_in";
  checkIn: string; checkOut: string; arrivalTime: string; departureTime: string;
  arrivalDays?: number; nights: number; reference: string;
  reservationId: string; detailsHref: string; requestsHref: string;
};

export type MyStayCardData = ActiveStay | (StaySummary & {
  stage: "held" | "payment" | "verification";
  nextTitle: string; nextDetail: string; action: string; href: string;
});

function PocketIllustration() {
  return <svg viewBox="0 0 300 189" className="pocket-art" fill="none" stroke="currentColor" aria-hidden="true">
    <circle cx="168" cy="70" r="62" opacity=".42" /><circle cx="168" cy="70" r="55" opacity=".28" />
    {[77, 34, 89].map((y, index) => <g key={y} fill="#122b47" transform={`translate(${index * 73 + 58} ${y})`}>
      <path d="M0 165V8h73v157M-4 8H77V3H-4zM6 3v-7h60v7M15 -4v-6h41v6" />
      <path fill="none" strokeDasharray="8 5" strokeWidth="10"
        d="M6 22h61M6 44h61M6 66h61M6 88h61M6 110h61M6 132h61M6 154h61" />
      <path d="M0 30h73M0 52h73M0 74h73M0 96h73M0 118h73M0 140h73" />
    </g>)}
    <path d="M163 23V0M169 23V8M3 189l13-59q-4-3-16-3m16 3q-17-17-9-23m9 23q9-26 20-22m-20 22q13-16 31-5m-31 5q28-2 31 11m-31-11q10 12 8 23" />
  </svg>;
}

function ActiveStayDetails({ stay }: { stay: ActiveStay }) {
  const inHouse = stay.stage === "checked_in";
  const days = stay.arrivalDays;
  const arrival = days == null || days < 0 ? "Check-in"
    : days === 0 ? "Check-in today" : days === 1 ? "Check-in tomorrow" : "Arriving in " + days + " days";
  const assigned = inHouse && stay.roomNumber;
  const bill = "/account/payments?q=" + encodeURIComponent(stay.reference);
  const breakfast = "/my-reservations/" + encodeURIComponent(stay.reservationId) + "/breakfast";
  const transport = "/account/transportation?reservation=" + encodeURIComponent(stay.reservationId);
  return <div className="stay-pocket">
    <div className="pocket-key">
      <div className="pocket-cover">
        <PocketIllustration />
        <span className="pocket-brand">HAVEN</span>
        <div>
          <span>{assigned ? stay.roomType : inHouse ? "Room type" : "Assigned at check-in"}</span>
          <h2>{assigned ? "Room " + stay.roomNumber : stay.roomType}</h2>
        </div>
        <div className="pocket-dates">
          <span><CalendarDays size={16} aria-hidden />{stay.dates}</span>
          <span><Users size={16} aria-hidden />{stay.guests} guest{stay.guests === 1 ? "" : "s"}</span>
        </div>
      </div>
      <ExpressPassLink
        key={stay.reservationId} reservationId={stay.reservationId} href={stay.detailsHref + "#express-pass"}
        reference={stay.reference} checkedIn={inHouse} roomType={stay.roomType} dates={stay.dates} validIdRequired={stay.validIdRequired}
      />
    </div>
    <section className="pocket-services">
      <div className="pocket-heading">
        <h3>{inHouse ? "Room services" : "Arrival essentials"}</h3>
        <span><CircleCheck size={15} aria-hidden />{stay.status}</span>
      </div>
      <nav className="pocket-actions" aria-label="Stay shortcuts">
        {inHouse ? <Link className="btn btn-accent" href={stay.requestsHref + "&arrange=1"}><ConciergeBell aria-hidden />Request service</Link>
          : <Link className="btn btn-accent" href={"/account/stay-guide?detail=directions&reservation=" + encodeURIComponent(stay.reservationId)}><MapPin aria-hidden />Directions</Link>}
        {inHouse && <Link href="/scan"><ScanLine aria-hidden />Scan room QR</Link>}
        <Link href={stay.requestsHref}><BellRing aria-hidden />{inHouse ? "Track requests" : "My requests"}</Link>
        {stay.breakfast ? <Link href={breakfast} prefetch={false}><Coffee aria-hidden />Breakfast</Link>
          : <Link href="/account/help"><CircleHelp aria-hidden />Help &amp; support</Link>}
        <Link href={transport}><CarFront aria-hidden />Transport</Link>
        <Link href={bill} aria-label="View bill">
          <WalletCards aria-hidden /><span>View bill<small>{stay.balance ? formatPeso(stay.balance) + " due" : "Balance settled"}</small></span>
        </Link>
        <a href="#front-desk"><Headphones aria-hidden />Front Desk</a>
      </nav>
      <div className="pocket-next">
        <div>
          <Clock3 size={20} aria-hidden />
          {inHouse ? <span>Check-out<strong><time dateTime={stay.checkOut}>{formatStayDay(stay.checkOut)}</time> · By {stay.departureTime}</strong></span>
            : <span>{arrival}<strong><time dateTime={stay.checkIn}>{formatStayDay(stay.checkIn)}</time> · {stay.arrivalTime}</strong></span>}
        </div>
        <PocketDetails key={stay.reservationId} stay={stay} bill={bill} breakfast={stay.breakfast ? breakfast : undefined}>
          <section className="pocket-payment" aria-label="Payment summary">
            <h3>Payment summary</h3>
            <PaymentSummary stay={stay} />
            {stay.balance > 0 && <p>{stay.due}</p>}
            <PaymentNotes stay={stay} />
          </section>
        </PocketDetails>
      </div>
      {!inHouse && <p>Show your Express Pass{stay.validIdRequired ? " and a valid ID" : ""} at the front desk.</p>}
    </section>
  </div>;
}

function PaymentSummary({ stay }: { stay: StaySummary }) {
  return <dl>
    <div><dt>Stay total</dt><dd>{formatPeso(stay.total)}</dd></div>
    <div><dt>Verified paid</dt><dd>{formatPeso(stay.paid)}</dd></div>
    <div><dt>Balance</dt><dd>{formatPeso(stay.balance)}</dd></div>
  </dl>;
}

function PaymentNotes({ stay }: { stay: StaySummary }) {
  return <>
    {Boolean(stay.credit) && <p>Applied folio credit: {formatPeso(stay.credit!)}.</p>}
    {Boolean(stay.submitted) && <p>{formatPeso(stay.submitted!)} submitted for verification. It is excluded from verified paid.</p>}
  </>;
}

export function MyStayCard({ stay, children }: { stay: MyStayCardData; children?: React.ReactNode }) {
  const active = "detailsHref" in stay;
  return (
    <article className={active ? "pocket-booking" : "my-stay-card"} aria-label={stay.stage === "held" ? "Booking in progress" : stay.stage === "checked_in" ? "My current stay" : "My next stay"}>
      {active ? <ActiveStayDetails stay={stay} /> : <>
        <div className="my-stay-room">
          {stay.photo && <div className="my-stay-image"><Image src={stay.photo} alt={stay.roomType + " representative room photo"} fill sizes="(max-width: 680px) 100vw, 420px" unoptimized={roomPhotoNeedsDirectUrl(stay.photo)} /></div>}
          <div className="my-stay-room-copy">
            <span className="my-stay-status">{stay.status}</span>
            <h2>{stay.roomType}</h2>
            {stay.stage === "held" && stay.roomNumber && <p>Selected room {stay.roomNumber}</p>}
            <p>{stay.dates} · {stay.guests} guest{stay.guests === 1 ? "" : "s"}</p>
            {stay.reference && <BookingReference value={stay.reference} />}
          </div>
        </div>
        <StayProgress stage={stay.stage} />
        <div className="my-stay-next">
          <div><h3>{stay.nextTitle}</h3><p>{stay.nextDetail}</p></div>
          <div className="my-stay-next-actions"><Link className="btn btn-accent" href={stay.href}>{stay.action}<ArrowRight size={16} aria-hidden="true" /></Link>{children}</div>
        </div>
        <section className="my-stay-payment" aria-label="Payment summary">
          <h3>Payment summary</h3>
          <PaymentSummary stay={stay} />
          <p>{stay.stage !== "verification" && <>Deposit to confirm <strong>{formatPeso(stay.deposit)}</strong>. </>}{stay.due}</p>
          <PaymentNotes stay={stay} />
        </section>
      </>}
      {Boolean(stay.preferences?.length) && <details className="my-stay-preferences"><summary>Saved preferences ({stay.preferences!.length})</summary><p>Saved; subject to confirmation. Requests are sent to the hotel teams once your stay is confirmed.</p><ul>{stay.preferences!.map((preference, index) => <li key={index}>{preference}</li>)}</ul></details>}
    </article>
  );
}
