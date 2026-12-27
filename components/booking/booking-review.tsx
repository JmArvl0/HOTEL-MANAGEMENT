import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, ChevronDown } from "lucide-react";
import { formatArrival } from "@/lib/arrival-time-options";
import { formatPeso, formatStayDay } from "@/lib/format";

export { BookingStaySummary as ReviewStayCard, type StayLine } from "./booking-stay-summary";

export function ReviewTimeline({ deposit, depositLabel, remaining, remainingDue, checkIn, checkOut, checkInFrom, checkOutBy, validIdRequired, payHref }: {
  deposit: number; depositLabel: string; remaining: number; remainingDue: string;
  checkIn: string; checkOut: string; checkInFrom: string; checkOutBy: string;
  validIdRequired: boolean; payHref: string;
}) {
  return <section className="stay-review-plan" aria-labelledby="payment-plan">
    <h2 id="payment-plan">Payment schedule</h2>
    <dl>
      <div><dt>Today · {remaining > 0 ? `Deposit${depositLabel.endsWith("%") ? ` (${depositLabel})` : ""}` : "Full payment"}</dt><dd>{formatPeso(deposit)}</dd></div>
      {remaining > 0 && <div><dt>{remainingDue}</dt><dd>{formatPeso(remaining)}</dd></div>}
    </dl>
    <div className="stay-review-dates">
      <CalendarDays size={18} aria-hidden="true" />
      <div>
        <p>Check in {formatStayDay(checkIn)} from {checkInFrom}. Check out {formatStayDay(checkOut)} by {checkOutBy}.</p>
        {validIdRequired && <p>Bring a valid government-issued ID.</p>}
      </div>
    </div>
    <Link className="btn btn-accent stay-review-pay" href={payHref}>Continue to payment <ArrowRight size={18} aria-hidden="true" /></Link>
  </section>;
}

export function ReviewGuestCard({ firstName, lastName, email, mobile, address, expectedArrival, requested, specialRequests, detailsHref }: {
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
  address?: string | null;
  expectedArrival?: string | null;
  requested: string[];
  specialRequests?: string | null;
  detailsHref: string;
}) {
  const edit = (field: string, label: string, text = "Edit") =>
    <Link href={`${detailsHref}#${field}`} aria-label={`Change ${label}`}>{text}</Link>;
  const additional: [label: string, value: ReactNode, field: string][] = [
    ["Address", address || "Not provided", "guest-address"],
    ["Requests", requested.length ? <ul>{requested.map(item => <li key={item}>{item}</li>)}</ul> : "No stay requests selected.", "guest-requests"],
    ["Note", specialRequests || "No additional request.", "guest-note"],
  ];
  return <section className="stay-review-guest" aria-label="Guest details">
    <div className="stay-review-heading">
      <div>
        <h2>{firstName} {lastName}</h2>
        <p>{email}</p><p>{mobile}</p>
      </div>
      {edit("guest-name", "name", "Edit guest")}
    </div>
    <div className="stay-review-heading">
      <h3>Arrival · {expectedArrival ? <span>{formatArrival(expectedArrival)}</span> : "Time to confirm"}</h3>
      {edit("expected-arrival", "arrival")}
    </div>
    <details open={Boolean(requested.length || specialRequests)}>
      <summary>Contact & requests <ChevronDown size={18} aria-hidden="true" /></summary>
      <div className="stay-contact-actions">{edit("guest-email", "email", "Edit email")}{edit("guest-mobile", "mobile", "Edit mobile")}</div>
      <dl>{additional.map(([label, value, field]) => <div key={label}>
        <dt>{label}</dt><dd>{value}</dd>
        <dd>{edit(field, label.toLowerCase())}</dd>
      </div>)}</dl>
    </details>
  </section>;
}
