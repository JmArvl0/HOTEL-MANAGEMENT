import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { formatArrival } from "@/lib/arrival-time-options";
import { formatPeso, formatStayDay } from "@/lib/format";
import { nightCount } from "@/lib/group-booking";

/** Shared stay-summary card lives in booking-stay-summary; Review renders it
 *  unchanged via this alias so existing imports keep working. */
export { BookingStaySummary as ReviewStayCard, type StayLine } from "./booking-stay-summary";

const PayLink = ({ className = "bk-pay", href, deposit }: { className?: string; href: string; deposit: number }) =>
  <Link className={className} href={href}>Pay {formatPeso(deposit)} <ArrowRight size={18} aria-hidden="true" /></Link>;

/** What the guest pays and does, in order. Every amount and rule is passed in. */
export function ReviewTimeline({ deposit, depositLabel, remaining, remainingDue, total, email, checkIn, checkOut, checkInFrom, checkOutBy, nights, expectedArrival, pickupTime, validIdRequired, payHref }: {
  deposit: number; depositLabel: string; remaining: number; remainingDue: string; total: number; email: string;
  checkIn: string; checkOut: string; checkInFrom: string; checkOutBy: string; nights: number;
  expectedArrival?: string | null; pickupTime?: string | null; validIdRequired: boolean; payHref: string;
}) {
  return <ol className="bk-way">
    <li data-now>
      <p className="bk-way-when"><b>Today</b></p>
      <div><h2>Pay {formatPeso(deposit)} to keep your booking</h2>
        <p>{depositLabel.endsWith("%") ? `This is ${depositLabel} of your stay total. ` : ""}Your confirmation goes to <span className="bk-break">{email}</span>.</p>
        {/* On a phone the details card is far below, so the first step carries the button too. */}
        <PayLink className="bk-pay bk-pay-first" href={payHref} deposit={deposit} /></div>
    </li>
    <li>
      <p className="bk-way-when"><b>{formatStayDay(checkIn)}</b> {expectedArrival ? formatArrival(expectedArrival) : "Time to confirm"}</p>
      <div><h2>Arrive and check in</h2>
        <p>Check-in starts at {checkInFrom}.{validIdRequired && " Bring a valid government-issued ID."}{pickupTime && ` You asked to be picked up at ${formatArrival(pickupTime)}.`}</p></div>
    </li>
    {remaining > 0 && <li>
      <p className="bk-way-when"><b>At the hotel</b></p>
      <div><h2>Pay the other {formatPeso(remaining)}</h2><p>Due {remainingDue.toLowerCase()}.</p></div>
    </li>}
    <li>
      <p className="bk-way-when"><b>{formatStayDay(checkOut)}</b> {checkOutBy}</p>
      <div><h2>Check out</h2><p>{nightCount(nights)}, {formatPeso(total)} in total.</p></div>
    </li>
  </ol>;
}

export function ReviewGuestCard({ firstName, lastName, email, mobile, address, expectedArrival, requested, specialRequests, detailsHref, payHref, deposit }: {
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  address?: string | null;
  expectedArrival?: string | null;
  requested: string[];
  specialRequests?: string | null;
  detailsHref: string;
  payHref: string;
  deposit: number;
}) {
  // Each Change link opens the form at that answer.
  const rows: [label: string, value: ReactNode, field: string][] = [
    ["Name", `${firstName} ${lastName}`, "guest-name"],
    ["Email", email, "guest-email"],
    ["Mobile", mobile, "guest-mobile"],
    ["Address", address || "Not provided", "guest-address"],
    ["Arrival", expectedArrival ? formatArrival(expectedArrival) : "Not known yet", "expected-arrival"],
    ["Requests", requested.length ? <ul>{requested.map(item => <li key={item}>{item}</li>)}</ul> : "No stay requests selected.", "guest-requests"],
    ["Note", specialRequests || "No additional request.", "guest-note"],
  ];
  return <aside className="bk-details" aria-labelledby="review-guest-heading">
    <h2 id="review-guest-heading">Your details</h2>
    <dl>{rows.map(([label, value, field]) => <div key={label}>
      <dt>{label}</dt><dd>{value}</dd>
      <dd className="bk-change"><Link href={`${detailsHref}#${field}`} aria-label={`Change ${label.toLowerCase()}`}>Change</Link></dd>
    </div>)}</dl>
    <PayLink href={payHref} deposit={deposit} />
  </aside>;
}
