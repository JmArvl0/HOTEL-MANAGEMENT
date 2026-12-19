"use client";

import { useEffect, useState } from "react";
import { BedDouble, CalendarRange, ChevronRight, MessageSquareQuote, RefreshCw, Sparkles, Star } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CleaningCover, CleaningDay, ManagerOutlook } from "@/lib/manager-outlook";
import { CHART_GRID } from "@/lib/chart-tokens";
import styles from "./manager-outlook-panel.module.css";

export type OutlookDestination = "forecast" | "housekeeping" | "roster";

const weekday = (iso: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const longDay = (iso: string) => new Intl.DateTimeFormat("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const stamp = (iso: string) => new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", timeZone: "Asia/Manila" }).format(new Date(iso));
const hours = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)} h`;

const COVER: Record<CleaningCover, { label: string; tone: string }> = {
  covered: { label: "Covered", tone: styles.good },
  tight: { label: "Tight", tone: styles.watch },
  short: { label: "Short", tone: styles.bad },
  no_staff: { label: "No shifts", tone: styles.bad },
  unknown: { label: "Hours unknown", tone: styles.neutral },
  quiet: { label: "No cleaning", tone: styles.neutral },
};

function Card({ icon: Icon, title, hint, action, children }: { icon: typeof Star; title: string; hint: string; action?: React.ReactNode; children: React.ReactNode }) {
  const id = `mo-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return <section className={styles.card} aria-labelledby={id}>
    <header className={styles.cardHead}>
      <span className={styles.cardIcon} aria-hidden="true"><Icon size={16} /></span>
      <div><h4 id={id}>{title}</h4><p>{hint}</p></div>
      {action}
    </header>
    {children}
  </section>;
}

function Nights({ data }: { data: ManagerOutlook }) {
  const points = data.nights.map(night => ({ ...night, label: weekday(night.date) }));
  const peak = data.nights.reduce((best, night) => Math.max(best, night.predictedPct ?? night.bookedPct), 0);
  return <>
    <div className={styles.headline}>
      <strong>{peak}%</strong>
      <small>busiest night this week{data.forecastReady ? ", counting expected bookings" : ", booked rooms only"}</small>
    </div>
    <ul className={styles.legend} aria-label="Chart key">
      <li><i className={styles.keyBooked} aria-hidden="true" />Booked now</li>
      {data.forecastReady && <li><i className={styles.keyForecast} aria-hidden="true" />Expected by the night</li>}
    </ul>
    <div className={styles.chart} role="img" aria-label={`Occupancy for the next ${points.length} nights. ${points.map(point => `${longDay(point.date)} ${point.bookedPct}% booked${point.predictedPct !== null ? `, ${point.predictedPct}% expected` : ""}`).join("; ")}.`}>
      <ResponsiveContainer width="100%" height={190}>
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART_GRID} strokeOpacity={0.5} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11 }} />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickLine={false} axisLine={false} width={40} tick={{ fontSize: 11 }} tickFormatter={value => `${value}%`} />
          <Tooltip content={({ active, payload }) => {
            const point = active ? payload?.[0]?.payload as typeof points[number] | undefined : undefined;
            if (!point) return null;
            return <div className={styles.tooltip}><b>{longDay(point.date)}</b><span>{point.bookedPct}% booked</span><small>{point.booked} of {point.rooms} rooms{point.predictedPct !== null ? ` · ${point.predictedPct}% expected` : ""}</small></div>;
          }} />
          {data.forecastReady && <Line type="linear" dataKey="predictedPct" className={styles.lineForecast} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false} connectNulls />}
          <Line type="linear" dataKey="bookedPct" className={styles.lineBooked} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 4 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
    <details className={styles.table}>
      <summary>View as table</summary>
      <div className={styles.tableScroll}><table>
        <thead><tr><th scope="col">Night</th><th scope="col">Booked</th><th scope="col">Expected</th></tr></thead>
        <tbody>{data.nights.map(night => <tr key={night.date}><th scope="row">{longDay(night.date)}</th><td>{night.bookedPct}% ({night.booked} of {night.rooms})</td><td>{night.predictedPct === null ? "Not enough history" : `${night.predictedPct}%`}</td></tr>)}</tbody>
      </table></div>
    </details>
    {!data.forecastReady && <p className={styles.note}>Booked rooms are facts. An expected line appears once the forecast has enough past bookings to learn from.</p>}
  </>;
}

function CleaningRow({ day, scale }: { day: CleaningDay; scale: number }) {
  const cover = COVER[day.cover];
  const width = (value: number | null) => `${value === null || scale === 0 ? 0 : Math.min(100, value / scale * 100)}%`;
  const need = day.hours === null ? `${day.tasks} ${day.tasks === 1 ? "cleaning" : "cleanings"}` : `${hours(day.hours)} of cleaning`;
  const have = day.staffHours ? `${hours(day.staffHours)} scheduled · ${day.staff} ${day.staff === 1 ? "person" : "people"}` : "No housekeeping shift scheduled";
  return <li className={styles.cleanRow}>
    <span className={styles.cleanDay}>{weekday(day.date)}</span>
    <div className={styles.cleanBars} role="img" aria-label={`${longDay(day.date)}: ${need}, ${have}. ${cover.label}.`}>
      <span className={styles.barNeed}><i style={{ width: width(day.hours) }} /></span>
      <span className={styles.barHave}><i style={{ width: width(day.staffHours) }} /></span>
      <small>{need} · {have}</small>
    </div>
    <span className={`${styles.chip} ${cover.tone}`}>{cover.label}</span>
  </li>;
}

function Cleaning({ data }: { data: ManagerOutlook }) {
  const scale = Math.max(1, ...data.cleaning.map(day => Math.max(day.hours ?? 0, day.staffHours)));
  return <>
    <ul className={styles.legend} aria-label="Bar key">
      <li><i className={styles.keyNeed} aria-hidden="true" />Cleaning needed</li>
      <li><i className={styles.keyHave} aria-hidden="true" />Housekeeping hours scheduled</li>
    </ul>
    <ul className={styles.cleanList}>{data.cleaning.map(day => <CleaningRow key={day.date} day={day} scale={scale} />)}</ul>
    <p className={styles.note}>{data.cleaningNote} Tight means the cleaning uses {Math.round(0.85 * 100)}% or more of the scheduled hours.</p>
  </>;
}

function Stars({ rating }: { rating: number }) {
  return <span className={styles.stars} role="img" aria-label={`${rating} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map(value => <Star key={value} size={13} aria-hidden="true" className={value <= rating ? styles.starOn : styles.starOff} />)}
  </span>;
}

function Reviews({ data }: { data: ManagerOutlook }) {
  const { reviews } = data;
  if (!reviews.items.length) return <p className={styles.empty}>No guest reviews yet. Guests can review a stay after they check out.</p>;
  return <>
    <div className={styles.headline}>
      <strong>{reviews.average === null ? "—" : reviews.average.toFixed(1)}</strong>
      <small>{reviews.count ? `average from ${reviews.count} ${reviews.count === 1 ? "review" : "reviews"} in the last ${reviews.days} days` : `no reviews in the last ${reviews.days} days`}</small>
    </div>
    <ul className={styles.reviewList}>{reviews.items.map(review => <li key={review.id} className={review.rating <= 2 ? styles.reviewLow : undefined}>
      <div className={styles.reviewTop}><Stars rating={review.rating} /><span>{review.guestName} · {review.roomType} · {stamp(review.createdAt)}</span></div>
      <p>{review.comment}</p>
    </li>)}</ul>
  </>;
}

export function ManagerOutlookView({ data, onOpen }: { data: ManagerOutlook; onOpen: (destination: OutlookDestination) => void }) {
  return <div className={styles.grid}>
    <Card icon={BedDouble} title="Next 7 nights" hint="How full the hotel is, night by night."
      action={<button type="button" className={styles.link} onClick={() => onOpen("forecast")}>Forecast <ChevronRight size={14} aria-hidden="true" /></button>}>
      <Nights data={data} />
    </Card>
    <Card icon={Sparkles} title="Cleaning vs staff on duty" hint="Expected cleaning hours against housekeeping shifts."
      action={<button type="button" className={styles.link} onClick={() => onOpen("roster")}>Schedule <ChevronRight size={14} aria-hidden="true" /></button>}>
      <Cleaning data={data} />
    </Card>
    <Card icon={MessageSquareQuote} title="Recent guest reviews" hint="Newest first. Low ratings are marked so you can follow up.">
      <Reviews data={data} />
    </Card>
  </div>;
}

async function fetchOutlook(): Promise<{ data: ManagerOutlook } | { error: string }> {
  try {
    const response = await fetch("/api/manager/outlook", { cache: "no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.data) return { error: body.error || "The week ahead could not be loaded." };
    return { data: body.data as ManagerOutlook };
  } catch { return { error: "The week ahead could not be loaded. Check the connection and try again." }; }
}

export default function ManagerOutlookPanel({ onOpen }: { onOpen: (destination: OutlookDestination) => void }) {
  const [data, setData] = useState<ManagerOutlook | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void fetchOutlook().then(result => {
      if (!live) return;
      if ("data" in result) { setData(result.data); setError(""); } else setError(result.error);
    });
    return () => { live = false; };
  }, [attempt]);
  const retry = () => { setData(null); setError(""); setAttempt(value => value + 1); };
  return <section className={styles.panel} aria-labelledby="mo-title" aria-busy={!data && !error}>
    <header className={styles.band}>
      <div>
        <p className={styles.eyebrow}><CalendarRange size={13} aria-hidden="true" />The week ahead</p>
        <h3 id="mo-title">Plan the next 7 days</h3>
      </div>
      <button type="button" className={styles.refresh} onClick={retry} disabled={!data && !error}><RefreshCw size={15} aria-hidden="true" />Refresh</button>
    </header>
    {error && !data ? <div className={styles.error} role="alert"><span>{error}</span><button type="button" className={styles.refresh} onClick={retry}>Try again</button></div>
      : !data ? <div className={styles.skeleton} aria-label="Loading the week ahead"><i /><i /><i /></div>
        : <ManagerOutlookView data={data} onOpen={onOpen} />}
  </section>;
}
