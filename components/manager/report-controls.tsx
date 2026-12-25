import { useId, useRef, useState, type PointerEvent } from "react";
import { ArrowLeft, ArrowRight, Minus, Plus } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { CompactCalendar } from "@/components/ui/compact-calendar";
import { ModalAction, ModalNote, ModalRows } from "@/components/ui/modal-parts";
import { movePeriod, periodDays, previousPeriod, reportPresets, spanPeriod, type PeriodResult } from "@/lib/analytics/report-filter-period";
import { shiftDate } from "@/lib/analytics/types";
import { generated, period, scope, type Filters, type Snapshot } from "./report-display";
import { downloadReport } from "./report-export";
import "./report-controls.css";

type Props = { data: Snapshot; applied: Filters; close: () => void };
const weekday = new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const monthOf = (date: string) => date.slice(0, 7);
const moveMonth = (month: string, by: number) => {
  const next = new Date(month + "-01T00:00:00Z");
  next.setUTCMonth(next.getUTCMonth() + by);
  return next.toISOString().slice(0, 7);
};
const pickedDay = (event: PointerEvent) => (event.target as Element).closest<HTMLButtonElement>("button[data-date]:enabled")?.dataset.date;

export function ReportFilters({ data, applied, close, apply }: Props & { apply: (next: Filters) => void }) {
  const [draft, setDraft] = useState(applied);
  /** The first day of a new range while its last day is still open. */
  const [anchor, setAnchor] = useState<string | null>(null);
  const [limited, setLimited] = useState(false);
  const last = shiftDate(data.calendarToday, -1);
  const [month, setMonth] = useState(monthOf(applied.through));
  const drag = useRef<string | null>(null);
  const id = useId();
  const days = periodDays(draft);

  function show(next: PeriodResult, open: string | null = null) {
    setDraft(current => ({ ...current, from: next.from, through: next.through }));
    setLimited(Boolean(next.limited));
    setAnchor(open);
  }
  function jump(next: PeriodResult) { show(next); setMonth(monthOf(next.through)); }
  function pick(date: string) {
    if (anchor) show(spanPeriod(anchor, date, last));
    else show({ from: date, through: date }, date);
  }
  function step(key: "from" | "through", by: number) {
    const next = { ...draft, [key]: shiftDate(draft[key], by) };
    if (next.from <= next.through) jump(key === "from" ? spanPeriod(next.through, next.from, last) : spanPeriod(next.from, next.through, last));
  }
  const atLimit = days >= 90;
  function end(key: "from" | "through", title: string) {
    const earlier = key === "from" ? atLimit : days === 1;
    const later = key === "from" ? days === 1 : draft.through >= last || atLimit;
    return <div className="rf-end" role="group" aria-label={title}>
      <button type="button" aria-label={`${title}: one day earlier`} disabled={earlier} onClick={() => step(key, -1)}><Minus size={18} aria-hidden="true" /></button>
      <p><small>{title}</small><strong>{weekday.format(Date.parse(draft[key]))}</strong></p>
      <button type="button" aria-label={`${title}: one day later`} disabled={later} onClick={() => step(key, 1)}><Plus size={18} aria-hidden="true" /></button>
    </div>;
  }
  function calendar(shown: string, offset: number) {
    return <CompactCalendar month={shown} onMonth={next => setMonth(moveMonth(next, offset))} max={last} today={data.calendarToday}
      start={draft.from} end={draft.through} onPick={pick} />;
  }
  function field(key: "roomType" | "source", title: string, choices: string[], all: string) {
    return <label className="modal-field">{title}
      <select value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value })}>
        <option value="">{all}</option>
        {[...new Set([...choices, draft[key]])].filter(Boolean).map(item => <option key={item}>{item}</option>)}
      </select>
    </label>;
  }

  return <Modal isOpen title="Which days do you want to see?" onClose={close} className="rf-dialog" size="xl"
    footer={<div className="btn-row">
      <button type="button" className="btn btn-secondary" onClick={() => {
        const week = reportPresets(last)[1].period;
        jump(week);
        setDraft({ ...week, roomType: "", source: "" });
      }}>Reset</button>
      <button type="submit" className="btn btn-primary" form={id}>Show {days === 1 ? "1 day" : `${days} days`}</button>
    </div>}
    aside={<>
      <p>Your report</p>
      <p className="modal-aside-value">{days === 1 ? "1 day" : `${days} days`}</p>
      <p aria-live="polite">{period(draft)}</p>
      <div className="rf-shift">
        <button type="button" onClick={() => jump(movePeriod(draft, -1, last))}><ArrowLeft size={16} aria-hidden="true" /> Earlier</button>
        <button type="button" disabled={draft.through >= last} onClick={() => jump(movePeriod(draft, 1, last))}>Later <ArrowRight size={16} aria-hidden="true" /></button>
      </div>
      <ModalRows rows={[["Compared with", period(previousPeriod(draft))]]} />
      {field("roomType", "Room type", data.choices.types, "All room types")}
      {field("source", "Booking source", data.choices.sources, "All booking sources")}
      <p>These two apply to bookings and rooms only.</p>
    </>}>
    <form id={id} className="modal-stack" onSubmit={event => { event.preventDefault(); apply(draft); }}>
      <div className="modal-chips rf-presets" role="group" aria-label="Quick periods">
        {reportPresets(last).map(item => <button key={item.label} type="button" onClick={() => jump(item.period)}
          aria-pressed={item.period.from === draft.from && item.period.through === draft.through}>{item.label}</button>)}
      </div>
      <div className="rf-ends">{end("from", "From")}{end("through", "Through")}</div>
      <p className="rf-hint" role="status">{limited ? "A report can cover 90 days at most."
        : anchor ? "Now tap the last day." : "Tap the first day, then the last. You can also drag across the days."}</p>
      <div className="rf-months" onPointerDown={event => { drag.current = event.pointerType === "mouse" ? pickedDay(event) ?? null : null; }}
        onPointerOver={event => {
          const date = drag.current && event.buttons === 1 ? pickedDay(event) : undefined;
          if (date && date !== drag.current) show(spanPeriod(drag.current!, date, last));
        }} onPointerUp={() => { drag.current = null; }}>
        <section>{calendar(moveMonth(month, -1), 1)}</section>
        <section>{calendar(month, 0)}</section>
      </div>
    </form>
  </Modal>;
}

export function ReportExport({ data, applied, close }: Props) {
  const complete = data.current.closedDays === data.current.expected && data.prior.closedDays === data.prior.expected;
  return <Modal isOpen title="What will you do with it?" onClose={close} size="sm"
    description={period(data.range) + " vs " + period(data.previous)}>
    <div className="modal-stack">
      <div className="modal-actions">
        <ModalAction primary title="Share or print it" hint="PDF with the selected chart" end="PDF"
          onClick={() => { close(); requestAnimationFrame(() => window.print()); }} />
        <ModalAction title="Work with the numbers" hint="Every figure, opens in Excel" end="CSV"
          onClick={() => { downloadReport(data, applied); close(); }} />
      </div>
      <ModalNote tone={complete ? undefined : "warn"} title={complete ? "All night audits are in" : "Some night audits are missing"}>
        {data.current.closedDays} of {data.current.expected} days, and {data.prior.closedDays} of {data.prior.expected} in the previous period.
      </ModalNote>
      <ModalRows rows={[["Bookings and rooms", scope(applied)], ["Generated", generated(data)]]} />
    </div>
  </Modal>;
}
