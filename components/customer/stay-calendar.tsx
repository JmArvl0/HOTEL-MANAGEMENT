import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, MinusCircle } from "lucide-react";
import { formatStayDate } from "@/lib/format";
import type { HistoryStay } from "./reservation-history";

const monthLabel = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const covers = (stay: HistoryStay, date: string) => stay.arrival <= date && date <= stay.departure;
const start = (date: string) => date.slice(0, 7) + "-01";
const iso = (date: Date) => date.toISOString().slice(0, 10);

export function StayCalendar({ stays, today, selected, cursor, select, renderStay }: {
  stays: HistoryStay[];
  today: string;
  selected: HistoryStay;
  cursor: string;
  select: (selection: { id: string; date: string }) => void;
  renderStay: (stay: HistoryStay) => ReactNode;
}) {
  const focus = cursor || (covers(selected, today) ? today : selected.arrival);
  const base = start(focus);
  const offset = (new Date(base).getUTCDay() + 6) % 7;
  const last = new Date(base);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const size = Math.ceil((last.getUTCDate() + offset) / 7) * 7;
  const end = iso(last);
  const visible = stays.filter(stay => stay.departure >= base && stay.arrival <= end);
  const choices = visible.filter(stay => covers(stay, focus));
  const active = choices.find(stay => stay.id === selected.id) ?? choices[0];

  function move(step: number) {
    const next = new Date(base);
    next.setUTCMonth(next.getUTCMonth() + step);
    const month = step ? iso(next) : start(today);
    const matches = stays.filter(stay => stay.departure >= month && start(stay.arrival) <= month);
    const current = start(today) === month && matches.find(stay => covers(stay, today));
    const stay = current || matches.find(stay => stay.id === selected.id) || matches[0];
    const date = current ? today : stay && stay.arrival > month ? stay.arrival : month;
    select({ id: stay?.id ?? selected.id, date });
  }

  return <div className="gr-split">
    <section className="gr-calendar" aria-label="Stay dates">
      <div className="gr-between">
        <h2 aria-live="polite">{monthLabel.format(Date.parse(base))}</h2>
        <div className="gr-actions">
          <button className="gr-button gr-arrow" type="button" aria-label="Previous month" onClick={() => move(-1)}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <button className="gr-button" type="button" onClick={() => move(0)}>Today</button>
          <button className="gr-button gr-arrow" type="button" aria-label="Next month" onClick={() => move(1)}>
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
      </div>
      <div className="gr-grid" onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const days = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button.gr-day"));
        const index = days.indexOf(event.target as HTMLButtonElement);
        if (index < 0) return;
        const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: days.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        days[next]?.focus();
      }}>
        {weekdays.map(name => <span className="gr-wd" key={name} aria-hidden>{name}</span>)}
        {Array.from({ length: size }, (_, i) => {
          const date = new Date(base);
          date.setUTCDate(1 + i - offset);
          const dt = iso(date);
          const outside = dt < base || dt > end;
          const hits = outside ? [] : visible.filter(stay => covers(stay, dt));
          const stay = hits.find(item => item === active) ?? hits[0];
          const num = <span className="gr-num" aria-current={dt === today ? "date" : undefined}>{date.getUTCDate()}</span>;
          if (!stay) return <span key={dt} className="gr-day" data-out={outside}>{num}</span>;
          const arrival = dt === stay.arrival;
          const departure = dt === stay.departure;
          const extra = hits.length - 1;
          const inactive = stay.status === "cancelled" || stay.status === "no_show";
          const label = inactive ? stay.status === "cancelled" ? "Cancelled" : "No-show"
            : arrival ? "Check-in" : departure ? "Check-out" : "Stay";
          return <button key={dt} type="button" className="gr-day" data-status={stay.status}
            data-start={arrival || dt === base || i % 7 === 0}
            data-end={departure || dt === end || i % 7 === 6}
            aria-pressed={stay === active && dt === focus}
            aria-label={formatStayDate(dt) + " · " + label + " · " + stay.room + (extra ? " and " + extra + " more" : "")}
            onClick={() => select({ date: dt, id: stay.id })}>
            {num}
            <span className="gr-band">
              {inactive ? <MinusCircle size={14} aria-hidden /> : arrival ? <ArrowDownLeft size={15} aria-hidden /> : departure ? <ArrowUpRight size={15} aria-hidden /> : null}
              {extra ? <b>+{extra}</b> : <span>{!inactive && (arrival || departure) ? label : ""}</span>}
            </span>
          </button>;
        })}
      </div>
      <p className="gr-key"><ArrowDownLeft size={15} aria-hidden />Check-in <ArrowUpRight size={15} aria-hidden />Check-out</p>
    </section>
    <div className="gr-agenda">
      {choices.length > 1 && <label>Stays on {formatStayDate(focus)}
        <select aria-label={"Reservations on " + formatStayDate(focus)} value={active.id} onChange={event => select({ id: event.target.value, date: focus })}>
          {choices.map(stay => <option key={stay.id} value={stay.id}>{stay.room} · {stay.reference}</option>)}
        </select>
      </label>}
      {active ? renderStay(active) : <p role="status">No matching stays in {monthLabel.format(Date.parse(base))}.</p>}
    </div>
  </div>;
}
