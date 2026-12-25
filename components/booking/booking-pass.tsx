import { formatPeso, formatStayDay } from "@/lib/format";
import { formatArrival } from "@/lib/arrival-time-options";
import { guestCount, nightCount } from "@/lib/group-booking";
import { StayPhoto, type StayLine } from "./booking-stay-summary";

/** The booking card beside the guest form. It fills in while the guest types, so they see
 *  whose stay it is, when, and what it costs. Shows amounts it is given. */
export function BookingPass({ id, name, roomType, roomNumber, checkIn, checkOut, arrival, nights, guests, lines, ride, total, payToday, payLater, note, photos }: {
  id?: string; name: string; roomType: string; roomNumber?: string; checkIn: string; checkOut: string;
  /** "HH:MM", or empty while the guest does not know. */
  arrival: string; nights: number; guests: number; lines: StayLine[]; ride: boolean;
  total: number; payToday?: number; payLater?: number; note?: string; photos: string[];
}) {
  return <aside id={id} className="bk-pass" aria-label="Your booking so far">
    <StayPhoto photos={photos} roomType={roomType} />
    <div className="bk-pass-body">
      <div>
        <h2>{roomType}</h2>
        {roomNumber && <p>Room {roomNumber}</p>}
        <p className="bk-pass-name" data-empty={!name || undefined}>{name || "Your name goes here"}</p>
      </div>
      <dl className="bk-pass-dates">
        <div><dt>Check-in</dt><dd>{formatStayDay(checkIn)}</dd><dd>{arrival ? formatArrival(arrival) : "Time to confirm"}</dd></div>
        <div><dt>Check-out</dt><dd>{formatStayDay(checkOut)}</dd><dd>{nightCount(nights)}, {guestCount(guests)}</dd></div>
      </dl>
      <dl className="bk-pass-price">
        {lines.map(line => <div key={line.label}><dt>{line.label}</dt><dd>{formatPeso(line.amount)}</dd></div>)}
        {ride && <div><dt>Ride</dt><dd>Price to follow</dd></div>}
        <div className="bk-pass-total"><dt>Total</dt><dd>{formatPeso(total)}</dd></div>
        {payToday != null && <div className="bk-pass-now"><dt>Estimated deposit today</dt><dd>{formatPeso(payToday)}</dd></div>}
        {payLater != null && payLater > 0 && <div><dt>Pay later</dt><dd>{formatPeso(payLater)}</dd></div>}
      </dl>
      <small>{note && `${note}. `}Rates include applicable taxes and service charges under the hotel policy.</small>
    </div>
  </aside>;
}
