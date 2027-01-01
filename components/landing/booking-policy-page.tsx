"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowRight, CalendarDays, ChevronDown, DoorOpen, Luggage, Mail, Phone, Wallet, CalendarClock } from "lucide-react";
import { CHOOSE_DATES_EVENT } from "@/components/booking/availability-guide";
import { offsetDate } from "@/components/booking/stay-calendar";
import { formatPeso } from "@/lib/format";
import type { OperationalPolicy } from "@/lib/hotel-policy";
import { publicDepositLabel, publicHotelTime, type PublicBookingInformation } from "@/lib/public-booking-information";
import { usePublicStay } from "@/lib/public-stay";
import { dayLabel, nightsOf, plural, rangeLabel } from "@/lib/stay-label";
import type { WebsiteContent } from "@/lib/website-content";
import { LandingImage } from "./landing-image";
import { PolicyEstimate, type PolicyRate } from "./booking-policy-estimate";
import { ArrivalGuide, PolicyQuestions } from "./booking-policy-guide";
import "./booking-policy-page.css";

function watchHotelDay(update: () => void) {
  const timer = window.setInterval(update, 60_000);
  window.addEventListener("focus", update);
  return () => { window.clearInterval(timer); window.removeEventListener("focus", update); };
}

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
type Tier = { key: "full" | "part" | "none"; percent: number; from: number; to: number; when: string };

/** Same whole-day tiers as cancel_reservation: `from` and `to` are days before check-in. */
export function refundTiers(policy: OperationalPolicy, longest: number): Tier[] {
  const full = policy.cancellationFullRefundDays, partial = Math.min(policy.cancellationPartialRefundDays, full), percent = policy.cancellationPartialRefundBasisPoints / 100;
  return [
    { key: "full" as const, percent: 100, from: longest, to: full, when: full ? `${plural(full, "day")} or more before` : "Any time before check-in" },
    ...(partial < full && percent > 0 ? [{ key: "part" as const, percent, from: full - 1, to: partial, when: full === 1 ? "On check-in day" : partial === full - 1 ? `${plural(partial, "day")} before` : `${partial} to ${full - 1} days before` }] : []),
    ...((percent > 0 ? partial : full) > 0 ? [{ key: "none" as const, percent: 0, from: (percent > 0 ? partial : full) - 1, to: 0, when: `Less than ${plural(percent > 0 ? partial : full, "day")} before` }] : []),
  ];
}
const back = (percent: number) => percent ? `${percent}% back` : "No refund";

function useTimeline(policy: OperationalPolicy) {
  const { stay: saved } = usePublicStay();
  // The route is cached. A tab can also stay open past midnight in the hotel.
  const today = useSyncExternalStore(watchHotelDay,
    () => new Intl.DateTimeFormat("sv-SE", { timeZone: policy.hotelTimezone }).format(new Date()), () => "");
  const stay = saved && today && saved.checkIn >= today && saved.checkIn <= offsetDate(today, 730)
    && nightsOf(saved) > 0 && nightsOf(saved) <= 365 ? saved : null;
  const checkIn = stay?.checkIn;
  const full = policy.cancellationFullRefundDays;
  const limit = checkIn ? Math.round((Date.parse(checkIn) - Date.parse(today)) / 864e5) : full + 7;
  const tiers = refundTiers(policy, Math.max(limit, full));
  const [choice, pick] = useState<{ checkIn?: string; days: number } | null>(null);
  const days = choice && choice.checkIn === checkIn ? Math.min(limit, choice.days) : checkIn ? limit : full;
  const tier = tiers.find(item => days >= item.to)!;
  const select = (value: number) => pick({ checkIn, days: Math.max(0, Math.min(limit, value)) });
  const date = checkIn && offsetDate(checkIn, -days);
  const when = date ? date === today ? "today" : `on ${weekday.format(Date.parse(date))}`
    : days ? `${plural(days, "day")} before check-in` : "on check-in day";
  return { stay, today, checkIn, limit, tiers, days, tier, select, label: "If you cancel " + when };
}

type Timeline = ReturnType<typeof useTimeline>;

function RefundTimeline({ model, compact = false }: { model: Timeline; compact?: boolean }) {
  const { checkIn, days, label, limit, select, tier, tiers, today } = model;
  return <div className="bp-timeline">
    {!compact && <div className="bp-outcome" aria-live="polite" aria-atomic="true">
      <span>{label}</span><strong data-tier={tier.key}>{back(tier.percent)}</strong>
      <small>{tier.percent === 100 ? "Your full verified deposit is refundable." : tier.percent
        ? `For every ${formatPeso(1000)} paid as deposit, you get ${formatPeso(tier.percent * 10)} back.`
        : "The hotel keeps the deposit."}</small>
    </div>}
    {limit > 0 && tiers.length > 1 && <div className="bp-slide">
      <div className="bp-track" aria-hidden="true">{tiers.map(item => {
        if (item.to > limit) return null;
        const start = Math.min(limit, item.from + 0.5), end = Math.max(0, item.to - 0.5);
        return <span key={item.key} data-tier={item.key} style={{ flexGrow: start - end }} />;
      })}</div>
      <input type="range" min={0} max={limit} step={1} value={limit - days} aria-label="Day you cancel"
        aria-valuetext={`${label}: ${back(tier.percent)}`} onChange={e => select(limit - Number(e.target.value))} />
      <div aria-hidden="true"><span>{checkIn ? "Today" : `${plural(limit, "day")} before`}</span><span>Check-in day</span></div>
    </div>}
    <div className="bp-tiers">{tiers.map(item => {
      const last = checkIn ? offsetDate(checkIn, -item.to) : "";
      const passed = !!last && last < today;
      const first = checkIn && offsetDate(checkIn, -Math.min(limit, item.from));
      const deadline = passed ? `Ended ${dayLabel(last)}` : item.key === "none" && first ? `From ${dayLabel(first)}`
        : last ? `Until ${dayLabel(last)}, 11:59 PM` : "";
      return <button type="button" key={item.key} data-tier={item.key} disabled={passed} aria-pressed={item === tier}
        onClick={() => select(item.from)}>
        <span>{item.when}{deadline && <small>{deadline}</small>}</span><b>{back(item.percent)}</b>
      </button>;
    })}</div>
  </div>;
}

const editStay = () => window.dispatchEvent(new CustomEvent(CHOOSE_DATES_EVENT));

export function BookingPolicyPage({ information, content, rates = [], roomPhoto, arrivalPhoto }: {
  information: PublicBookingInformation;
  content: WebsiteContent;
  rates?: PolicyRate[];
  roomPhoto?: string;
  arrivalPhoto?: string;
}) {
  const { deposit, operations: policy } = information;
  const amount = publicDepositLabel(deposit), full = policy.cancellationFullRefundDays;
  const share = deposit.calculationType === "percentage" ? deposit.percentageBasisPoints / 100 : null;
  const [estimate, setEstimate] = useState<"payment" | "refund" | null>(null);
  const model = useTimeline(policy);
  const { stay } = model;
  const checkIn = publicHotelTime(policy.checkInTime), checkOut = publicHotelTime(policy.checkOutTime);
  const links = [
    { id: "before-you-reserve", label: "Pay", answer: deposit.enabled ? `${amount} now` : "Ask us", Icon: Wallet },
    { id: "cancellation-refunds", label: "Cancel", answer: full ? `Free ${full}+ days before` : "Free any time", short: full ? `${full}+ days` : "Free", Icon: CalendarClock },
    { id: "arrival-departure", label: "Arrive", answer: "From " + checkIn, short: checkIn, Icon: DoorOpen },
    { id: "departure", label: "Leave", answer: "By " + checkOut, short: checkOut, Icon: Luggage },
  ];
  const [current, setCurrent] = useState("");
  useEffect(() => {
    const sync = () => setCurrent(location.hash.slice(1));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return <article className="bp" aria-labelledby="booking-policy-title">
    <div className="bp-overview">
      <header className="bp-heading">
        <h1 id="booking-policy-title">Booking policy</h1>
        <div className="bp-tools">
          <a className="bp-link" href="#faq">Search FAQ <ArrowDown size={16} /></a>
          <button type="button" className="bp-dates" aria-haspopup="dialog" onClick={editStay} aria-label={stay ? "Change dates, " + rangeLabel(stay) + ", " + plural(stay.guests, "guest") : "Add dates"}>
            <CalendarDays size={21} />
            {stay ? <span>{rangeLabel(stay)}<small>{plural(nightsOf(stay), "night")} · {plural(stay.guests, "guest")}</small></span> : "Add dates"}
            <ChevronDown size={16} />
          </button>
        </div>
      </header>
      <div className="bp-planner">
        <section id="before-you-reserve" className="bp-pay" aria-label="Paying">
          {roomPhoto && <div className="bp-room"><LandingImage src={roomPhoto} alt="" fill sizes="(max-width: 780px) 100vw, 420px" /></div>}
          <div className="bp-payment">
            <h2>{deposit.enabled ? `${amount} deposit` : "Booking help"}</h2>
            {deposit.enabled ? <>
              <p>We hold your room for {plural(deposit.holdMinutes, "minute")} after you submit guest details. Pay before the hold ends. We confirm once payment is verified.</p>
              {share !== 100 && <p><strong>{share !== null ? `${(10000 - deposit.percentageBasisPoints) / 100}% later` : "Balance"}</strong> · <span>{deposit.remainingBalanceDue}</span></p>}
              <button className="bp-link" type="button" onClick={() => setEstimate("payment")} aria-haspopup="dialog">Estimate my payment <ArrowRight size={16} /></button>
            </> : <p>Online deposit reservations are currently unavailable. Contact Front Desk for assistance.</p>}
            <small>Rates include <span>{policy.vatRateBp / 100}% VAT and {policy.serviceChargeBp / 100}% service charge</span>.</small>
          </div>
        </section>
        <section id="cancellation-refunds" className="bp-refund" aria-label="Cancelling">
          <div className="bp-row">
            <h2>Cancellation timeline</h2>
            <button type="button" className="bp-link" onClick={() => setEstimate("refund")} aria-haspopup="dialog">Estimate refund <ArrowRight size={16} /></button>
          </div>
          <RefundTimeline model={model} />
          <p className="bp-note">{!stay && "Add dates for exact deadlines. "}All dates follow hotel time ({policy.hotelTimezone}).</p>
        </section>
      </div>
    </div>
    <nav className="bp-nav" aria-label="On this page">
      {links.map(({ id, label, answer, short, Icon }) => <a key={id} href={`#${id}`} aria-label={label + " " + answer} aria-current={current === id ? "location" : undefined}
        onClick={() => setCurrent(id)}><Icon size={21} /><span>{label}<b className={short ? "bp-long" : undefined}>{answer}</b>{short && <b className="bp-short" aria-hidden="true">{short}</b>}</span></a>)}
    </nav>
    <ArrivalGuide information={information} content={content} photo={arrivalPhoto} stay={stay} current={current} />
    <PolicyQuestions content={content} information={information} />
    <aside className="bp-help">
      <div><h2>Already booked?</h2><p>The terms saved with your reservation still apply if the policy changes.</p></div>
      <div className="bp-tools">
        <a className="bp-link" href={`mailto:${content.contact.email}`}><Mail size={17} />Email our team</a>
        <a className="bp-action" href={`tel:${content.contact.phone.replace(/[^+0-9]/g, "")}`}><Phone size={17} />Contact Front Desk</a>
      </div>
    </aside>
    {estimate && <PolicyEstimate kind={estimate} deposit={deposit} rates={rates} stay={stay}
      cancelLabel={model.label} percent={model.tier.percent} timeline={<RefundTimeline model={model} compact />}
      onClose={() => setEstimate(null)} />}
  </article>;
}
