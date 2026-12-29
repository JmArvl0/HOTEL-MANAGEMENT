import { memo, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowDownRight, ArrowUpRight, ChartNoAxesColumn, ChartSpline, CircleHelp, Table2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { ModalAction, ModalRows } from "@/components/ui/modal-parts";
import { reportIntervals, type ReportDay } from "@/lib/analytics/report-period";
import type { useDailyReports } from "./use-daily-reports";
import { ReportChart, Sparkline } from "./report-chart";
import { ReportBreakdowns } from "./report-breakdowns";
import { change, dateLabel, display, fmt, generated, metrics, money, period, unavailable, type Metric, type Filters, type Snapshot } from "./report-display";

const measures: Metric[] = ["accrual", "bookedOccupancy", "adr", "revpar", "collections", "refunds", "actual"];
const names = { ...metrics, accrual: "Room accrual", collections: "Collections" };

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
  data: Snapshot; applied: Filters; reports: ReturnType<typeof useDailyReports>; active: boolean; updating: boolean;
  drill: (target: "accuracy" | "operational", trigger: HTMLElement | null, date?: string) => void;
  filters: () => void; maintenance: () => void;
};

export function ReportExplorer({ data, applied, reports, drill, filters, maintenance, active, updating }: Props) {
  const [metric, selectMetric] = useState<Metric>("accrual");
  const [compare, setCompare] = useState(true);
  const [weekly, setWeekly] = useState(false);
  const [bars, setBars] = useState(false);
  const [selected, setSelected] = useState("");
  const [dialog, open] = useState<"Day details" | "Week details" | "Daily figures" | "About the figures">();
  const [printing, setPrinting] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { current, prior, trend } = data;
  const size = weekly && trend.length > 7 ? 7 : 1;
  const daily = useMemo(() => reportIntervals(trend, 1), [trend]);
  const rows = useMemo(() => size === 1 ? daily : reportIntervals(trend, 7), [size, daily, trend]);
  const previous = useMemo(() => reportIntervals(data.previousTrend, size), [data, size]);
  const day = daily.find(row => row.from === selected) ?? daily[daily.length - 1];
  const bucket = Math.floor(daily.indexOf(day) / size);
  const group = daily.slice(bucket * size, (bucket + 1) * size);
  const saved = reports.index.byDay.get(day.from);
  const peak = current.accrual === null ? null : Math.max(...trend.map(row => row.roomAccrual!));
  const peaks = trend.filter(row => row.roomAccrual === peak);
  const close = () => open(undefined);

  // A 90-day report can contain 1,800 table cells. Build the complete print view only on demand.
  useEffect(() => {
    if (!active) return;
    const start = () => flushSync(() => setPrinting(true));
    const end = () => setPrinting(false);
    window.addEventListener("beforeprint", start);
    window.addEventListener("afterprint", end);
    return () => {
      window.removeEventListener("beforeprint", start);
      window.removeEventListener("afterprint", end);
    };
  }, [active]);

  const figures = <div className="hr-daily">
    <p>— means unavailable. Supply is measured in serviceable room-nights.</p>
    <DailyFigures days={trend} title={"Selected · " + period(data.range)} />
    <DailyFigures days={data.previousTrend} title={"Previous · " + period(data.previous)} />
  </div>;
  return <>
    <div className="hr-trends">
      <div className="hr-measures si-box" role="group" aria-label="Hotel performance">
        {measures.map(key => {
          const difference = change(key, current[key], prior[key]);
          const direction = difference?.startsWith("+") ? 1 : difference?.startsWith("−") ? -1 : 0;
          const gain = key === "refunds" ? direction < 0 : direction > 0;
          const reason = unavailable(current, key);
          return <button key={key} aria-pressed={key === metric} onClick={() => selectMetric(key)}
            title={metrics[key] + " · Previous " + (unavailable(prior, key) || display(key, prior[key]))}>
            <span>{names[key]}</span>
            <span><strong>{display(key, current[key])}</strong>
              <small data-trend={direction ? gain ? "gain" : "loss" : undefined}>
                {direction > 0 ? <ArrowUpRight size={15} /> : direction < 0 ? <ArrowDownRight size={15} /> : null}
                {reason || difference || "No comparison"}
              </small>
            </span>
            <Sparkline rows={daily} metric={key} />
          </button>;
        })}
      </div>
      <section className="si-box hr-panel" aria-label="Performance trend">
        <div className="hr-row">
          <div className="hr-total">
            <h2>{names[metric]}</h2>
            <strong>{display(metric, current[metric])}</strong>
            {unavailable(current, metric) && <p>{unavailable(current, metric)}</p>}
          </div>
          <div className="si-actions hr-screen">
            {trend.length > 7 && <div className="hr-switch" role="group" aria-label="Chart interval">
              <button aria-pressed={size === 1} onClick={() => setWeekly(false)}>Daily</button>
              <button aria-pressed={size === 7} onClick={() => setWeekly(true)}>Weekly</button>
            </div>}
            <button className="si-button hr-icon" aria-label={bars ? "Line chart" : "Bar chart"} title={bars ? "Line chart" : "Bar chart"}
              onClick={() => setBars(!bars)}>{bars ? <ChartSpline size={18} /> : <ChartNoAxesColumn size={18} />}</button>
          </div>
        </div>
        <div className="hr-legend">
          <span><i />{period(data.range)}</span>
          <button aria-pressed={compare} aria-label={"Compare with " + period(data.previous)}
            title={(compare ? "Hide" : "Show") + " previous period · " + (unavailable(prior, metric) || display(metric, prior[metric]))}
            onClick={() => setCompare(!compare)}><i />{period(data.previous)}</button>
        </div>
        <ReportChart rows={rows} prior={previous} metric={metric} size={size} bars={bars} compare={compare}
          index={bucket} choose={i => setSelected(rows[i].from)}
          trigger={trigger} details={() => open(size === 1 ? "Day details" : "Week details")} />
      </section>
    </div>
    <ReportBreakdowns data={data} applied={applied} updating={updating} printing={printing} filters={filters}
      maintenance={maintenance} accuracy={button => drill("accuracy", button)} />
    <footer className="hr-row hr-footer">
      <p>{current.closedDays} of {current.expected} nights audited · {data.zone}
        <span className="sr-only"> · {current.expected} completed {current.expected === 1 ? "day" : "days"}</span></p>
      <div className="si-actions hr-screen">
        <button className="si-button" aria-haspopup="dialog" onClick={() => open("Daily figures")}><Table2 size={16} />Daily figures</button>
        <button className="si-button" aria-haspopup="dialog" onClick={() => open("About the figures")}><CircleHelp size={16} />How it works</button>
      </div>
    </footer>
    {printing && <div className="hr-print"><p>Generated {generated(data)}</p>{figures}</div>}
    {dialog && <Modal isOpen key={dialog} title={dialog} size={dialog === "Daily figures" ? "xl" : "md"}
      returnFocusRef={dialog === "Day details" || dialog === "Week details" ? trigger : undefined}
      confirmDiscard={false} className="hr-dialog" onClose={close} description={dialog === "Day details" ? undefined
        : dialog === "Week details" ? period(rows[bucket]) : period(data.range)}
      footer={dialog === "Day details" ? <div className="btn-row">
        {size === 7 && <button className="btn btn-soft" onClick={() => open("Week details")}>Back to week</button>}
        {reports.error ? <button className="btn btn-secondary" onClick={reports.refresh}>Retry saved reports</button>
          : saved ? <button className="btn btn-primary" onClick={() => { close(); drill("operational", trigger.current, day.from); }}>View saved report</button>
          : <p>{reports.rows ? "No saved report for this day." : "Checking report history…"}</p>}
      </div> : undefined}>
      {dialog === "Week details" && <div className="modal-actions">{group.map(row =>
        <ModalAction key={row.from} title={dateLabel(row.from)} hint={names[metric] + " · " + (unavailable(row, metric) || display(metric, row[metric]))}
          onClick={() => { setSelected(row.from); open("Day details"); }} />)}</div>}
      {dialog === "Day details" && <div className="modal-stack">
        <label className="modal-field">Inspect day
          <select value={day.from} onChange={event => setSelected(event.target.value)}>
            {(size === 7 ? group : daily).map(item => <option key={item.from} value={item.from}>{dateLabel(item.from)}</option>)}
          </select>
        </label>
        <ModalRows rows={[["Night audit", day.closedDays ? "Closed" : "Missing"], ["Booked nights", fmt(day.booked)],
          ["Serviceable supply", fmt(day.capacity)], ...measures.map(key => [metrics[key], unavailable(day, key) || display(key, day[key])] as [string, string])]} />
      </div>}
      {dialog === "Daily figures" && figures}
      {dialog === "About the figures" && <div className="modal-stack">
        <ModalRows rows={[["Night audits", current.closedDays + " of " + current.expected],
          ["Previous audits", prior.closedDays + " of " + prior.expected],
          ["Recorded occupancy", current.actualDays + " of " + current.expected + " days"],
          ["Previous occupancy", prior.actualDays + " of " + prior.expected + " days"],
          ["Generated", generated(data)]]} />
        {peak !== null && peak > 0 && trend.length > 1 && <ModalAction title="Inspect peak" hint={"Highest room accrual · " + money(peak) + " on " + dateLabel(peaks[0].date, true) + (peaks.length > 1 ? " and " + (peaks.length - 1) + " more" : "")}
          onClick={() => { close(); setWeekly(false); selectMetric("accrual"); setSelected(peaks[0].date); requestAnimationFrame(() => trigger.current?.focus()); }} />}
        <p><strong>Occupancy.</strong> Booked nights divided by serviceable room-nights at close. Recorded occupancy uses observed stays. Changes are in percentage points (pp).</p>
        <p><strong>Room accrual.</strong> Frozen nightly prices. ADR divides accrual by booked nights. RevPAR divides it by serviceable supply at close.</p>
        <p><strong>Collections and refunds.</strong> Settled amounts by posting date, or local settlement date for older entries. These are separate from room accrual.</p>
        <p><strong>Comparison.</strong> Select the dashed legend to hide or show the previous period. Weeks start on the first day of each period and include any partial final week.</p>
      </div>}
    </Modal>}
  </>;
}
