"use client";

import { useState } from "react";
import { ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { day, peso } from "@/components/folios/folio-dialog";
import { SlidingRail } from "@/components/ui/sliding-rail";
import type { FinanceRecord, MoneyDay } from "@/lib/owner-money";
import { Figure, plural, weekday } from "./money-parts";

const metrics = { received: "Received", rooms: "Room revenue", refunded: "Refunded" };
type Metric = keyof typeof metrics;
type Props = { days: MoneyDay[]; records: FinanceRecord[]; onOpen: (row: MoneyDay) => void };
const DAY = 86_400_000;
const offset = (key: string, count: number) => new Date(Date.parse(key) + count * DAY).toISOString().slice(0, 10);
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const figure = (amount: number | null) => amount === null ? "Not available" : (amount < 0 ? "−" : "") + peso(amount);

function ClosedList({ days, records, onOpen }: Props) {
  const [limit, more] = useState(14);
  const answers = new Map<string, { total: number; pending: number; back: number }>();
  for (const row of records) {
    const tally = answers.get(row.day) ?? { total: 0, pending: 0, back: 0 };
    tally.total++;
    if (row.state === "sent") tally.pending++;
    if (row.state === "back") tally.back++;
    answers.set(row.day, tally);
  }
  return <div className="hm-days">
    {days.slice(0, limit).map(row => {
      const counts = answers.get(row.date);
      const status = !counts ? "No Finance records" : counts.back ? plural(counts.back, "returned record")
        : counts.pending ? `${counts.total - counts.pending} of ${counts.total} answered` : "All answered";
      return <button key={row.date} className="hm-day" type="button" onClick={() => onOpen(row)} aria-haspopup="dialog"
        aria-label={`Open ${weekday(row.date)}, ${day(row.date)}`}>
        <span><strong>{day(row.date)}, {row.date.slice(0, 4)}</strong><small>{status}</small></span>
        <span><small>Received</small><b><Figure value={row.received} /></b></span>
        <span><small>Refunded</small><b><Figure value={row.refunded} /></b></span>
        <ChevronRight size={16} aria-hidden />
      </button>;
    })}
    {days.length > limit && <button type="button" className="si-button" onClick={() => more(n => n + 25)}>Show more days</button>}
  </div>;
}

/** The window ends at the most recent close. Missing calendar dates and missing
 * snapshot fields break the line and never participate in a day-over-day change. */
export function MoneyTrend({ days, records, onOpen }: Props) {
  const [metric, setMetric] = useState<Metric>("received");
  const [range, setRange] = useState(7);
  const [date, select] = useState("");
  const last = days[0];
  if (!last) return <section className="si-box si-empty hm-no-days"><h3>No closed days yet</h3>
    <p>Totals appear after the first day closes.</p></section>;

  const start = offset(last.date, 1 - range);
  const byDate = new Map(days.slice(0, range + 1).map(row => [row.date, row]));
  const visible = days.slice(0, range).filter(row => row.date >= start).reverse();
  const active = visible.find(row => row.date === date) ?? last;
  const index = visible.indexOf(active);
  const value = active[metric], prior = byDate.get(offset(active.date, -1))?.[metric];
  const change = value !== null && prior != null && prior > 0 ? (value - prior) / prior * 100 : null;
  const data = visible.flatMap(row => row[metric] === null ? [] : [row[metric]]);
  const low = Math.min(0, ...data), high = Math.max(0, ...data), span = high - low;
  const x = (i: number) => (i + .5) * 100 / range;
  const y = (amount: number) => span ? 5 + 90 * (high - amount) / span : 95;
  const series = Array.from({ length: range }, (_, i) => byDate.get(offset(start, i)));
  const step = (i: number) => { if (visible[i]) select(visible[i].date); };
  const points: string[][] = [];
  let restart = true;
  series.forEach((row, i) => {
    const amount = row?.[metric];
    if (amount == null) { restart = true; return; }
    if (restart) points.push([]);
    points[points.length - 1].push(`${x(i)},${y(amount)}`);
    restart = false;
  });
  const selectedX = x(series.indexOf(active));
  return <section className="si-box hm-trend" aria-label="Closed days">
    <header className="hm-between"><h2>Closed days</h2>
      <SlidingRail role="group" aria-label="Chart period" active={String(range)}>
        {[7, 14].map(n => <button type="button" key={n} aria-pressed={range === n} onClick={() => {
          setRange(n); if (active.date < offset(last.date, 1 - n)) select("");
        }}>{n} days</button>)}
      </SlidingRail>
    </header>
    <div className="hm-metrics" role="group" aria-label="Daily figure">
      {(Object.keys(metrics) as Metric[]).map(key => <button key={key} type="button" aria-pressed={metric === key}
        onClick={() => setMetric(key)}>{metrics[key]}</button>)}
    </div>
    <div className="hm-between" aria-live="polite" aria-atomic="true">
      <div className="hm-amount"><strong className="hm-figure">{figure(value)}</strong>
        {change !== null && <span className="hm-state">{change > 0 ? "+" : ""}{Number(change.toFixed(1))}% vs prior day</span>}
      </div>
      <span>{weekday(active.date)}, {day(active.date)}, {active.date.slice(0, 4)}</span>
    </div>
    <div className="hm-chart" role="group" aria-label={`${metrics[metric]} · ${day(start)} to ${day(last.date)}`}>
      <div className="hm-plot">
        {(span ? [low, low + span / 2, high] : data.length ? [0] : []).map(n =>
          <span className="hm-axis" key={n} aria-hidden style={{ top: y(n) + "%" }} data-label={"₱" + compact.format(n)} />)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {points.map(seq => seq.length > 1 && <g key={seq[0]}>
            <polygon points={`${seq[0].split(",")[0]},${y(0)} ${seq.join(" ")} ${seq[seq.length-1].split(",")[0]},${y(0)}`} fill="currentColor" opacity=".09" />
            <polyline points={seq.join(" ")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </g>)}
          <line x1={selectedX} x2={selectedX} y1="0" y2="100" stroke="currentColor" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        </svg>
        {series.map((row, i) => {
          const amount = row?.[metric];
          const label = range === 7 || i % 2 ? Number(offset(start, i).slice(-2)) : "";
          const placement = { left: x(i) + "%", width: 100 / range + "%" };
          if (!row) return <span className="hm-point" key={i} style={placement} aria-hidden><span>{label}</span></span>;
          const selected = active === row;
          return <button key={row.date} className="hm-point" type="button" style={placement} tabIndex={selected ? 0 : -1}
            aria-pressed={selected} aria-haspopup="dialog" aria-label={`${day(row.date)} · ${metrics[metric]} · ${figure(row[metric])}`}
            onMouseEnter={e => { if (!e.currentTarget.parentElement?.matches(":focus-within")) select(row.date); }}
            onFocus={() => select(row.date)} onClick={() => { select(row.date); onOpen(row); }}
            onKeyDown={e => {
              const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: visible.length - 1 }[e.key];
              if (next === undefined) return;
              e.preventDefault();
              e.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus({ preventScroll: true });
            }}>
            <i aria-hidden style={{ top: amount == null ? "95%" : y(amount) + "%" }} data-missing={amount == null || undefined} />
            <span>{label}</span>
          </button>;
        })}
      </div>
    </div>
    {data.length !== range && <p className="hm-muted">Gaps indicate missing figures.</p>}
    <div className="hm-between">
      <div className="hm-steppers">
        <button type="button" className="si-button" disabled={!index} aria-label="Previous day" onClick={() => step(index - 1)}><ChevronLeft size={17} aria-hidden /></button>
        <span>{day(start)} – {day(last.date)}</span>
        <button type="button" className="si-button" disabled={index === visible.length - 1} aria-label="Next day" onClick={() => step(index + 1)}><ChevronRight size={17} aria-hidden /></button>
      </div>
      <button className="si-button" type="button" aria-haspopup="dialog" onClick={() => onOpen(active)}>View {day(active.date)}<ArrowUpRight size={16} aria-hidden /></button>
    </div>
    <details className="hm-history"><summary>All closed days <ChevronDown size={16} aria-hidden /></summary>
      <ClosedList days={days} records={records} onOpen={onOpen} />
    </details>
  </section>;
}
