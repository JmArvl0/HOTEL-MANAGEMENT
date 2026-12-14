"use client";

import { useEffect, useState } from "react";
import { BedDouble, ChartNoAxesCombined, Target, WalletCards } from "lucide-react";
import { HavenSkeletonCard } from "@/components/ui/haven-data-controls";
import type { RevenueOutlook } from "@/lib/analytics/revenue-data";
import { fetchPublic, readResponse } from "@/lib/client-errors";
import { ForecastCard, forecastDay, ForecastHeader, ForecastLegend, ForecastMetrics, forecastPeriod, ForecastTimeline } from "./forecast-workspace";
import frame from "./forecast-evaluation-panel.module.css";
import styles from "./forecast-workspace.module.css";

const whole = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", notation: "compact", maximumFractionDigits: 1 });
const peso = (value: number | null | undefined) => value == null ? "—" : whole.format(value);
const shortPeso = (value: number) => compact.format(value);

export default function RevenueForecastPanel({ refreshKey, animated }: { refreshKey: string; animated: boolean }) {
  const [days, setDays] = useState(30);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: RevenueOutlook | null; failed: boolean } | null>(null);
  const key = `${refreshKey}:${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let next = { key, data: null as RevenueOutlook | null, failed: true };
      try {
        const response = await fetchPublic("/api/analytics/revenue", { cache: "no-store", signal: controller.signal });
        const body = await readResponse(response);
        if (response.ok) next = { key, data: body?.data ?? null, failed: false };
      } catch { /* Shown as unavailable below. */ }
      if (!controller.signal.aborted) setResult(next);
    }
    void load();
    return () => controller.abort();
  }, [key]);

  if (!result || result.key !== key) return <div role="status" aria-label="Working out room revenue"><HavenSkeletonCard hasHeader /></div>;
  const data = result.data;
  const period = data?.periods.find(entry => entry.days === days) ?? data?.periods[0];
  const header = <ForecastHeader view="revenue" title="Revenue Forecast" description="See what is already booked and what rooms could still earn."
    period={forecastPeriod(period?.from, period?.through)} />;
  if (!data || !period) return <>{header}<ForecastCard title={result.failed ? "Revenue forecast unavailable" : "No revenue to show"}>
    <p className={styles.description}>{result.failed ? "Please try again in a moment." : "This needs the hotel’s own bookings."}</p>
    {result.failed && <button type="button" className="btn btn-soft" onClick={() => setAttempt(current => current + 1)}>Try again</button>}
  </ForecastCard></>;

  const { booked, expected } = period;
  const nights = data.nights.slice(0, period.days);
  const estimated = nights.filter(night => night.estimate).length;
  return <>
    {header}
    <div className={styles.horizons} role="group" aria-label="How far ahead to look">
      {data.periods.map(entry => <button key={entry.days} type="button" aria-pressed={entry.days === period.days} onClick={() => setDays(entry.days)}>{entry.days} days</button>)}
    </div>
    <ForecastMetrics metrics={[
      { label: "Already booked", value: peso(booked.revenue), detail: `${booked.rooms} room ${booked.rooms === 1 ? "night" : "nights"}`, icon: WalletCards },
      { label: "Expected revenue", value: peso(expected?.revenue), detail: expected ? `Likely ${shortPeso(expected.low)}–${shortPeso(expected.high)}` : "Not enough history", icon: Target },
      { label: "Price per sold room", value: peso(expected ? expected.adr : booked.adr), detail: expected ? "ADR, expected" : "ADR, already booked", icon: BedDouble },
      { label: "Revenue per room", value: peso(expected ? expected.revpar : booked.revpar), detail: expected ? "RevPAR, expected" : "RevPAR, already booked", icon: ChartNoAxesCombined }
    ]} />
    <div className={styles.split}>
      <ForecastCard title={`Room revenue for the next ${period.days} nights`} description="Prices include VAT and service charge. Room charges only.">
        <ForecastTimeline today={data.today} unit="PHP" format={peso} formatAxis={shortPeso} expectedLabel="Expected revenue" actualLabel="Recorded" animated={animated}
          data={nights.map(night => ({
            date: night.date, booked: night.bookedRevenue, expected: night.estimate?.revenue,
            range: night.estimate ? [night.estimate.low, night.estimate.high] as const : undefined
          }))} />
        <ForecastLegend items={[
          { label: "Already booked", series: "booked" },
          ...(estimated ? [{ label: "Expected revenue", series: "expected" as const }, { label: "Likely range", series: "range" as const }] : [])
        ]} />
        <details className={frame.details}>
          <summary>Nightly figures</summary>
          <div className={styles.table} tabIndex={0} role="region" aria-label="Nightly revenue figures">
            <table>
              <thead><tr><th scope="col">Night</th><th scope="col">Booked rooms</th><th scope="col">Already booked</th><th scope="col">Expected rooms</th><th scope="col">Expected revenue</th><th scope="col">Likely range</th></tr></thead>
              <tbody>{nights.map(night => <tr key={night.date}>
                <th scope="row">{forecastDay(night.date)}</th><td>{night.bookedRooms}</td><td>{peso(night.bookedRevenue)}</td>
                <td>{night.estimate?.rooms ?? "—"}</td><td>{peso(night.estimate?.revenue)}</td>
                <td>{night.estimate ? `${peso(night.estimate.low)}–${peso(night.estimate.high)}` : "—"}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </ForecastCard>
      <div className={styles.rail}>
        <ForecastCard title="In short" emphasis>
          <h4>{peso(booked.revenue)} is already booked for the next {period.days} nights.</h4>
          {expected ? <p>HAVEN expects about {peso(expected.revenue)} in total, likely between {peso(expected.low)} and {peso(expected.high)}.</p>
            : <p><strong>Not enough history.</strong> HAVEN can estimate {estimated} of these {period.days} nights, so it shows bookings only.</p>}
          <dl className={styles.facts}>
            {expected && <div><dt>Expected room nights</dt><dd>{expected.rooms}</dd></div>}
            <div><dt>ADR already booked</dt><dd>{peso(booked.adr)}</dd></div>
            <div><dt>RevPAR already booked</dt><dd>{peso(booked.revpar)}</dd></div>
          </dl>
        </ForecastCard>
        <ForecastCard title="Compare periods">
          <div className={styles.table} tabIndex={0} role="region" aria-label="Revenue by period">
            <table>
              <thead><tr><th scope="col">Next</th><th scope="col">Booked</th><th scope="col">Expected</th></tr></thead>
              <tbody>{data.periods.map(entry => <tr key={entry.days}><th scope="row">{entry.days} nights</th><td>{peso(entry.booked.revenue)}</td><td>{peso(entry.expected?.revenue)}</td></tr>)}</tbody>
            </table>
          </div>
        </ForecastCard>
      </div>
    </div>
    <details className={frame.details}>
      <summary>How HAVEN estimates revenue</summary>
      <p>Booked rooms use the price agreed with each guest, less the share that usually cancels or does not arrive. Rooms still expected to sell use the average of today’s room rates for that night.</p>
      <p>The likely range adds up each night’s low and high, so it is wide on purpose. Extra charges, refunds and kept deposits are not included. ADR is room revenue divided by rooms sold. RevPAR is room revenue divided by all rooms that can be sold.</p>
      {data.withoutNightlyPrice > 0 && <p>{data.withoutNightlyPrice} {data.withoutNightlyPrice === 1 ? "booking has" : "bookings have"} no saved nightly price, so the stay total was divided by its nights.</p>}
    </details>
  </>;
}
