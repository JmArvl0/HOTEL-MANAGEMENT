"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { ArrowRight, BedDouble, CalendarDays, ChevronRight, Moon, Plus, ReceiptText, Ticket, Users } from "lucide-react";
import { BookingReference } from "@/components/booking/booking-reference";
import { StatusBadge } from "@/components/ui";
import { SlidingRail } from "@/components/ui/sliding-rail";
import { formatPeso, formatStayDate } from "@/lib/format";
import { roomPhotoNeedsDirectUrl } from "@/lib/room-images";
import { ExpressPassLink } from "./express-pass-link";
import { StayCalendar } from "./stay-calendar";
import "./reservation-history.css";

export type HistoryStay = {
  id: string;
  reference: string;
  room: string;
  roomNumber: string | null;
  guests: number;
  group: string | null;
  status: string;
  arrival: string;
  departure: string;
  photo?: string;
  sample: boolean;
  // Other pages are indexed for the calendar but their charges have not been read.
  summary: { total: number | null; balance: number | null; closed: boolean; submitted: number | null } | null;
};

const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const day = new Intl.DateTimeFormat("en-US", { weekday: "short", year: "numeric", timeZone: "UTC" });
const range = (stay: HistoryStay) => formatStayDate(stay.arrival) + " – " + formatStayDate(stay.departure);
const amount = (value: number | null) => value == null ? "Unavailable" : formatPeso(value);
const detail = (stay: HistoryStay) => "/my-reservations/" + stay.id;
const bill = (stay: HistoryStay) => "/account/payments?q=" + encodeURIComponent(stay.reference);

function Photo({ stay, small = false }: { stay: HistoryStay; small?: boolean }) {
  const [failed, fail] = useState("");
  const src = stay.photo;
  return <div className={small ? "gr-thumb" : "gr-photo"}>
    {src && src !== failed ? <>
      <Image src={src} fill alt="" sizes={small ? "80px" : "(max-width: 840px) 96vw, 510px"}
        unoptimized={roomPhotoNeedsDirectUrl(src)} onError={() => fail(src)} />
      {stay.sample && !small && <small>Sample photo</small>}
    </> : <BedDouble size={small ? 21 : 46} aria-hidden />}
    {!small && stay.roomNumber && <b><BedDouble size={16} aria-hidden />Room {stay.roomNumber.replace(/^room\s+/i, "")}</b>}
  </div>;
}

function Status({ stay }: { stay: HistoryStay }) {
  return stay.status === "pending" && stay.summary?.submitted != null
    ? <StatusBadge status="pending_verification" label="Deposit under review" size="sm" />
    : <StatusBadge status={stay.status} size="sm" />;
}

function Pass({ stay, today }: { stay: HistoryStay; today: string }) {
  const { summary } = stay;
  const eligible = stay.status === "checked_in" || (stay.status === "confirmed" && stay.departure > today);
  const nights = Math.round((Date.parse(stay.departure) - Date.parse(stay.arrival)) / 86400000);
  const checkPayment = stay.status === "pending" && stay.departure > today && summary && summary.submitted == null;
  return <section className="gr-ticket" aria-label="Selected reservation">
    <Photo stay={stay} />
    <div className="gr-coupon">
      <div className="gr-head">
        <div className="gr-between"><Status stay={stay} /><BookingReference key={stay.id} value={stay.reference} /></div>
        <h2>{stay.room}</h2>
        <p className="gr-party"><Users size={16} aria-hidden />{stay.guests} {stay.guests === 1 ? "guest" : "guests"}
          {stay.group && <span> · {stay.group} booked together</span>}</p>
        <div className="gr-dates">
          <time dateTime={stay.arrival}><span>Check-in</span><b>{date.format(Date.parse(stay.arrival))}</b>{day.format(Date.parse(stay.arrival))}</time>
          <span><Moon size={14} aria-hidden />{nights} {nights === 1 ? "night" : "nights"}</span>
          <time dateTime={stay.departure}><span>Check-out</span><b>{date.format(Date.parse(stay.departure))}</b>{day.format(Date.parse(stay.departure))}</time>
        </div>
      </div>
      <div className="gr-tail">
        {summary && <div className="gr-totals">
          <span>{summary.closed ? "Final charges" : "Total"} <b>{amount(summary.total)}</b></span>
          <span>{summary.closed ? "Final balance" : "Remaining balance"} <strong>{amount(summary.balance)}</strong></span>
        </div>}
        {summary?.submitted != null && <p className="gr-submitted">{formatPeso(summary.submitted)} submitted for verification</p>}
        <div className="gr-between">
          <Link className="gr-bill" href={bill(stay)}><ReceiptText size={16} aria-hidden />Bill &amp; receipts</Link>
          <div className="gr-actions">
            <Link className={"gr-button" + (!eligible && !checkPayment ? " gr-primary" : "")} href={detail(stay)}>
              Details<ArrowRight size={16} aria-hidden />
            </Link>
            {eligible && <ExpressPassLink key={stay.id} href={detail(stay)} reservationId={stay.id} reference={stay.reference}
              checkedIn={stay.status === "checked_in"} roomType={stay.room} dates={range(stay)} ticket />}
            {checkPayment && <Link className="gr-button gr-primary" href={"/booking/confirmation/" + stay.id}>Check payment</Link>}
          </div>
        </div>
      </div>
    </div>
  </section>;
}

function Stays({ stays, today, calendar }: { stays: HistoryStay[]; today: string; calendar: boolean }) {
  const [selection, setSelection] = useState({ id: "", date: "" });
  const top = useRef<HTMLDivElement>(null);
  const pageRows = stays.filter(stay => stay.summary != null);
  const current = stays.find(stay => stay.id === selection.id) ?? pageRows[0] ?? stays[0];
  const rows = calendar ? pageRows : pageRows.filter(stay => stay !== current);
  function choose(stay: HistoryStay) {
    setSelection({ id: stay.id, date: "" });
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView?.({ block: "start" });
  }
  return <>
    <div className="gr-stage" tabIndex={-1} ref={top} role="region" aria-label={calendar ? "Reservation calendar" : "Stay pass"}>
      {calendar ? <StayCalendar stays={stays} today={today} selected={current} select={setSelection}
        cursor={current.id === selection.id ? selection.date : ""}
        renderStay={stay => <Pass stay={stay} today={today} />} /> : <Pass stay={current} today={today} />}
    </div>
    {!!rows.length && <section className="gr-other">
      <h2>{calendar ? "Reservations" : "Other stays"}</h2>
      <div className="gr-list">{rows.map(stay => <article key={stay.id}>
        <button type="button" className="gr-pick" onClick={() => choose(stay)}
          aria-label={"Show " + stay.room + " · " + stay.reference + " · " + range(stay)}>
          <Photo small stay={stay} />
          <span><b>{stay.room}</b><small>{range(stay)}{stay.group && " · " + stay.group}</small></span>
        </button>
        <Status stay={stay} />
        {stay.summary && <Link className="gr-amount" href={bill(stay)} aria-label={"Bill & receipts · " + stay.reference}>
          <small>{stay.summary.closed ? "Final balance" : "Balance"}</small><b>{amount(stay.summary.balance)}</b>
        </Link>}
        <Link className="gr-button gr-arrow" href={detail(stay)} aria-label={"Details · " + stay.reference}>
          <ChevronRight size={17} aria-hidden />
        </Link>
      </article>)}</div>
    </section>}
  </>;
}

type HistoryProps = {
  today: string;
  stays: HistoryStay[];
  page: number;
  toolbar?: ReactNode;
  holds?: ReactNode;
  empty?: ReactNode;
  footer?: ReactNode;
};

export function ReservationHistory({ stays, today, page, toolbar, holds, empty, footer }: HistoryProps) {
  const [calendar, switchView] = useState(false);
  return <div className="gr-history">
    <div className="gr-between">
      <h1 className="sr-only">My reservations</h1>
      {toolbar || stays.length ? <>
        <SlidingRail aria-label="Reservation view" role="group" active={calendar ? "calendar" : "pass"}>
          <button type="button" aria-pressed={!calendar} onClick={() => switchView(false)}><Ticket size={17} aria-hidden />Stay pass</button>
          <button type="button" aria-pressed={calendar} onClick={() => switchView(true)}><CalendarDays size={17} aria-hidden />Calendar</button>
        </SlidingRail>
        <Link className="gr-button gr-book" href="/account/find-room"><Plus size={16} aria-hidden />Book another stay</Link>
      </> : null}
    </div>
    {holds}
    {toolbar}
    {stays.length ? <Stays key={page + ":" + stays[0].id} stays={stays} today={today} calendar={calendar} /> : empty}
    {footer}
  </div>;
}
