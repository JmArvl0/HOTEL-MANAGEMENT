"use client";

import { sumPesos } from "@/lib/group-booking";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Check, Clock3, Minus, Plus, ShieldCheck, X } from "lucide-react";
import { minimumStayText, offsetDate, StayMonth, useMinimumStay, useNightCalendar } from "@/components/booking/stay-calendar";
import { formatPeso } from "@/lib/format";
import type { OperationalPolicy } from "@/lib/hotel-policy";
import { publicHotelTime, roomPriceTerms } from "@/lib/public-booking-information";
import { dayLabel, nightsOf, plural, rangeLabel, type PublicStay } from "@/lib/stay-label";

/** Closes the sheet that holds the pressed button or link. */
export const closeSheet = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest("dialog")?.close();

/** Native dialog: focus trap, Escape and focus return come from the browser. */
export function Sheet({ className, label, onClose, children }: { className: string; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!, root = document.documentElement, before = root.style.overflow;
    if (!node.open) node.showModal();
    root.style.overflow = "hidden";
    return () => { root.style.overflow = before; };
  }, []);
  return createPortal(<dialog ref={ref} className={`public-sheet ${className}`} aria-label={label} onClose={onClose} onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    {children}
  </dialog>, document.body);
}

/** The one place where dates and guests are edited on the public pages. */
export function StayEditor({ stay, action, onRooms, maxGuests, policy, onSave, onClear, onClose }: {
  stay: PublicStay | null; /** Page that shows the results. */ action: string; /** The guest is already on that page. */ onRooms: boolean;
  maxGuests: number; policy: OperationalPolicy; onSave: (stay: PublicStay) => void; onClear?: () => void; onClose: () => void;
}) {
  // Hotel date, read when the guest opens the editor, so a cached page is never a day behind.
  const [today] = useState(() => new Intl.DateTimeFormat("sv-SE", { timeZone: policy.hotelTimezone }).format(new Date()));
  const lastArrival = offsetDate(today, 730), usable = stay && stay.checkIn >= today && stay.checkIn <= lastArrival && nightsOf(stay) <= 365 ? stay : null;
  const [checkIn, setCheckIn] = useState(usable?.checkIn ?? ""), [checkOut, setCheckOut] = useState(usable?.checkOut ?? "");
  const [guests, setGuests] = useState(Math.min(stay?.guests ?? 2, maxGuests)), [departure, setDeparture] = useState(false);
  const [month, setMonth] = useState((checkIn || today).slice(0, 7));
  const { nights: priced } = useNightCalendar(month, guests, today), minNights = useMinimumStay(checkIn, guests, today);
  const draft = checkIn && checkOut ? { checkIn, checkOut, guests } : null, earliest = departure ? offsetDate(checkIn, 1) : today;
  const nightly = draft && priced ? Object.values(priced).filter(night => night.date >= checkIn && night.date < checkOut && night.from != null).map(night => night.from!) : [];
  // Only a stay whose every night is loaded gets a running total.
  const estimate = draft && nightly.length === nightsOf(draft) ? sumPesos(nightly) : null;
  const terms = roomPriceTerms(policy, draft?.checkIn, today);
  const showMinimum = minNights > 1 && (departure || (draft && nightsOf(draft) < minNights));
  function pick(date: string) {
    if (departure) { setCheckOut(date); setDeparture(false); if (date > lastArrival) setMonth(checkIn.slice(0, 7)); }
    else { setCheckIn(date); setCheckOut(""); setDeparture(true); setMonth(offsetDate(date, 1).slice(0, 7)); }
  }
  return <Sheet className="public-editor" label="Your stay" onClose={onClose}><form method="get" action={action} onSubmit={() => { if (draft) onSave(draft); }}>
    <div className="public-sheet-head"><div><h2>When are you coming?</h2><p>Tap check-in, then check-out</p></div><button type="button" className="public-icon" aria-label="Close" onClick={closeSheet}><X size={20} aria-hidden="true" /></button></div>
    <div className="public-editor-body">
      <div className="public-when">
        <div className="public-dates">{[checkIn, checkOut].map((date, i) => <button type="button" key={i} aria-pressed={departure === (i === 1)} disabled={i === 1 && !checkIn}
          onClick={() => { setDeparture(i === 1); setMonth((date || (i ? offsetDate(checkIn, 1) : today)).slice(0, 7)); }}>
          {i ? "Check-out" : "Check-in"}<strong>{date ? dayLabel(date) : "Choose a day"}</strong></button>)}</div>
        <StayMonth month={month} onMonth={setMonth} start={checkIn} end={checkOut} activeDate={(departure ? checkOut : checkIn) || earliest} min={earliest}
          max={departure ? offsetDate(checkIn, 365) : lastArrival} onPick={pick} nights={priced} checkOutFrom={departure ? checkIn : undefined} minNights={minNights} />
      </div>
      <div className="public-who">
        <div className="public-guests" role="group" aria-label="Guests"><span>Guests</span>
          <button type="button" className="public-icon" aria-label="Remove a guest" disabled={guests <= 1} onClick={() => setGuests(guests - 1)}><Minus size={18} aria-hidden="true" /></button>
          <strong>{guests}</strong>
          <button type="button" className="public-icon" aria-label="Add a guest" disabled={guests >= maxGuests} onClick={() => setGuests(guests + 1)}><Plus size={18} aria-hidden="true" /></button></div>
        <div className="public-summary" role="status">
          <strong>{draft ? `${plural(nightsOf(draft), "night")}, ${rangeLabel(draft)}` : departure ? "Now choose your check-out day" : "Choose your check-in day"}</strong>
          {showMinimum && <span>{minimumStayText(minNights)}</span>}
          {estimate && <p className="public-from"><small>From</small>{formatPeso(estimate)}<small>Lowest rate each night. Totals for each room are on the next page.</small></p>}
          {draft && <ul>
            {nightly.length > 0 && <li><Check size={16} aria-hidden="true" />{estimate ? terms.taxes || "Room rates only" : <>Rooms from {formatPeso(Math.min(...nightly))} a night{terms.taxes && `. ${terms.taxes}`}</>}</li>}
            <li><Clock3 size={16} aria-hidden="true" />Check-in from {publicHotelTime(policy.checkInTime)}, check-out by {publicHotelTime(policy.checkOutTime)}</li>
            {terms.cancellation && <li><ShieldCheck size={16} aria-hidden="true" />{terms.cancellation}</li>}</ul>}
        </div>
        <input type="hidden" name="checkIn" value={checkIn} /><input type="hidden" name="checkOut" value={checkOut} /><input type="hidden" name="guests" value={guests} />
        <div className="public-editor-actions">
          <button type="submit" className="public-solid" disabled={!draft}>{onRooms ? "Show rooms and totals" : "See rooms for this stay"} <ArrowRight size={17} aria-hidden="true" /></button>
          {!onRooms && <button type="button" className="public-line" disabled={!draft} onClick={event => { onSave(draft!); closeSheet(event); }}>Save and stay on this page</button>}
          {onClear && <button type="button" className="public-text" onClick={event => { onClear(); closeSheet(event); }}>Clear my dates</button>}
        </div>
      </div>
    </div>
  </form></Sheet>;
}
