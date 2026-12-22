"use client";
import { useEffect, useId, useState } from "react";
import { CalendarDays, CalendarX2, ChevronDown } from "lucide-react";
import { CalendarPopover } from "@/components/ui/calendar-popover";
import { CompactCalendar, longDay, offsetDate } from "@/components/ui/compact-calendar";
export { offsetDate };
import "./stay-calendar.css";

const shortDate = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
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
  const earliestOut = checkOutFrom ? offsetDate(checkOutFrom, minNights) : "";
  const noArrival = (date: string) => date >= min && (!max || date <= max) && !!nights?.[date]?.closed && (!checkOutFrom || date <= checkOutFrom);
  const hasClosed = nights && Object.keys(nights).some(date => date.startsWith(month) && noArrival(date));
  function nightInfo(date: string) {
    const night = nights?.[date];
    const full = checkOutFrom ? !!blockedAfter && date > blockedAfter : !!night && night.available === 0;
    const price = !checkOutFrom && night?.from != null && night.available > 0 ? night.from : null;
    if (noArrival(date)) return {
      label: ", no check-in this day", text: <CalendarX2 size={13}/>, full:false, disabled:true, describedBy:reasonId,
    };
    if (checkOutFrom && date > checkOutFrom && date < earliestOut) return {
      label: ", too early, minimum " + minNights + " nights", text: "\u00a0", full:false, disabled:true,
    };
    const minimum = !checkOutFrom && night?.minNights ? ", minimum " + night.minNights + " nights" : "";
    const label = full ? (checkOutFrom ? ", a night before this is sold out" : ", sold out")
      : price != null ? ", from " + peso.format(price) + " a night" + minimum : minimum;
    return { label, full, text: full ? "Full" : price != null ? shortPeso(price) : "\u00a0" };
  }
  return <>
    <CompactCalendar month={month} onMonth={onMonth} min={min} max={max} start={start} end={end}
      activeDate={activeDate} onPick={onPick} nightInfo={nights || earliestOut ? nightInfo : undefined}>{children}</CompactCalendar>
    {hasClosed && <p className="stay-month-key" id={reasonId}><CalendarX2 size={14} aria-hidden="true" /> No check-in on these days. You can stay through them.</p>}
  </>;
}

export function StayCalendar({ checkIn, checkOut, today, onChange, hero = false, guests }: {
  checkIn: string; checkOut: string; today: string; onChange: (start: string, end: string) => void; hero?: boolean;
  /** Party size for the live prices; leave out to show a plain calendar. */
  guests?: number;
}) {
  const [picker, setPicker] = useState<{ field: "range" | "checkIn" | "checkOut"; anchor: HTMLButtonElement; keyboard: boolean } | null>(null);
  const field = picker?.field;
  const [month, setMonth] = useState((checkIn || today).slice(0, 7));
  const [start, setStart] = useState("");
  const editingCheckout = field === "checkOut" && checkIn !== "";
  const { nights, failed } = useNightCalendar(month, guests, today, !!picker);
  const checkOutFrom = start || (editingCheckout ? checkIn : "");

  const minNights = useMinimumStay(checkOutFrom, guests, today, !!picker);

  function openCalendar(nextField: NonNullable<typeof field>, event: React.MouseEvent<HTMLButtonElement>) {
    if (field === nextField) { close(); return; }
    setMonth(((nextField === "checkOut" && checkOut) || checkIn || today).slice(0, 7));
    setStart(nextField === "checkOut" ? checkIn : "");
    setPicker({ field: nextField, anchor: event.currentTarget, keyboard: event.detail === 0 });
  }

  function close() {
    setPicker(null);
    picker?.anchor.focus({ preventScroll: true });
  }

  return <>
    {hero ? (["checkIn", "checkOut"] as const).map(name => {
      const value = name === "checkIn" ? checkIn : checkOut;
      return <button key={name} type="button" className="hero-booking-field hero-booking-date" data-date-field={name}
        aria-haspopup="dialog" aria-expanded={field === name} onClick={event => openCalendar(name, event)}>
        <span className="hero-booking-label">{name === "checkIn" ? "Check in" : "Check out"}</span>
        <span className="hero-booking-value">
          <CalendarDays size={18} aria-hidden="true" />
          {value ? <time dateTime={value} aria-label={longDay.format(Date.parse(value))}>{shortDate.format(Date.parse(value))}</time> :
            <><span className="hero-date-desktop">Select date</span><span className="hero-date-mobile">Add date</span></>}
          <ChevronDown className="hero-field-chevron" size={16} aria-hidden="true" />
        </span>
      </button>;
    }) : <div className="stay-calendar">
      <button type="button" className="stay-calendar-toggle" aria-haspopup="dialog" aria-expanded={field === "range"} onClick={event => openCalendar("range", event)}>
        <CalendarDays size={18} aria-hidden="true" /> Choose stay dates
      </button>
    </div>}
    {picker && <CalendarPopover anchor={picker.anchor} keyboard={picker.keyboard} label="Choose your stay"
      className="stay-calendar-panel" onDismiss={() => setPicker(null)}>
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
    </CalendarPopover>}
  </>;
}
