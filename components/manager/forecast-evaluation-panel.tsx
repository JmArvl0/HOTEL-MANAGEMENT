"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { ArrowRight, ChartNoAxesCombined, ChevronLeft, ChevronRight, Download, RotateCcw, Table2 } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { BASELINE_VERSION, MIN_MATCHED_PAIRS, scoreForecasts, type EvaluationMetric, type EvaluationRow } from "@/lib/analytics/evaluation";
import { FORECAST_LEADS } from "@/lib/analytics/occupancy";
import { shiftDate } from "@/lib/analytics/types";
import { Modal, ModalCloseButton } from "@/components/ui/Modal";
import { ForecastCard } from "./forecast-workspace";
import styles from "./forecast-evaluation-panel.module.css";
import workspace from "./forecast-workspace.module.css";

type Evidence = { from: string; through: string; databaseMode: string; rows: EvaluationRow[] };

const METRICS = {
  occupancy: { label: "Occupancy", horizon: "1 day ahead", inputs: "historical nights" },
  housekeeping: { label: "Housekeeping hours", horizon: "1 day ahead", inputs: "timed tasks" },
  inventory: { label: "Inventory usage", horizon: "3 full days", inputs: "consumption days" }
} satisfies Record<EvaluationMetric, { label: string; horizon: string; inputs: string }>;

const SERIES = [
  { key: "actual", label: "Actual", dash: undefined },
  { key: "predicted", label: "HAVEN forecast", dash: "7 4" },
  { key: "baseline", label: "7-day average", dash: "2 4" }
] as const;
const number = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 2 });
const dayLabel = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
const stamp = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });
const fmtDay = (value: string) => dayLabel.format(new Date(`${value}T00:00:00Z`));
const fmt = (value: number | null, unit = "") => value === null ? "—" : `${number.format(value)}${unit === "%" || !unit ? unit : ` ${unit}`}`;
const itemKey = (row: EvaluationRow) => JSON.stringify([row.itemId, row.unit]);

function exportEvidence(rows: EvaluationRow[], metric: EvaluationMetric, range: Evidence) {
  const quote = (cell: string | number | null) => {
    const value = String(cell ?? "");
    const safe = typeof cell === "string" && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const records = rows.map(row => [
    metric, row.itemName, row.itemId, row.unit, row.issuedOn, row.generatedAt, row.runId, row.id, row.windowStart, row.targetDate, row.leadDays,
    row.actualSnapshotAt, row.modelVersion, BASELINE_VERSION, row.actual, row.predicted, row.baseline,
    row.actual == null || row.predicted == null ? null : Math.abs(row.predicted - row.actual), row.exclusion ? null : Math.abs(row.baseline! - row.actual!),
    row.historicalObservations, row.dataQuality, row.exclusion
  ]);
  const columns = ["Metric", "Item", "Item ID", "Unit", "Issued hotel date", "Generated timestamp", "Run ID", "Prediction ID", "Target start", "Target end (inclusive)", "Days ahead",
    "Latest actual snapshot timestamp", "Model version", "Baseline version", "Actual", "Predicted", "Baseline", "Model absolute error", "Baseline absolute error",
    "Historical observations", "Data quality", "Excluded because"];
  const csv = [columns, ...records].map(record => record.map(quote).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `haven-forecast-${metric}-${range.from}-${range.through}.csv`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function useForecastEvidence(metric: EvaluationMetric, rangeQuery: string, snapshotAt: string | null, retry = 0) {
  const [result, setResult] = useState<{ key: string; data: Evidence | null } | null>(null);
  const requestKey = `${metric}:${rangeQuery}:${snapshotAt}:${retry}`;
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetchPublic(`/api/analytics/evaluation?metric=${metric}&${rangeQuery}`, { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        const data: Evidence | null = response.ok ? body?.data ?? null : null;
        // Demo has no saved runs. Never score illustrative values as measured model performance.
        if (!controller.signal.aborted) setResult({
          key: requestKey, data: data?.databaseMode === "demo" ? { ...data, rows: [] } : data
        });
      } catch {
        if (!controller.signal.aborted) setResult({ key: requestKey, data: null });
      }
    }
    void load();
    return () => controller.abort();
  }, [metric, rangeQuery, requestKey]);

  const loading = result?.key !== requestKey;
  return { data: loading ? null : result.data, loading };
}

export function ForecastAccuracyPreview({ metric, description, snapshotAt, inventory, onOpen, title = "Forecast Accuracy" }: {
  metric: EvaluationMetric; description: string; snapshotAt: string | null; inventory?: { itemId: string; unit: string }; onOpen: () => void; title?: string;
}) {
  const { data, loading } = useForecastEvidence(metric, "days=30", snapshotAt);
  const selectedRows = data?.rows.filter(row => (row.leadDays ?? 1) === (metric === "inventory" ? 3 : 1) && (!inventory || (row.itemId === inventory.itemId && row.unit === inventory.unit))) ?? [];
  const modelVersion = selectedRows.at(-1)?.modelVersion;
  const rows = selectedRows.filter(row => row.modelVersion === modelVersion);
  const scores = scoreForecasts(rows);
  const errorUnit = metric === "occupancy" ? "pp" : rows[0]?.unit ?? "";
  return <ForecastCard title={title} description={description}>
    {loading ? <p className={workspace.description}>Loading saved comparisons…</p> : !data
      ? <p className={workspace.description}>Saved comparisons are unavailable.</p>
      : data.databaseMode === "demo" ? <p className={workspace.description}>No saved forecast comparisons in this demo.</p>
      : <>{!modelVersion && <p className={workspace.description}>No saved model results in this period.</p>}<dl className={workspace.facts}>
          <div><dt>Matched in the last 30 days</dt><dd>{scores.observations}</dd></div>
          {scores.observations >= MIN_MATCHED_PAIRS ? <>
            <div><dt>HAVEN average error</dt><dd>{fmt(scores.meanError, errorUnit)}</dd></div>
            <div><dt>7-day average error</dt><dd>{fmt(scores.baselineError, errorUnit)}</dd></div>
          </> : <><div><dt>Matches needed for scoring</dt><dd>{MIN_MATCHED_PAIRS}</dd></div>
            {scores.modelMeanError !== null && <div><dt>HAVEN error · {scores.modelObservations} results</dt><dd>{fmt(scores.modelMeanError, errorUnit)}</dd></div>}</>}
        </dl></>}
    <button className={workspace.textButton} type="button" onClick={onOpen}>
      <ChartNoAxesCombined size={15} aria-hidden="true" /> View saved comparisons <ArrowRight size={15} aria-hidden="true" />
    </button>
  </ForecastCard>;
}

function EvidenceRecords({ command, count, children }: { command: boolean; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!command) return <details className={styles.details}>
    <summary>Forecast records <span>{count}</span></summary>{children}
  </details>;
  return <>
    <button type="button" className="btn btn-soft" onClick={() => setOpen(true)} aria-haspopup="dialog">
      <Table2 size={16} aria-hidden />View daily evidence
    </button>
    {open && <Modal isOpen title="Daily evidence" onClose={() => setOpen(false)} size="xl" footer={<ModalCloseButton>Done</ModalCloseButton>}>
      <div className={styles.evidence}>{children}</div>
    </Modal>}
  </>;
}

export default function ForecastEvaluationPanel({ snapshotAt, reportRange, initialMetric = "occupancy", initialItem, action, command = false }: {
  command?: boolean;
  action?: ReactNode;
  snapshotAt: string | null; reportRange?: { from: string; through: string }; initialMetric?: EvaluationMetric; initialItem?: string;
}) {
  const filterId = useId();
  const [selectedDay, selectDay] = useState("");
  const [metric, setMetric] = useState<EvaluationMetric>(initialMetric);
  const [lead, setLead] = useState<number>(1);
  const [period, setPeriod] = useState("30");
  const [item, setItem] = useState("");
  const [model, setModel] = useState("");
  const [retry, setRetry] = useState(0);
  const rangeQuery = reportRange ? `from=${reportRange.from}&through=${reportRange.through}` : `days=${period}`;
  const { data, loading } = useForecastEvidence(metric, rangeQuery, snapshotAt, retry);
  const currentMetric = METRICS[metric];
  const items = new Map(data?.rows.filter(row => row.itemId).map(row => [itemKey(row), `${row.itemName} (${row.unit})`]));
  const itemOptions = [...items].sort(([, a], [, b]) => a.localeCompare(b));
  const preferredItem = initialItem && data?.rows.find(row => row.itemId === initialItem);
  const activeItem = items.has(item) ? item : preferredItem ? itemKey(preferredItem) : itemOptions[0]?.[0] ?? "";
  const leadRows = data?.rows.filter(row => (row.leadDays ?? (metric === "inventory" ? 3 : 1)) === (metric === "inventory" ? 3 : lead)) ?? [];
  const itemRows = leadRows.filter(row => metric !== "inventory" || itemKey(row) === activeItem);
  const models = [...new Set([...itemRows].reverse().map(row => row.modelVersion))];
  const activeModel = models.includes(model) ? model : models[0] ?? "";
  const rows = itemRows.filter(row => row.modelVersion === activeModel);
  const scores = scoreForecasts(rows);
  const unit = rows[0]?.unit ?? "";
  const latestActual = rows.reduce<string | null>((latest, row) =>
    row.actualSnapshotAt && (!latest || row.actualSnapshotAt > latest) ? row.actualSnapshotAt : latest, null);
  const excluded = rows.filter(row => row.exclusion !== null);
  const errorUnit = metric === "occupancy" ? "pp" : unit;
  const errorDifference = scores.baselineError !== null && scores.meanError !== null ? scores.baselineError - scores.meanError : null;
  const enoughEvidence = scores.observations >= MIN_MATCHED_PAIRS;
  const closer = errorDifference !== null && Math.abs(errorDifference) >= 0.005
    ? errorDifference > 0 ? "HAVEN’s forecast was closer." : "The 7-day average was closer."
    : "Both forecasts had about the same error.";
  const chartRows: { targetDate: string; actual?: number | null; predicted?: number | null; baseline?: number | null }[] = [];
  if (rows.length) {
    const byDay = new Map(rows.map(row => [row.targetDate, row]));
    for (let day = rows[0].targetDate; day <= rows[rows.length - 1].targetDate; day = shiftDate(day, 1)) {
      chartRows.push(byDay.get(day) ?? { targetDate: day });
    }
  }

  const standalone = command || !!reportRange;
  const selected = rows.find(row => row.targetDate === selectedDay) ?? rows.at(-1);
  const dayIndex = selected ? rows.indexOf(selected) : -1;
  return (
    <article className={`${styles.panel} insights-tabpanel`} data-command={command || undefined}
      role={standalone ? "region" : "tabpanel"} id="forecast-panel-evaluation"
      aria-label={standalone ? "Forecast Accuracy" : undefined} aria-labelledby={standalone ? undefined : "forecast-tab-evaluation"} tabIndex={0}>
      <header className={styles.header}>
        <h3>Forecast Accuracy</h3>
        {action}
        <button type="button" className="btn btn-soft" disabled={!rows.length} onClick={() => data && exportEvidence(rows, metric, data)}><Download size={16} aria-hidden="true" /> Export CSV</button>
      </header>

      <div className={styles.filters}>
        <div className={styles.field}><label htmlFor={`${filterId}-metric`}>Forecast</label><select id={`${filterId}-metric`} value={metric} onChange={event => { setMetric(event.target.value as EvaluationMetric); setModel(""); setLead(1); }}>
          {Object.entries(METRICS).map(([key, entry]) => <option key={key} value={key}>{entry.label}</option>)}
        </select></div>
        {metric !== "inventory" && <div className={styles.field}><label htmlFor={`${filterId}-lead`}>Forecast lead time</label>
          <select id={`${filterId}-lead`} value={lead} onChange={event => { setLead(Number(event.target.value)); setModel(""); }}>
            {FORECAST_LEADS.map(days => <option key={days} value={days}>{days} {days === 1 ? "day" : "days"} ahead</option>)}
          </select></div>}
        {!reportRange && <div className={styles.field}><label htmlFor={`${filterId}-dates`}>Target dates</label><select id={`${filterId}-dates`} value={period} onChange={event => setPeriod(event.target.value)}>
          <option value="14">Last 14 closed days</option><option value="30">Last 30 closed days</option><option value="90">Last 90 closed days</option>
        </select></div>}
        {metric === "inventory" && <div className={styles.field}><label htmlFor={`${filterId}-item`}>Inventory item</label><select id={`${filterId}-item`} value={activeItem} disabled={!items.size} onChange={event => { setItem(event.target.value); setModel(""); }}>
          {!items.size && <option value="">No items in this period</option>}
          {itemOptions.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></div>}
        {models.length > 1 && <div className={styles.field}><label htmlFor={`${filterId}-model`}>Model version</label><select id={`${filterId}-model`} value={activeModel} onChange={event => setModel(event.target.value)}>
          {models.map(version => <option key={version} value={version}>{version}</option>)}
        </select></div>}
      </div>

      {loading ? <div className={styles.empty} role="status">Loading forecast evidence…</div> : !data ? (
        <div className={styles.empty} role="alert"><strong>Forecast evidence couldn’t load</strong><button type="button" className="btn btn-soft" onClick={() => setRetry(retry + 1)}><RotateCcw size={16} aria-hidden="true" /> Try again</button></div>
      ) : !rows.length ? (
        <div className={styles.empty} role="status">
          <strong>{data.databaseMode === "demo" ? "No saved comparisons in this demo" : "No saved forecasts for this selection"}</strong>
          <p>{data.databaseMode === "demo" ? "The sample has no saved forecast batches or timestamped actuals. Accuracy and 7-day baseline errors can’t be measured." : "Daily snapshots build the comparison as target dates close. Choose a wider period or check back after a forecast has elapsed."}</p>
        </div>
      ) : <>
        <div className={command ? styles.comparison : undefined}>
        <div className={command ? styles.verdict : undefined}>
        <p className={styles.scope}>{fmtDay(data.from)}–{fmtDay(data.through)} · {metric === "inventory" ? currentMetric.horizon : `${lead} ${lead === 1 ? "day" : "days"} ahead`} · Manila time · {activeModel}</p>
        <div className={styles.answer} role="status">
          <strong>{enoughEvidence ? closer : "Still collecting comparable results"}</strong>
          <p>{command ? `${scores.observations} matched results from ${rows.length} forecasts.` :
            `${scores.modelObservations} of ${rows.length} saved forecasts have an actual and an estimate. ${scores.observations} also have the baseline.`}</p>
          <p>{enoughEvidence
            ? "A smaller average error means a closer forecast."
            : `A head-to-head score requires at least ${MIN_MATCHED_PAIRS} matched forecasts.`}</p>
        </div>
        {excluded.length > 0 && <p className={styles.note}>{["Forecast unavailable", "Actual unavailable", "Baseline unavailable"].map(reason =>
          [reason, excluded.filter(row => row.exclusion === reason).length] as const).filter(([, count]) => count > 0)
          .map(([reason, count]) => `${count} ${reason.toLowerCase()}`).join(" · ")}</p>}
        {!enoughEvidence && scores.modelMeanError !== null && <p className={styles.note}>HAVEN’s average error was {fmt(scores.modelMeanError, errorUnit)} across {scores.modelObservations} results with a recorded actual.</p>}
        {enoughEvidence && <>
          <dl className={`${styles.scorecard} ${styles.errorScores}`} aria-label="Forecast accuracy summary">
            <div><dt>HAVEN was off by</dt><dd>{fmt(scores.meanError, errorUnit)}</dd></div>
            <div><dt>7-day average was off by</dt><dd>{fmt(scores.baselineError, errorUnit)}</dd></div>
          </dl>
          <p className={styles.note}>Average difference from what happened{metric === "occupancy" ? " · pp means percentage points" : ""}.</p>
        </>}

        </div>
        <figure className={styles.figure} aria-label={`${currentMetric.label}, actual vs predicted vs baseline`}>
          <figcaption><strong>{command ? "Actual vs forecast" : "What happened compared with the forecasts"}</strong><span>{metric === "inventory" ? `${unit} per three-day window` : unit === "%" ? "Occupancy (%)" : "Measured labor hours"}</span></figcaption>
          <ul className={styles.legend} aria-label="Chart series">
            {SERIES.map(series => <li key={series.key}><i data-series={series.key} aria-hidden="true" />{series.label}</li>)}
          </ul>
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartRows} margin={{ top: 10, right: 12, left: 0, bottom: 0 }} accessibilityLayer>
                <CartesianGrid vertical={false} stroke="var(--fe-line)" />
                {command && selected && <ReferenceLine x={selected.targetDate} stroke="var(--fe-muted)" strokeDasharray="3 4" />}
                <XAxis dataKey="targetDate" tickFormatter={fmtDay} minTickGap={35} tick={{ fill: "var(--fe-muted)", fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fill: "var(--fe-muted)", fontSize: 12 }} tickLine={false} axisLine={false} width={38} domain={metric === "occupancy" ? [0, 100] : [0, "auto"]} />
                <Tooltip labelFormatter={fmtDay} formatter={(value: number) => fmt(value, unit)} contentStyle={{ background: "var(--fe-surface)", borderColor: "var(--fe-line)", color: "var(--fe-ink)" }} />
                {SERIES.map(series => <Line key={series.key} dataKey={series.key} name={series.label} stroke={`var(--fe-${series.key})`} strokeDasharray={series.dash}
                  strokeWidth={2} dot={rows.filter(row => row[series.key] !== null).length <= 2 ? { r: 4 } : false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {command && selected && <div className={styles.day}>
            <div className={styles.dayControls}>
              <button type="button" className="btn btn-soft" disabled={dayIndex === 0} aria-label="Previous date" onClick={() => selectDay(rows[dayIndex - 1].targetDate)}><ChevronLeft size={17} aria-hidden /></button>
              <b>{metric === "inventory" && `${fmtDay(selected.windowStart)} – `}{fmtDay(selected.targetDate)}</b>
              <button type="button" className="btn btn-soft" disabled={dayIndex === rows.length - 1} aria-label="Next date" onClick={() => selectDay(rows[dayIndex + 1].targetDate)}><ChevronRight size={17} aria-hidden /></button>
            </div>
            <dl aria-live="polite" aria-atomic="true">
              {SERIES.map(series => <div key={series.key}><dt>{series.label}</dt><dd>{fmt(selected[series.key], unit)}</dd></div>)}
            </dl>
          </div>}
        </figure>
        </div>

        <EvidenceRecords command={command} count={rows.length}>
          <p className={styles.note}>Last saved forecast batch {snapshotAt ? stamp.format(new Date(snapshotAt)) : "unavailable"} · Latest matched actual {latestActual ? stamp.format(new Date(latestActual)) : "unavailable"} · Manila time</p>
          {enoughEvidence && <p className={styles.scope}>MAPE {fmt(scores.percentageError, "%")} · {scores.percentageObservations} nonzero results · {scores.zeroActuals} zero results</p>}
          <div className={styles.tableScroll} tabIndex={0} role="region" aria-label="Forecast comparison records">
            <table>
              <thead><tr><th scope="col">Forecast for</th><th scope="col">Generated</th><th scope="col">Actual</th><th scope="col">HAVEN forecast</th><th scope="col">7-day average</th><th scope="col">History</th><th scope="col">Data quality</th><th scope="col">Included in accuracy</th></tr></thead>
              <tbody>{[...rows].reverse().map(row => <tr key={row.id}>
                <th scope="row">{metric === "inventory" && `${fmtDay(row.windowStart)}–`}{fmtDay(row.targetDate)}</th>
                <td>{stamp.format(new Date(row.generatedAt))}</td><td>{fmt(row.actual, unit)}</td><td>{fmt(row.predicted, unit)}</td><td>{fmt(row.baseline, unit)}</td>
                <td>{row.historicalObservations} {currentMetric.inputs}</td><td className={styles.quality}>{row.dataQuality}</td><td>{row.exclusion ?? "Yes"}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </EvidenceRecords>
      </>}
    </article>
  );
}
