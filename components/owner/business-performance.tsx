"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowRight, ArrowUpRight, BedDouble, CalendarRange, CircleDollarSign, Minus, Percent, RefreshCw, TrendingUp } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BusinessPerformance, Compared, LossCounts, PeriodView, Totals } from "@/lib/analytics/performance";
import { CHART_GRID } from "@/lib/chart-tokens";
import styles from "./business-performance.module.css";

export type PerformanceDestination = "revenue" | "occupancy";
type Scope = "tonight" | "month";
type Metric = { key: "occupancy" | "adr" | "revpar" | "revenue"; label: string; icon: typeof BedDouble; hint: string };

const peso = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 });
const pesoExact = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });
const compact = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 });
const day = (iso: string) => new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const longDay = (iso: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const METRICS: Metric[] = [
  { key: "occupancy", label: "Occupancy", icon: BedDouble, hint: "Rooms sold out of rooms in service" },
  { key: "adr", label: "Average daily rate", icon: CircleDollarSign, hint: "Room revenue per room sold" },
  { key: "revpar", label: "RevPAR", icon: Percent, hint: "Room revenue per room in service" },
  { key: "revenue", label: "Room revenue", icon: TrendingUp, hint: "Agreed room prices, VAT and service charge included" },
];
const show = (key: Metric["key"], totals: Totals) => {
  const value = totals[key];
  if (value === null) return "—";
  return key === "occupancy" ? `${value}%` : key === "revenue" ? peso.format(value) : pesoExact.format(value);
};
const rate = (part: number, whole: number) => whole ? Math.round(part / whole * 1000) / 10 : null;

/** Change chip: an arrow and signed text, so the direction never depends on color. */
function Delta({ now, then, unit, goodWhenUp = true, label }: { now: number | null; then: number | null | undefined; unit: "pts" | "%"; goodWhenUp?: boolean; label: string }) {
  if (then === undefined || then === null || now === null) return <span className={`${styles.delta} ${styles.flat}`}><Minus size={12} aria-hidden="true" />No data {label}</span>;
  const change = unit === "pts" ? Math.round((now - then) * 10) / 10 : then === 0 ? null : Math.round((now - then) / Math.abs(then) * 1000) / 10;
  if (change === null) return <span className={`${styles.delta} ${styles.flat}`}><Minus size={12} aria-hidden="true" />New {label}</span>;
  const tone = change === 0 ? styles.flat : (change > 0) === goodWhenUp ? styles.good : styles.watch;
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  return <span className={`${styles.delta} ${tone}`}><Icon size={12} aria-hidden="true" />{change > 0 ? "+" : ""}{change}{unit === "pts" ? " pts" : "%"} {label}</span>;
}

function Card({ title, hint, action, children, className = "" }: { title: string; hint: string; action?: ReactNode; children: ReactNode; className?: string }) {
  const id = `bp-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return <section className={`${styles.card} ${className}`} aria-labelledby={id}>
    <header className={styles.cardHead}><h4 id={id}>{title}</h4><p>{hint}</p></header>
    {children}
    {action && <div className={styles.cardFoot}>{action}</div>}
  </section>;
}

function Kpis({ compared, scope }: { compared: Compared; scope: Scope }) {
  return <div className={styles.kpis}>
    {METRICS.map(({ key, label, icon: Icon, hint }) => <article key={key} className={styles.kpi}>
      <div className={styles.kpiTop}><span className={styles.kpiIcon} aria-hidden="true"><Icon size={16} /></span><span>{label}</span></div>
      <strong className={styles.kpiValue}>{show(key, compared.current)}</strong>
      <small className={styles.kpiHint}>{key === "occupancy" ? scope === "tonight" ? `${compared.current.roomsSold} of ${compared.current.available} rooms sold for tonight` : `${compared.current.roomsSold} of ${compared.current.available} room-nights sold this month` : hint}</small>
      <div className={styles.deltas}>
        {compared.previous.map(previous => <Delta key={previous.label} now={compared.current[key]} then={previous.totals ? previous.totals[key] : null}
          unit={key === "occupancy" ? "pts" : "%"} label={previous.label.replace(/^Same (night|days) /, "vs ")} />)}
      </div>
    </article>)}
  </div>;
}

function Trend({ period }: { period: PeriodView }) {
  const points = period.trend.map(point => ({ ...point, label: day(point.date) }));
  return <>
    <div className={styles.trendHead}>
      <div><strong className={styles.bigNumber}>{peso.format(period.revenue)}</strong>
        <small>room revenue, last {period.days} nights · {period.previousRevenue === null ? "earlier period not available" : `${peso.format(period.previousRevenue)} the ${period.days} nights before`}</small></div>
      <Delta now={period.revenue} then={period.previousRevenue} unit="%" label="vs previous" />
    </div>
    <ul className={styles.legend} aria-label="Chart key">
      <li><i className={styles.keyCurrent} aria-hidden="true" />Last {period.days} nights</li>
      <li><i className={styles.keyPrevious} aria-hidden="true" />{period.days} nights before</li>
    </ul>
    <div className={styles.chart} role="img" aria-label={`Daily room revenue for the last ${period.days} nights, ${peso.format(period.revenue)} in total, compared with the ${period.days} nights before.`}>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART_GRID} strokeOpacity={0.5} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={28} tick={{ fontSize: 11 }} />
          <YAxis tickLine={false} axisLine={false} width={52} tick={{ fontSize: 11 }} tickFormatter={value => compact.format(Number(value))} />
          <Tooltip content={({ active, payload }) => {
            const point = active ? payload?.[0]?.payload as typeof points[number] | undefined : undefined;
            if (!point) return null;
            return <div className={styles.tooltip}><b>{longDay(point.date)}</b><span>{peso.format(point.revenue)}</span><small>{longDay(point.previousDate)}: {peso.format(point.previous)}</small></div>;
          }} />
          <Line type="monotone" dataKey="previous" className={styles.linePrevious} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="revenue" className={styles.lineCurrent} strokeWidth={2} dot={false} activeDot={{ r: 4 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
    <details className={styles.table}>
      <summary>View as table</summary>
      <div className={styles.tableScroll}><table>
        <thead><tr><th scope="col">Night</th><th scope="col">Revenue</th><th scope="col">Compared night</th><th scope="col">Revenue</th></tr></thead>
        <tbody>{points.map(point => <tr key={point.date}><th scope="row">{longDay(point.date)}</th><td>{peso.format(point.revenue)}</td><td>{longDay(point.previousDate)}</td><td>{peso.format(point.previous)}</td></tr>)}</tbody>
      </table></div>
    </details>
  </>;
}

function Losses({ losses }: { losses: PeriodView["losses"] }) {
  const row = (label: string, key: keyof Omit<LossCounts, "bookings">) => {
    const now = rate(losses.current[key], losses.current.bookings), then = losses.previous ? rate(losses.previous[key], losses.previous.bookings) : null;
    return <div className={styles.loss}>
      <dt>{label}</dt>
      <dd><strong>{now === null ? "—" : `${now}%`}</strong><small>{losses.current[key]} of {losses.current.bookings} bookings</small></dd>
      <Delta now={now} then={then} unit="pts" goodWhenUp={false} label="vs previous" />
    </div>;
  };
  if (!losses.current.bookings) return <p className={styles.empty}>No bookings were due to arrive in this period yet.</p>;
  return <dl className={styles.losses}>{row("Cancelled", "cancelled")}{row("No-show", "noShow")}</dl>;
}

export function BusinessPerformanceView({ data, onOpen }: { data: BusinessPerformance; onOpen: (destination: PerformanceDestination) => void }) {
  const [scope, setScope] = useState<Scope>("tonight");
  const [days, setDays] = useState<PeriodView["days"]>(30);
  const period = data.periods.find(item => item.days === days) ?? data.periods[0];
  const books = data.onTheBooks;
  const hasOta = period.sources.some(source => /ota|agoda|booking\.com|expedia|airbnb/i.test(source.source));
  return <div className={styles.body}>
    <div className={styles.toolbar}>
      <div className={styles.segment} role="group" aria-label="Show figures for">
        <button type="button" aria-pressed={scope === "tonight"} onClick={() => setScope("tonight")}>Tonight</button>
        <button type="button" aria-pressed={scope === "month"} onClick={() => setScope("month")}>This month</button>
      </div>
      <p className={styles.basis}>{scope === "tonight" ? `Tonight, ${longDay(data.today)}, compared with the same night before.` : `1 ${day(data.today).split(" ")[0]} to tonight, compared with the same days before.`}</p>
    </div>
    <Kpis compared={scope === "tonight" ? data.tonight : data.monthToDate} scope={scope} />

    <div className={styles.toolbar}>
      <div className={styles.segment} role="group" aria-label="Period for trend, sources and cancellations">
        {data.periods.map(item => <button key={item.days} type="button" aria-pressed={days === item.days} onClick={() => setDays(item.days)}>Last {item.days} days</button>)}
      </div>
    </div>

    <div className={styles.grid}>
      <Card className={styles.wide} title="Revenue trend" hint="Room revenue per night against the period before.">
        <Trend period={period} />
      </Card>

      <Card title="Next 30 nights on the books" hint={`${day(books.from)} to ${day(books.through)} · bookings held now`}
        action={<button type="button" className={styles.link} onClick={() => onOpen("revenue")}>Revenue Forecast <ArrowRight size={14} aria-hidden="true" /></button>}>
        <dl className={styles.facts}>
          <div><dt>Room revenue</dt><dd>{peso.format(books.revenue)}</dd></div>
          <div><dt>Rooms booked</dt><dd>{books.roomsSold.toLocaleString("en-PH")}<small> nights</small></dd></div>
          <div><dt>Occupancy</dt><dd>{books.occupancy === null ? "—" : `${books.occupancy}%`}</dd></div>
          <div><dt>Average rate</dt><dd>{books.adr === null ? "—" : pesoExact.format(books.adr)}</dd></div>
        </dl>
        <div className={styles.meter} aria-hidden="true"><i style={{ width: `${Math.min(100, books.occupancy ?? 0)}%` }} /></div>
        <p className={styles.note}>The Revenue Forecast adds the rooms still expected to sell.</p>
      </Card>

      <Card title="Where bookings come from" hint={`Bookings made in the last ${period.days} days, not counting cancelled ones.`}>
        {period.sources.length === 0 ? <p className={styles.empty}>No bookings were made in this period.</p> : <ul className={styles.sources}>
          {period.sources.map(source => <li key={source.source}>
            <div className={styles.sourceTop}><span>{source.source}</span><b>{source.share}%</b></div>
            <div className={styles.bar} role="img" aria-label={`${source.source}: ${source.share}% of revenue`}><i style={{ width: `${Math.max(source.share, 1)}%` }} /></div>
            <small>{source.bookings} {source.bookings === 1 ? "booking" : "bookings"} · {peso.format(source.revenue)}</small>
          </li>)}
        </ul>}
        {!hasOta && period.sources.length > 0 && <p className={styles.note}>Online travel agencies are not recorded as a source yet.</p>}
      </Card>

      <Card title="Cancellations and no-shows" hint={`Bookings due to arrive in the last ${period.days} days.`}
        action={<button type="button" className={styles.link} onClick={() => onOpen("occupancy")}>Cancellation forecast <ArrowRight size={14} aria-hidden="true" /></button>}>
        <Losses losses={period.losses} />
      </Card>
    </div>
    {data.withoutNightlyPrice > 0 && <p className={styles.note}>{data.withoutNightlyPrice} older {data.withoutNightlyPrice === 1 ? "stay has" : "stays have"} no price per night, so {data.withoutNightlyPrice === 1 ? "its" : "their"} total is spread evenly across the nights.</p>}
  </div>;
}

async function fetchPerformance(): Promise<{ data: BusinessPerformance } | { error: string }> {
  try {
    const response = await fetch("/api/owner/performance", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.data) return { error: body.error || "Business performance could not be loaded." };
    return { data: body.data as BusinessPerformance };
  } catch { return { error: "Business performance could not be loaded. Check the connection and try again." }; }
}

export default function BusinessPerformancePanel({ onOpen }: { onOpen: (destination: PerformanceDestination) => void }) {
  const [data, setData] = useState<BusinessPerformance | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void fetchPerformance().then(result => {
      if (!live) return;
      if ("data" in result) { setData(result.data); setError(""); } else setError(result.error);
    });
    return () => { live = false; };
  }, [attempt]);
  return <section className={styles.panel} aria-labelledby="bp-title" aria-busy={!data && !error}>
    <header className={styles.band}>
      <div>
        <p className={styles.eyebrow}><CalendarRange size={14} aria-hidden="true" />Owner · Business performance</p>
        <h3 id="bp-title">How the business is doing</h3>
        <p className={styles.sub}>Room revenue uses the price agreed with each guest and includes VAT and service charge.</p>
      </div>
      <button type="button" className={styles.refresh} onClick={() => { setData(null); setAttempt(value => value + 1); }} disabled={!data && !error}>
        <RefreshCw size={15} aria-hidden="true" />Refresh
      </button>
    </header>
    {error && !data ? <div className={styles.error} role="alert"><span>{error}</span><button type="button" className={styles.refresh} onClick={() => setAttempt(value => value + 1)}>Try again</button></div>
      : !data ? <div className={styles.skeleton} aria-label="Loading business performance"><i /><i /><i /><i /><b /></div>
        : <BusinessPerformanceView data={data} onOpen={onOpen} />}
  </section>;
}
