import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, UserRound } from "lucide-react";
import { formatPeso, formatStayDay } from "@/lib/format";
import { formatArrival } from "@/lib/arrival-time-options";
import { guestCount, nightCount } from "@/lib/group-booking";
import { StayPhoto, type StayLine } from "./booking-stay-summary";

/** Keep one set of figures mounted at every width, including while verifying email. */
export function BookingEstimate({ children, deposit, total, changeStayHref }: {
  children: ReactNode; deposit?: number; total: number; changeStayHref?: string;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  return <div className="guest-estimate">
    <button className="guest-estimate-toggle" type="button" aria-expanded={expanded}
      aria-controls={id} onClick={() => setExpanded(open => !open)}>
      <span>{deposit == null ? "Stay total" : "Estimated deposit"}</span>
      <strong aria-live="polite">{formatPeso(deposit ?? total)}</strong>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
    <div className="guest-estimate-content" id={id}>
      {children}
      {changeStayHref && <Link className="guest-change-stay" href={changeStayHref}>Change room or dates</Link>}
    </div>
  </div>;
}

/** The booking card beside the guest form. It fills in while the guest types, so they see
 *  whose stay it is, when, and what it costs. Shows amounts it is given. */
export function BookingPass({ id, name, roomType, roomNumber, checkIn, checkOut, arrival, nights, guests, lines, ride, total, payToday, payLater, note, photos }: {
  id?: string; name: string; roomType: string; roomNumber?: string; checkIn: string; checkOut: string;
  /** "HH:MM", or empty while the guest does not know. */
  arrival: string; nights: number; guests: number; lines: StayLine[]; ride: boolean;
  total: number; payToday?: number; payLater?: number; note?: string; photos: string[];
}) {
  return <aside id={id} className="guest-pass" aria-label="Your booking so far">
    <StayPhoto photos={photos} roomType={roomType} />
    <div className="guest-pass-head">
      {roomNumber && <p>Room {roomNumber}</p>}
      <h2>{roomType}</h2>
      <dl className="guest-pass-dates">
        <div><dt>Check-in</dt><dd>{formatStayDay(checkIn)}</dd><dd>{arrival ? formatArrival(arrival) : "Time to confirm"}</dd></div>
        <div><dt>Check-out</dt><dd>{formatStayDay(checkOut)}</dd><dd>{nightCount(nights)}, {guestCount(guests)}</dd></div>
      </dl>
    </div>
    <div className="guest-pass-body">
      {name && <p className="guest-pass-name"><UserRound size={18} aria-hidden="true" />{name}</p>}
      <dl className="guest-pass-price">
        {lines.map(line => <div key={line.label}><dt>{line.label}</dt><dd>{formatPeso(line.amount)}</dd></div>)}
        {ride && <div><dt>Ride</dt><dd>Price to follow</dd></div>}
        <div className="guest-pass-total"><dt>Total</dt><dd>{formatPeso(total)}</dd></div>
      </dl>
      <small>{note && `${note}. `}Includes taxes and service charges.</small>
      {(payToday != null || (payLater != null && payLater > 0)) && <dl className="guest-pass-due">
        {payToday != null && <div><dt>Estimated deposit today</dt><dd>{formatPeso(payToday)}</dd></div>}
        {payLater != null && payLater > 0 && <div><dt>Pay later</dt><dd>{formatPeso(payLater)}</dd></div>}
      </dl>}
    </div>
  </aside>;
}
