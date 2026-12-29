import { memo, useState } from "react";
import type { PeriodView, TrendPoint } from "@/lib/analytics/performance";
import { difference, hotelDate, pesos, shortDate } from "./executive-display";
import styles from "./business-performance.module.css";
import { SlidingRail } from "@/components/ui/sliding-rail";

const scale = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 });
const month = new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
const x = (index: number, length: number) => 100 * index / Math.max(1, length - 1);
const y = (amount: number, max: number) => 100 * (1 - amount / max);
type ChartProps = { trend: TrendPoint[]; max: number; index: number; select: (index: number) => void };

function describe(point: TrendPoint) {
  return hotelDate(point.date) + " · " + pesos(point.revenue) + " compared with " + hotelDate(point.previousDate) + " · " + pesos(point.previous);
}

// Values change on refresh or period selection. Pointer movement only moves the marker.
const Lines = memo(function Lines({ trend, max }: Pick<ChartProps, "trend" | "max">) {
  return <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
    {(["previous", "revenue"] as const).map(key => {
      const path = trend.map((point, i) => {
        const amount = point[key];
        if (amount == null) return "";
        const command = trend[i - 1]?.[key] == null ? "M" : "L";
        const single = command === "M" && trend[i + 1]?.[key] == null;
        return command + x(i, trend.length) + " " + y(amount, max) + (single ? "h0.01" : "");
      }).join(" ").trim();
      return path && <path key={key} data-series={key} d={path} vectorEffect="non-scaling-stroke" />;
    })}
  </svg>;
});

function LinePlot({ trend, max, index, select }: ChartProps) {
  const point = trend[index];
  const previous = trend.some(row => row.previous != null);
  return <>
    <div className={styles.legend}>
      <span>Room revenue</span>{previous && <span>Previous period</span>}
    </div>
    <div className={styles.plot}>
      {[max, max / 2, 0].map(value => <span key={value} className={styles.gridLine} style={{ top: y(value, max) + "%" }}>₱{scale.format(value)}</span>)}
      <Lines trend={trend} max={max} />
      <div className={styles.cursor} style={{ left: x(index, trend.length) + "%" }} aria-hidden>
        {point.previous != null && <i style={{ top: y(point.previous, max) + "%" }} />}
        {point.revenue != null && <b style={{ top: y(point.revenue, max) + "%" }} />}
      </div>
      <input type="range" min={0} max={trend.length - 1} value={index} aria-label="Revenue night"
        aria-valuetext={describe(point)} onChange={event => select(event.currentTarget.valueAsNumber)}
        onPointerMove={event => {
          if (event.pointerType !== "mouse" || event.buttons) return;
          const { left, width } = event.currentTarget.getBoundingClientRect();
          const next = Math.round((event.clientX - left) / width * (trend.length - 1));
          if (next >= 0 && next < trend.length) select(next);
        }} />
    </div>
    <div className={styles.axis}>{[0, Math.floor(trend.length / 2), trend.length - 1].map(i => <span key={i}>{shortDate(trend[i].date)}</span>)}</div>
  </>;
}

function NightCalendar({ trend, max, index, select }: ChartProps) {
  const months = new Map<string, TrendPoint[]>();
  for (const item of trend) {
    const name = month.format(new Date(item.date));
    const days = months.get(name) ?? [];
    days.push(item);
    months.set(name, days);
  }
  return <div className={styles.calendar}>
    {[...months].map(([name, rows]) => <div key={name}>
      <strong>{name}</strong>
      <div className={styles.week}>
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(label => <span key={label}>{label}</span>)}
        {rows.map((row, i) => <button key={row.date} type="button" aria-pressed={row.day === index + 1}
          style={{ gridColumnStart: i === 0 ? new Date(row.date).getUTCDay() + 1 : undefined }}
          aria-label={describe(row)} onClick={() => select(row.day - 1)}>
          {Number(row.date.slice(-2))}
          <small>{row.revenue == null ? "—" : "₱" + scale.format(row.revenue)}</small>
          {row.revenue != null && <i aria-hidden style={{ width: row.revenue / max * 100 + "%" }} />}
        </button>)}
      </div>
    </div>)}
  </div>;
}

const NightTable = memo(function NightTable({ trend }: { trend: TrendPoint[] }) {
  return <details className={styles.table}><summary>View as table</summary>
    <table aria-label="Nightly room revenue">
      <thead><tr><th>Night</th><th>Room revenue</th><th>Compared night</th><th>Room revenue</th></tr></thead>
      <tbody>{trend.map(row => <tr key={row.date}><th scope="row">{hotelDate(row.date)}</th><td>{pesos(row.revenue, true)}</td>
        <td>{hotelDate(row.previousDate)}</td><td>{pesos(row.previous, true)}</td></tr>)}</tbody>
    </table>
  </details>;
});

export function RevenueExplorer({ period }: { period: PeriodView }) {
  const { trend, days, revenue, previousRevenue } = period;
  const [choice, select] = useState("");
  const [calendar, setCalendar] = useState(false);
  const selected = trend.findIndex(point => point.date === choice);
  const index = selected === -1 ? trend.length - 1 : selected;
  const point = trend[index];
  const known = trend.filter(row => row.revenue != null).length;
  const max = Math.max(1, ...trend.flatMap(row => [row.revenue ?? 0, row.previous ?? 0]));
  const chart = { trend, index, max, select: (i: number) => select(trend[i].date) };
  return <section className={"si-box " + styles.explorer} aria-label="Revenue performance">
    <div className="he-title"><h2>Revenue performance</h2>
      {!!known && <SlidingRail active={calendar ? "calendar" : "trend"} role="group" aria-label="Revenue visualization">
        <button type="button" aria-pressed={!calendar} onClick={() => setCalendar(false)}>Trend</button>
        <button type="button" aria-pressed={calendar} onClick={() => setCalendar(true)}>Calendar</button>
      </SlidingRail>}
    </div>
    {!point || !known ? <p className="he-message">No recorded history for the last {days} nights.</p> : <>
      <div className={styles.headline}>
        <div><strong>{pesos(revenue)}</strong><small>{hotelDate(trend[0].date)} – {hotelDate(trend.at(-1)!.date)} · last {days} nights</small></div>
        <small>{known < days ? known + " of " + days + " nights recorded" : previousRevenue == null ? "Earlier period incomplete"
          : difference(revenue, previousRevenue) + " vs " + pesos(previousRevenue)}</small>
      </div>
      {!calendar && <LinePlot {...chart} />}
      <div className={styles.readout} aria-live="polite" aria-atomic="true">
        <div><small>{hotelDate(point.date)}</small><b>{pesos(point.revenue, true)}</b></div>
        <div><small>{hotelDate(point.previousDate)}</small><b>{pesos(point.previous, true)}</b></div>
        <div><small>Difference</small><b>{difference(point.revenue, point.previous)}</b></div>
      </div>
      {calendar && <NightCalendar {...chart} />}
      <NightTable trend={trend} />
    </>}
  </section>;
}
