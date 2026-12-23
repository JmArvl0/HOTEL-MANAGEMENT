import type { ArrivalSummary } from "@/lib/analytics/arrivals";
import type { OutlookDay } from "@/lib/analytics/long-range";
import { ForecastCard, forecastDay } from "./forecast-workspace";
import frame from "./forecast-evaluation-panel.module.css";
import styles from "./forecast-workspace.module.css";

const share = (value: number | null) => value === null ? "Not enough history" : `${value}%`;

/** Hotel-wide numbers only. Nothing here says who may cancel. */
export default function ForecastArrivalsCard({ day, summary, loading }: { day?: OutlookDay; summary: ArrivalSummary | null; loading: boolean }) {
  const estimate = day?.arrivals;
  const learned = summary?.ranges.some(range => range.weekday !== null || range.weekend !== null) ?? false;
  const ended = summary ? summary.cancelled + summary.noShow : 0;
  // Only a note. HAVEN never sells more rooms than the hotel has.
  const mayOpen = day && estimate && day.knownOccupied >= day.serviceableRooms ? day.serviceableRooms - estimate.expected : 0;
  return <ForecastCard title="Cancellations and no-shows">
    {loading && !summary ? <p className={styles.description} role="status">Checking past bookings…</p> : <>
      {day && (estimate ? <>
        <p className={styles.accuracy}>Booked {estimate.booked}, expected to arrive about {estimate.expected}</p>
        <p className={styles.description}>{forecastDay(day.date)}.{estimate.low !== estimate.high && ` Likely between ${estimate.low} and ${estimate.high} rooms.`}</p>
      </> : <p className={styles.description}>{learned && day.knownOccupied === 0
        ? `No bookings yet for ${forecastDay(day.date)}.`
        : <><strong>Not enough history.</strong> The forecast is not adjusted for cancellations on {forecastDay(day.date)}.</>}</p>)}
      {mayOpen > 0 && <p className={styles.description}>This night is full, but about {mayOpen} {mayOpen === 1 ? "room" : "rooms"} may open up. HAVEN does not overbook.</p>}
      {summary && summary.bookings > 0 && learned && <details className={frame.details}>
        <summary>Usual rates</summary>
        <p>Of {summary.bookings} confirmed bookings due in the past 12 weeks, {summary.cancelled} were cancelled and {summary.noShow} did not arrive ({Math.round(ended / summary.bookings * 100)}% together).</p>
        <p>Booked rooms that did not stay, by how far ahead you look:</p>
        <div className={styles.table} tabIndex={0} role="region" aria-label="Cancellation and no-show rates">
          <table>
            <thead><tr><th scope="col">Distance</th><th scope="col">Sun–Thu</th><th scope="col">Fri–Sat</th></tr></thead>
            <tbody>{summary.ranges.map(range => <tr key={range.label}><th scope="row">{range.label}</th><td>{share(range.weekday)}</td><td>{share(range.weekend)}</td></tr>)}</tbody>
          </table>
        </div>
        <p>These are totals for the whole hotel. HAVEN does not rate or flag any guest.</p>
      </details>}
    </>}
  </ForecastCard>;
}
