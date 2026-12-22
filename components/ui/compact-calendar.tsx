"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import "./compact-calendar.css";

export const longDay = new Intl.DateTimeFormat("en-PH", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const weeks = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const utc = (day: string) => new Date(day + "T00:00:00Z");

export function offsetDate(date: string, days: number) {
  const value = utc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

type CalendarProps = {
  month: string;
  onMonth: (month: string) => void;
  onPick: (value: string) => void;
  start: string;
  end?: string;
  min?: string;
  max?: string;
  activeDate?: string;
  today?: string;
  monthOnly?: boolean;
  allowed?: (value: string) => boolean;
  children?: ReactNode;
  nightInfo?: (date: string) => { label: string; text: ReactNode; full: boolean; disabled?: boolean; describedBy?: string };
};

export function CompactCalendar({
  month, onMonth, onPick, start, end, min = "0001-01-01", max = "9999-12-31",
  activeDate, today, monthOnly, allowed, nightInfo, children,
}: CalendarProps) {
  const grid = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<"days" | "months" | "years">(monthOnly ? "months" : "days");
  const first = utc(month + "-01");
  // Browsing years must not request availability for every intermediate month.
  const [browseYear, setBrowseYear] = useState(first.getUTCFullYear());
  const year = view === "days" ? first.getUTCFullYear() : browseYear;
  const firstYear = Math.floor(year / 12) * 12;
  const from = min.slice(0, 7);
  const to = max.slice(0, 7);
  const level = view === "days" ? "month" : view === "months" ? "year" : "years";
  const title = view === "days" ? longMonth.format(first) : view === "months" ? String(year) : firstYear + " – " + (firstYear + 11);
  const canPick = (date: string) => date >= min && date <= max && (!allowed || allowed(date));
  const clamp = (value: string) => value < from ? from : value > to ? to : value;
  function move(direction: number) {
    if (view !== "days") {
      const next = year + direction * (view === "months" ? 1 : 12);
      setBrowseYear(Math.max(Number(from.slice(0, 4)), Math.min(Number(to.slice(0, 4)), next)));
      return;
    }
    const next = utc(month + "-01");
    next.setUTCMonth(next.getUTCMonth() + direction);
    onMonth(clamp(next.toISOString().slice(0, 7)));
  }
  function atLimit(direction: number) {
    const bound = direction < 0 ? from : to;
    const distance = view === "days" ? month.localeCompare(bound)
      : view === "months" ? year - Number(bound.slice(0, 4))
      : firstYear - Math.floor(Number(bound.slice(0, 4)) / 12) * 12;
    return distance * direction >= 0;
  }
  function focusDay(day?: string) {
    requestAnimationFrame(() => {
      grid.current?.querySelector<HTMLButtonElement>(day ? '[data-date="' + day + '"]' : '[tabindex="0"]')?.focus();
    });
  }
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const length = Math.ceil((first.getUTCDay() + last.getUTCDate()) / 7) * 7;
  const dates = view === "days" ? Array.from({ length }, (_, i) => offsetDate(month + "-01", i - first.getUTCDay())) : [];
  const preferred = activeDate || start || today;
  const tabDate = preferred?.startsWith(month) && canPick(preferred) ? preferred : dates.find(day => day.startsWith(month) && canPick(day));

  return <div className="hc-calendar">
    <div className="hc-head">
      <button className="hc-title" type="button" aria-live="polite" onClick={() => {
        if (view === "days") setBrowseYear(year);
        setView(view === "months" ? "years" : "months");
      }}>
        {title}<ChevronDown size={15} aria-hidden />
      </button>
      <button type="button" aria-label={"Previous " + level} disabled={atLimit(-1)} onClick={() => move(-1)}><ChevronLeft size={17} /></button>
      <button type="button" aria-label={"Next " + level} disabled={atLimit(1)} onClick={() => move(1)}><ChevronRight size={17} /></button>
    </div>
    {children}
    {view === "years" ? <div className="hc-choices">
      {months.map((_, index) => {
        const y = firstYear + index;
        return <button key={y} type="button" disabled={y < Number(from.slice(0, 4)) || y > Number(to.slice(0, 4))}
          aria-pressed={y === Number(start.slice(0, 4))} onClick={() => { setBrowseYear(y); setView("months"); }}>{y}</button>;
      })}
    </div> : view === "months" ? <div className="hc-choices">
      {months.map((label, i) => {
        const value = String(year).padStart(4, "0") + "-" + String(i + 1).padStart(2, "0");
        return <button key={value} type="button" aria-label={longMonth.format(utc(value + "-01"))}
          disabled={value < from || value > to || (monthOnly && !canPick(value))}
          aria-pressed={value === start.slice(0, 7)} onClick={() => {
            if (monthOnly) onPick(value);
            else { onMonth(value); setView("days"); focusDay(); }
          }}>{label}</button>;
      })}
    </div> : <div className={end === undefined ? "hc-days" : "hc-days stay-calendar-grid"} ref={grid}>
      {weeks.map(day => <span key={day} aria-hidden>{day}</span>)}
      {dates.map(date => {
        const other = !date.startsWith(month);
        if (date.startsWith("0000") || date.startsWith("+") || (other && end !== undefined)) return <span key={date} />;
        const night = nightInfo?.(date);
        return <button key={date} type="button" data-date={date} data-other={other || undefined}
          aria-current={date === today ? "date" : undefined} aria-label={longDay.format(utc(date)) + (night?.label || "")}
          aria-disabled={night?.disabled} aria-describedby={night?.describedBy}
          aria-pressed={date === start || date === end} disabled={!canPick(date)} tabIndex={date === tabDate ? 0 : -1}
          className={[start && end && date > start && date < end ? "in-range" : "", night?.full ? "is-full" : ""].filter(Boolean).join(" ") || undefined}
          onKeyDown={event => {
            const delta = offsets[event.key];
            if (!delta) return;
            event.preventDefault();
            const next = offsetDate(date, delta);
            if (!canPick(next)) return;
            if (!next.startsWith(month)) onMonth(next.slice(0, 7));
            focusDay(next);
          }}
          onClick={event => {
            if (night?.disabled) return;
            if (other) onMonth(date.slice(0, 7));
            onPick(date);
            if (activeDate && !event.detail) focusDay();
          }}>
          <span>{Number(date.slice(-2))}</span>{night && <small aria-hidden>{night.text}</small>}
        </button>;
      })}
    </div>}
  </div>;
}
