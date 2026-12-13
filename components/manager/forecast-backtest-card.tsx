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

export default function ForecastBacktestCard({ snapshotAt, onOpen }: { snapshotAt: string | null; onOpen?: () => void }) {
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
  const backtest = loading ? null : result.backtest;
  const week = backtest?.scores.find(score => score.key === "week");
  const withRange = backtest?.scores.filter(score => score.insideRange !== null) ?? [];
  const insideRange = withRange.length ? Math.round(withRange.reduce((sum, score) => sum + score.insideRange! * score.comparisons, 0) / withRange.reduce((sum, score) => sum + score.comparisons, 0)) : null;
  const ranges = backtest?.scores.filter(score => score.key in RANGE_LABELS) ?? [];

  return <ForecastCard title="Forecast accuracy">
    {loading ? <p className={styles.description} role="status">Checking past nights…</p>
      : result.failed ? <p className={styles.description}>Forecast accuracy is unavailable right now.</p>
        : !backtest || !week ? <>
          <p className={styles.description}><strong>Not enough past nights yet.</strong></p>
          <p className={styles.description}>HAVEN needs at least {MIN_BACKTEST_NIGHTS} past nights with an estimate{backtest ? `. It has ${backtest.nightsChecked} so far` : ""}. This is checked again every day.</p>
        </> : <>
          <p className={styles.accuracy}>Usually off by {about(week.meanError)}</p>
          <p className={styles.description}>For the next 7 nights, on average. One point is 1% of your rooms. {habit(week.bias)}</p>
          <dl className={styles.facts}>
            {ranges.map(score => <div key={score.key}><dt>{RANGE_LABELS[score.key as keyof typeof RANGE_LABELS]}</dt><dd>{points(score.meanError)}</dd></div>)}
          </dl>
          <details className={frame.details}>
            <summary>How this was checked</summary>
            <p>HAVEN ran its forecast again for {backtest.nightsChecked} past nights ({forecastPeriod(backtest.from, backtest.through)}), using only the bookings known at that time. It then compared each estimate with the rooms actually occupied.</p>
            {week.baselineError !== null && <p>Simply repeating the average of the last 7 nights would be off by {about(week.baselineError)}.</p>}
            {week.percentageError !== null && <p>Average percentage error (MAPE): {week.percentageError}%. Average occupancy on those nights: {week.averageActual}%.</p>}
            {insideRange !== null && <p>Beyond 7 days, {insideRange}% of estimates had the real occupancy inside the likely range.</p>}
            <p>Uses today’s number of rooms ({backtest.activeRooms}) and each booking’s latest dates.</p>
          </details>
        </>}
    {onOpen && <button className={styles.textButton} type="button" onClick={onOpen}>
      <ChartNoAxesCombined size={15} aria-hidden="true" /> View saved comparisons <ArrowRight size={15} aria-hidden="true" />
    </button>}
  </ForecastCard>;
}
