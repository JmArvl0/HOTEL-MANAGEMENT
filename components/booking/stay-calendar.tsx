"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, CalendarX2, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import "./stay-calendar.css";

const dayName = new Intl.DateTimeFormat("en-PH", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const utcDate = (date: string) => new Date(`${date}T00:00:00Z`);

export type CalendarNight = { date: string; available: number; from: number | null; closed?: true; minNights?: number };
type NightMap = Record<string, CalendarNight>;

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 });
/** Short price for a day cell: ₱5.8k, ₱12.8k, ₱950. */
export function shortPeso(value: number) {
  if (value < 1000) return `₱${Math.round(value)}`;
  const thousands = Math.round(value / 100) / 10;
  return `₱${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
}

const calendarCache = new Map<string, Promise<NightMap>>();

/** Live free rooms and "from" prices for one month, cached per month and party size. */
export function useNightCalendar(month: string, guests: number | undefined, today: string, enabled = true) {
  const [nights, setNights] = useState<{ key: string; map: NightMap } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const key = `${month}|${guests}`;
  useEffect(() => {
    if (!enabled || !guests) return;
    const first = `${month}-01`;
    const start = first < today ? today : first;
    if (start.slice(0, 7) !== month) return;
    let cached = calendarCache.get(key);
    if (!cached) {
      cached = fetch(`/api/booking/calendar?${new URLSearchParams({ start, days: "42", guests: String(guests) })}`)
        .then(response => response.ok ? response.json() : Promise.reject(new Error("calendar")))
        .then((body: { nights?: CalendarNight[] }) => Object.fromEntries((body.nights ?? []).map(night => [night.date, night])));
      calendarCache.set(key, cached);
      cached.catch(() => calendarCache.delete(key));
    }
    let live = true;
    cached.then(map => { if (live) setNights({ key, map }); }).catch(() => { if (live) setFailed(key); });
    return () => { live = false; };
  }, [enabled, guests, key, month, today]);
  return { nights: nights?.key === key ? nights.map : undefined, failed: failed === key };
}

export function offsetDate(date: string, days: number) {
  const value = utcDate(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** The shortest stay for a chosen check-in. Reads that month again, so it survives moving to the next month. */
export function useMinimumStay(checkIn: string, guests: number | undefined, today: string, enabled = true) {
  const { nights } = useNightCalendar((checkIn || today).slice(0, 7), guests, today, enabled && checkIn !== "");
  return nights?.[checkIn]?.minNights ?? 1;
}
export const minimumStayText = (minNights: number) => minNights > 1 ? `Minimum ${minNights} nights` : "";

/** Shared month and date buttons for the search form and homepage planner. */
export function StayMonth({ month, onMonth, min, max, start, end, onPick, activeDate, children, nights, checkOutFrom, minNights = 1 }: {
  month: string; onMonth: (month: string) => void; min: string; max?: string;
  start: string; end: string; onPick: (date: string) => void; activeDate?: string; children?: React.ReactNode;
  /** Live availability per night; adds the lowest price and sold-out marks to each day. */
  nights?: NightMap;
  /** When choosing a check-out after this check-in: dates past the first sold-out night are marked. */
  checkOutFrom?: string;
  /** Shortest stay for that check-in: earlier check-out dates cannot be picked. */
  minNights?: number;
}) {
  const reasonId = useId();
  // Choosing check-out: a stay can end on the first sold-out night, not after it.
  let blockedAfter: string | undefined;
  if (nights && checkOutFrom) {
    for (let date = checkOutFrom; nights[date]; date = offsetDate(date, 1)) {
      if (!nights[date].available) { blockedAfter = date; break; }
    }
  }
  const first = utcDate(`${month}-01`);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const grid = useRef<HTMLDivElement>(null);
  const tabDate = activeDate?.startsWith(month) ? activeDate : min.startsWith(month) ? min : `${month}-01`;
  const earliestOut = checkOutFrom ? offsetDate(checkOutFrom, minNights) : "";
  const noArrival = (date: string) => date >= min && (!max || date <= max) && !!nights?.[date]?.closed && (!checkOutFrom || date <= checkOutFrom);
  function move(offset: number) {
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + offset);
    onMonth(next.toISOString().slice(0, 7));
  }

  return <>
    <header>
      <button type="button" aria-label="Previous month" disabled={month <= min.slice(0, 7)} onClick={() => move(-1)}><ChevronLeft size={18} /></button>
      <strong aria-live="polite">{monthName.format(first)}</strong>
      <button type="button" aria-label="Next month" disabled={!!max && month >= max.slice(0, 7)} onClick={() => move(1)}><ChevronRight size={18} /></button>
    </header>
    {children}
    <div className="stay-calendar-grid" ref={grid}>
      {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(day => <span key={day} aria-hidden="true">{day}</span>)}
      {Array.from({ length: first.getUTCDay() }, (_, i) => <span key={`blank${i}`} />)}
      {Array.from({ length: count }, (_, i) => {
        const date = `${month}-${String(i + 1).padStart(2, "0")}`;
        const night = nights?.[date];
        const full = checkOutFrom ? !!blockedAfter && date > blockedAfter : !!night && night.available === 0;
        const price = !checkOutFrom && night?.from != null && night.available > 0 ? night.from : null;
        const closed = noArrival(date);
        const tooShort = !!checkOutFrom && date > checkOutFrom && date < earliestOut;
        const minimum = !checkOutFrom && !closed && night?.minNights ? `, minimum ${night.minNights} nights` : "";
        const note = closed ? ", no check-in this day" : tooShort ? `, too early, minimum ${minNights} nights` : full ? (checkOutFrom ? ", a night before this is sold out" : ", sold out") : price != null ? `, from ${peso.format(price)} a night${minimum}` : minimum;
        return <button key={date} type="button" data-date={date} disabled={date < min || (!!max && date > max)}
          aria-disabled={closed || tooShort || undefined} aria-describedby={closed ? reasonId : undefined}
          tabIndex={activeDate && date !== tabDate ? -1 : undefined}
          aria-label={`${dayName.format(utcDate(date))}${note}`} aria-pressed={date === start || date === end}
          className={[date > start && date < end ? "in-range" : "", closed ? "is-closed" : tooShort ? "is-short" : full ? "is-full" : "", nights ? "has-night" : ""].filter(Boolean).join(" ") || undefined}
          onKeyDown={event => {
            const offset = offsets[event.key];
            if (!offset) return;
            event.preventDefault();
            const next = offsetDate(date, offset);
            if (next < min || (max && next > max)) return;
            if (!next.startsWith(month)) onMonth(next.slice(0, 7));
            requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)?.focus());
          }} onClick={event => {
            // Still focusable, so keyboard and screen reader users can reach the reason.
            if (closed || tooShort) return;
            onPick(date);
            if (activeDate && event.detail === 0) {
              requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>("button:not([tabindex])")?.focus());
            }
          }}><span className="stay-day">{i + 1}</span>{nights && <small aria-hidden="true">{closed ? <CalendarX2 size={13} /> : tooShort ? "\u00a0" : full ? "Full" : price != null ? shortPeso(price) : "\u00a0"}</small>}</button>;
      })}
    </div>
    {Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`).some(noArrival)
      && <p className="stay-month-key" id={reasonId}><CalendarX2 size={14} aria-hidden="true" /> No check-in on these days. You can stay through them.</p>}
  </>;
}

export function StayCalendar({ checkIn, checkOut, today, onChange, hero = false, guests }: {
  checkIn: string; checkOut: string; today: string; onChange: (start: string, end: string) => void; hero?: boolean;
  /** Party size for the live prices; leave out to show a plain calendar. */
  guests?: number;
}) {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const rangeTrigger = useRef<HTMLButtonElement>(null);
  const checkInTrigger = useRef<HTMLButtonElement>(null);
  const checkOutTrigger = useRef<HTMLButtonElement>(null);
  const title = useId();
  const [field, setField] = useState<"range" | "checkIn" | "checkOut" | null>(null);
  const [month, setMonth] = useState((checkIn || today).slice(0, 7));
  const [start, setStart] = useState("");
  const editingCheckout = field === "checkOut" && checkIn !== "";
  const { nights, failed } = useNightCalendar(month, guests, today, field !== null);
  const checkOutFrom = start || (editingCheckout ? checkIn : "");

  const minNights = useMinimumStay(checkOutFrom, guests, today, field !== null);

  function openCalendar(nextField: NonNullable<typeof field>) {
    setMonth(((nextField === "checkOut" && checkOut) || checkIn || today).slice(0, 7));
    setStart(nextField === "checkOut" ? checkIn : "");
    setField(nextField);
  }

  function close() {
    dialog.current?.close();
    setField(null);
    const trigger = field === "checkIn" ? checkInTrigger : field === "checkOut" ? checkOutTrigger : rangeTrigger;
    trigger.current?.focus();
  }

  return <>
    {hero ? (["checkIn", "checkOut"] as const).map(name => {
      const value = name === "checkIn" ? checkIn : checkOut;
      return <button key={name} ref={name === "checkIn" ? checkInTrigger : checkOutTrigger} type="button" className="hero-booking-field hero-booking-date" data-date-field={name}
        aria-haspopup="dialog" aria-expanded={field === name} onClick={() => openCalendar(name)}>
        <span className="hero-booking-label">{name === "checkIn" ? "Check in" : "Check out"}</span>
        <span className="hero-booking-value">
          <CalendarDays size={18} aria-hidden="true" />
          {value ? <time dateTime={value} aria-label={dayName.format(utcDate(value))}>{shortDate.format(utcDate(value))}</time> :
            <><span className="hero-date-desktop">Select date</span><span className="hero-date-mobile">Add date</span></>}
          <ChevronDown className="hero-field-chevron" size={16} aria-hidden="true" />
        </span>
      </button>;
    }) : <div className="stay-calendar">
      <button ref={rangeTrigger} type="button" className="stay-calendar-toggle" aria-haspopup="dialog" aria-expanded={field === "range"} onClick={() => openCalendar("range")}>
        <CalendarDays size={18} aria-hidden="true" /> Choose stay dates
      </button>
    </div>}
    {field && createPortal(<dialog ref={element => {
      dialog.current = element;
      if (element && !element.open) element.showModal();
    }} className={hero ? "stay-calendar-panel stay-calendar-panel--hero" : "stay-calendar-panel"} aria-labelledby={title} onCancel={event => {
      event.preventDefault();
      close();
    }} onClick={event => {
      if (event.target !== event.currentTarget) return;
      const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) close();
    }}>
      <h2 id={title}>Choose your stay</h2>
      <StayMonth month={month} onMonth={setMonth} min={editingCheckout ? offsetDate(checkIn, 1) : today}
        start={start || checkIn} end={!start || editingCheckout ? checkOut : ""}
        nights={nights} checkOutFrom={checkOutFrom || undefined} minNights={minNights}
        onPick={date => {
          if (!start || date <= start) setStart(date);
          else { onChange(start, date); close(); }
        }}>
        <p role="status">{start ? ["Choose your check-out date", minimumStayText(minNights)].filter(Boolean).join(". ") : "Choose your check-in date"}</p>
      </StayMonth>
      {guests !== undefined && <p className="stay-calendar-legend">{failed ? "Prices are unavailable right now. You’ll see rates after you search."
        : nights ? `Lowest nightly rate for ${guests} ${guests === 1 ? "guest" : "guests"}. “Full” means no room fits that night.`
        : "Loading prices…"}</p>}
      <button type="button" className="stay-calendar-cancel" onClick={close}>Cancel</button>
    </dialog>, document.body)}
  </>;
}
