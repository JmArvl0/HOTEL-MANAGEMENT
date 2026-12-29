import { useState, type ReactNode } from "react";
import { CalendarRange, MessageSquareQuote, Star } from "lucide-react";
import type { CleaningCover, CleaningDay, ManagerOutlook, OutlookNight } from "@/lib/manager-outlook";
import styles from "./manager-outlook-panel.module.css";

const weekday = new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" });
const longDay = (iso: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso));
const stamp = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" });
const hours = (value: number) => Number(value.toFixed(1)) + " h";
const cover: Record<CleaningCover, string> = {
  covered: "Covered", tight: "Tight", short: "Short", no_staff: "No shifts", unknown: "Hours unknown", quiet: "No cleaning",
};
function coverage(day: CleaningDay) {
  return day.cover === "short" && day.hours != null ? "Short by " + hours(day.hours - day.staffHours) : cover[day.cover];
}
const booked = (night: OutlookNight) => night.rooms ? night.bookedPct + "%" : "No active rooms";
const expected = (night: OutlookNight) => night.predictedPct == null || !night.rooms ? "Unavailable" : night.predictedPct + "%";

// Every point sits over its own date control. Break the line at unavailable estimates.
function Trend({ nights, selected, select }: { nights: OutlookNight[]; selected: OutlookNight; select: (date: string) => void }) {
  const series: ("bookedPct" | "predictedPct")[] = ["bookedPct"];
  if (nights.some(n => n.rooms && n.predictedPct != null)) series.push("predictedPct");
  const max = Math.max(100, ...nights.flatMap(n => [n.bookedPct, n.predictedPct ?? 0]));
  const x = (index: number) => (index + .5) * 100 / nights.length;
  const y = (value: number) => 100 - value * 100 / max;
  return <div className={styles.trend}>
    <div className={styles.graph} aria-hidden="true">
      {[max, max / 2, 0].map(value => <span key={value} className={styles.gridLine} style={{ top: y(value) + "%" }}>{Number(value.toFixed(1))}%</span>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {series.map(key => <path key={key} data-series={key} className={styles[key]} vectorEffect="non-scaling-stroke" d={nights.map((n, i) => {
          const v = n[key], prev = nights[i - 1];
          if (!n.rooms || v == null) return "";
          return (prev?.rooms && prev[key] != null ? "L" : "M") + x(i) + " " + y(v);
        }).join(" ")} />)}
      </svg>
      {nights.map((night, i) => <div key={night.date} className={styles.column} data-active={night === selected} style={{ left: x(i) + "%" }}>
        {!!night.rooms && series.map(key => night[key] != null && <i key={key} className={styles[key]} style={{ top: y(night[key]) + "%" }} />)}
      </div>)}
    </div>
    <div className={styles.days} role="group" aria-label="Select planning date">
      {nights.map(n => <button type="button" key={n.date} aria-pressed={n === selected}
        aria-label={longDay(n.date) + " · Booked " + booked(n) + " · Expected " + expected(n)} onClick={() => select(n.date)}>
        <span className={styles.dayName}>{weekday.format(new Date(n.date))}</span>
        <span className={styles.initial}>{weekday.format(new Date(n.date))[0]}</span>
        <b>{Number(n.date.slice(-2))}</b>
      </button>)}
    </div>
  </div>;
}

function Staffing({ day }: { day: CleaningDay }) {
  const needed = day.hours == null ? day.tasks + " tasks" : hours(day.hours) + " needed";
  return <>
    <span className="hb-status" data-tone={day.cover === "short" || day.cover === "no_staff" ? "risk" : day.cover === "covered" ? "good" : undefined}>{coverage(day)}</span>
    <small>{needed} · {hours(day.staffHours)} scheduled</small>
    {day.staffHours > 0 && <small>{day.staff} scheduled</small>}
  </>;
}

export function Week({ data, updated, onOpen }: Pick<Props, "data" | "updated" | "onOpen">) {
  const [date, select] = useState("");
  const { nights, cleaning } = data;
  const selected = nights.find(night => night.date === date) ?? nights[0];
  const day = cleaning.find(row => row.date === selected?.date);
  const estimates = nights.filter(n => n.rooms && n.predictedPct != null).length;
  const peak = nights.filter(n => n.rooms && n.booked).reduce<OutlookNight | null>((best, n) => !best || n.bookedPct > best.bookedPct ? n : best, null);
  return <section className="si-box" aria-label="The week ahead">
    <div className="si-heading"><h2><CalendarRange size={19} />The week ahead</h2>
      <small>{selected && longDay(nights[0].date) + " – " + longDay(nights[nights.length - 1].date)}{updated && " · Updated " + updated}</small>
      <button type="button" className="si-button" onClick={() => onOpen("forecast")}>Occupancy Forecast</button>
    </div>
    {!selected ? <p className="hb-note">No nights available.</p> : <>
      <div className={styles.layout}>
        <div className={styles.plot}>
          <div className={styles.legend}>
            <span>Booked</span>{!!estimates && <span>Expected</span>}
            {peak && <small>Most booked · {longDay(peak.date)} · {peak.bookedPct}%</small>}
          </div>
          <Trend nights={nights} selected={selected} select={select} />
        </div>
        <div className={styles.selection}>
          <div aria-live="polite" aria-atomic="true">
            <strong>{longDay(selected.date)}</strong>
            <div className={styles.metrics}>
              <span>Booked<b>{booked(selected)}</b><small>{selected.booked} of {selected.rooms} rooms</small></span>
                {!!estimates && <span>Expected<b>{expected(selected)}</b></span>}
            </div>
            <strong>Housekeeping</strong>
            {day ? <Staffing day={day} /> : <small>Coverage unavailable</small>}
          </div>
            <button type="button" className="si-button" onClick={() => onOpen("handover")}>Open handover</button>
        </div>
      </div>
      <details className={styles.table}><summary>Review schedule and compare all nights</summary>
          {estimates < nights.length && <p className="hb-note">{!nights.some(n => n.rooms) ? "No room capacity available." : estimates ? "Estimates available for " + estimates + " of " + nights.length + " nights." : "Booked rooms only. The expected line appears once there is enough history."}</p>}
        <table><thead><tr><th>Night</th><th>Booked</th><th>Expected</th><th>Cleaning and scheduled cover</th></tr></thead>
          <tbody>{nights.map(n => {
            const shift = cleaning.find(row => row.date === n.date);
            return <tr key={n.date}><th scope="row">{longDay(n.date)}</th><td data-label="Booked">{booked(n)}</td><td data-label="Expected">{expected(n)}</td>
              <td data-label="Housekeeping">{shift ? <Staffing day={shift} /> : "Unavailable"}</td></tr>;
          })}</tbody>
        </table>
        <small>{data.cleaningNote}</small>
      </details>
    </>}
  </section>;
}

function Reviews({ reviews }: { reviews: ManagerOutlook["reviews"] }) {
  return <section className="si-box" aria-label="Guest feedback">
    <div className="si-heading"><h2><MessageSquareQuote size={18} />Guest feedback</h2>
      <small>{reviews.average == null ? "No ratings" : reviews.average.toFixed(1) + " / 5 · " + reviews.count + (reviews.count === 1 ? " review" : " reviews")} · Last {reviews.days} days</small>
    </div>
    {!reviews.items.length && <p className="hb-note">No guest reviews yet.</p>}
    {reviews.items.map(review => <details className={styles.review} key={review.id}>
      <summary>
        <b className={review.rating <= 2 ? "hb-risk" : ""}><Star size={15} aria-hidden /> {review.rating}/5{review.rating <= 2 && " · Low rating"}</b>
        <span>{review.guestName} · {review.roomType} · {stamp.format(new Date(review.createdAt))}</span>
      </summary>
      <p>{review.comment || "No written comment."}</p>
    </details>)}
  </section>;
}

type Props = { data: ManagerOutlook; finance?: ReactNode; showWeek?: boolean; updated?: string; onOpen: (destination: "forecast" | "handover") => void };
export function ManagerOutlookView({ finance, showWeek = true, ...props }: Props) {
  return <>
    {showWeek && <Week {...props} />}
    <div className="hb-split">{finance}<Reviews reviews={props.data.reviews} /></div>
  </>;
}
