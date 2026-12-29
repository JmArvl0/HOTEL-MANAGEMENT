import { useId, useState } from "react";
import { ChartSpline, RotateCcw } from "lucide-react";
import { HavenSelect } from "@/components/ui/haven-select";
import { formatStayDate } from "@/lib/format";
import type { ActivityCategory, ActivityData, ActivityQuery } from "@/lib/activity";

type Props = { data: ActivityData; query: ActivityQuery; update: (patch: Partial<ActivityQuery>) => void };

type Bins = ActivityData["bins"];
type Metric = ActivityCategory | "Total";
const labels = { Authentication: "Authentication", Access: "Account access", Recovery: "Recovery",
  Configuration: "Configuration", Operations: "Operations", Total: "Total activity" };
const count = (n: number) => n + (n === 1 ? " event" : " events");
const range = (bins: Bins) => bins.length === 1 ? bins[0].label : bins[0].label + " – " + bins[bins.length - 1].label;
const valueFor = (bin: Bins[number], metric: Metric) => metric === "Total" ? bin.count : bin.byCategory[metric] ?? 0;
function series<M extends Metric>(bins: Bins, metric: M, style: string = metric) {
  const values = bins.map(bin => valueFor(bin, metric));
  return { metric, values, style, total: values.reduce((n, v) => n + v, 0) };
}
type Line = ReturnType<typeof series>;

// Cubic segments stay between measured values, even next to a zero.
function curve(values: number[], top: number) {
  const step = 100 / values.length;
  const y = (i: number) => 100 - values[i] / top * 100;
  return values.map((_, i) => {
    const end = (i + .5) * step + " " + y(i);
    return i ? "C" + i * step + " " + y(i - 1) + " " + i * step + " " + y(i) + " " + end : "M" + end;
  }).join(" ");
}

export function ActivityTimeline({ data, query, update }: Props) {
  const [totalMode, setTotalMode] = useState(false);
  const [highlight, setHighlight] = useState<ActivityCategory>();
  const [hidden, setHidden] = useState<ActivityCategory[]>([]);
  const [metric, setMetric] = useState<Metric>("Total");
  const { bins, categories, rolling, comparison } = data;
  const total = series(bins, "Total");
  const breakdown = categories.map(key => series(bins, key));
  const available = breakdown.filter(line => line.total > 0);
  const shown = available.filter(line => !hidden.includes(line.metric));
  const visible = shown.length ? shown : available;
  const comparing = query.compare === "previous";
  const target = metric === "Total" || categories.includes(metric) ? metric : "Total";
  const lines = comparison ? [series(bins, target, "Total"), series(comparison, target, "Previous")] : totalMode ? [total] : visible;

  function toggleCompare() {
    if (!comparing) {
      const leading = visible.reduce<Line | undefined>((best, line) =>
        !best || line.total > best.total ? line : best, undefined);
      setMetric(totalMode ? "Total" : leading?.metric ?? "Total");
    }
    update({ compare: comparing ? "" : "previous", page: data.page, interval: query.interval });
  }
  function mode(total: boolean) {
    setTotalMode(total);
    if (comparing) toggleCompare();
  }
  return <section className="si-box ha-timeline" aria-label="Activity timeline">
    <header className="ha-row">
      <h2>{count(total.total)} <small>· {rolling ? "Every 2 hours" : "Daily"}</small></h2>
      <div className="ha-options ha-modes" role="group" aria-label="Graph view">
        <button aria-pressed={!comparing && !totalMode} onClick={() => mode(false)}>Breakdown</button>
        <button aria-pressed={!comparing && totalMode} onClick={() => mode(true)}>Total activity</button>
        <button aria-pressed={comparing} onClick={toggleCompare}><ChartSpline size={15} />Compare</button>
      </div>
    </header>
    {comparison ? <div className="ha-key" role="status">
      <HavenSelect ariaLabel="Compare metric" value={target} onChange={value => setMetric(value as Metric)}
        options={[...categories, "Total" as const].map(value => ({ value, label: labels[value] }))} />
      <span data-series="Total">{rolling ? "Last 24 hours" : range(bins)} · {count(lines[0].total)}</span>
      <span data-series="Previous">{rolling ? "Previous 24 hours" : range(comparison)} · {count(lines[1].total)}</span>
      {!rolling && data.to === data.today && <small>Both periods end at the same hotel time.</small>}
    </div> : !totalMode && total.total > 0 && <div className="ha-key" role="group" aria-label="Show or hide chart lines">
      {breakdown.map(line => {
        const key = line.metric;
        const active = visible.includes(line);
        return <button key={key} data-series={key} aria-pressed={active}
          onMouseEnter={() => setHighlight(key)} onMouseLeave={() => setHighlight(undefined)}
          onFocus={() => setHighlight(key)} onBlur={() => setHighlight(undefined)} disabled={!line.total || (active && visible.length === 1)}
          onClick={() => {
            setHighlight(undefined);
            setHidden(active ? [...hidden, key] : hidden.filter(item => item !== key));
          }}>
          {labels[key]} <b>{line.total}</b>
        </button>;
      })}
    </div>}
    {lines.some(line => line.total) ? <ActivityPlot data={data} query={query} update={update} lines={lines}
      highlight={!comparison && !totalMode && visible.some(line => line.metric === highlight) ? highlight : undefined} />
      : <p>No activity to plot for these filters.</p>}
    {query.interval && <button className="si-button ha-reset" onClick={() => update({ interval: "" })}>
      <RotateCcw size={14} />All intervals</button>}
  </section>;
}

function ActivityPlot({ data, query, update, lines, highlight }: Props & { lines: Line[]; highlight?: ActivityCategory }) {
  const descriptionId = useId();
  const [inspect, setInspect] = useState("");
  const { bins, rolling, comparison } = data;
  const max = Math.max(...lines.flatMap(line => line.values));
  const steps = Math.min(4, max);
  const top = Math.ceil(max / steps) * steps;
  const selected = bins.findIndex(bin => bin.key === query.interval);
  const hover = bins.findIndex(bin => bin.key === inspect);
  const values = bins.map((_, i) => lines.reduce((n, line) => n + (line.style === "Previous" ? 0 : line.values[i]), 0));
  const peak = values.indexOf(Math.max(...values));
  const preview = hover < 0 && selected < 0;
  const index = hover >= 0 ? hover : selected >= 0 ? selected : peak;
  const name = (bin: Bins[number]) => (rolling ? formatStayDate(bin.date) + " · " : "") + bin.label;
  const short = (bin: Bins[number]) => rolling ? bin.label.split(" – ")[0] : bin.label;
  const tickStep = Math.ceil(bins.length / 7);
  const detail = (bin: Bins[number]) => name(bin) + " · " + count(bin.count);
  const describe = (i: number) => lines.map((line, n) =>
    (n && comparison ? "Previous " + name(comparison[i]) : labels[line.metric]) + " " + line.values[i]).join(", ");
  const choose = (key: string, category = "") => update({ interval: key, category: category || query.category });
  return <>
    <div className="ha-plot" role="group" aria-label="Filter by interval" onMouseLeave={() => setInspect("")}>
      {Array.from({ length: steps + 1 }, (_, i) => <div key={i} aria-hidden="true" className="ha-grid" style={{ bottom: i * 100 / steps + "%" }}>
        <span>{i * top / steps}</span></div>)}
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
        {lines.map(line => <path key={line.style} data-series={line.style} data-muted={highlight && line.metric !== highlight} d={curve(line.values, top)} />)}
      </svg>
      {bins.map((bin, i) => <button key={bin.key} aria-pressed={selected === i} aria-label={detail(bin)}
        aria-describedby={descriptionId + i} data-reading={i === index} tabIndex={i === index ? 0 : -1}
        onMouseEnter={() => setInspect(bin.key)} onFocus={() => setInspect(bin.key)} onBlur={() => setInspect("")}
        onClick={event => {
          const marker = (event.target as HTMLElement).dataset.metric;
          choose(selected === i && (!marker || query.category === marker) ? "" : bin.key, marker);
        }}
        onKeyDown={event => {
          const next = event.key === "Home" ? 0 : event.key === "End" ? bins.length - 1 :
            event.key === "ArrowRight" ? i + 1 : event.key === "ArrowLeft" ? i - 1 : null;
          if (next === null) return;
          event.preventDefault();
          event.currentTarget.parentElement?.querySelectorAll("button")[next]?.focus();
        }}>
        <span hidden id={descriptionId + i}>{describe(i)}</span>
        {lines.map(line => <i key={line.style} data-series={line.style}
          data-muted={highlight && line.metric !== highlight}
          data-metric={line.metric === "Total" || line.style === "Previous" ||
            lines.some(other => other !== line && line.values[i] === other.values[i]) ? undefined : line.metric}
          style={{ bottom: line.values[i] / top * 100 + "%" }} />)}
      </button>)}
    </div>
    <div className="ha-axis" aria-hidden>
      {bins.map((bin, i) => i % tickStep === 0 &&
        <span key={bin.key} style={{ left: "clamp(26px, " + (i + .5) * 100 / bins.length + "%, 100% - 26px)" }}>{short(bin)}</span>)}
    </div>
    <div className="ha-readout" role="group" aria-label="Interval details">
        <strong>{preview && values[peak] > 0 && "Peak · "}{name(bins[index])}</strong>
        {lines.map((line, n) => {
          const value = <>{n && comparison ? "Previous " + name(comparison[index]) : labels[line.metric]} <b>{line.values[index]}</b></>;
          return line.metric === "Total" || line.style === "Previous" || selected !== index || query.category
            ? <span key={line.style} data-series={line.style}>{value}</span>
            : <button key={line.style} data-series={line.style} onClick={() => choose(bins[index].key, line.metric)}>{value}</button>;
        })}
        {bins.length > 1 && <HavenSelect className="ha-interval" ariaLabel="Choose interval" value={query.interval}
          onChange={value => { setInspect(""); choose(value); }}
          options={[{ value: "", label: rolling ? "All intervals" : "All dates" },
            ...bins.map(bin => ({ value: bin.key, label: detail(bin) }))]} />}
    </div>
  </>;
}
