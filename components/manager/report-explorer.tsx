import { memo, useRef, useState } from "react";
import { BedDouble, CalendarCheck, ChartNoAxesCombined, ReceiptText } from "lucide-react";
import { reportIntervals, type ReportDay } from "@/lib/analytics/report-period";
import type { useDailyReports } from "./use-daily-reports";
import { ReportChart } from "./report-chart";
import { change, dateLabel, display, fmt, metrics, money, period, unavailable, type Metric, type Snapshot } from "./report-display";

const cards = [
  ["accrual", ReceiptText], ["bookedOccupancy", CalendarCheck], ["adr", BedDouble], ["revpar", ChartNoAxesCombined],
] as const;

const DailyFigures = memo(function DailyFigures({ days, title }: { days: ReportDay[]; title: string }) {
  return <div className="hr-table" role="region" aria-label={title} tabIndex={0}>
    <table><caption>{title}</caption><thead><tr>
      <th>Date</th><th>Recorded occupancy</th><th>Booked nights</th><th>Supply</th>
      <th>Booked occupancy</th><th>Room accrual</th><th>ADR</th><th>RevPAR</th><th>Collections</th><th>Refunds</th>
    </tr></thead>
    <tbody>{reportIntervals(days, 1).map(row => <tr key={row.from}>
      <th scope="row">{dateLabel(row.from)}</th><td>{fmt(row.actual, "%")}</td><td>{fmt(row.booked)}</td><td>{fmt(row.capacity)}</td>
      <td>{fmt(row.bookedOccupancy, "%")}</td><td>{money(row.accrual)}</td><td>{money(row.adr)}</td>
      <td>{money(row.revpar)}</td><td>{money(row.collections)}</td><td>{money(row.refunds)}</td>
    </tr>)}</tbody></table>
  </div>;
});

type Props = {
  data: Snapshot; metric: Metric; selectMetric: (value: Metric) => void;
  reports: ReturnType<typeof useDailyReports>; openDay: (date: string) => void; review: (section: string) => void;
};

export function ReportExplorer({ data, metric, selectMetric, reports, openDay, review }: Props) {
  const chart = useRef<HTMLDivElement>(null);
  const [compare, setCompare] = useState(true);
  const [weekly, setWeekly] = useState(false);
  const [selected, setSelected] = useState("");
  const [expanded, setExpanded] = useState(false);
  const { current, prior, trend } = data;
  const size = weekly && trend.length > 7 ? 7 : 1;
  const day = trend.find(row => row.date === selected) ?? trend[trend.length - 1];
  const index = trend.indexOf(day);
  const bucket = Math.floor(index / size);
  const group = trend.slice(bucket * size, (bucket + 1) * size);
  const saved = reports.index.byDay.get(day.date);
  const peak = current.accrual === null ? null : Math.max(...trend.map(row => row.roomAccrual!));
  const peaks = trend.filter(row => row.roomAccrual !== null && row.roomAccrual === peak);
  const focus = data.recurring.length ? "Maintenance" : "Bookings & rooms";
  return <>
    <div className="hr-cards" role="group" aria-label="Hotel performance">
      {cards.map(([key, Icon]) => {
        const difference = change(key, current[key], prior[key]);
        const reason = unavailable(current, key);
        return <button key={key} className="si-box" aria-pressed={key === metric} onClick={() => selectMetric(key)}>
          <span><Icon size={17} strokeWidth={1.8} />{metrics[key]}</span>
          <strong>{display(key, current[key])}</strong>
          <b>{reason || difference || "No comparison"}</b>
          <small>Prior · <span>{unavailable(prior, key) || display(key, prior[key])}</span></small>
        </button>;
      })}
    </div>
    <div className="hr-row hr-highlights">
      <p><strong>Period highlights</strong> {peaks.length > 0 && peak !== 0
        ? "Highest daily accrual " + money(peak) + " · " + dateLabel(peaks[0].date, true) + (peaks.length > 1 ? " and " + (peaks.length - 1) + " more" : "")
        : "Recorded occupancy available for " + current.actualDays + " of " + current.expected + " days"}
        {" · " + data.recurring.length + " repeat maintenance " + (data.recurring.length === 1 ? "group" : "groups")}</p>
      <div className="si-actions hr-screen">
        {peaks.length > 0 && peak !== 0 && trend.length > 1 && <button className="si-button" onClick={() => {
          setSelected(peaks[0].date);
          setWeekly(false);
          selectMetric("accrual");
          requestAnimationFrame(() => chart.current?.focus());
        }}>Inspect peak</button>}
        <button className="si-button" onClick={() => review(focus)}>Review breakdown</button>
      </div>
    </div>
    <section className="si-box hr-panel">
      <div className="hr-row">
        <div><h2>{metrics[metric]}</h2><p>{size === 1 ? "Daily" : "Weekly"} · Hotel-wide{compare ? " vs previous period" : ""}</p></div>
        <div className="si-actions hr-screen">
          <select aria-label="Measure" value={metric} onChange={event => selectMetric(event.target.value as Metric)}>
            {Object.entries(metrics).map(([key, name]) => <option value={key} key={key}>{name}</option>)}
          </select>
          {trend.length > 7 && <div className="hr-switch" role="group" aria-label="Chart interval">
            <button aria-pressed={!weekly} onClick={() => setWeekly(false)}>Daily</button>
            <button aria-pressed={weekly} onClick={() => setWeekly(true)}>Weekly</button>
          </div>}
          <label className="hr-compare"><input type="checkbox" checked={compare} onChange={event => setCompare(event.target.checked)} />Compare</label>
        </div>
      </div>
      <div className="hr-explore">
        <ReportChart chart={chart} data={data} metric={metric} size={size} compare={compare} index={bucket}
          choose={i => setSelected(trend[i * size].date)} />
        <aside className="hr-day hr-screen" aria-label="Selected day">
          <label>Inspect day
            <select value={day.date} onChange={event => setSelected(event.target.value)}>
              {(size === 7 ? group : trend).map(item => <option key={item.date} value={item.date}>{dateLabel(item.date)}</option>)}
            </select>
          </label>
          <dl aria-live="polite">
            <div><dt>Booked nights</dt><dd>{fmt(day.booked)}</dd></div>
            <div><dt>Serviceable supply</dt><dd>{fmt(day.supply)}</dd></div>
            <div><dt>Recorded occupancy</dt><dd>{fmt(day.actualOccupancy, "%")}</dd></div>
            <div><dt>Room accrual</dt><dd>{money(day.roomAccrual)}</dd></div>
            <div><dt>Collections</dt><dd>{money(day.collections)}</dd></div>
            <div><dt>Refunds</dt><dd>{money(day.refunds)}</dd></div>
          </dl>
          {reports.error ? <button className="si-button" onClick={reports.refresh}>Retry saved reports</button>
            : saved ? <button className="si-button" onClick={() => openDay(day.date)}>View saved report</button>
            : <p>{reports.rows ? "No saved report for this day." : "Checking report history…"}</p>}
        </aside>
      </div>
      <div className="hr-summary">
        {(["collections", "refunds"] as const).map(key => <div key={key}>
          <p>{metrics[key]}</p><strong>{money(current[key])}</strong><p>Prior · {money(prior[key])}</p>
        </div>)}
        <div><p>Recorded occupancy</p><strong>{current.actualDays} of {current.expected} days</strong>
          <p>Prior · {prior.actualDays} of {prior.expected} days</p></div>
        <button className="si-button hr-screen" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? "Hide daily figures" : "Daily figures"}</button>
      </div>
      <div className="hr-daily" hidden={!expanded}>
        <p>— means unavailable or not applicable. Supply is measured in serviceable room-nights.</p>
        <DailyFigures days={trend} title={"Selected · " + period(data.range)} />
        <DailyFigures days={data.previousTrend} title={"Previous · " + period(data.previous)} />
      </div>
      <details className="hr-screen"><summary>How these measures are calculated</summary>
        <p>Booked occupancy divides booked nights by serviceable room-nights at close. ADR is booked accrual per booked night. RevPAR uses serviceable supply. These measures use dated closing inventory, unlike the dashboard’s active room count. Recorded occupancy comes from observed stays. Changes in occupancy use percentage points (pp).</p>
        <p>Room accrual uses frozen nightly prices. Settled collections and refunds use posting dates or local settlement dates for older entries. They are separate from room accrual.</p>
      </details>
    </section>
  </>;
}
