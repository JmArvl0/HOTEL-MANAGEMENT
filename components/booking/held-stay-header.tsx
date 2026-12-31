import Link from "next/link";
import { CalendarDays, Headphones } from "lucide-react";
import { HoldCountdown } from "./hold-countdown";
import { PaymentJourney } from "./payment-journey";
import "./held-stay.css";

export function HeldStayHeader({ title, expiresAt, recoveryUrl, checkout = false, deadline }: {
  title: string; expiresAt: string; recoveryUrl: string; checkout?: boolean; deadline?: string;
}) {
  return <header className="held-stay-header">
    <div className="held-title">
      <h1>{title}</h1>
      {deadline && <p>Held until <time dateTime={expiresAt}>{deadline}</time> · Hotel time</p>}
    </div>
    <HoldCountdown expiresAt={expiresAt} recoveryUrl={recoveryUrl} />
    <PaymentJourney step={checkout ? "checkout" : "held"} />
  </header>;
}

export function ExpiredStay({ recoveryUrl }: { recoveryUrl: string }) {
  return <section className="hold-recovery" aria-labelledby="expired-heading">
    <CalendarDays size={30} aria-hidden="true" />
    <h1 id="expired-heading">Your room hold expired</h1>
    <PaymentJourney step="expired" />
    <p>Check availability for the same dates. If you already paid, contact Front Desk before trying again.</p>
    <Link className="btn btn-accent" href={recoveryUrl}>Check availability</Link>
    <Link className="hold-support" href="/account/help"><Headphones size={17} aria-hidden />Contact Front Desk</Link>
  </section>;
}
