import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { HoldCountdown } from "./hold-countdown";
import "./held-stay.css";

export function HeldStayHeader({ title, expiresAt, recoveryUrl }: {
  title: string; expiresAt: string; recoveryUrl: string;
}) {
  return <header className="held-stay-header">
    <h1>{title}</h1>
    <HoldCountdown expiresAt={expiresAt} recoveryUrl={recoveryUrl} />
  </header>;
}

export function ExpiredStay({ recoveryUrl }: { recoveryUrl: string }) {
  return <section className="hold-recovery" aria-labelledby="expired-heading">
    <CalendarDays size={30} aria-hidden="true" />
    <h1 id="expired-heading">Your room hold expired</h1>
    <p>Check availability again before paying.</p>
    <Link className="btn btn-accent" href={recoveryUrl}>Check availability</Link>
  </section>;
}
