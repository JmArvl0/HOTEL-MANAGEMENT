import { useId, useRef, useState } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { shiftDate } from "@/lib/analytics/types";
import { formatStayDate } from "@/lib/format";
import type { ActivityData, ActivityQuery } from "@/lib/activity";

type Props = { data: ActivityData; query: ActivityQuery; update: (patch: Partial<ActivityQuery>) => void };
const periods = [["24h", "Last 24 hours"], ["7", "7 days"], ["30", "30 days"]];
const weekday = new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" });
const stripDays = 14;

function DateRange({ data, close, update, id }: Pick<Props, "data" | "update"> & { close: () => void; id: string }) {
  const [from, setFrom] = useState(data.from);
  const [to, setTo] = useState(data.to);
  const [end, setEnd] = useState(data.to);
  const [choosingEnd, setChoosingEnd] = useState(false);
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  const error = !from || !to ? "Choose both dates." : from > data.today || to > data.today ? "Choose today or earlier."
    : days < 1 ? "Through must be on or after From." : days > 31 ? "Choose up to 31 days, including both dates." : "";
  const dates = Array.from({ length: stripDays }, (_, i) => shiftDate(end, i + 1 - stripDays));
  const showDate = (date: string) => {
    if (date && date <= data.today && date.length === 10 && (date < dates[0] || date > end)) setEnd(date);
  };
  function pick(date: string) {
    if (!choosingEnd) { setFrom(date); setTo(date); }
    else { setFrom(date < from ? date : from); setTo(date > from ? date : from); }
    setChoosingEnd(!choosingEnd);
  }
  return <form className="ha-range si-box" id={id} aria-label="Custom activity dates"
    onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); close(); } }}
    onSubmit={event => {
      event.preventDefault();
      if (!error) { update({ period: "custom", from, to, asOf: "" }); close(); }
    }}>
    <div className="ha-dates">
      <label>From<input type="date" required data-today={data.today} max={data.today} value={from} aria-describedby={id + "-status"}
        onChange={event => { setFrom(event.target.value); setChoosingEnd(false); }} onBlur={() => showDate(from)} /></label>
      <label>Through<input type="date" required data-today={data.today} max={data.today} value={to} aria-describedby={id + "-status"}
        onChange={event => { setTo(event.target.value); setChoosingEnd(false); }} onBlur={() => showDate(to)} /></label>
      <div id={id + "-status"} role="status" data-error={Boolean(error)}>
        <strong>{error || (choosingEnd ? "Choose an end date or apply one day" : days + (days === 1 ? " day" : " days") + " selected")}</strong>
        <small>{data.zone} · Up to 31 days</small>
      </div>
      <div className="ha-range-actions">
        <button className="si-button" type="button" onClick={close}>Cancel</button>
        <button className="si-button primary" disabled={Boolean(error)}><Check size={15} />Apply dates</button>
      </div>
    </div>
    <div className="ha-range-nav">
      <strong aria-live="polite">{formatStayDate(dates[0])} – {formatStayDate(end)}</strong>
      <button type="button" className="si-button" aria-label="Previous 14 days" disabled={dates[0] <= "0001-01-14"}
        onClick={() => setEnd(shiftDate(end, -stripDays))}><ChevronLeft size={16} /></button>
      <button type="button" className="si-button" onClick={() => { setEnd(data.today); setFrom(data.today); setTo(data.today); setChoosingEnd(false); }}>Today</button>
      <button type="button" className="si-button" aria-label="Next 14 days" disabled={end >= data.today}
        onClick={() => { const next = shiftDate(end, stripDays); setEnd(next > data.today ? data.today : next); }}><ChevronRight size={16} /></button>
    </div>
    <div className="ha-strip" role="group" aria-label="Select a start and end date">
      {dates.map(date => <button type="button" key={date} aria-label={formatStayDate(date)}
        aria-pressed={date >= from && date <= to} data-edge={date === from || date === to}
        onClick={() => pick(date)}>
        <span>{weekday.format(Date.parse(date))}</span><b>{Number(date.slice(-2))}</b>
      </button>)}
    </div>
  </form>;
}

export function PeriodControls({ query, data, update }: Props) {
  const [custom, setCustom] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const id = useId();
  return <>
    <div className="ha-options" role="group" aria-label="Activity period">
      {periods.map(([period, name]) => <button key={period} aria-pressed={query.period === period}
        onClick={() => { setCustom(false); update({ period, from: "", to: "", asOf: "" }); }}>{name}</button>)}
      <button ref={toggle} aria-pressed={query.period === "custom"} aria-expanded={custom} aria-controls={custom ? id : undefined}
        onClick={() => setCustom(!custom)}><CalendarDays size={15} />Custom</button>
    </div>
    {custom && <DateRange id={id} data={data} update={update} close={() => { setCustom(false); toggle.current?.focus(); }} />}
  </>;
}
