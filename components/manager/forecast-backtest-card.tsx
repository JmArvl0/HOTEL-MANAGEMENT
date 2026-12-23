"use client";

import { useEffect, useState } from "react";
import { ArrowRight, ChartNoAxesCombined } from "lucide-react";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { MIN_BACKTEST_NIGHTS, type BacktestRangeKey } from "@/lib/analytics/backtest";
import type { SavedBacktest } from "@/lib/analytics/backtest-data";
import { ForecastCard, forecastPeriod } from "./forecast-workspace";
import frame from "./forecast-evaluation-panel.module.css";
import styles from "./forecast-workspace.module.css";

const RANGE_LABELS: Record<Exclude<BacktestRangeKey, "week">, string> = {
  "next-day": "Tomorrow",
  "days-2-3": "2 to 3 days ahead",
  "days-4-7": "4 to 7 days ahead",
  "days-8-30": "8 to 30 days ahead",
  "days-31-60": "31 to 60 days ahead",
  "days-61-90": "61 to 90 days ahead"
};

const points = (value: number) => {
  const rounded = Math.round(value);
  return rounded < 1 ? "less than 1 point" : `${rounded} ${rounded === 1 ? "point" : "points"}`;
};
const about = (value: number) => Math.round(value) < 1 ? points(value) : `about ${points(value)}`;
const habit = (bias: number) => Math.abs(bias) < 1
  ? "It does not lean too high or too low."
  : `It usually guesses ${about(Math.abs(bias))} too ${bias > 0 ? "high" : "low"}.`;

function useBacktest(snapshotAt: string | null) {
  const [result, setResult] = useState<{ key: string | null; backtest: SavedBacktest | null; failed: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let next = { key: snapshotAt, backtest: null as SavedBacktest | null, failed: true };
      try {
        const response = await fetchPublic("/api/analytics/backtest", { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (response.ok) next = { key: snapshotAt, backtest: body?.data?.backtest ?? null, failed: false };
      } catch { /* Shown as unavailable below. */ }
      if (!controller.signal.aborted) setResult(next);
    }
    void load();
    return () => controller.abort();
  }, [snapshotAt]);

  const loading = !result || result.key !== snapshotAt;
  return { loading, failed: !loading && result.failed, backtest: loading ? null : result.backtest };
}

/** How far past revenue forecasts were from what the hotel really earned. */
export function RevenueAccuracyCard({ days, refreshKey }: { days: number; refreshKey: string }) {
  const { loading, failed, backtest } = useBacktest(refreshKey);
  const score = backtest?.revenue?.find(entry => entry.days === days);
  return <ForecastCard title="Revenue accuracy">
    {loading ? <p className={styles.description} role="status">Checking past revenue…</p>
      : failed ? <p className={styles.description}>Revenue accuracy is unavailable right now.</p>
        : !score ? <p className={styles.description}><strong>Not enough past nights yet.</strong> HAVEN checks this again every day.</p> : <>
          <p className={styles.accuracy}>Usually off by about {Math.round(score.errorPercent)}%</p>
          <p className={styles.description}>For {days}-night forecasts. {Math.abs(score.biasPercent) < 1 ? "It does not lean too high or too low."
            : `It is usually about ${Math.round(Math.abs(score.biasPercent))}% too ${score.biasPercent > 0 ? "high" : "low"}.`}</p>
          <details className={frame.details}>
            <summary>Accuracy figures</summary>
            <dl className={styles.facts}>
              <div><dt>Past forecasts checked</dt><dd>{score.comparisons}</dd></div>
              {score.baselinePercent !== null && <div><dt>Error if the last {days} nights were repeated</dt><dd>{Math.round(score.baselinePercent)}%</dd></div>}
              {score.insideRange !== null && <div><dt>Ended inside the likely range</dt><dd>{score.insideRange}%</dd></div>}
            </dl>
            <p>Checked with today’s base rates. The periods overlap.</p>
          </details>
        </>}
  </ForecastCard>;
}

export default function ForecastBacktestCard({ snapshotAt, onOpen }: { snapshotAt: string | null; onOpen?: () => void }) {
  const { loading, failed, backtest } = useBacktest(snapshotAt);
  const week = backtest?.scores.find(score => score.key === "week");
  const withRange = backtest?.scores.filter(score => score.insideRange !== null) ?? [];
  const insideRange = withRange.length ? Math.round(withRange.reduce((sum, score) => sum + score.insideRange! * score.comparisons, 0) / withRange.reduce((sum, score) => sum + score.comparisons, 0)) : null;
  const ranges = backtest?.scores.filter(score => score.key in RANGE_LABELS) ?? [];

  return <ForecastCard title="Forecast accuracy">
    {loading ? <p className={styles.description} role="status">Checking past nights…</p>
      : failed ? <p className={styles.description}>Forecast accuracy is unavailable right now.</p>
        : !backtest || !week ? <>
          <p className={styles.description}><strong>Not enough past nights yet.</strong></p>
          <p className={styles.description}>HAVEN needs at least {MIN_BACKTEST_NIGHTS} past nights with an estimate{backtest ? `. It has ${backtest.nightsChecked} so far` : ""}. This is checked again every day.</p>
        </> : <>
          <p className={styles.accuracy}>Usually off by {about(week.meanError)}</p>
          <p className={styles.description}>For the next 7 nights, on average. One point is 1% of your rooms. {habit(week.bias)}</p>
          <details className={frame.details}>
            <summary>Accuracy figures · {backtest.nightsChecked} nights</summary>
            <p>{forecastPeriod(backtest.from, backtest.through)} · {backtest.activeRooms} active rooms</p>
            <dl className={styles.facts}>
              {ranges.map(score => <div key={score.key}><dt>{RANGE_LABELS[score.key as keyof typeof RANGE_LABELS]}</dt><dd>{points(score.meanError)}</dd></div>)}
              {week.baselineError !== null && <div><dt>7-day average error</dt><dd>{points(week.baselineError)}</dd></div>}
              {week.percentageError !== null && <div><dt>MAPE</dt><dd>{week.percentageError}%</dd></div>}
              {week.averageActual != null && <div><dt>Average occupancy</dt><dd>{week.averageActual}%</dd></div>}
              {insideRange !== null && <div><dt>Within range beyond 7 days</dt><dd>{insideRange}%</dd></div>}
            </dl>
          </details>
        </>}
    {onOpen && <button className={styles.textButton} type="button" onClick={onOpen}>
      <ChartNoAxesCombined size={15} aria-hidden="true" /> View saved comparisons <ArrowRight size={15} aria-hidden="true" />
    </button>}
  </ForecastCard>;
}
