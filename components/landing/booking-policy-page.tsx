"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { CalendarDays, Check, Mail } from "lucide-react";
import { CHOOSE_DATES_EVENT } from "@/components/booking/availability-guide";
import { offsetDate } from "@/components/booking/stay-calendar";
import { formatPeso } from "@/lib/format";
import type { OperationalPolicy } from "@/lib/hotel-policy";
import { publicDepositLabel, publicHotelTime, type PublicBookingInformation } from "@/lib/public-booking-information";
import { usePublicStay } from "@/lib/public-stay";
import { dayLabel, plural, rangeLabel } from "@/lib/stay-label";
import type { WebsiteContent } from "@/lib/website-content";
import "./booking-policy-page.css";

const never = () => () => {};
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

function RefundFinder({ policy }: { policy: OperationalPolicy }) {
  const { stay } = usePublicStay();
  // The page is cached, so today's hotel date is read in the browser.
  const today = useSyncExternalStore(never, () => new Intl.DateTimeFormat("sv-SE", { timeZone: policy.hotelTimezone }).format(new Date()), () => "");
  const longest = policy.cancellationFullRefundDays + 7, tiers = refundTiers(policy, longest);
  const [picked, setPicked] = useState<{ stay: string; days: number } | null>(null);
  const checkIn = stay && today && stay.checkIn >= today ? stay.checkIn : null;
  const left = checkIn ? Math.round((Date.parse(checkIn) - Date.parse(today)) / 864e5) : null;
  const start = Math.min(longest, left ?? policy.cancellationFullRefundDays);
  // A cancellation cannot happen before today, so the handle stops there.
  const days = Math.min(start === left ? left : longest, picked?.stay === (checkIn ?? "") ? picked.days : start);
  const tier = tiers.find(item => days >= item.to)!, isToday = left !== null && days === left;
  const position = (value: number) => (longest - value) / longest * 100;
  const dayText = checkIn ? isToday ? "If you cancel today" : `If you cancel on ${weekday.format(Date.parse(offsetDate(checkIn, -days)))}` : days ? `If you cancel ${plural(days, "day")} before check-in` : "If you cancel on check-in day";
  return <div className="rules-refund">
    <div className="rules-refund-top">
      <p>{checkIn ? <>Your stay: <b>{rangeLabel(stay!)}</b></> : "Add your dates to see the exact days."}</p>
      <button type="button" className="rules-dates" onClick={() => window.dispatchEvent(new CustomEvent(CHOOSE_DATES_EVENT))}><CalendarDays size={18} aria-hidden="true" />{checkIn ? "Change dates" : "Add dates"}</button>
    </div>
    <div className="rules-answer">
      <p>{dayText}</p>
      <strong className={`is-${tier.key}`}>{back(tier.percent)}</strong>
      <p>{tier.percent === 100 ? "You get the whole deposit you paid." : tier.percent ? `For every ${formatPeso(1000)} you paid as deposit, ${formatPeso(tier.percent * 10)} comes back.` : "The deposit is not returned."}</p>
    </div>
    <div className="rules-slide">
      <div className="rules-track" aria-hidden="true">{tiers.map(item => {
        const begin = item.from === longest ? 0 : position(item.from + .5), end = item.to === 0 ? 100 : position(item.to - .5);
        return <span key={item.key} className={`is-${item.key}`} data-on={item === tier || undefined} style={{ width: `${end - begin}%` }} />;
      })}</div>
      <input type="range" min={0} max={longest} step={1} value={longest - days} aria-label="Day you cancel" aria-valuetext={`${dayText}: ${back(tier.percent)}`}
        onChange={event => setPicked({ stay: checkIn ?? "", days: longest - Number(event.target.value) })} />
      <div className="rules-ends" aria-hidden="true"><span>Earlier</span><span>Check-in day</span></div>
    </div>
    <ul className="rules-tiers">{tiers.map(item => {
      const last = checkIn ? offsetDate(checkIn, -item.to) : "", passed = last !== "" && last < today;
      return <li key={item.key} data-on={item === tier || undefined} data-passed={passed || undefined}>
        <i className={`is-${item.key}`} aria-hidden="true" />
        <span>{item.when}{checkIn && <small>{passed ? `Ended ${dayLabel(last)}` : item.key === "none" ? `From ${dayLabel(offsetDate(checkIn, -item.from) < today ? today : offsetDate(checkIn, -item.from))}` : `Until ${dayLabel(last)}, 11:59 PM`}</small>}</span>
        <b>{back(item.percent)}</b></li>;
    })}</ul>
  </div>;
}

/** Which section is under the sticky bars. */
function useCurrent(ids: string) {
  const [current, setCurrent] = useState("");
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const bar = document.querySelector<HTMLElement>(".rules-nav")!, marker = bar.getBoundingClientRect().bottom + 64, stuck = bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top) + 1, end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const list = ids.split(" "), seen = list.filter(id => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= marker);
      setCurrent(!stuck ? "" : end ? list.at(-1)! : seen.at(-1) ?? "");
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    schedule(); window.addEventListener("scroll", schedule, { passive: true }); window.addEventListener("resize", schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); };
  }, [ids]);
  return current;
}

export function BookingPolicyPage({ information: { deposit, operations: policy }, content }: { information: PublicBookingInformation; content: WebsiteContent }) {
  const amount = publicDepositLabel(deposit), checkIn = publicHotelTime(policy.checkInTime), checkOut = publicHotelTime(policy.checkOutTime);
  const share = deposit.calculationType === "percentage" ? deposit.percentageBasisPoints / 100 : null, full = policy.cancellationFullRefundDays;
  const nav = [
    { id: "before-you-reserve", label: "Pay", answer: deposit.enabled ? `${amount} now` : "Ask us" },
    { id: "cancellation-refunds", label: "Cancel", answer: full ? `Free ${full}+ days before` : "Free any time", short: full ? `Free ${full}+ days` : "Free" },
    { id: "arrival-departure", label: "Arrive", answer: `From ${checkIn}`, short: checkIn },
    { id: "departure", label: "Leave", answer: `By ${checkOut}`, short: checkOut },
  ];
  const current = useCurrent(nav.map(item => item.id).join(" "));
  return <article className="rules" aria-labelledby="booking-policy-title">
    <header className="rules-head">
      <h1 id="booking-policy-title">Booking policy</h1>
      <p>{deposit.enabled ? `Pay ${amount}${share === null ? "" : " of your stay"} to confirm your room. ` : ""}{full ? `Cancel at least ${plural(full, "day")} before check-in and your whole deposit comes back.` : "Cancel before check-in and your whole deposit comes back."}</p>
    </header>
    <nav className="rules-nav" aria-label="On this page">{nav.map(item => <a key={item.id} href={`#${item.id}`} aria-current={current === item.id ? "location" : undefined}>
      <span>{item.label}</span><b className={item.short ? "rules-wide" : undefined}>{item.answer}</b>{item.short && <b className="rules-narrow" aria-hidden="true">{item.short}</b>}</a>)}</nav>

    <section id="before-you-reserve" aria-labelledby="rules-pay">
      <h2 id="rules-pay">Paying</h2>
      <div>
        {deposit.enabled ? <>
          {share !== null && share < 100 && <div className="rules-split" style={{ "--share": `${share}%` } as CSSProperties}>
            <p><b>{share}% now</b><span>Your deposit</span></p><p><b>{100 - share}% later</b><span>The rest of your stay</span></p></div>}
          <ol className="rules-steps">
            <li><b>Send your details</b><span>We hold the room for you for {plural(deposit.holdMinutes, "minute")}.</span></li>
            <li><b>Pay the {amount} deposit</b><span>Pay before the hold ends.</span></li>
            <li><b>We check your payment</b><span>Once it is verified, your booking is confirmed.</span></li>
          </ol></> : <p className="rules-lead">Online deposit reservations are currently unavailable. Contact Front Desk for assistance.</p>}
        <dl className="rules-facts">
          <div><dt>Remaining balance</dt><dd>{deposit.remainingBalanceDue}</dd></div>
          <div><dt>Already in every price</dt><dd>{policy.vatRateBp / 100}% VAT and {policy.serviceChargeBp / 100}% service charge</dd></div>
        </dl>
      </div>
    </section>

    <section id="cancellation-refunds" aria-labelledby="rules-cancel">
      <h2 id="rules-cancel">Cancelling<small>See what comes back on any day.</small></h2>
      <div><RefundFinder policy={policy} />
        <p className="rules-note">Refunds are for the verified deposit you paid, after the hotel checks and processes the request. Days follow hotel time ({policy.hotelTimezone}).</p></div>
    </section>

    <section id="arrival-departure" aria-labelledby="rules-arrive">
      <h2 id="rules-arrive">Arriving<strong>From {checkIn}</strong><small>Hotel time ({policy.hotelTimezone})</small></h2>
      <div>
        <h3>Have these ready</h3>
        <ul className="rules-ready">
          {policy.validIdRequired && <li><Check size={18} aria-hidden="true" />A valid government-issued ID</li>}
          <li><Check size={18} aria-hidden="true" />Your reservation details</li>
          <li><Check size={18} aria-hidden="true" />A lead guest aged {policy.minimumBookingAge} or older</li>
        </ul>
        <dl className="rules-facts">
          <div><dt>Coming early?</dt><dd>Ask us first. Early check-in needs our confirmation and may have a charge.</dd></div>
          <div><dt>Cannot make it?</dt><dd>No-shows are reviewed under the policy saved with your booking.</dd></div>
        </dl>
      </div>
    </section>

    <section id="departure" aria-labelledby="rules-leave">
      <h2 id="rules-leave">Leaving<strong>By {checkOut}</strong><small>Hotel time ({policy.hotelTimezone})</small></h2>
      <dl className="rules-facts">
        <div><dt>Staying later?</dt><dd>Ask us first. Late checkout needs our confirmation and may have a charge.</dd></div>
        <div><dt>Going home early?</dt><dd>Early departures are reviewed under the policy saved with your booking.</dd></div>
      </dl>
    </section>

    <footer className="rules-end">
      <div><h2>Your booking keeps its rules</h2><p>The policy you see at checkout is saved with your booking. Later changes do not affect it.</p></div>
      <div className="rules-help"><Image src="/decor/booking-policy-support.png" alt="" fill sizes="(max-width: 700px) 100vw, 620px" /><h2>Still have a question?</h2><p className="rules-actions"><a className="rules-solid" href={`mailto:${content.contact.email}`}><Mail size={18} aria-hidden="true" />Email our team</a><Link href="/#faq">Read the FAQ</Link></p></div>
    </footer>
  </article>;
}
