import { BookingReference } from "@/components/booking/booking-reference";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CircleCheck, ConciergeBell, QrCode } from "lucide-react";
import { formatPeso, formatStayDate } from "@/lib/format";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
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
  detailsHref: string; requestsHref: string;
};

export type MyStayCardData = ActiveStay | (StaySummary & {
  stage: "held" | "payment" | "verification";
  nextTitle: string; nextDetail: string; action: string; href: string;
});

function ActiveStayDetails({ stay }: { stay: ActiveStay }) {
  const inHouse = stay.stage === "checked_in";
  const days = stay.arrivalDays;
  return (
    <>
      <div className="stay-identity">
        <span className="my-stay-status"><CircleCheck size={15} aria-hidden="true" />{inHouse ? "Checked in" : "Confirmed"}</span>
        <BookingReference value={stay.reference} />
      </div>
      <h2>{stay.roomType}</h2>
      <p className="stay-facts">
        {inHouse && stay.roomNumber && <>Room {stay.roomNumber} · </>}
        {stay.guests} guest{stay.guests === 1 ? "" : "s"} · {stay.nights} night{stay.nights === 1 ? "" : "s"}
      </p>
      {!inHouse && days != null && days >= 0 && <p className="stay-arrival">
        {days === 0 ? "Check-in today" : days === 1 ? "Check-in tomorrow" : "Arriving in " + days + " days"}
      </p>}
      <div className="stay-dates">
        <div>Check-in<time dateTime={stay.checkIn}>{formatStayDate(stay.checkIn)}</time>{!inHouse && <>From {stay.arrivalTime}</>}</div>
        <ArrowRight size={17} aria-hidden="true" />
        <div>Check-out<time dateTime={stay.checkOut}>{formatStayDate(stay.checkOut)}</time>By {stay.departureTime}</div>
      </div>
      <div className="stay-actions">
        {inHouse
          ? <Link className="btn btn-accent" href={stay.requestsHref + "&arrange=1"}><ConciergeBell size={17} aria-hidden="true" />Request service</Link>
          : <Link className="btn btn-accent" href={stay.detailsHref + "#express-pass"}><QrCode size={17} aria-hidden="true" />View arrival pass</Link>}
        <Link className="btn btn-soft" href={stay.detailsHref}>Stay details</Link>
      </div>
    </>
  );
}

function PaymentNotes({ stay }: { stay: StaySummary }) {
  return <>
    {Boolean(stay.credit) && <p>Applied folio credit: {formatPeso(stay.credit!)}.</p>}
    {Boolean(stay.submitted) && <p>{formatPeso(stay.submitted!)} submitted for verification. It is excluded from verified paid.</p>}
  </>;
}

function StayBill({ stay }: { stay: ActiveStay }) {
  return (
    <section className="stay-bill" aria-label="Payment summary">
      <div className="stay-bill-row">
        <dl>
          <div><dt>{stay.balance ? "Balance due" : "Balance settled"}</dt><dd>{formatPeso(stay.balance)}</dd></div>
          <div><dt>Verified paid</dt><dd>{formatPeso(stay.paid)}</dd></div>
          <div><dt>Stay total</dt><dd>{formatPeso(stay.total)}</dd></div>
        </dl>
        <Link href={"/account/payments?q=" + encodeURIComponent(stay.reference)}>View bill <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {stay.balance > 0 && <p>{stay.due}</p>}
      <PaymentNotes stay={stay} />
    </section>
  );
}

export function MyStayCard({ stay, children }: { stay: MyStayCardData; children?: React.ReactNode }) {
  const active = "detailsHref" in stay;
  return (
    <article className="my-stay-card" aria-label={stay.stage === "held" ? "Booking in progress" : stay.stage === "checked_in" ? "My current stay" : "My next stay"}>
      <div className="my-stay-room">
        {stay.photo && <div className="my-stay-image"><Image src={stay.photo} alt={stay.roomType + " representative room photo"} fill sizes="(max-width: 680px) 100vw, 420px" unoptimized={roomPhotoNeedsDirectUrl(stay.photo)} /></div>}
        <div className="my-stay-room-copy">
          {active ? <ActiveStayDetails stay={stay} /> : <>
            <span className="my-stay-status">{stay.status}</span>
            <h2>{stay.roomType}</h2>
            {stay.stage === "held" && stay.roomNumber && <p>Selected room {stay.roomNumber}</p>}
            <p>{stay.dates} · {stay.guests} guest{stay.guests === 1 ? "" : "s"}</p>
            {stay.reference && <BookingReference value={stay.reference} />}
          </>}
        </div>
      </div>
      {active ? <StayBill stay={stay} /> : <>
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
