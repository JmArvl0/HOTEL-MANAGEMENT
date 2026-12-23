import { useMemo, type RefObject } from "react";
import { reportIntervals } from "@/lib/analytics/report-period";
import { dateLabel, display, fmt, isRate, metrics, period, unavailable, type Metric, type Snapshot } from "./report-display";

type Series = ReturnType<typeof reportIntervals>;
const compact = new Intl.NumberFormat("en-PH", { notation: "compact", maximumSignificantDigits: 3 });
const position = (i: number, length: number) => length === 1 ? 50 : 100 * i / (length - 1);

function scale(values: number[], rate: boolean) {
  const peak = Math.max(rate ? 100 : 1, ...values);
  const unit = 10 ** Math.floor(Math.log10(peak / 4));
  return Math.ceil(peak / (4 * unit)) * unit * 4;
}

function Trace({ rows, metric, top, previous }: { rows: Series; metric: Metric; top: number; previous?: boolean }) {
  // Move across gaps. A zero-length, round-capped segment keeps an isolated night visible.
  const path = rows.map((row, i) => {
    const value = row[metric];
    if (value === null) return "";
    const point = position(i, rows.length) + " " + (100 - value / top * 100);
    return rows[i - 1]?.[metric] == null ? "M" + point + "l0 0" : "L" + point;
  }).join(" ");
  return <path d={path} vectorEffect="non-scaling-stroke" stroke={previous ? "var(--si-muted)" : "var(--si-blue)"}
    strokeWidth={previous ? 2 : 2.8} strokeDasharray={previous ? "6 6" : undefined} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

export function ReportChart({ chart, data, metric, index, choose, size, compare }: {
  chart: RefObject<HTMLDivElement | null>; data: Snapshot; metric: Metric; index: number; choose: (index: number) => void; size: 1 | 7; compare: boolean;
}) {
  const current = useMemo(() => reportIntervals(data.trend, size), [data, size]);
  const prior = useMemo(() => reportIntervals(data.previousTrend, size), [data, size]);
  const length = current.length;
  const row = current[index];
  const before = prior[index];
  const rate = isRate(metric);
  const top = scale([...current, ...(compare ? prior : [])].map(point => point[metric] ?? 0), rate);
  const selected = position(index, length);
  const ticks = Array.from(new Set([0, .25, .5, .75, 1].map(part => Math.round(part * (length - 1)))));
  const missing = current.filter(point => point[metric] === null).length;
  const describe = (point: Series[number]) => period(point) + " · " + (unavailable(point, metric) || display(metric, point[metric]));
  const pointLabel = describe(row) + (compare ? " · Previous " + describe(before) : "");
  return <figure className="hr-figure" aria-label={metrics[metric] + " trend"}>
    <figcaption>
      <span><i />{describe(row)}</span>
      {compare && <span><i />{describe(before)}</span>}
    </figcaption>
    {missing === length && <p>No recorded values for this measure in the selected period.</p>}
    {missing < length || (compare && prior.some(point => point[metric] !== null)) ?
      <div ref={chart} className="hr-graph" role="slider" tabIndex={0} aria-label={"Inspect " + metrics[metric]} aria-valuemin={1} aria-valuemax={length}
        aria-valuenow={index + 1} aria-valuetext={pointLabel}
        onKeyDown={event => {
          const to = ({ Home: 0, End: length - 1, ArrowLeft: index - 1, ArrowRight: index + 1,
            ArrowDown: index - 1, ArrowUp: index + 1 } as Record<string, number>)[event.key];
          if (to !== undefined) { event.preventDefault(); choose(Math.max(0, Math.min(length - 1, to))); }
        }}
        onClick={event => {
          const box = event.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
          choose(Math.round(ratio * (length - 1)));
        }}>
        {[0, 1, 2, 3, 4].map(i => <div className="hr-gridline" key={i} style={{ bottom: i * 25 + "%" }}>
          <span>{rate ? fmt(i * top / 4, "%") : "₱" + compact.format(i * top / 4)}</span></div>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {compare && <Trace rows={prior} metric={metric} previous top={top} />}
          <Trace rows={current} metric={metric} top={top} />
        </svg>
        <div className="hr-cursor" style={{ left: selected + "%" }}>
          {[row, ...(compare ? [before] : [])].map((point, i) => point[metric] !== null &&
            <i key={i} data-prior={i === 1} style={{ bottom: point[metric] / top * 100 + "%" }} />)}
        </div>
        {ticks.map((tick, n) => <span key={tick} className="hr-tick" data-inner={tick !== 0 && tick !== length - 1} data-alt={n % 2 === 1}
          style={{ left: position(tick, length) + "%" }}>{dateLabel(current[tick].from, true)}</span>)}
      </div> : null}
    <p>{missing === length && (!compare || prior.every(point => point[metric] === null)) ? "Choose another measure or period." : size === 7 ? "Seven-day groups from each start date. The last group uses the remaining days." : "Select a day on the chart or use the arrow keys."}
      {missing > 0 && missing < length && " Gaps indicate incomplete records."}</p>
  </figure>;
}
