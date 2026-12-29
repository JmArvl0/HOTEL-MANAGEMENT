import { memo, useState, type MouseEvent, type RefObject } from "react";
import { ArrowRight } from "lucide-react";
import type { reportIntervals } from "@/lib/analytics/report-period";
import { dateLabel, display, fmt, isRate, metrics, period, unavailable, type Metric } from "./report-display";

type Series = ReturnType<typeof reportIntervals>;
const compact = new Intl.NumberFormat("en-PH", { notation: "compact", maximumSignificantDigits: 3 });
const x = (index: number, length: number) => (index + .5) * 100 / length;
const describe = (row: Series[number], metric: Metric) => unavailable(row, metric) || display(metric, row[metric]);

function scale(values: number[], rate: boolean) {
  if (rate && Math.max(...values) <= 100) return 100;
  const peak = Math.max(1, ...values);
  const unit = 10 ** Math.floor(Math.log10(peak / 4));
  return Math.ceil(peak / (4 * unit)) * unit * 4;
}

// Each uninterrupted run closes independently. Missing records never become zero or a connecting line.
function curve(rows: Series, metric: Metric, top: number, base = 0) {
  let line = "", area = "", run = "", first = 0, last = 0, prev = 0;
  rows.forEach((row, i) => {
    const value = row[metric];
    if (value === null) return;
    const left = x(i, rows.length);
    const y = 100 - (value - base) / (top - base) * 100;
    if (!run) {
      first = left;
      run = "M" + left + " " + y + "l0 0";
    } else {
      const mid = (last + left) / 2;
      run += "C" + mid + " " + prev + " " + mid + " " + y + " " + left + " " + y;
    }
    last = left;
    prev = y;
    if (rows[i + 1]?.[metric] == null) {
      line += run;
      area += run + "V100H" + first + "Z";
      run = "";
    }
  });
  return { line, area };
}

export const Sparkline = memo(function Sparkline({ rows, metric }: { rows: Series; metric: Metric }) {
  const values = rows.map(row => row[metric]).filter(value => value !== null);
  if (!values.length) return null;
  const low = Math.min(...values), high = Math.max(...values);
  const path = curve(rows, metric, low === high ? high + 1 : high, low === high ? low - 1 : low);
  return <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path d={path.line} stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" vectorEffect="non-scaling-stroke" fill="none" />
  </svg>;
});

const Trace = memo(function Trace({ rows, metric, top, bars, previous = false }: {
  rows: Series; metric: Metric; top: number; bars: boolean; previous?: boolean;
}) {
  const color = previous ? "var(--si-green)" : "var(--si-blue)";
  if (bars) {
    const width = Math.min(9, 72 / rows.length);
    return <g fill={color}>{rows.map((row, i) => {
      const value = row[metric];
      if (value === null) return null;
      const height = value / top * 100;
      return <rect key={row.from} x={x(i, rows.length) - width / 2} width={width} y={100 - height} height={height} rx={Math.min(.6, width / 5)} />
    })}</g>;
  }
  const { line, area } = curve(rows, metric, top);
  return <>
    {!previous && <path d={area} fill={color} opacity=".075" />}
    <path d={line} vectorEffect="non-scaling-stroke" stroke={color} strokeWidth={previous ? 2 : 2.8}
      strokeDasharray={previous ? "5 6" : undefined} strokeLinecap="round" fill="none" />
  </>;
});

export function ReportChart({ rows, prior, metric, index, choose, size, compare, bars, details, trigger }: {
  rows: Series; prior: Series; metric: Metric; index: number; choose: (index: number) => void;
  size: 1 | 7; compare: boolean; bars: boolean; details: () => void; trigger: RefObject<HTMLButtonElement | null>;
}) {
  const [hover, setHover] = useState<number>();
  const length = rows.length;
  const show = hover !== undefined && hover < length ? hover : index;
  const row = rows[show], before = prior[show];
  const rate = isRate(metric);
  const top = scale([...rows, ...(compare ? prior : [])].map(point => point[metric] ?? 0), rate);
  const ticks = Array.from(new Set([0, .25, .5, .75, 1].map(part => Math.round(part * (length - 1)))));
  const missing = rows.filter(point => point[metric] === null).length;
  const label = (point: Series[number]) => period(point) + " · " + describe(point, metric);
  const pointLabel = label(rows[index]) + (compare ? " · Previous " + label(prior[index]) : "");
  function pick(event: MouseEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width) return index;
    return Math.max(0, Math.min(length - 1, Math.floor((event.clientX - box.left) / box.width * length)));
  }
  return <>
    <figure className="hr-figure" aria-label={metrics[metric] + " trend"}>
      {missing === length && (!compare || prior.every(point => point[metric] === null)) ?
        <p className="hr-no-values">{unavailable(row, metric)}. Choose another measure or period.</p> :
        <div className="hr-graph" role="slider" tabIndex={0} aria-label={"Inspect " + metrics[metric]} aria-valuemin={1} aria-valuemax={length}
          aria-valuenow={index + 1} aria-valuetext={pointLabel}
          onKeyDown={event => {
            const to = ({ Home: 0, End: length - 1, ArrowLeft: index - 1, ArrowRight: index + 1,
              ArrowDown: index - 1, ArrowUp: index + 1 } as Record<string, number>)[event.key];
            setHover(undefined);
            if (to !== undefined) { event.preventDefault(); choose(Math.max(0, Math.min(length - 1, to))); }
            if (event.key === "Enter") details();
          }}
          onPointerMove={event => { if (event.pointerType === "mouse") setHover(pick(event)); }}
          onPointerLeave={() => setHover(undefined)}
          onClick={event => { setHover(undefined); choose(pick(event)); }}>
          {[0, 1, 2, 3, 4].map(i => <div className="hr-gridline" key={i} style={{ bottom: i * 25 + "%" }}>
            <span>{rate ? fmt(i * top / 4, "%") : "₱" + compact.format(i * top / 4)}</span></div>)}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <Trace rows={rows} metric={metric} top={top} bars={bars} />
            {compare && <Trace rows={prior} metric={metric} previous top={top} bars={false} />}
          </svg>
          <div className="hr-cursor" style={{ left: x(show, length) + "%" }}>
            {[row, ...(compare ? [before] : [])].map((point, i) => point[metric] !== null &&
              <i key={i} data-prior={i === 1} style={{ bottom: point[metric] / top * 100 + "%" }} />)}
          </div>
          {ticks.map((tick, n) => <span key={tick} className="hr-tick" data-inner={tick !== 0 && tick !== length - 1} data-alt={n % 2 === 1}
            style={{ left: x(tick, length) + "%" }}>{dateLabel(rows[tick].from, true)}</span>)}
        </div>}
      {missing > 0 && missing < length && <p>Gaps indicate incomplete records.</p>}
    </figure>
    <div className="hr-readout hr-row">
      <div><span>{size === 1 ? dateLabel(row.from, true) : period(row)}</span>
        <strong>{describe(row, metric)}</strong>
        {compare && <span>Previous · {describe(before, metric)}</span>}</div>
      <button ref={trigger} className="si-button hr-screen" aria-haspopup="dialog" onClick={details}>
        {size === 1 ? "Day" : "Week"} details <ArrowRight size={16} />
      </button>
    </div>
  </>;
}
