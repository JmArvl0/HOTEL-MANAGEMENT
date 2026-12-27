import { BookingReference } from "@/components/booking/booking-reference";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BedDouble, ChevronRight, CircleCheck, Clock3, ConciergeBell, QrCode, ScanLine, Wallet } from "lucide-react";
import { formatPeso, formatStayDate } from "@/lib/format";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import { ExpressPassLink } from "./express-pass-link";
import { StayProgress } from "./stay-progress";

type StaySummary = {
  roomType: string; roomNumber?: string | null; photo?: string; dates: string;
  guests: number; status: string; reference?: string;
  total: number; paid: number; balance: number; deposit: number; due: string;
  preferences?: string[]; submitted?: number; credit?: number;
};

type ActiveStay = StaySummary & {
  stage: "confirmed" | "checked_in";
  checkIn: string; checkOut: string; arrivalTime: string; departureTime: string;
  arrivalDays?: number; nights: number; reference: string;
  reservationId: string; detailsHref: string; requestsHref: string;
};

export type MyStayCardData = ActiveStay | (StaySummary & {
  stage: "held" | "payment" | "verification";
  nextTitle: string; nextDetail: string; action: string; href: string;
});

function ActiveStayDetails({ stay }: { stay: ActiveStay }) {
  const inHouse = stay.stage === "checked_in";
  const days = stay.arrivalDays;
  const arrival = days == null || days < 0 ? "Express Pass"
    : days === 0 ? "Check-in today" : days === 1 ? "Check-in tomorrow" : "Arriving in " + days + " days";
  const pass = <ExpressPassLink
    key={stay.reservationId}
    reservationId={stay.reservationId}
    href={stay.detailsHref + "#express-pass"}
    reference={stay.reference}
    checkedIn={inHouse}
    roomType={stay.roomType}
    dates={stay.dates}
  />;
  return (
    <div className="guest-stay-split">
      <div className="stay-cover">
        {stay.photo && <div className="stay-photo">
          <Image src={stay.photo} alt={stay.roomType + " representative room photo"} fill sizes="(max-width: 700px) 100vw, 450px" unoptimized={roomPhotoNeedsDirectUrl(stay.photo)} />
        </div>}
        <div className="stay-cover-label">
          <span><CircleCheck size={16} aria-hidden="true" />{inHouse ? "Checked in" : "Confirmed"}</span>
          <h2>{stay.roomType}</h2>
          {inHouse ? stay.roomNumber && <p>Room {stay.roomNumber}</p> : <p>Room assigned at check-in</p>}
        </div>
      </div>
      <section className="stay-next-step">
        {inHouse ? <>
          <Clock3 size={24} aria-hidden="true" />
          <p>Check-out · <time dateTime={stay.checkOut}>{formatStayDate(stay.checkOut)}</time></p>
          <h3>By {stay.departureTime}</h3>
          <Link className="btn btn-accent" href={stay.requestsHref + "&arrange=1"}><ConciergeBell size={18} aria-hidden="true" />Request service</Link>
        </> : <>
          <QrCode size={25} aria-hidden="true" />
          <h3>{arrival}</h3>
          <p>Bring your Express Pass and a valid ID to Front Desk.</p>
          {pass}
        </>}
      </section>
      <section className="stay-at-glance">
        <h3>Stay summary</h3>
        <dl>
          <div><dt>Check-in</dt><dd><time dateTime={stay.checkIn}>{formatStayDate(stay.checkIn)}</time>{!inHouse && <> · {stay.arrivalTime}</>}</dd></div>
          {!inHouse && <div><dt>Check-out</dt><dd><time dateTime={stay.checkOut}>{formatStayDate(stay.checkOut)}</time> · {stay.departureTime}</dd></div>}
          <div><dt>Stay</dt><dd>{stay.guests} guest{stay.guests === 1 ? "" : "s"} · {stay.nights} night{stay.nights === 1 ? "" : "s"}</dd></div>
        </dl>
        <BookingReference value={stay.reference} />
      </section>
      <section className="stay-links" aria-label="Your stay">
        <Link href={stay.detailsHref} className="stay-action"><BedDouble size={19} aria-hidden="true" />Stay details<ChevronRight size={17} aria-hidden="true" /></Link>
        <section aria-label="Payment summary">
          <Link href={"/account/payments?q=" + encodeURIComponent(stay.reference)} className="stay-action" aria-label="View bill">
            <Wallet size={19} aria-hidden="true" />
            <span>View bill<small>{stay.balance ? "Balance due · " + formatPeso(stay.balance) : "Balance settled"}</small></span>
            <ChevronRight size={17} aria-hidden="true" />
          </Link>
          {stay.balance > 0 && <p>{stay.due}</p>}
          <PaymentNotes stay={stay} />
          <details>
            <summary>Payment summary</summary>
            <dl>
              <div><dt>Stay total</dt><dd>{formatPeso(stay.total)}</dd></div>
              <div><dt>Verified paid</dt><dd>{formatPeso(stay.paid)}</dd></div>
              <div><dt>Balance</dt><dd>{formatPeso(stay.balance)}</dd></div>
            </dl>
          </details>
        </section>
        {inHouse ? pass : <Link href="/checkin/kiosk" className="stay-action"><ScanLine size={19} aria-hidden="true" />Express kiosk<ChevronRight size={17} aria-hidden="true" /></Link>}
      </section>
    </div>
  );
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
    <article className="my-stay-card" aria-label={stay.stage === "held" ? "Booking in progress" : stay.stage === "checked_in" ? "My current stay" : "My next stay"}>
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
          <dl><div><dt>Stay total</dt><dd>{formatPeso(stay.total)}</dd></div><div><dt>Verified paid</dt><dd>{formatPeso(stay.paid)}</dd></div><div><dt>Balance</dt><dd>{formatPeso(stay.balance)}</dd></div></dl>
          <p>{stay.stage !== "verification" && <>Deposit to confirm: <strong>{formatPeso(stay.deposit)}</strong>. </>}{stay.due}</p>
          <PaymentNotes stay={stay} />
        </section>
      </>}
      {Boolean(stay.preferences?.length) && <details className="my-stay-preferences"><summary>Saved preferences ({stay.preferences!.length})</summary><p>Saved; subject to confirmation. Requests are sent to the hotel teams once your stay is confirmed.</p><ul>{stay.preferences!.map((preference, index) => <li key={index}>{preference}</li>)}</ul></details>}
    </article>
  );
}
