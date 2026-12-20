"use client";

import { useContext, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ArrowUpRight, Minus, Plus, X } from "lucide-react";
import { minimumStayText, offsetDate, StayMonth, useMinimumStay, useNightCalendar } from "@/components/booking/stay-calendar";
import { BookingIntentContext } from "./booking-intent-context";
import "./stay-planner.css";

const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const nightsBetween = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86400000;

export function StayPlannerButton() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return <>
    <button ref={trigger} type="button" className="nav-stay" aria-haspopup="dialog"
      aria-expanded={open} onClick={() => setOpen(true)}>
      Book your stay <ArrowUpRight size={19} aria-hidden="true" />
    </button>
    {open && createPortal(<StayPlanner onClose={() => {
      setOpen(false);
      trigger.current?.focus({ preventScroll: true });
    }} />, document.body)}
  </>;
}

function StayPlanner({ onClose }: { onClose: () => void }) {
  const { intent, maxGuests, timeZone } = useContext(BookingIntentContext);
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  // Compute the hotel date when the guest opens the planner, even on a cached homepage.
  const [today] = useState(() => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date()));
  const lastArrival = offsetDate(today, 730);
  const [checkIn, setCheckIn] = useState(() =>
    intent && intent.checkIn >= today && intent.checkIn <= lastArrival ? intent.checkIn : "");
  const [checkOut, setCheckOut] = useState(() =>
    checkIn && intent && intent.checkOut > checkIn && nightsBetween(checkIn, intent.checkOut) <= 365
      ? intent.checkOut : "");
  const [guests, setGuests] = useState(Math.min(intent?.guests ?? 2, maxGuests));
  const [departure, setDeparture] = useState(false);
  const [month, setMonth] = useState((checkIn || today).slice(0, 7));
  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : 0;
  const earliest = departure ? offsetDate(checkIn, 1) : today;
  const { nights: priced } = useNightCalendar(month, guests, today);
  const minNights = useMinimumStay(checkIn, guests, today);
  const minimum = departure || nights < minNights ? minimumStayText(checkIn ? minNights : 1) : "";

  function pick(date: string) {
    if (departure) {
      setCheckOut(date);
      setDeparture(false);
      if (date > lastArrival) setMonth(checkIn.slice(0, 7));
    } else {
      setCheckIn(date);
      setCheckOut("");
      setDeparture(true);
      setMonth(offsetDate(date, 1).slice(0, 7));
    }
  }

  return <dialog className="stay-planner" aria-labelledby={title} ref={node => {
    dialog.current = node;
    if (node && !node.open) node.showModal();
  }} onClose={onClose} onClick={event => {
    if (event.target === event.currentTarget) event.currentTarget.close();
  }}>
    <form method="get" action="/booking/search">
      <div className="planner-heading">
        <h2 id={title}>Plan your stay</h2>
        <button type="button" aria-label="Close stay planner" onClick={() => dialog.current?.close()}><X size={19} /></button>
      </div>
      <div className="planner-summary" role="status">
        {nights ? `${nights} ${nights === 1 ? "night" : "nights"}` : departure ? "Choose check-out" : "Choose check-in"}{minimum && ` · ${minimum}`} · {guests} {guests === 1 ? "guest" : "guests"}
      </div>
      <div className="planner-dates">
        {[checkIn, checkOut].map((date, i) =>
          <button type="button" key={i} aria-pressed={departure === (i === 1)} disabled={i === 1 && !checkIn}
            onClick={() => {
              setDeparture(i === 1);
              setMonth((date || (i === 1 ? offsetDate(checkIn, 1) : today)).slice(0, 7));
            }}>
            {i === 0 ? "Check-in" : "Check-out"}
            {date ? <time dateTime={date}>{dateLabel.format(Date.parse(date))}</time> : <strong>Select date</strong>}
          </button>)}
      </div>
      <StayMonth month={month} onMonth={setMonth} start={checkIn} end={checkOut} activeDate={(departure ? checkOut : checkIn) || earliest}
        min={earliest}
        max={departure ? offsetDate(checkIn, 365) : lastArrival} onPick={pick}
        nights={priced} checkOutFrom={departure ? checkIn : undefined} minNights={minNights} />
      <div className="planner-guests" role="group" aria-label="Guests">
        <span>Guests</span>
        <button type="button" aria-label="Remove a guest" disabled={guests <= 1} onClick={() => setGuests(guests - 1)}><Minus size={20} /></button>
        <strong>{guests}</strong>
        <button type="button" aria-label="Add a guest" disabled={guests >= maxGuests} onClick={() => setGuests(guests + 1)}><Plus size={20} /></button>
      </div>
      <input type="hidden" name="checkIn" value={checkIn} />
      <input type="hidden" name="checkOut" value={checkOut} />
      <input type="hidden" name="guests" value={guests} />
      <button className="planner-submit" type="submit" disabled={!nights}>Check availability <ArrowRight size={21} aria-hidden="true" /></button>
      <div className="planner-note">Continue to Haven to see rooms and rates.</div>
    </form>
  </dialog>;
}
