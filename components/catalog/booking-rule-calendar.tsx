import { useMemo, useRef, type KeyboardEvent } from "react";
import { ArrowRight, CalendarX2, ChevronLeft, ChevronRight } from "lucide-react";
import { shiftDate } from "@/lib/analytics/types";
import { DAY_LABELS } from "@/lib/days-of-week";
import { formatStayDate } from "@/lib/format";
import { includesNight, type Basis, type RuleRow } from "./booking-rule-model";
import { RuleTag } from "./booking-rule-brief";

const monthTitle = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const mondayIndex = (day: string) => (new Date(day).getUTCDay() + 6) % 7;
const monthStart = (day: string) => day.slice(0, 7) + "-01";
function changeMonth(day: string, by: number) {
  const value = new Date(monthStart(day));
  value.setUTCMonth(value.getUTCMonth() + by);
  return value.toISOString().slice(0, 10);
}

type Bar = { row: RuleRow; lane: number; length: number };
type Cell = { date: string; outside: boolean; rows: RuleRow[]; bars: Bar[]; hidden: number };

/** Consecutive dates share a label. A week boundary or excluded weekday starts a new bar. */
export function calendarCells(month: string, rows: RuleRow[], basis: Basis): Cell[] {
  const first = shiftDate(month, -mondayIndex(month));
  const count = Math.ceil((Date.parse(changeMonth(month, 1)) - Date.parse(first)) / 604800000) * 7;
  const cells: Cell[] = Array.from({ length: count }, (_, n) => {
    const date = shiftDate(first, n);
    return { date, outside: monthStart(date) !== month, rows: [], bars: [], hidden: 0 };
  });
  const lanes = cells.map(() => [false, false]);
  const end = shiftDate(changeMonth(month, 1), -1);
  for (const row of rows) {
    const item = row.item;
    if (item.status !== "pending" && item.status !== "active") continue;
    const [from, to] = "code" in item ? basis === "booking" ? [item.book_from, item.book_to] : [item.stay_from, item.stay_to] : [item.start_date, item.end_date];
    if (to < month || from > end) continue;
    let bar: Bar | undefined;
    for (let n = 0; n < cells.length; n++) {
      const cell = cells[n];
      if (cell.outside || !includesNight(item, cell.date, basis)) { bar = undefined; continue; }
      cell.rows.push(row);
      if (n % 7 === 0 || bar && lanes[n][bar.lane]) bar = undefined;
      if (!bar) {
        const lane = lanes[n].indexOf(false);
        if (lane === -1) { cell.hidden++; continue; }
        bar = { row, lane, length: 0 };
        cell.bars.push(bar);
      }
      lanes[n][bar.lane] = true;
      bar.length++;
    }
  }
  return cells;
}

type Props = {
  rows: RuleRow[]; day: string; today: string; promo: boolean; basis: Basis;
  choose: (date: string) => void; setBasis: (basis: Basis) => void; open: (row: RuleRow) => void;
  all: () => void;
};

export function BookingRuleCalendar({ rows, day, today, promo, basis, choose, setBasis, open, all }: Props) {
  const month = monthStart(day);
  const grid = useRef<HTMLDivElement>(null);
  const cells = useMemo(() => calendarCells(month, rows, basis), [month, rows, basis]);
  const selected = cells.find(cell => cell.date === day)?.rows ?? [];
  const book = basis === "booking";
  function navigate(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -mondayIndex(date), End: 6 - mondayIndex(date) };
    const delta = deltas[event.key];
    if (delta === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const next = shiftDate(date, delta);
    choose(next);
    requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>('[data-day="' + next + '"]')?.focus());
  }

  return <div className="br-calendar">
    <section className="br-card br-month" aria-label="Calendar">
      <div className="br-line br-dates">
        <div className="br-month-nav">
          <button type="button" className="br-button br-icon" aria-label="Previous month" onClick={() => choose(changeMonth(day, -1))}><ChevronLeft size={18} /></button>
          <h2 aria-live="polite">{monthTitle.format(new Date(month))}</h2>
          <button type="button" className="br-button br-icon" aria-label="Next month" onClick={() => choose(changeMonth(day, 1))}><ChevronRight size={18} /></button>
        </div>
        <div className="br-date-mode">
          <button type="button" className="br-button" onClick={() => choose(today)}>Today</button>
          {promo && <div className="br-switch" role="group" aria-label="Promo calendar dates">
            <button type="button" aria-pressed={book} onClick={() => setBasis("booking")}>Book dates</button>
            <button type="button" aria-pressed={!book} onClick={() => setBasis("stay")}>Stay nights</button>
          </div>}
        </div>
      </div>
      <div ref={grid} className="br-grid" role="group" aria-label="Dates">
        {DAY_LABELS.map(label => <span key={label} className="br-weekday">{label}</span>)}
        {cells.map(({ date, rows: entries, outside, bars, hidden }) => <button type="button" key={date} data-day={date} className="br-date"
          tabIndex={date === day ? 0 : -1} data-outside={outside || undefined} aria-pressed={day === date}
          aria-current={date === today ? "date" : undefined} onClick={() => choose(date)} onKeyDown={event => navigate(event, date)}
          aria-label={[formatStayDate(date), ...entries.slice(0, 2).map(entry => entry.heading + " " + entry.label), entries.length > 2 && (entries.length - 2) + " more"].filter(Boolean).join(", ")}>
          <span>{Number(date.slice(-2))}{hidden > 0 && <small>+{hidden}</small>}</span>
          {bars.map(({ row, lane, length }) => {
            const pending = row.item.status === "pending";
            const closed = "kind" in row.item && row.item.kind === "closed_to_arrival";
            return <span key={row.item.id} className="br-strip" data-lane={lane} data-kind={pending ? "pending" : closed ? "closed" : "approved"}
              style={{ width: `calc(${length * 100}% + ${length - 1}px - 6px)` }}>
              {closed && <CalendarX2 size={12} aria-hidden="true" />}<span>{row.heading}</span>
            </span>;
          })}
        </button>)}
      </div>
      <div className="br-legend"><span>Approved</span><span>Pending</span>{!promo && <span><CalendarX2 size={14} />No check-in</span>}</div>
    </section>
    <section className="br-card br-agenda" aria-label="Selected day">
      <div aria-live="polite"><div className="br-kicker">{promo ? book ? "Book on" : "Stay on" : "Arrive on"}</div>
        <h2>{DAY_LABELS[mondayIndex(day)]}, {formatStayDate(day)}</h2></div>
      {selected.length ? selected.map(row => <button type="button" key={row.item.id} className="br-event" onClick={() => open(row)}>
        <span className="br-line"><strong>{row.heading}</strong><RuleTag row={row} /></span>
        {promo && <b>{row.offer}</b>}
        <span>{promo ? (book ? "Stay " + row.conditions : "Book " + row.period) : row.rooms + " · " + row.conditions}</span>
        <span>View details <ArrowRight size={15} aria-hidden="true" /></span>
      </button>) : <p>No {promo ? "promos" : "arrival rules"} on this day.</p>}
      <button className="br-button" type="button" onClick={all}>All {promo ? "promo codes" : "stay rules"}<ChevronRight size={16} aria-hidden="true" /></button>
    </section>
  </div>;
}
