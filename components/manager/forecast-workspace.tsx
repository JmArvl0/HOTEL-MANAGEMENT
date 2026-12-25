import type { ReactNode } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, BedDouble, Boxes, CalendarRange, ChartNoAxesCombined, CircleHelp, ListChecks, Target, TrendingUp, WalletCards, Wrench } from "lucide-react";
import { CHART_GRID } from "@/lib/chart-tokens";
import styles from "./forecast-workspace.module.css";

// `short` is part of `label`, so the visible tab text always matches its full name.
export const FORECAST_TABS = [
  { key: "plan", label: "Weekly Plan", short: "Plan", icon: ListChecks },
  { key: "occupancy", label: "Occupancy Forecast", short: "Occupancy", icon: BedDouble },
  { key: "rates", label: "Demand & Rate Forecast", short: "Demand & Rate", icon: TrendingUp },
  { key: "revenue", label: "Revenue Forecast", short: "Revenue", icon: WalletCards },
  { key: "housekeeping", label: "Housekeeping Workload", short: "Housekeeping", icon: Activity },
  { key: "inventory", label: "Inventory Consumption", short: "Inventory", icon: Boxes },
  { key: "maintenance", label: "Recurring Maintenance Risk", short: "Maintenance", icon: Wrench },
  { key: "seasonal", label: "Seasonal Outlook", short: "Seasonal", icon: CalendarRange },
  { key: "evaluation", label: "Forecast Accuracy", short: "Accuracy", icon: ChartNoAxesCombined }
] as const;
export type ForecastTab = (typeof FORECAST_TABS)[number]["key"];

export const forecastDay = (value: string) => new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", timeZone: "UTC"
}).format(new Date(`${value}T00:00:00Z`));

export const forecastPeriod = (from?: string, through?: string) => {
  if (!from || !through) return "No forecast dates";
  return from === through ? forecastDay(from) : `${forecastDay(from)} – ${forecastDay(through)}`;
};

export function ForecastHeader({ title, period, children }: { title: string; period: string; children?: ReactNode }) {
  return <header className={styles.header}>
    <h2>{title}</h2>
    <span className={styles.period}>{period}</span>
    <div className={styles.controls}>{children}</div>
  </header>;
}

/** One row of choices, used to pick how far ahead to look. */
export function ForecastChoice<T extends string | number>({ label, options, value, onChange }: {
  label: string; options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void;
}) {
  return <div className={styles.horizons} role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}

// Labels and exact quantities live alongside the bars, including when no scale is available.
export function QuantityBar({ value, maximum, estimate = false, shortage = 0 }: {
  value: number; maximum: number; estimate?: boolean; shortage?: number | null;
}) {
  if (maximum <= 0) return null;
  return <span className={styles.quantityBar} aria-hidden="true" data-estimate={estimate}
    style={{ width: `${Math.max(0, value) / maximum * 100}%` }}>
    {shortage != null && shortage > 0 && value > 0 &&
      <span style={{ width: `${Math.min(1, shortage / value) * 100}%` }} />}
  </span>;
}

export function ForecastMetrics({ metrics }: {
  metrics: { label: string; value: ReactNode; detail: string }[];
}) {
  return <dl className={styles.metrics}>{metrics.map(({ label, value, detail }) => <div key={label}>
    <dt>{label}</dt><dd>{value}</dd><dd>{detail}</dd>
  </div>)}</dl>;
}

/** `fold` keeps supporting figures closed until someone asks for them. */
export function ForecastCard({ title, description, children, action, fold = false }: {
  title: string; description?: string; children?: ReactNode; action?: ReactNode; fold?: boolean;
}) {
  const body = <>{description && <p className={styles.description}>{description}</p>}{children}</>;
  if (fold) return <details className={`${styles.card} ${styles.fold}`}><summary><h3>{title}</h3></summary>{body}</details>;
  return <section className={styles.card}>
    <div className={styles.cardHead}><h3>{title}</h3>{action}</div>
    {body}
  </section>;
}

export function ForecastQuality({ label = "Data quality", value, basis }: { label?: string; value: string; basis: string }) {
  return <details className={styles.quality}>
    <summary><Target size={15} aria-hidden="true" />{label} <strong>{value}</strong><CircleHelp size={14} aria-hidden="true" /></summary>
    <p>{basis}</p>
  </details>;
}

export type TimelineEvent = { date: string; label: string };
type TimelinePoint = { date: string; actual?: number | null; expected?: number | null; booked?: number | null; range?: readonly [number, number] };

export function ForecastTooltip({ active, label, payload = [], units, risk = false, events = [] }: {
  active?: boolean;
  label?: unknown;
  payload?: readonly { name?: unknown; value?: unknown; dataKey?: unknown }[];
  units: string | ((name: string, value: number) => string);
  risk?: boolean;
  events?: readonly TimelineEvent[];
}) {
  if (!active || typeof label !== "string") return null;
  const date = new Date(`${label}T00:00:00Z`);
  const heading = Number.isNaN(date.getTime()) ? label : new Intl.DateTimeFormat("en-PH", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC"
  }).format(date);
  return <div className={styles.tooltip}>
    <strong>{heading}</strong>
    {events.filter(event => event.date === label).map(event => <span className={styles.tooltipEvent} key={event.label}>{event.label}</span>)}
    <dl>{payload.filter(row => typeof row.value === "number" || Array.isArray(row.value)).map(row => {
      if (Array.isArray(row.value)) return <div key="range"><dt><i data-series="range" aria-hidden="true" />{String(row.name)}</dt><dd>{typeof units === "function" ? `${units("", row.value[0])}–${units("", row.value[1])}` : `${row.value[0]}–${row.value[1]}${units === "%" ? units : ""}`}</dd></div>;
      const name = String(row.name ?? row.dataKey);
      const value = Number(row.value);
      const key = String(row.dataKey);
      const series = risk ? "risk"
        : key === "booked" ? "booked"
        : key === "suggested" ? "rate"
        : ["expected", "baseline", "selling"].includes(key) ? "expected"
        : key === "estimatedLaborHours" ? "hours" : "actual";
      return <div key={key}>
        <dt><i data-series={series} aria-hidden="true" />{name}</dt>
        <dd>{typeof units === "function" ? units(name, value) : `${value}${units === "%" ? units : ` ${units}`}`}</dd>
      </div>;
    })}</dl>
  </div>;
}

export function ForecastTimeline({ data, actualLabel, expectedLabel, unit, today, maximum, focusDate, risk = false, animated = false, events = [], format, formatAxis }: {
  data: TimelinePoint[]; actualLabel: string; expectedLabel?: string; unit: string; today?: string; maximum?: number;
  focusDate?: string; risk?: boolean; animated?: boolean; events?: readonly TimelineEvent[];
  format?: (value: number) => string; formatAxis?: (value: number) => string;
}) {
  const hasActual = data.some(point => point.actual != null);
  const hasExpected = data.some(point => point.expected != null);
  const hasBooked = data.some(point => point.booked != null);
  const hasRange = data.some(point => point.range);
  const focus = focusDate ? data.find(point => point.date === focusDate) : undefined;
  const focusValue = focus?.expected ?? focus?.booked;
  const actualColor = risk ? "var(--danger-fg)" : "var(--forecast-actual)";
  if (!hasActual && !hasExpected && !hasBooked) return <p className={styles.unavailable}>There are no recorded values for this chart yet.</p>;
  return <div className={styles.chart}>
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} accessibilityLayer margin={{ top: 16, right: 12 }}>
        <CartesianGrid stroke={`var(--forecast-grid, ${CHART_GRID})`} strokeDasharray="3 4" vertical={false} />
        <XAxis dataKey="date" tickFormatter={forecastDay} fontSize={12} axisLine={false} tickLine={false} minTickGap={20} />
        <YAxis fontSize={12} domain={[0, maximum ?? "auto"]} unit={unit === "%" ? "%" : undefined} allowDecimals={unit !== "orders"} axisLine={false} tickLine={false} width={formatAxis ? 58 : 44} tickCount={5} tickFormatter={formatAxis} />
        <Tooltip cursor={{ stroke: "var(--forecast-cursor)", strokeDasharray: "4 4" }}
          content={props => <ForecastTooltip {...props} units={format ? (_, value) => format(value) : unit} risk={risk} events={events} />} />
        {hasRange && <Area type="linear" dataKey="range" name="Likely range" stroke="none" fill="var(--forecast-projection)" fillOpacity={0.16} dot={false} activeDot={false} isAnimationActive={animated} />}
        {hasBooked && <Bar dataKey="booked" name="Already booked" fill="var(--forecast-booked)" maxBarSize={16} isAnimationActive={animated} />}
        {hasActual && <Line type="linear" dataKey="actual" name={actualLabel} stroke={actualColor} strokeWidth={2.35}
          dot={data.length > 40 ? false : { r: 2.2, fill: actualColor, stroke: actualColor }}
          activeDot={{ r: 5, fill: actualColor, stroke: "var(--st-bg-surface)", strokeWidth: 2 }} isAnimationActive={animated} />}
        {hasExpected && <Line type="linear" dataKey="expected" name={expectedLabel ?? "Forecast"} stroke="var(--forecast-projection)" strokeDasharray="5 4" strokeWidth={2.4}
          dot={data.length > 40 ? false : { r: 2.4, fill: "var(--st-bg-surface)", stroke: "var(--forecast-projection)" }}
          activeDot={{ r: 5, fill: "var(--forecast-projection)", stroke: "var(--st-bg-surface)", strokeWidth: 2 }} isAnimationActive={animated} />}
        {[...new Set(events.map(event => event.date))].map(date => <ReferenceLine key={date} x={date} stroke="var(--warning-fg)" strokeWidth={1.5} strokeDasharray="1 4" strokeLinecap="round" />)}
        {today && <ReferenceLine x={today} stroke="var(--st-text-secondary)" strokeDasharray="4 4" label={{ value: "Today", position: "insideTopLeft", fill: "var(--st-text-primary)", fontSize: 12 }} />}
        {focus && focusValue != null && <ReferenceDot x={focus.date} y={focusValue} r={5} fill="var(--forecast-projection)" stroke="var(--st-bg-surface)" strokeWidth={2} />}
      </ComposedChart>
    </ResponsiveContainer>
  </div>;
}

export function ForecastLegend({ items }: { items: { label: string; series: "actual" | "expected" | "booked" | "rate" | "hours" | "focus" | "range" | "event" }[] }) {
  return <div className={styles.legend}>{items.map(item => <span key={item.label}><i aria-hidden="true" data-series={item.series} />{item.label}</span>)}</div>;
}
