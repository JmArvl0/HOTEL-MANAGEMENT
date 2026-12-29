import { useId, useState } from "react";
import { CalendarDays, Columns2, ListTree, Pencil } from "lucide-react";
import { CalendarPopover } from "@/components/ui/calendar-popover";
import { CompactCalendar, offsetDate } from "@/components/ui/compact-calendar";
import type { ActivityData, ActivityQuery } from "@/lib/activity";

type Props = { data: Pick<ActivityData, "from" | "to" | "today" | "zone">; query: ActivityQuery; update: (patch: Partial<ActivityQuery>) => void; allDates?: boolean };
const periods = [["24h", "24 hours"], ["7", "7 days"], ["30", "30 days"]];
export type ActivityLayout = "desk" | "timeline";

export function ActivityLayoutSwitch({ value, onChange }: {
  value: ActivityLayout; onChange: (next: ActivityLayout) => void;
}) {
  return <div className="ha-options ha-layout" role="group" aria-label="Audit layout">
    <button type="button" aria-pressed={value === "desk"} onClick={() => onChange("desk")}><Columns2 size={15} />Desk</button>
    <button type="button" aria-pressed={value === "timeline"} onClick={() => onChange("timeline")}><ListTree size={15} />Timeline</button>
  </div>;
}
const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

function DateRange({ data, close, update, id }: Pick<Props, "data" | "update"> & { close: () => void; id: string }) {
  const [from, setFrom] = useState(data.from);
  const [to, setTo] = useState(data.to);
  const [month, setMonth] = useState(data.to.slice(0, 7));
  const [choosingEnd, setChoosingEnd] = useState(false);
  const [typing, setTyping] = useState(false);
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  const error = !from || !to ? "Choose both dates." : from.length !== 10 || to.length !== 10 || from > data.today || to > data.today ? "Choose today or earlier."
    : days < 1 ? "Through must be on or after From." : days > 31 ? "Choose up to 31 days, including both dates." : "";
  const earliest = choosingEnd && from > "0001-01-30" ? offsetDate(from, -30) : undefined;
  const lastDay = choosingEnd ? offsetDate(from, 30) : data.today;
  const latest = lastDay < data.today ? lastDay : data.today;
  const rangeLabel = error ? "" : dateLabel.formatRange(Date.parse(from), Date.parse(to));

  function pick(date: string) {
    if (!choosingEnd) { setFrom(date); setTo(date); }
    else { setFrom(date < from ? date : from); setTo(date > from ? date : from); }
    setMonth(date.slice(0, 7));
    setChoosingEnd(!choosingEnd);
    setTyping(false);
  }
  function edit(value: string, start: boolean) {
    if (start) setFrom(value);
    else setTo(value);
    setChoosingEnd(false);
    if (value && value <= data.today && value.length === 10) setMonth(value.slice(0, 7));
  }

  return <form className="ha-range" id={id} aria-label="Custom activity dates" onSubmit={event => {
    event.preventDefault();
    if (!error) { update({ period: "custom", from, to, asOf: "" }); close(); }
  }}>
    <div className="ha-selection">
      {typing ? <div className="ha-entry">
        <label>From<input type="date" required max={data.today} value={from} aria-describedby={id + "-status"}
          onChange={event => edit(event.target.value, true)} /></label>
        <label>Through<input type="date" required max={data.today} value={to} aria-describedby={id + "-status"}
          onChange={event => edit(event.target.value, false)} /></label>
      </div> : <button type="button" className="ha-summary" aria-label="Type dates" title="Type dates"
        onClick={event => {
          const form = event.currentTarget.form;
          setTyping(true);
          setChoosingEnd(false);
          requestAnimationFrame(() => form?.querySelector("input")?.focus({ preventScroll: true }));
        }}>
        {rangeLabel}<Pencil size={14} aria-hidden />
      </button>}
      {!typing && <strong>{days} {days === 1 ? "day" : "days"}</strong>}
    </div>
    <CompactCalendar month={month} onMonth={setMonth} today={data.today} min={earliest} max={latest}
      start={from} end={to} onPick={pick} />
    <div id={id + "-status"} role="status" data-error={!!error}>
      {!error && <span className="ha-announcement">{rangeLabel}. <span>{days} {days === 1 ? "day" : "days"} selected</span></span>}
      {error || (choosingEnd ? "Pick another day or apply one day." : typing ? "Type dates or select a new range." : "Select up to 31 days")}
      {!choosingEnd && !error && !typing && <span> · {data.zone}</span>}
    </div>
    <div className="ha-range-actions">
      <button type="button" onClick={() => {
        setMonth(data.today.slice(0, 7)); setFrom(data.today); setTo(data.today); setChoosingEnd(false); setTyping(false);
      }}>Today</button>
      <button type="button" onClick={close}>Cancel</button>
      <button type="submit" disabled={!!error}>Apply dates</button>
    </div>
  </form>;
}

export function PeriodControls({ query, data, update, allDates = false }: Props) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const id = useId();
  return <>
    <div className="ha-options ha-presets" role="group" aria-label="Activity period">
      {(allDates ? [...periods, ["all", "All dates"]] : periods).map(([period, name]) => <button key={period} aria-pressed={query.period === period}
        onClick={() => { setAnchor(null); update({ period, from: "", to: "", asOf: "" }); }}>{name}</button>)}
    </div>
    <button className="si-button ha-custom" aria-pressed={query.period === "custom"} aria-expanded={!!anchor} aria-controls={anchor ? id : undefined}
      aria-haspopup="dialog" onClick={event => setAnchor(anchor ? null : event.currentTarget)}>
      <CalendarDays size={15} />Custom
    </button>
    {anchor && <CalendarPopover anchor={anchor} label="Activity period" className="ha-period" keyboard onDismiss={() => setAnchor(null)}>
      <DateRange id={id} data={data} update={update} close={() => { setAnchor(null); anchor.focus({ preventScroll: true }); }} />
    </CalendarPopover>}
  </>;
}
